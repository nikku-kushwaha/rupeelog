import {
  clearLocalUserData,
  countLocalRecords,
  deleteLocal,
  deleteLocalCategory,
  loadAllLocalSnapshot,
  putLocal,
  putManyLocal,
  requestPersistentStorage,
  setLocalSetting
} from './local-db.js';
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
  buildJsonBackup,
  buildLedgerCsv,
  escapeHtml,
  formatINR,
  generateId,
  getMonthKey,
  getPaymentModeMeta,
  getTodayISO,
  mapImportedCsvRows,
  parseCsvText,
  parseJsonBackup,
  parseSmartEntry,
  roundMoney,
  shiftMonth
} from './utils.js';

/* Lazily loaded cloud modules (keeps local-first boot 100% independent of external CDN) */
let cloudFb = null;
let cloudDb = null;

function getStandaloneUrl() {
  const url = new URL(window.location.href);
  if (url.hostname === '127.0.0.1') {
    url.hostname = 'localhost';
  }
  return url.toString();
}

function enforceLocalhostGuard() {
  const url = new URL(window.location.href);
  if (url.hostname === '127.0.0.1') {
    url.hostname = 'localhost';
    window.location.replace(url.toString());
    return true;
  }
  return false;
}

function isEmbeddedIframe() {
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

let deferredInstallPrompt = null;
let returnToExpenseAfterNewCategory = false;
let pendingExpenseDraft = null;
let unsubscribeData = null;
let currentSmartParsed = null;
let stagedImportItems = [];
let lastMetaPending = false;
let firebaseReady = false;
let pendingLocalBudgetToMigrate = null;
const migrationDeclinedUids = new Set();

function updateSyncStatus(pending = lastMetaPending) {
  lastMetaPending = Boolean(pending);
  if (!navigator.onLine) {
    patchState({ syncStatus: 'offline' });
  } else if (!getState().user) {
    patchState({ syncStatus: 'local' });
  } else if (lastMetaPending) {
    patchState({ syncStatus: 'pending' });
  } else {
    patchState({ syncStatus: 'synced' });
  }
}

async function refreshLocalSnapshotState() {
  const snap = await loadAllLocalSnapshot();
  patchState({
    expenses: snap.expenses,
    incomes: snap.incomes,
    recurring: snap.recurring,
    favorites: snap.favorites,
    categories: snap.categories,
    budget: snap.budget,
    installHintDismissed: snap.installHintDismissed,
    syncStatus: navigator.onLine ? 'local' : 'offline'
  });
}

/* Unified hybrid CRUD helpers (IndexedDB when signed out, Firestore when signed in) */
async function saveExpenseRecord(expense) {
  const { user } = getState();
  const now = Math.trunc(Date.now());
  const createdAt = Math.trunc(Number(expense.createdAt ?? now));
  const clean = { ...expense, type: 'expense', createdAt, updatedAt: Math.max(now, createdAt) };
  if (user && cloudDb) {
    return cloudDb.putExpense(user.uid, clean);
  }
  await putLocal('expenses', clean);
  await refreshLocalSnapshotState();
  return clean;
}

async function deleteExpenseRecord(id) {
  if (getState().user && cloudDb) {
    await cloudDb.deleteExpense(id);
    return;
  }
  await deleteLocal('expenses', id);
  await refreshLocalSnapshotState();
}

async function batchSaveExpenses(items) {
  const { user } = getState();
  if (user && cloudDb) {
    return cloudDb.batchImportExpenses(user.uid, items);
  }
  const now = Math.trunc(Date.now());
  const normalized = items.map((item) => {
    const createdAt = Math.trunc(Number(item.createdAt ?? now));
    return {
      ...item,
      type: 'expense',
      amount: roundMoney(item.amount),
      createdAt,
      updatedAt: Math.max(now, createdAt)
    };
  });
  await putManyLocal('expenses', normalized);
  await refreshLocalSnapshotState();
  return normalized.length;
}

async function saveIncomeRecord(income) {
  const { user } = getState();
  const now = Math.trunc(Date.now());
  const createdAt = Math.trunc(Number(income.createdAt ?? now));
  const clean = { ...income, type: 'income', createdAt, updatedAt: Math.max(now, createdAt) };
  if (user && cloudDb) {
    return cloudDb.putIncome(user.uid, clean);
  }
  await putLocal('incomes', clean);
  await refreshLocalSnapshotState();
  return clean;
}

async function deleteIncomeRecord(id) {
  if (getState().user && cloudDb) {
    await cloudDb.deleteIncome(id);
    return;
  }
  await deleteLocal('incomes', id);
  await refreshLocalSnapshotState();
}

async function saveRecurringRecord(rec) {
  const { user } = getState();
  const now = Math.trunc(Date.now());
  const createdAt = Math.trunc(Number(rec.createdAt ?? now));
  const clean = { ...rec, createdAt, updatedAt: Math.max(now, createdAt) };
  if (user && cloudDb) {
    return cloudDb.putRecurring(user.uid, clean);
  }
  await putLocal('recurring', clean);
  await refreshLocalSnapshotState();
  return clean;
}

async function deleteRecurringRecord(id) {
  if (getState().user && cloudDb) {
    await cloudDb.deleteRecurring(id);
    return;
  }
  await deleteLocal('recurring', id);
  await refreshLocalSnapshotState();
}

async function saveFavoriteRecord(fav) {
  const { user } = getState();
  const now = Math.trunc(Date.now());
  const createdAt = Math.trunc(Number(fav.createdAt ?? now));
  const clean = { ...fav, createdAt, updatedAt: Math.max(now, createdAt) };
  if (user && cloudDb) {
    return cloudDb.putFavorite(user.uid, clean);
  }
  await putLocal('favorites', clean);
  await refreshLocalSnapshotState();
  return clean;
}

async function deleteFavoriteRecord(id) {
  if (getState().user && cloudDb) {
    await cloudDb.deleteFavorite(id);
    return;
  }
  await deleteLocal('favorites', id);
  await refreshLocalSnapshotState();
}

async function saveCategoryRecord(cat) {
  const { user } = getState();
  const now = Math.trunc(Date.now());
  const createdAt = Math.trunc(Number(cat.createdAt ?? now));
  const clean = { ...cat, createdAt, updatedAt: Math.max(now, createdAt) };
  if (user && cloudDb) {
    return cloudDb.putCategory(user.uid, clean);
  }
  await putLocal('categories', clean);
  await refreshLocalSnapshotState();
  return clean;
}

async function deleteCategoryRecord(cat, fallbackSlug = 'other') {
  const { user } = getState();
  if (user && cloudDb) {
    await cloudDb.deleteCategory(user.uid, cat, fallbackSlug);
    return;
  }
  await deleteLocalCategory(cat.id, fallbackSlug);
  await refreshLocalSnapshotState();
}

async function saveBudgetRecord(val) {
  const { user } = getState();
  if (user && cloudDb) {
    await cloudDb.saveUserSettings(user.uid, { monthlyBudget: val }, getState());
    return;
  }
  await setLocalSetting('monthlyBudget', val);
  patchState({ budget: val });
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
  if (!firebaseReady || !cloudFb) {
    showToast('Cloud sign-in unavailable offline. Your data is safe on this device.');
    return null;
  }
  if (isEmbeddedIframe()) {
    showAuthFallback(getStandaloneUrl(), 'Sign-in opens more reliably in a full browser tab.');
  }
  try {
    const user = await cloudFb.signInWithGoogle();
    if (user) {
      hideAuthFallback();
      showToast(`Signed in as ${user.displayName || user.email || 'Google user'}`);
    }
    return user;
  } catch (err) {
    console.warn('Google sign-in failed:', err);
    if (cloudFb.isPopupFallbackError(err)) {
      const msg = err?.code === 'auth/unauthorized-domain'
        ? 'This domain is not yet authorized for Google sign-in.'
        : 'Pop-up sign-in was blocked or closed.';
      showAuthFallback(getStandaloneUrl(), msg);
    } else {
      showToast('Sign-in failed. You can keep using RupeeLog on this device.');
    }
    return null;
  }
}

async function migrateLocalDataToCloud(uid) {
  if (!cloudDb || migrationDeclinedUids.has(uid)) return;
  let info;
  try {
    info = await countLocalRecords();
  } catch (err) {
    console.warn('Could not inspect local records:', err);
    return;
  }
  if (!info || info.total === 0) {
    if (info?.snapshot?.budget) {
      pendingLocalBudgetToMigrate = info.snapshot.budget;
    }
    return;
  }

  const parts = [];
  if (info.expenses) parts.push(`${info.expenses} expenses`);
  if (info.incomes) parts.push(`${info.incomes} income`);
  if (info.recurring) parts.push(`${info.recurring} recurring bills`);
  if (info.favorites) parts.push(`${info.favorites} favorites`);
  if (info.customCategories) parts.push(`${info.customCategories} custom categories`);

  const ok = window.confirm(
    `Found local data on this device (${parts.join(', ')}).\n\nCopy it into your Google account for cloud sync?`
  );
  if (!ok) {
    migrationDeclinedUids.add(uid);
    return;
  }

  showToast('Syncing local data to Google account…', { duration: 4000 });
  const snap = info.snapshot;
  try {
    for (const cat of snap.categories.filter((c) => !c.isDefault)) {
      await cloudDb.putCategory(uid, cat);
    }
    if (snap.expenses.length > 0) {
      await cloudDb.batchImportExpenses(uid, snap.expenses);
    }
    for (const inc of snap.incomes) {
      await cloudDb.putIncome(uid, inc);
    }
    for (const rec of snap.recurring) {
      await cloudDb.putRecurring(uid, rec);
    }
    for (const fav of snap.favorites) {
      await cloudDb.putFavorite(uid, fav);
    }
    if (snap.budget && snap.budget > 0) {
      pendingLocalBudgetToMigrate = snap.budget;
    }
    await clearLocalUserData();
    showToast(`Synced ${info.total} local ${info.total === 1 ? 'item' : 'items'} to your Google account`);
  } catch (err) {
    console.error('Migration failed:', err);
    showToast('Some local items could not be synced. Local copy kept safely.');
  }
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
      const cat = getState().categories.find((c) => c.id === catId);
      if (!cat || cat.isDefault) return;
      const count = getExpenseCountForCategory(catId);
      const msg = count > 0
        ? `Delete "${cat.name}"? ${count} ${count === 1 ? 'expense' : 'expenses'} will move to Other.`
        : `Delete custom category "${cat.name}"?`;
      if (!window.confirm(msg)) return;
      try {
        await deleteCategoryRecord(cat, 'other');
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
  const rec = getState().recurring.find((r) => r.id === recId);
  if (!rec) return;
  const targetMonth = getState().currentMonth;
  const today = getTodayISO();
  const date = getMonthKey(today) === targetMonth ? today : `${targetMonth}-01`;
  const now = Math.trunc(Date.now());
  try {
    const exp = await saveExpenseRecord({
      id: generateId('exp'),
      amount: rec.amount,
      categoryId: rec.categoryId,
      paymentMode: rec.paymentMode,
      date,
      note: rec.note || rec.title,
      createdAt: now,
      updatedAt: now
    });
    await saveRecurringRecord({ ...rec, lastPaidMonth: targetMonth });
    showToast(`Paid ${rec.title} (${formatINR(rec.amount)})`, {
      actionLabel: 'Undo',
      duration: 5000,
      onAction: async () => {
        await deleteExpenseRecord(exp.id);
        await saveRecurringRecord({ ...rec, lastPaidMonth: '' });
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
      const rec = getState().recurring.find((r) => r.id === id);
      if (!rec || !window.confirm(`Delete recurring bill "${rec.title}"?`)) return;
      try {
        await deleteRecurringRecord(id);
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
      try {
        await deleteFavoriteRecord(id);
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
  const fav = getState().favorites.find((f) => f.id === favId);
  if (!fav) return;
  const now = Math.trunc(Date.now());
  const date = getTodayISO();
  try {
    const exp = await saveExpenseRecord({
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
        await deleteExpenseRecord(exp.id);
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

function downloadJsonBackupFile() {
  const state = getState();
  const json = buildJsonBackup(state);
  const filename = `rupeelog-backup-${getTodayISO()}.json`;
  const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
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
  const total = state.expenses.length + state.incomes.length + state.recurring.length + state.favorites.length;
  showToast(`JSON backup downloaded (${total} items)`);
}

async function handleJsonRestoreFile(file) {
  if (!file) return;
  try {
    const raw = await file.text();
    const { data, counts, error } = parseJsonBackup(raw);
    if (error || !data) {
      showToast(error || 'Invalid backup file');
      return;
    }
    const parts = [];
    if (counts.expenses) parts.push(`${counts.expenses} expenses`);
    if (counts.incomes) parts.push(`${counts.incomes} income`);
    if (counts.recurring) parts.push(`${counts.recurring} recurring bills`);
    if (counts.favorites) parts.push(`${counts.favorites} favorites`);
    if (counts.categories) parts.push(`${counts.categories} custom categories`);
    if (data.monthlyBudget) parts.push(`budget ${formatINR(data.monthlyBudget)}`);

    const ok = window.confirm(
      `Restore from "${file.name}"?\n\nFound: ${parts.join(', ')}.\n\nExisting entries with the same ID will be updated.`
    );
    if (!ok) return;

    const { user } = getState();
    if (user && cloudDb) {
      for (const cat of data.categories) await cloudDb.putCategory(user.uid, cat);
      if (data.expenses.length > 0) await cloudDb.batchImportExpenses(user.uid, data.expenses);
      for (const inc of data.incomes) await cloudDb.putIncome(user.uid, inc);
      for (const rec of data.recurring) await cloudDb.putRecurring(user.uid, rec);
      for (const fav of data.favorites) await cloudDb.putFavorite(user.uid, fav);
      if (data.monthlyBudget !== null) {
        await cloudDb.saveUserSettings(user.uid, { monthlyBudget: data.monthlyBudget }, getState());
      }
    } else {
      if (data.categories.length > 0) await putManyLocal('categories', data.categories);
      if (data.expenses.length > 0) await putManyLocal('expenses', data.expenses);
      if (data.incomes.length > 0) await putManyLocal('incomes', data.incomes);
      if (data.recurring.length > 0) await putManyLocal('recurring', data.recurring);
      if (data.favorites.length > 0) await putManyLocal('favorites', data.favorites);
      if (data.monthlyBudget !== null) await setLocalSetting('monthlyBudget', data.monthlyBudget);
      await refreshLocalSnapshotState();
    }
    closeSheet('exportSheet');
    showToast(`Restored ${counts.total} items from backup`);
  } catch (err) {
    console.error('JSON restore failed:', err);
    showToast('Could not restore backup file.');
  }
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
    if (cloudFb) await cloudFb.signOutUser();
    showToast('Signed out');
  });

  // Theme
  document.getElementById('btnToggleTheme').addEventListener('click', async () => {
    const next = getState().theme === 'dark' ? 'light' : 'dark';
    applyThemeLocal(next);
    patchState({ theme: next });
    const { user } = getState();
    if (user && cloudDb) {
      try {
        await cloudDb.saveUserSettings(user.uid, { theme: next }, getState());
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
    const now = Math.trunc(Date.now());
    try {
      if (parsed.type === 'income') {
        const inc = await saveIncomeRecord({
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
          onAction: () => deleteIncomeRecord(inc.id)
        });
      } else {
        const exp = await saveExpenseRecord({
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
          onAction: () => deleteExpenseRecord(exp.id)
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

  // Export / PDF / Import / JSON Backup actions
  document.querySelectorAll('input[name="exportScope"]').forEach((r) => r.addEventListener('change', updateExportButtonsState));
  document.getElementById('btnDownloadCsv').addEventListener('click', downloadCsvFile);
  document.getElementById('btnShareCsv').addEventListener('click', shareCsvFile);
  document.getElementById('btnPrintPdf').addEventListener('click', triggerPdfPrintReport);
  document.getElementById('btnOpenImport').addEventListener('click', openImportSheet);
  document.getElementById('btnDownloadJson').addEventListener('click', downloadJsonBackupFile);
  document.getElementById('jsonBackupInput').addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    await handleJsonRestoreFile(file);
  });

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
    const btn = document.getElementById('btnCommitImport');
    btn.disabled = true;
    btn.textContent = 'Importing…';
    try {
      const count = await batchSaveExpenses(stagedImportItems);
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

    const now = Math.trunc(Date.now());
    try {
      if (kind === 'income') {
        const existing = idInput ? getState().incomes.find((i) => i.id === idInput) : null;
        const source = document.getElementById('incomeSourceGrid').dataset.selectedId || 'salary';
        await saveIncomeRecord({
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
        await saveExpenseRecord({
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
          await saveFavoriteRecord({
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
    if (kind === 'income') {
      const target = getState().incomes.find((i) => i.id === id);
      if (!target) return;
      await deleteIncomeRecord(id);
      closeSheet('expenseSheet');
      showToast('Income deleted', { actionLabel: 'Undo', duration: 5000, onAction: () => saveIncomeRecord(target) });
    } else {
      const target = getState().expenses.find((i) => i.id === id);
      if (!target) return;
      await deleteExpenseRecord(id);
      closeSheet('expenseSheet');
      showToast('Expense deleted', { actionLabel: 'Undo', duration: 5000, onAction: () => saveExpenseRecord(target) });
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
    const existing = editId ? getState().recurring.find((r) => r.id === editId) : null;
    try {
      await saveRecurringRecord({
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
    try {
      await saveFavoriteRecord({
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
    const val = raw ? roundMoney(parseFloat(raw)) : null;
    if (raw && (!Number.isFinite(val) || val <= 0 || val > 1e9)) {
      errEl.textContent = 'Enter a budget greater than ₹0.';
      errEl.classList.remove('hidden');
      return;
    }
    try {
      await saveBudgetRecord(val);
      closeSheet('budgetSheet');
      showToast(val ? 'Monthly budget saved' : 'Monthly budget removed');
    } catch (err) {
      console.error(err);
      errEl.textContent = 'Could not save budget.';
      errEl.classList.remove('hidden');
    }
  });
  document.getElementById('btnClearBudget').addEventListener('click', async () => {
    await saveBudgetRecord(null);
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
    const existing = editId ? getState().categories.find((c) => c.id === editId) : null;
    try {
      const saved = await saveCategoryRecord(existing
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
    if (user && cloudDb) {
      cloudDb.saveUserSettings(user.uid, { installHintDismissed: true }, getState()).catch(console.error);
    } else {
      setLocalSetting('installHintDismissed', true).catch(console.error);
    }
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

  // Render local-first IndexedDB state immediately (no login required, instant offline boot)
  requestPersistentStorage().catch(() => {});
  let localSnap;
  try {
    localSnap = await loadAllLocalSnapshot();
  } catch (err) {
    console.warn('Local DB load failed:', err);
    localSnap = {
      expenses: [],
      incomes: [],
      recurring: [],
      favorites: [],
      categories: DEFAULT_CATEGORIES.map((c) => ({ ...c })),
      budget: null,
      installHintDismissed: false
    };
  }

  patchState({
    user: null,
    categories: localSnap.categories,
    expenses: localSnap.expenses,
    incomes: localSnap.incomes,
    recurring: localSnap.recurring,
    favorites: localSnap.favorites,
    budget: localSnap.budget,
    theme: initialTheme,
    installHintDismissed: localSnap.installHintDismissed,
    syncStatus: navigator.onLine ? 'local' : 'offline'
  });

  if (isEmbeddedIframe()) {
    showAuthFallback(getStandaloneUrl(), 'Tip: open in a full browser tab to sign in with Google.');
  }
  maybeShowIosInstallHint();
  registerServiceWorker();

  try {
    const [fbMod, dbMod] = await Promise.all([
      import('./firebase.js'),
      import('./db.js')
    ]);
    await fbMod.initFirebase();
    cloudFb = fbMod;
    cloudDb = dbMod;
    firebaseReady = true;
    const auth = cloudFb.getAuthInstance();
    cloudFb.onAuthStateChanged(auth, async (user) => {
      unsubscribeData?.();
      unsubscribeData = null;

      if (!user) {
        pendingLocalBudgetToMigrate = null;
        const snap = await loadAllLocalSnapshot().catch(() => null);
        patchState({
          user: null,
          expenses: snap?.expenses || [],
          incomes: snap?.incomes || [],
          recurring: snap?.recurring || [],
          favorites: snap?.favorites || [],
          categories: snap?.categories || DEFAULT_CATEGORIES.map((c) => ({ ...c })),
          budget: snap?.budget ?? null,
          installHintDismissed: Boolean(snap?.installHintDismissed),
          selectedCategoryId: null,
          selectedPaymentMode: null,
          syncStatus: navigator.onLine ? 'local' : 'offline'
        });
        return;
      }

      patchState({ user, syncStatus: navigator.onLine ? 'syncing' : 'offline' });
      try {
        await cloudDb.ensureDefaultCategories(user.uid);
      } catch (err) {
        console.error('Seed defaults failed:', err);
      }

      await migrateLocalDataToCloud(user.uid);

      unsubscribeData = cloudDb.subscribeUserData(user.uid, {
        onExpenses: (expenses) => patchState({ expenses }),
        onIncomes: (incomes) => patchState({ incomes }),
        onRecurring: (recurring) => patchState({ recurring }),
        onFavorites: (favorites) => patchState({ favorites }),
        onCategories: (categories) => patchState({ categories }),
        onSettings: (settings) => {
          if (pendingLocalBudgetToMigrate && (!settings || !settings.monthlyBudget)) {
            const budgetToSave = pendingLocalBudgetToMigrate;
            pendingLocalBudgetToMigrate = null;
            cloudDb.saveUserSettings(user.uid, { monthlyBudget: budgetToSave }, getState()).catch(console.error);
          } else if (settings) {
            pendingLocalBudgetToMigrate = null;
          }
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
    cloudFb = null;
    cloudDb = null;
    firebaseReady = false;
    console.warn('Cloud sign-in service unavailable; continuing in local-first mode:', err);
  }
}

bootstrap();

