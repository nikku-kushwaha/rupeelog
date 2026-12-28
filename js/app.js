import {
  batchImportExpenses,
  deleteCategory as dbDeleteCategory,
  deleteExpense as dbDeleteExpense,
  deleteFavorite as dbDeleteFavorite,
  deleteIncome as dbDeleteIncome,
  deleteRecurring as dbDeleteRecurring,
  ensureDefaultCategories,
  putCategory as dbPutCategory,
  putExpense as dbPutExpense,
  putFavorite as dbPutFavorite,
  putIncome as dbPutIncome,
  putRecurring as dbPutRecurring,
  saveUserSettings,
  subscribeUserData
} from './db.js';
import {
  enforceLocalhostGuard,
  getAuthInstance,
  getStandaloneUrl,
  initFirebase,
  isEmbeddedIframe,
  isPopupFallbackError,
  onAuthStateChanged,
  signInWithGoogle,
  signOutUser
} from './firebase.js';
import {
  getCategoriesMap,
  getExpenseCountForCategory,
  getInRangeExpenses,
  getInRangeIncomes,
  getState,
  patchState,
  subscribe
} from './state.js';
import {
  applyThemeUI,
  bindToastAction,
  buildPrintReportHtml,
  closeSheet,
  getActiveSheetId,
  hideAuthFallback,
  initStaticIcons,
  openSheet,
  populateExportSheet,
  populateSelectOptions,
  renderAll,
  renderCategoryPickers,
  renderExpenseCategoryPicker,
  renderFavoritesManageList,
  renderIncomeSourcePicker,
  renderManageCategoriesList,
  renderPaymentModePicker,
  renderRecurringManageList,
  renderSmartPreview,
  showAuthFallback,
  showToast,
  updateExportButtonsState
} from './ui.js';
import {
  COLOR_PALETTE,
  DEFAULT_CATEGORIES,
  ICON_KEYS,
  buildLedgerCsv,
  escapeHtml,
  formatINR,
  generateId,
  getMonthKey,
  getPaymentModeMeta,
  getTodayISO,
  mapImportedCsvRows,
  parseCsvText,
  parseSmartEntry,
  roundMoney,
  shiftMonth
} from './utils.js';

let deferredInstallPrompt = null;
let returnToExpenseAfterNewCategory = false;
let pendingExpenseDraft = null;
let unsubscribeData = null;
let currentSmartParsed = null;
let stagedImportItems = [];
let lastMetaPending = false;

function updateSyncStatus(pending = lastMetaPending) {
  lastMetaPending = Boolean(pending);
  if (!navigator.onLine) {
    patchState({ syncStatus: 'offline' });
  } else if (lastMetaPending) {
    patchState({ syncStatus: 'pending' });
  } else if (getState().user) {
    patchState({ syncStatus: 'synced' });
  } else {
    patchState({ syncStatus: 'idle' });
  }
}

function canShareCsvFile() {
  try {
    if (typeof navigator.share !== 'function' || typeof navigator.canShare !== 'function') {
      return false;
    }
    const testFile = new File(['date\n'], 'test.csv', { type: 'text/csv;charset=utf-8' });
    return navigator.canShare({ files: [testFile] });
  } catch {
    return false;
  }
}

function getInitialTheme() {
  try {
    const ls = localStorage.getItem('rupeelog_theme');
    if (ls === 'dark' || ls === 'light') return ls;
  } catch {
    // ignore
  }
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

function applyThemeLocal(theme) {
  const normalized = theme === 'dark' ? 'dark' : 'light';
  applyThemeUI(normalized);
  try {
    localStorage.setItem('rupeelog_theme', normalized);
  } catch {
    // ignore
  }
}

async function handleSignInClick() {
  if (isEmbeddedIframe()) {
    showAuthFallback(getStandaloneUrl(), 'Sign-in opens more reliably in a full browser tab.');
  }
  try {
    const user = await signInWithGoogle();
    if (user) {
      hideAuthFallback();
      showToast(`Signed in as ${user.displayName || user.email || 'Google user'}`);
    }
    return user;
  } catch (err) {
    console.warn('Google sign-in failed:', err);
    if (isPopupFallbackError(err)) {
      const msg = err?.code === 'auth/unauthorized-domain'
        ? 'This domain is not yet authorized for Google sign-in.'
        : 'Pop-up sign-in was blocked or closed.';
      showAuthFallback(getStandaloneUrl(), msg);
    } else {
      showToast('Sign-in failed. Please try again.');
    }
    return null;
  }
}

async function requireSignedInUser() {
  return getState().user || handleSignInClick();
}

function handleSelectCategoryFilter(categoryId) {
  const { selectedCategoryId } = getState();
  patchState({ selectedCategoryId: !categoryId || selectedCategoryId === categoryId ? null : categoryId });
}

function handleSelectPaymentModeFilter(modeId) {
  const { selectedPaymentMode } = getState();
  patchState({ selectedPaymentMode: !modeId || selectedPaymentMode === modeId ? null : modeId });
}

function setFormKindUI(kind, { locked = false } = {}) {
  const isIncome = kind === 'income';
  document.getElementById('entryKindInput').value = kind;
  document.getElementById('expenseCategoryGroup').classList.toggle('hidden', isIncome);
  document.getElementById('incomeSourceGroup').classList.toggle('hidden', !isIncome);
  document.getElementById('saveAsFavRow').classList.toggle('hidden', isIncome || locked);
  document.getElementById('btnSaveExpense').textContent = locked
    ? (isIncome ? 'Update income' : 'Update expense')
    : (isIncome ? 'Save income' : 'Save expense');
  document.getElementById('expenseSheetTitle').textContent = locked
    ? (isIncome ? 'Edit income' : 'Edit expense')
    : (isIncome ? 'Add income' : 'Add expense');
  document.getElementById('entryKindToggle').classList.toggle('hidden', locked);
  document.querySelectorAll('[data-form-kind]').forEach((btn) => {
    btn.classList.toggle('is-active', btn.getAttribute('data-form-kind') === kind);
  });
}

function openAddEntrySheet(draft = null) {
  const state = getState();
  const form = document.getElementById('expenseForm');
  form.reset();
  document.getElementById('expenseFormError').classList.add('hidden');
  document.getElementById('btnDeleteExpense').classList.add('hidden');
  document.getElementById('expenseIdInput').value = '';
  document.getElementById('saveAsFavCheckbox').checked = false;

  const kind = draft?.type === 'income' ? 'income' : 'expense';
  setFormKindUI(kind, { locked: false });

  const defaultDate = (() => {
    const today = getTodayISO();
    if (getMonthKey(today) === state.currentMonth) return today;
    return `${state.currentMonth}-01`;
  })();

  const defaultCat = draft?.categoryId && state.categories.some((c) => c.id === draft.categoryId)
    ? draft.categoryId
    : (state.selectedCategoryId && state.categories.some((c) => c.id === state.selectedCategoryId)
        ? state.selectedCategoryId
        : (state.categories[0]?.id || 'other'));

  document.getElementById('expenseAmountInput').value = draft?.amount || '';
  document.getElementById('expenseDateInput').value = draft?.date || defaultDate;
  document.getElementById('expenseNoteInput').value = draft?.note || '';

  renderExpenseCategoryPicker(defaultCat);
  renderIncomeSourcePicker(draft?.source || 'salary');
  renderPaymentModePicker(draft?.paymentMode || state.selectedPaymentMode || 'upi');
  openSheet('expenseSheet');
  setTimeout(() => document.getElementById('expenseAmountInput')?.focus(), 220);
}

function openEditEntrySheet(kind, id) {
  const state = getState();
  document.getElementById('expenseFormError').classList.add('hidden');
  document.getElementById('btnDeleteExpense').classList.remove('hidden');
  document.getElementById('saveAsFavCheckbox').checked = false;

  if (kind === 'income') {
    const inc = state.incomes.find((i) => i.id === id);
    if (!inc) return;
    setFormKindUI('income', { locked: true });
    document.getElementById('expenseIdInput').value = inc.id;
    document.getElementById('expenseAmountInput').value = String(inc.amount);
    document.getElementById('expenseDateInput').value = inc.date;
    document.getElementById('expenseNoteInput').value = inc.note || '';
    renderIncomeSourcePicker(inc.source || 'salary');
    renderPaymentModePicker(inc.paymentMode || 'upi');
  } else {
    const exp = state.expenses.find((e) => e.id === id);
    if (!exp) return;
    setFormKindUI('expense', { locked: true });
    document.getElementById('expenseIdInput').value = exp.id;
    document.getElementById('expenseAmountInput').value = String(exp.amount);
    document.getElementById('expenseDateInput').value = exp.date;
    document.getElementById('expenseNoteInput').value = exp.note || '';
    const validCat = state.categories.some((c) => c.id === exp.categoryId)
      ? exp.categoryId
      : (state.categories[0]?.id || 'other');
    renderExpenseCategoryPicker(validCat);
    renderPaymentModePicker(exp.paymentMode || 'upi');
  }
  openSheet('expenseSheet');
}

function openBudgetSheet() {
  const { budget } = getState();
  const input = document.getElementById('budgetAmountInput');
  document.getElementById('budgetFormError').classList.add('hidden');
  input.value = budget ? String(budget) : '';
  document.getElementById('btnClearBudget').classList.toggle('hidden', !budget);
  openSheet('budgetSheet');
  setTimeout(() => input.focus(), 220);
}

function resetCategoryForm() {
  document.getElementById('categoryEditIdInput').value = '';
  document.getElementById('categoryNameInput').value = '';
  document.getElementById('categoryFormTitle').textContent = 'Add custom category';
  document.getElementById('btnSaveCategory').textContent = 'Add category';
  document.getElementById('btnCancelCategoryEdit').classList.add('hidden');
  document.getElementById('categoryFormError').classList.add('hidden');
  renderCategoryPickers(COLOR_PALETTE[getState().categories.length % COLOR_PALETTE.length], ICON_KEYS[8]);
}

function refreshCategoriesList() {
  renderManageCategoriesList({
    onEditCategory: (catId) => {
      const cat = getState().categories.find((c) => c.id === catId);
      if (!cat) return;
      document.getElementById('categoryEditIdInput').value = cat.id;
      document.getElementById('categoryNameInput').value = cat.name;
      document.getElementById('categoryFormTitle').textContent = `Edit "${cat.name}"`;
      document.getElementById('btnSaveCategory').textContent = 'Save changes';
      document.getElementById('btnCancelCategoryEdit').classList.remove('hidden');
      document.getElementById('categoryFormError').classList.add('hidden');
      renderCategoryPickers(cat.color, cat.icon);
      document.getElementById('categoryNameInput').focus();
    },
    onDeleteCategory: async (catId) => {
      const user = await requireSignedInUser();
      if (!user) return;
      const cat = getState().categories.find((c) => c.id === catId);
      if (!cat || cat.isDefault) return;
      const count = getExpenseCountForCategory(catId);
      const msg = count > 0
        ? `Delete "${cat.name}"? ${count} ${count === 1 ? 'expense' : 'expenses'} will move to Other.`
        : `Delete custom category "${cat.name}"?`;
      if (!window.confirm(msg)) return;
      try {
        await dbDeleteCategory(user.uid, cat, 'other');
        if (getState().selectedCategoryId === catId) patchState({ selectedCategoryId: null });
        showToast(count > 0 ? `Deleted "${cat.name}" (${count} moved to Other)` : `Deleted "${cat.name}"`);
      } catch (err) {
        console.error(err);
        showToast('Could not delete category');
      }
    }
  });
}

function openCategoriesSheet() {
  resetCategoryForm();
  refreshCategoriesList();
  openSheet('categoriesSheet');
}

function resetRecurringForm() {
  document.getElementById('recurringEditId').value = '';
  document.getElementById('recurringTitleInput').value = '';
  document.getElementById('recurringAmountInput').value = '';
  document.getElementById('recurringDayInput').value = '1';
  document.getElementById('recurringNoteInput').value = '';
  document.getElementById('recurringFormTitle').textContent = 'Add monthly bill';
  document.getElementById('btnSaveRecurring').textContent = 'Add recurring bill';
  document.getElementById('btnCancelRecurringEdit').classList.add('hidden');
  document.getElementById('recurringFormError').classList.add('hidden');
  populateSelectOptions('recurringCategorySelect', 'recurringModeSelect');
}

async function handlePayRecurring(recId) {
  const user = await requireSignedInUser();
  if (!user) return;
  const rec = getState().recurring.find((r) => r.id === recId);
  if (!rec) return;
  const targetMonth = getState().currentMonth;
  const today = getTodayISO();
  const date = getMonthKey(today) === targetMonth ? today : `${targetMonth}-01`;
  const now = Math.trunc(Date.now());
  try {
    const exp = await dbPutExpense(user.uid, {
      id: generateId('exp'),
      amount: rec.amount,
      categoryId: rec.categoryId,
      paymentMode: rec.paymentMode,
      date,
      note: rec.note || rec.title,
      createdAt: now,
      updatedAt: now
    });
    await dbPutRecurring(user.uid, { ...rec, lastPaidMonth: targetMonth });
    showToast(`Paid ${rec.title} (${formatINR(rec.amount)})`, {
      actionLabel: 'Undo',
      duration: 5000,
      onAction: async () => {
        await dbDeleteExpense(exp.id);
        await dbPutRecurring(user.uid, { ...rec, lastPaidMonth: '' });
      }
    });
  } catch (err) {
    console.error(err);
    showToast('Could not mark bill paid');
  }
}

function refreshRecurringManageList() {
  renderRecurringManageList({
    onPayNow: (id) => handlePayRecurring(id),
    onEdit: (id) => {
      const rec = getState().recurring.find((r) => r.id === id);
      if (!rec) return;
      document.getElementById('recurringEditId').value = rec.id;
      document.getElementById('recurringTitleInput').value = rec.title;
      document.getElementById('recurringAmountInput').value = String(rec.amount);
      document.getElementById('recurringDayInput').value = String(rec.dayOfMonth);
      document.getElementById('recurringNoteInput').value = rec.note || '';
      populateSelectOptions('recurringCategorySelect', 'recurringModeSelect');
      document.getElementById('recurringCategorySelect').value = rec.categoryId;
      document.getElementById('recurringModeSelect').value = rec.paymentMode;
      document.getElementById('recurringFormTitle').textContent = `Edit "${rec.title}"`;
      document.getElementById('btnSaveRecurring').textContent = 'Save changes';
      document.getElementById('btnCancelRecurringEdit').classList.remove('hidden');
      document.getElementById('recurringTitleInput').focus();
    },
    onDelete: async (id) => {
      const user = await requireSignedInUser();
      if (!user) return;
      const rec = getState().recurring.find((r) => r.id === id);
      if (!rec || !window.confirm(`Delete recurring bill "${rec.title}"?`)) return;
      try {
        await dbDeleteRecurring(id);
        showToast(`Deleted "${rec.title}"`);
      } catch (err) {
        console.error(err);
        showToast('Could not delete bill');
      }
    }
  });
}

function openRecurringSheet() {
  resetRecurringForm();
  refreshRecurringManageList();
  openSheet('recurringSheet');
}

function refreshFavoritesManageList() {
  renderFavoritesManageList({
    onDelete: async (id) => {
      const user = await requireSignedInUser();
      if (!user) return;
      try {
        await dbDeleteFavorite(id);
        showToast('Favorite removed');
      } catch (err) {
        console.error(err);
        showToast('Could not remove favorite');
      }
    }
  });
}

function openFavoritesSheet() {
  document.getElementById('favLabelInput').value = '';
  document.getElementById('favAmountInput').value = '';
  document.getElementById('favFormError').classList.add('hidden');
  populateSelectOptions('favCategorySelect', 'favModeSelect');
  refreshFavoritesManageList();
  openSheet('favoritesSheet');
}

async function handleSelectFavorite(favId) {
  const user = await requireSignedInUser();
  if (!user) return;
  const fav = getState().favorites.find((f) => f.id === favId);
  if (!fav) return;
  const now = Math.trunc(Date.now());
  const date = getTodayISO();
  try {
    const exp = await dbPutExpense(user.uid, {
      id: generateId('exp'),
      amount: fav.amount,
      categoryId: fav.categoryId,
      paymentMode: fav.paymentMode,
      date,
      note: fav.note || fav.label,
      createdAt: now,
      updatedAt: now
    });
    patchState({ currentMonth: getMonthKey(date), dateRangeMode: 'month' });
    showToast(`Added ${fav.label} (${formatINR(fav.amount)})`, {
      actionLabel: 'Undo',
      duration: 4500,
      onAction: async () => {
        await dbDeleteExpense(exp.id);
        showToast('Entry undone');
      }
    });
  } catch (err) {
    console.error(err);
    showToast('Could not add favorite');
  }
}

function buildExportPayload() {
  const state = getState();
  const scope = document.querySelector('input[name="exportScope"]:checked')?.value || 'month';
  const expenses = scope === 'all' ? state.expenses : getInRangeExpenses();
  const incomes = scope === 'all' ? state.incomes : getInRangeIncomes();
  const filename = scope === 'all'
    ? `rupeelog-all-${getTodayISO()}.csv`
    : `rupeelog-${state.dateRangeMode === 'month' ? state.currentMonth : state.dateRangeMode}.csv`;
  const csv = buildLedgerCsv(expenses, incomes, getCategoriesMap());
  return { csv, filename, count: expenses.length + incomes.length };
}

function downloadCsvFile() {
  const { csv, filename, count } = buildExportPayload();
  if (count === 0) {
    showToast('No entries to export');
    return;
  }
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  closeSheet('exportSheet');
  showToast(`Exported ${count} ${count === 1 ? 'entry' : 'entries'}`);
}

async function shareCsvFile() {
  const { csv, filename, count } = buildExportPayload();
  if (count === 0) return;
  try {
    const file = new File([csv], filename, { type: 'text/csv;charset=utf-8' });
    await navigator.share({
      title: 'RupeeLog Ledger CSV',
      text: `Exported ${count} entries from RupeeLog`,
      files: [file]
    });
    closeSheet('exportSheet');
  } catch (err) {
    if (err?.name !== 'AbortError') downloadCsvFile();
  }
}

function triggerPdfPrintReport() {
  document.getElementById('printReport').innerHTML = buildPrintReportHtml();
  closeSheet('exportSheet', { immediate: true });
  setTimeout(() => window.print(), 120);
}

function openImportSheet() {
  stagedImportItems = [];
  document.getElementById('csvFileInput').value = '';
  document.getElementById('importFileLabel').textContent = 'Choose a .csv file';
  document.getElementById('importSummaryBox').classList.add('hidden');
  document.getElementById('importPreviewList').classList.add('hidden');
  document.getElementById('importError').classList.add('hidden');
  document.getElementById('btnCommitImport').disabled = true;
  document.getElementById('btnCommitImport').textContent = 'Import expenses';
  openSheet('importSheet');
}

function bindEvents() {
  window.addEventListener('scroll', () => {
    document.querySelector('.app-header')?.classList.toggle('is-scrolled', window.scrollY > 8);
  }, { passive: true });

  window.addEventListener('online', () => updateSyncStatus());
  window.addEventListener('offline', () => updateSyncStatus());

  // Auth
  document.getElementById('btnAuth').addEventListener('click', async () => {
    const { user } = getState();
    if (!user) {
      await handleSignInClick();
      return;
    }
    const label = user.displayName || user.email || 'your account';
    if (!window.confirm(`Sign out of ${label}?`)) return;
    await signOutUser();
    showToast('Signed out');
  });

  // Theme
  document.getElementById('btnToggleTheme').addEventListener('click', async () => {
    const next = getState().theme === 'dark' ? 'light' : 'dark';
    applyThemeLocal(next);
    patchState({ theme: next });
    const { user } = getState();
    if (user) {
      try {
        await saveUserSettings(user.uid, { theme: next }, getState());
      } catch (err) {
        console.error(err);
      }
    }
  });

  // Month & Date range
  document.getElementById('btnPrevMonth').addEventListener('click', () => {
    patchState({ currentMonth: shiftMonth(getState().currentMonth, -1), dateRangeMode: 'month', selectedCategoryId: null, activeTrendMonth: null });
  });
  document.getElementById('btnNextMonth').addEventListener('click', () => {
    patchState({ currentMonth: shiftMonth(getState().currentMonth, 1), dateRangeMode: 'month', selectedCategoryId: null, activeTrendMonth: null });
  });
  document.getElementById('btnJumpToday').addEventListener('click', () => {
    patchState({ currentMonth: getMonthKey(getTodayISO()), dateRangeMode: 'month', selectedCategoryId: null, activeTrendMonth: null });
  });
  document.querySelectorAll('[data-range-mode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const mode = btn.getAttribute('data-range-mode');
      const updates = { dateRangeMode: mode };
      if (mode === 'custom' && !getState().customStart) {
        updates.customStart = `${getState().currentMonth}-01`;
        updates.customEnd = getTodayISO();
        document.getElementById('customStartInput').value = updates.customStart;
        document.getElementById('customEndInput').value = updates.customEnd;
      }
      patchState(updates);
    });
  });
  document.getElementById('customStartInput').addEventListener('change', (e) => patchState({ customStart: e.target.value }));
  document.getElementById('customEndInput').addEventListener('change', (e) => patchState({ customEnd: e.target.value }));

  // Chart tabs & trend range
  document.querySelectorAll('[data-chart-tab]').forEach((btn) => {
    btn.addEventListener('click', () => patchState({ chartTab: btn.getAttribute('data-chart-tab') }));
  });
  document.querySelectorAll('[data-trend-range]').forEach((btn) => {
    btn.addEventListener('click', () => patchState({ trendRange: btn.getAttribute('data-trend-range') }));
  });

  // Entry type filter
  document.querySelectorAll('[data-entry-type]').forEach((btn) => {
    btn.addEventListener('click', () => patchState({ entryTypeFilter: btn.getAttribute('data-entry-type') }));
  });

  // Form kind toggle
  document.querySelectorAll('[data-form-kind]').forEach((btn) => {
    btn.addEventListener('click', () => setFormKindUI(btn.getAttribute('data-form-kind'), { locked: false }));
  });

  // Smart quick entry
  const smartInput = document.getElementById('smartEntryInput');
  smartInput.addEventListener('input', () => {
    currentSmartParsed = parseSmartEntry(smartInput.value, getState().categories);
    renderSmartPreview(currentSmartParsed);
  });
  document.getElementById('smartEntryForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const parsed = parseSmartEntry(smartInput.value, getState().categories);
    if (!parsed) {
      showToast('Try e.g. "250 lunch upi" or "45000 salary"');
      return;
    }
    const user = await requireSignedInUser();
    if (!user) return;
    const now = Math.trunc(Date.now());
    try {
      if (parsed.type === 'income') {
        const inc = await dbPutIncome(user.uid, {
          id: generateId('inc'),
          amount: parsed.amount,
          source: parsed.source,
          paymentMode: parsed.paymentMode,
          date: parsed.date,
          note: parsed.note,
          createdAt: now,
          updatedAt: now
        });
        showToast(`Income +${formatINR(parsed.amount)} saved`, {
          actionLabel: 'Undo',
          onAction: () => dbDeleteIncome(inc.id)
        });
      } else {
        const exp = await dbPutExpense(user.uid, {
          id: generateId('exp'),
          amount: parsed.amount,
          categoryId: parsed.categoryId,
          paymentMode: parsed.paymentMode,
          date: parsed.date,
          note: parsed.note,
          createdAt: now,
          updatedAt: now
        });
        showToast(`Saved ${formatINR(parsed.amount)}`, {
          actionLabel: 'Undo',
          onAction: () => dbDeleteExpense(exp.id)
        });
      }
      smartInput.value = '';
      currentSmartParsed = null;
      renderSmartPreview(null);
      patchState({ currentMonth: getMonthKey(parsed.date), dateRangeMode: 'month' });
    } catch (err) {
      console.error(err);
      showToast('Could not save entry');
    }
  });

  // Search
  const searchInput = document.getElementById('searchInput');
  searchInput.addEventListener('input', () => patchState({ searchQuery: searchInput.value }));
  document.getElementById('btnClearSearch').addEventListener('click', () => {
    searchInput.value = '';
    patchState({ searchQuery: '' });
    searchInput.focus();
  });

  // Sheet triggers
  document.getElementById('btnFabAdd').addEventListener('click', () => openAddEntrySheet());
  document.getElementById('btnQuickIncome').addEventListener('click', () => openAddEntrySheet({ type: 'income' }));
  document.getElementById('btnOpenBudget').addEventListener('click', () => openBudgetSheet());
  document.getElementById('btnManageCategories').addEventListener('click', () => openCategoriesSheet());
  document.getElementById('btnOpenRecurring').addEventListener('click', () => openRecurringSheet());
  document.getElementById('btnManageRecurring').addEventListener('click', () => openRecurringSheet());
  document.getElementById('btnManageFavorites').addEventListener('click', () => openFavoritesSheet());
  document.getElementById('btnOpenExport').addEventListener('click', () => {
    populateExportSheet(canShareCsvFile());
    openSheet('exportSheet');
  });

  // Export / PDF / Import actions
  document.querySelectorAll('input[name="exportScope"]').forEach((r) => r.addEventListener('change', updateExportButtonsState));
  document.getElementById('btnDownloadCsv').addEventListener('click', downloadCsvFile);
  document.getElementById('btnShareCsv').addEventListener('click', shareCsvFile);
  document.getElementById('btnPrintPdf').addEventListener('click', triggerPdfPrintReport);
  document.getElementById('btnOpenImport').addEventListener('click', openImportSheet);

  // CSV file import parse
  document.getElementById('csvFileInput').addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    const errEl = document.getElementById('importError');
    const sumEl = document.getElementById('importSummaryBox');
    const prevEl = document.getElementById('importPreviewList');
    const btn = document.getElementById('btnCommitImport');
    errEl.classList.add('hidden');
    sumEl.classList.add('hidden');
    prevEl.classList.add('hidden');
    btn.disabled = true;
    stagedImportItems = [];

    if (!file) return;
    document.getElementById('importFileLabel').textContent = file.name;
    try {
      const text = await file.text();
      const rows = parseCsvText(text);
      const result = mapImportedCsvRows(rows, getState().categories, getState().expenses);
      if (result.error) {
        errEl.textContent = result.error;
        errEl.classList.remove('hidden');
        return;
      }
      stagedImportItems = result.valid;
      sumEl.textContent = `${result.valid.length} ready to import · ${result.skippedDuplicates} duplicates skipped · ${result.invalidCount} invalid rows`;
      sumEl.classList.remove('hidden');
      if (result.valid.length > 0) {
        const catsMap = getCategoriesMap();
        prevEl.innerHTML = result.valid.slice(0, 6).map((item) => `
          <div class="import-preview-row">
            <span>${escapeHtml(item.date)} · ${escapeHtml(catsMap.get(item.categoryId)?.name || 'Other')} · ${escapeHtml(getPaymentModeMeta(item.paymentMode).shortLabel)}</span>
            <strong class="tabular-nums">${escapeHtml(formatINR(item.amount))}</strong>
          </div>
        `).join('') + (result.valid.length > 6 ? `<p class="import-more">+ ${result.valid.length - 6} more rows</p>` : '');
        prevEl.classList.remove('hidden');
        btn.disabled = false;
        btn.textContent = `Import ${result.valid.length} expenses`;
      }
    } catch (err) {
      console.error(err);
      errEl.textContent = 'Could not read CSV file.';
      errEl.classList.remove('hidden');
    }
  });

  document.getElementById('btnCommitImport').addEventListener('click', async () => {
    if (!stagedImportItems.length) return;
    const user = await requireSignedInUser();
    if (!user) return;
    const btn = document.getElementById('btnCommitImport');
    btn.disabled = true;
    btn.textContent = 'Importing…';
    try {
      const count = await batchImportExpenses(user.uid, stagedImportItems);
      stagedImportItems = [];
      closeSheet('importSheet');
      showToast(`Imported ${count} expenses`);
    } catch (err) {
      console.error(err);
      document.getElementById('importError').textContent = 'Import failed. Please try again.';
      document.getElementById('importError').classList.remove('hidden');
      btn.disabled = false;
      btn.textContent = 'Import expenses';
    }
  });

  // Quick "+ New category" inside Add/Edit sheet
  document.getElementById('btnQuickNewCategory').addEventListener('click', () => {
    pendingExpenseDraft = {
      type: 'expense',
      amount: document.getElementById('expenseAmountInput').value,
      date: document.getElementById('expenseDateInput').value,
      note: document.getElementById('expenseNoteInput').value,
      categoryId: document.getElementById('expenseCategoryGrid').dataset.selectedId,
      paymentMode: document.getElementById('paymentModeGrid').dataset.selected
    };
    returnToExpenseAfterNewCategory = true;
    openCategoriesSheet();
    setTimeout(() => document.getElementById('categoryNameInput')?.focus(), 220);
  });

  // Close sheets
  document.getElementById('sheetBackdrop').addEventListener('click', () => {
    returnToExpenseAfterNewCategory = false;
    closeSheet();
  });
  document.querySelectorAll('[data-close-sheet]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const sheetId = btn.getAttribute('data-close-sheet');
      if (sheetId === 'categoriesSheet' && returnToExpenseAfterNewCategory) {
        returnToExpenseAfterNewCategory = false;
        openAddEntrySheet(pendingExpenseDraft);
        pendingExpenseDraft = null;
        return;
      }
      closeSheet(sheetId);
    });
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && getActiveSheetId()) {
      returnToExpenseAfterNewCategory = false;
      closeSheet();
    }
  });

  // Save Expense / Income form
  document.getElementById('expenseForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const errEl = document.getElementById('expenseFormError');
    errEl.classList.add('hidden');

    const idInput = document.getElementById('expenseIdInput').value.trim();
    const kind = document.getElementById('entryKindInput').value === 'income' ? 'income' : 'expense';
    const amount = roundMoney(parseFloat(document.getElementById('expenseAmountInput').value));
    const date = document.getElementById('expenseDateInput').value;
    const note = document.getElementById('expenseNoteInput').value.trim();
    const paymentMode = document.getElementById('paymentModeGrid').dataset.selected || 'upi';

    if (!Number.isFinite(amount) || amount <= 0 || amount > 1e9) {
      errEl.textContent = 'Please enter a valid amount greater than ₹0.';
      errEl.classList.remove('hidden');
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      errEl.textContent = 'Please pick a valid date.';
      errEl.classList.remove('hidden');
      return;
    }

    const user = await requireSignedInUser();
    if (!user) {
      errEl.textContent = 'Sign in with Google to save.';
      errEl.classList.remove('hidden');
      return;
    }

    const now = Math.trunc(Date.now());
    try {
      if (kind === 'income') {
        const existing = idInput ? getState().incomes.find((i) => i.id === idInput) : null;
        const source = document.getElementById('incomeSourceGrid').dataset.selectedId || 'salary';
        await dbPutIncome(user.uid, {
          id: existing ? existing.id : generateId('inc'),
          amount,
          source,
          paymentMode,
          date,
          note,
          createdAt: existing ? existing.createdAt : now,
          updatedAt: now
        });
        patchState({ currentMonth: getMonthKey(date), dateRangeMode: 'month' });
        closeSheet('expenseSheet');
        showToast(existing ? 'Income updated' : 'Income saved');
      } else {
        const existing = idInput ? getState().expenses.find((i) => i.id === idInput) : null;
        const categoryId = document.getElementById('expenseCategoryGrid').dataset.selectedId || 'other';
        await dbPutExpense(user.uid, {
          id: existing ? existing.id : generateId('exp'),
          amount,
          categoryId,
          paymentMode,
          date,
          note,
          createdAt: existing ? existing.createdAt : now,
          updatedAt: now
        });
        if (!existing && document.getElementById('saveAsFavCheckbox').checked) {
          const catName = getCategoriesMap().get(categoryId)?.name || 'Quick';
          await dbPutFavorite(user.uid, {
            id: generateId('fav'),
            label: (note || catName).slice(0, 28),
            amount,
            categoryId,
            paymentMode,
            note,
            order: getState().favorites.length,
            createdAt: now,
            updatedAt: now
          });
        }
        patchState({ currentMonth: getMonthKey(date), dateRangeMode: 'month' });
        closeSheet('expenseSheet');
        showToast(existing ? 'Expense updated' : 'Expense saved');
      }
    } catch (err) {
      console.error(err);
      errEl.textContent = 'Could not save entry. Please try again.';
      errEl.classList.remove('hidden');
    }
  });

  // Delete Expense / Income with Undo
  document.getElementById('btnDeleteExpense').addEventListener('click', async () => {
    const id = document.getElementById('expenseIdInput').value.trim();
    const kind = document.getElementById('entryKindInput').value === 'income' ? 'income' : 'expense';
    if (!id) return;
    const user = await requireSignedInUser();
    if (!user) return;
    if (kind === 'income') {
      const target = getState().incomes.find((i) => i.id === id);
      if (!target) return;
      await dbDeleteIncome(id);
      closeSheet('expenseSheet');
      showToast('Income deleted', { actionLabel: 'Undo', duration: 5000, onAction: () => dbPutIncome(user.uid, target) });
    } else {
      const target = getState().expenses.find((i) => i.id === id);
      if (!target) return;
      await dbDeleteExpense(id);
      closeSheet('expenseSheet');
      showToast('Expense deleted', { actionLabel: 'Undo', duration: 5000, onAction: () => dbPutExpense(user.uid, target) });
    }
  });

  // Recurring form
  document.getElementById('btnCancelRecurringEdit').addEventListener('click', () => resetRecurringForm());
  document.getElementById('recurringForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const errEl = document.getElementById('recurringFormError');
    errEl.classList.add('hidden');
    const editId = document.getElementById('recurringEditId').value.trim();
    const title = document.getElementById('recurringTitleInput').value.trim();
    const amount = roundMoney(parseFloat(document.getElementById('recurringAmountInput').value));
    const dayOfMonth = Math.min(31, Math.max(1, parseInt(document.getElementById('recurringDayInput').value, 10) || 1));
    const categoryId = document.getElementById('recurringCategorySelect').value || 'other';
    const paymentMode = document.getElementById('recurringModeSelect').value || 'upi';
    const note = document.getElementById('recurringNoteInput').value.trim();
    if (!title || !Number.isFinite(amount) || amount <= 0) {
      errEl.textContent = 'Enter a valid name and amount greater than ₹0.';
      errEl.classList.remove('hidden');
      return;
    }
    const user = await requireSignedInUser();
    if (!user) return;
    const existing = editId ? getState().recurring.find((r) => r.id === editId) : null;
    try {
      await dbPutRecurring(user.uid, {
        id: existing ? existing.id : generateId('rec'),
        title,
        amount,
        categoryId,
        paymentMode,
        dayOfMonth,
        note,
        lastPaidMonth: existing ? existing.lastPaidMonth : '',
        active: true,
        createdAt: existing ? existing.createdAt : Math.trunc(Date.now())
      });
      resetRecurringForm();
      showToast(existing ? 'Bill updated' : 'Recurring bill added');
    } catch (err) {
      console.error(err);
      errEl.textContent = 'Could not save recurring bill.';
      errEl.classList.remove('hidden');
    }
  });

  // Favorites form
  document.getElementById('favoriteForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const errEl = document.getElementById('favFormError');
    errEl.classList.add('hidden');
    const label = document.getElementById('favLabelInput').value.trim();
    const amount = roundMoney(parseFloat(document.getElementById('favAmountInput').value));
    const categoryId = document.getElementById('favCategorySelect').value || 'other';
    const paymentMode = document.getElementById('favModeSelect').value || 'upi';
    if (!label || !Number.isFinite(amount) || amount <= 0) {
      errEl.textContent = 'Enter a label and valid amount.';
      errEl.classList.remove('hidden');
      return;
    }
    const user = await requireSignedInUser();
    if (!user) return;
    try {
      await dbPutFavorite(user.uid, {
        id: generateId('fav'),
        label,
        amount,
        categoryId,
        paymentMode,
        note: label,
        order: getState().favorites.length,
        createdAt: Math.trunc(Date.now())
      });
      document.getElementById('favLabelInput').value = '';
      document.getElementById('favAmountInput').value = '';
      showToast(`Added "${label}" shortcut`);
    } catch (err) {
      console.error(err);
      errEl.textContent = 'Could not save favorite.';
      errEl.classList.remove('hidden');
    }
  });

  // Budget presets & submit
  document.querySelectorAll('[data-budget-preset]').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.getElementById('budgetAmountInput').value = btn.getAttribute('data-budget-preset');
      document.getElementById('budgetFormError').classList.add('hidden');
    });
  });
  document.getElementById('budgetForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const errEl = document.getElementById('budgetFormError');
    errEl.classList.add('hidden');
    const raw = document.getElementById('budgetAmountInput').value.trim();
    const user = await requireSignedInUser();
    if (!user) return;
    const val = raw ? roundMoney(parseFloat(raw)) : null;
    if (raw && (!Number.isFinite(val) || val <= 0 || val > 1e9)) {
      errEl.textContent = 'Enter a budget greater than ₹0.';
      errEl.classList.remove('hidden');
      return;
    }
    try {
      await saveUserSettings(user.uid, { monthlyBudget: val }, getState());
      closeSheet('budgetSheet');
      showToast(val ? 'Monthly budget saved' : 'Monthly budget removed');
    } catch (err) {
      console.error(err);
      errEl.textContent = 'Could not save budget.';
      errEl.classList.remove('hidden');
    }
  });
  document.getElementById('btnClearBudget').addEventListener('click', async () => {
    const user = await requireSignedInUser();
    if (!user) return;
    await saveUserSettings(user.uid, { monthlyBudget: null }, getState());
    closeSheet('budgetSheet');
    showToast('Monthly budget removed');
  });

  // Categories form
  document.getElementById('btnCancelCategoryEdit').addEventListener('click', () => resetCategoryForm());
  document.getElementById('categoryForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const errEl = document.getElementById('categoryFormError');
    errEl.classList.add('hidden');
    const editId = document.getElementById('categoryEditIdInput').value.trim();
    const name = document.getElementById('categoryNameInput').value.trim();
    const color = document.getElementById('colorPicker').dataset.selected || COLOR_PALETTE[0];
    const icon = document.getElementById('iconPicker').dataset.selected || ICON_KEYS[0];
    if (!name || name.length > 24) {
      errEl.textContent = 'Please enter a category name (max 24 chars).';
      errEl.classList.remove('hidden');
      return;
    }
    if (getState().categories.find((c) => c.name.toLowerCase() === name.toLowerCase() && c.id !== editId)) {
      errEl.textContent = `A category named "${name}" already exists.`;
      errEl.classList.remove('hidden');
      return;
    }
    const user = await requireSignedInUser();
    if (!user) return;
    const existing = editId ? getState().categories.find((c) => c.id === editId) : null;
    try {
      const saved = await dbPutCategory(user.uid, existing
        ? { ...existing, name, color, icon }
        : { id: generateId('cat'), name, color, icon, isDefault: false, order: getState().categories.length, createdAt: Math.trunc(Date.now()) });
      if (returnToExpenseAfterNewCategory && !existing) {
        returnToExpenseAfterNewCategory = false;
        openAddEntrySheet({ ...(pendingExpenseDraft || {}), categoryId: saved.id });
        pendingExpenseDraft = null;
        showToast(`Added "${saved.name}"`);
        return;
      }
      resetCategoryForm();
      showToast(existing ? 'Category updated' : `Added "${saved.name}"`);
    } catch (err) {
      console.error(err);
      errEl.textContent = 'Could not save category.';
      errEl.classList.remove('hidden');
    }
  });

  // PWA install prompt
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredInstallPrompt = e;
    document.getElementById('btnInstallApp').classList.remove('hidden');
  });
  document.getElementById('btnInstallApp').addEventListener('click', async () => {
    if (!deferredInstallPrompt) return;
    deferredInstallPrompt.prompt();
    await deferredInstallPrompt.userChoice;
    deferredInstallPrompt = null;
    document.getElementById('btnInstallApp').classList.add('hidden');
  });
  window.addEventListener('appinstalled', () => {
    deferredInstallPrompt = null;
    document.getElementById('btnInstallApp').classList.add('hidden');
    document.getElementById('installTip').classList.add('hidden');
    showToast('RupeeLog installed on your phone');
  });
  document.getElementById('btnDismissInstallTip').addEventListener('click', async () => {
    document.getElementById('installTip').classList.add('hidden');
    patchState({ installHintDismissed: true });
    const { user } = getState();
    if (user) saveUserSettings(user.uid, { installHintDismissed: true }, getState()).catch(console.error);
  });

  bindToastAction();
}

function maybeShowIosInstallHint() {
  if (getState().installHintDismissed) return;
  const isStandalone = window.matchMedia?.('(display-mode: standalone)').matches || window.navigator.standalone;
  if (isStandalone) return;
  const ua = window.navigator.userAgent || '';
  if (/iPhone|iPad|iPod/i.test(ua) && /Safari/i.test(ua) && !/CriOS|FxiOS|EdgiOS/i.test(ua)) {
    document.getElementById('installTipText').innerHTML =
      'Install RupeeLog: tap <strong>Share</strong>, then <strong>Add to Home Screen</strong>.';
    document.getElementById('installTip').classList.remove('hidden');
  }
}

async function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  try {
    await navigator.serviceWorker.register('./sw.js', { scope: './' });
  } catch (err) {
    console.warn('Service worker registration skipped:', err);
  }
}

async function bootstrap() {
  if (enforceLocalhostGuard()) return;
  initStaticIcons();
  const initialTheme = getInitialTheme();
  applyThemeLocal(initialTheme);

  const rerender = () => {
    renderAll({
      onSelectCategory: handleSelectCategoryFilter,
      onSelectPaymentMode: handleSelectPaymentModeFilter,
      onEditEntry: openEditEntrySheet,
      onQuickAdd: (opts) => {
        if (opts?.resetFilters) {
          document.getElementById('searchInput').value = '';
          patchState({ searchQuery: '', selectedCategoryId: null, selectedPaymentMode: null, entryTypeFilter: 'all' });
        } else {
          openAddEntrySheet();
        }
      },
      onSelectFavorite: handleSelectFavorite,
      onOpenFavorites: openFavoritesSheet,
      onPayRecurring: handlePayRecurring,
      onOpenRecurring: openRecurringSheet,
      onSelectTrendMonth: (mKey) => patchState({ activeTrendMonth: mKey })
    });
    const activeSheet = getActiveSheetId();
    if (activeSheet === 'categoriesSheet') refreshCategoriesList();
    if (activeSheet === 'recurringSheet') refreshRecurringManageList();
    if (activeSheet === 'favoritesSheet') refreshFavoritesManageList();
  };

  subscribe(rerender);
  bindEvents();

  patchState({
    user: null,
    categories: DEFAULT_CATEGORIES.map((c) => ({ ...c })),
    expenses: [],
    incomes: [],
    recurring: [],
    favorites: [],
    budget: null,
    theme: initialTheme,
    installHintDismissed: false,
    syncStatus: navigator.onLine ? 'idle' : 'offline'
  });

  if (isEmbeddedIframe()) {
    showAuthFallback(getStandaloneUrl(), 'Tip: open in a full browser tab to sign in with Google.');
  }
  maybeShowIosInstallHint();
  registerServiceWorker();

  try {
    await initFirebase();
    const auth = getAuthInstance();
    onAuthStateChanged(auth, async (user) => {
      unsubscribeData?.();
      unsubscribeData = null;

      if (!user) {
        patchState({
          user: null,
          expenses: [],
          incomes: [],
          recurring: [],
          favorites: [],
          categories: DEFAULT_CATEGORIES.map((c) => ({ ...c })),
          budget: null,
          selectedCategoryId: null,
          selectedPaymentMode: null,
          syncStatus: navigator.onLine ? 'idle' : 'offline'
        });
        return;
      }

      patchState({ user, syncStatus: navigator.onLine ? 'syncing' : 'offline' });
      ensureDefaultCategories(user.uid).catch((err) => console.error('Seed defaults failed:', err));

      unsubscribeData = subscribeUserData(user.uid, {
        onExpenses: (expenses) => patchState({ expenses }),
        onIncomes: (incomes) => patchState({ incomes }),
        onRecurring: (recurring) => patchState({ recurring }),
        onFavorites: (favorites) => patchState({ favorites }),
        onCategories: (categories) => patchState({ categories }),
        onSettings: (settings) => {
          if (!settings) return;
          const nextTheme = settings.theme === 'dark' || settings.theme === 'light'
            ? settings.theme
            : getState().theme;
          applyThemeLocal(nextTheme);
          patchState({
            budget: settings.monthlyBudget ?? null,
            theme: nextTheme,
            installHintDismissed: Boolean(settings.installHintDismissed)
          });
          if (settings.installHintDismissed) {
            document.getElementById('installTip')?.classList.add('hidden');
          }
        },
        onSyncMeta: ({ hasPendingWrites }) => updateSyncStatus(hasPendingWrites)
      });
    });
  } catch (err) {
    console.error('Firebase initialization failed:', err);
    showToast('Unable to connect sign-in service');
  }
}

bootstrap();
