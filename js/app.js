import {
  deleteCategory as dbDeleteCategory,
  deleteExpense as dbDeleteExpense,
  ensureDefaultCategories,
  putCategory as dbPutCategory,
  putExpense as dbPutExpense,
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
  getMonthExpenses,
  getState,
  patchState,
  subscribe
} from './state.js';
import {
  applyThemeUI,
  bindToastAction,
  closeSheet,
  getActiveSheetId,
  hideAuthFallback,
  initStaticIcons,
  openSheet,
  populateExportSheet,
  renderAll,
  renderCategoryPickers,
  renderExpenseCategoryPicker,
  renderManageCategoriesList,
  showAuthFallback,
  showToast,
  updateExportButtonsState
} from './ui.js';
import {
  COLOR_PALETTE,
  DEFAULT_CATEGORIES,
  ICON_KEYS,
  buildExpensesCsv,
  generateId,
  getMonthKey,
  getTodayISO,
  roundMoney,
  shiftMonth
} from './utils.js';

let deferredInstallPrompt = null;
let returnToExpenseAfterNewCategory = false;
let pendingExpenseDraft = null;
let unsubscribeData = null;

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
  const prefersDark = window.matchMedia?.('(prefers-color-scheme: dark)').matches;
  return prefersDark ? 'dark' : 'light';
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
        ? 'This preview domain is not yet authorized for sign-in.'
        : 'Pop-up sign-in was blocked or closed.';
      showAuthFallback(getStandaloneUrl(), msg);
    } else {
      showToast('Sign-in failed. Please try again.');
    }
    return null;
  }
}

async function requireSignedInUser() {
  const existing = getState().user;
  if (existing) return existing;
  const user = await handleSignInClick();
  return user;
}

function handleSelectCategoryFilter(categoryId) {
  const { selectedCategoryId } = getState();
  const next = !categoryId || selectedCategoryId === categoryId ? null : categoryId;
  patchState({ selectedCategoryId: next });
}

function openAddExpenseSheet(draft = null) {
  const state = getState();
  const form = document.getElementById('expenseForm');
  form.reset();
  document.getElementById('expenseFormError').classList.add('hidden');
  document.getElementById('expenseSheetTitle').textContent = 'Add expense';
  document.getElementById('btnSaveExpense').textContent = 'Save expense';
  document.getElementById('btnDeleteExpense').classList.add('hidden');
  document.getElementById('expenseIdInput').value = '';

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
  openSheet('expenseSheet');
  setTimeout(() => document.getElementById('expenseAmountInput')?.focus(), 220);
}

function openEditExpenseSheet(expenseId) {
  const expense = getState().expenses.find((e) => e.id === expenseId);
  if (!expense) return;

  document.getElementById('expenseFormError').classList.add('hidden');
  document.getElementById('expenseSheetTitle').textContent = 'Edit expense';
  document.getElementById('btnSaveExpense').textContent = 'Update expense';
  document.getElementById('btnDeleteExpense').classList.remove('hidden');

  document.getElementById('expenseIdInput').value = expense.id;
  document.getElementById('expenseAmountInput').value = String(expense.amount);
  document.getElementById('expenseDateInput').value = expense.date;
  document.getElementById('expenseNoteInput').value = expense.note || '';

  const validCatId = getState().categories.some((c) => c.id === expense.categoryId)
    ? expense.categoryId
    : (getState().categories[0]?.id || 'other');
  renderExpenseCategoryPicker(validCatId);
  openSheet('expenseSheet');
}

function openBudgetSheet() {
  const { budget } = getState();
  const input = document.getElementById('budgetAmountInput');
  const errEl = document.getElementById('budgetFormError');
  errEl.classList.add('hidden');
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
  const nextColor = COLOR_PALETTE[getState().categories.length % COLOR_PALETTE.length];
  renderCategoryPickers(nextColor, ICON_KEYS[8]);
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
        if (getState().selectedCategoryId === catId) {
          patchState({ selectedCategoryId: null });
        }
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

function buildExportPayload() {
  const state = getState();
  const scope = document.querySelector('input[name="exportScope"]:checked')?.value || 'month';
  const items = scope === 'all' ? state.expenses : getMonthExpenses(state.currentMonth);
  const filename = scope === 'all'
    ? `rupeelog-all-${getTodayISO()}.csv`
    : `rupeelog-${state.currentMonth}.csv`;
  const csv = buildExpensesCsv(items, getCategoriesMap());
  return { csv, filename, count: items.length, scope };
}

function downloadCsvFile() {
  const { csv, filename, count } = buildExportPayload();
  if (count === 0) {
    showToast('No expenses to export');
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
  showToast(`Exported ${count} ${count === 1 ? 'expense' : 'expenses'}`);
}

async function shareCsvFile() {
  const { csv, filename, count } = buildExportPayload();
  if (count === 0) {
    showToast('No expenses to share');
    return;
  }
  try {
    const file = new File([csv], filename, { type: 'text/csv;charset=utf-8' });
    await navigator.share({
      title: 'RupeeLog Expenses CSV',
      text: `Exported ${count} expenses from RupeeLog`,
      files: [file]
    });
    closeSheet('exportSheet');
  } catch (err) {
    if (err?.name !== 'AbortError') {
      downloadCsvFile();
    }
  }
}

function bindEvents() {
  window.addEventListener('scroll', () => {
    document.querySelector('.app-header')?.classList.toggle('is-scrolled', window.scrollY > 8);
  }, { passive: true });

  // Auth button (sign in or sign out)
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

  // Theme toggle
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

  // Month switcher
  document.getElementById('btnPrevMonth').addEventListener('click', () => {
    patchState({ currentMonth: shiftMonth(getState().currentMonth, -1), selectedCategoryId: null });
  });
  document.getElementById('btnNextMonth').addEventListener('click', () => {
    patchState({ currentMonth: shiftMonth(getState().currentMonth, 1), selectedCategoryId: null });
  });
  document.getElementById('btnJumpToday').addEventListener('click', () => {
    patchState({ currentMonth: getMonthKey(getTodayISO()), selectedCategoryId: null });
  });

  // Search
  const searchInput = document.getElementById('searchInput');
  searchInput.addEventListener('input', () => {
    patchState({ searchQuery: searchInput.value });
  });
  document.getElementById('btnClearSearch').addEventListener('click', () => {
    searchInput.value = '';
    patchState({ searchQuery: '' });
    searchInput.focus();
  });

  // Primary triggers
  document.getElementById('btnFabAdd').addEventListener('click', () => openAddExpenseSheet());
  document.getElementById('btnOpenBudget').addEventListener('click', () => openBudgetSheet());
  document.getElementById('btnManageCategories').addEventListener('click', () => openCategoriesSheet());
  document.getElementById('btnOpenExport').addEventListener('click', () => {
    populateExportSheet(canShareCsvFile());
    openSheet('exportSheet');
  });

  // Quick "+ New category" inside Add/Edit expense sheet
  document.getElementById('btnQuickNewCategory').addEventListener('click', () => {
    pendingExpenseDraft = {
      amount: document.getElementById('expenseAmountInput').value,
      date: document.getElementById('expenseDateInput').value,
      note: document.getElementById('expenseNoteInput').value,
      categoryId: document.getElementById('expenseCategoryGrid').dataset.selectedId
    };
    returnToExpenseAfterNewCategory = true;
    openCategoriesSheet();
    setTimeout(() => document.getElementById('categoryNameInput')?.focus(), 220);
  });

  // Export actions
  document.querySelectorAll('input[name="exportScope"]').forEach((radio) => {
    radio.addEventListener('change', updateExportButtonsState);
  });
  document.getElementById('btnDownloadCsv').addEventListener('click', downloadCsvFile);
  document.getElementById('btnShareCsv').addEventListener('click', shareCsvFile);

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
        openAddExpenseSheet(pendingExpenseDraft);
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

  // Expense form submit (deferred Google Sign-In on save)
  document.getElementById('expenseForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const errEl = document.getElementById('expenseFormError');
    errEl.classList.add('hidden');

    const idInput = document.getElementById('expenseIdInput').value.trim();
    const rawAmount = document.getElementById('expenseAmountInput').value;
    const amount = roundMoney(parseFloat(rawAmount));
    const date = document.getElementById('expenseDateInput').value;
    const note = document.getElementById('expenseNoteInput').value.trim();
    const categoryId = document.getElementById('expenseCategoryGrid').dataset.selectedId || 'other';

    if (!Number.isFinite(amount) || amount <= 0 || amount > 1e9) {
      errEl.textContent = 'Please enter a valid amount greater than ₹0.';
      errEl.classList.remove('hidden');
      document.getElementById('expenseAmountInput').focus();
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      errEl.textContent = 'Please pick a valid date.';
      errEl.classList.remove('hidden');
      return;
    }

    const user = await requireSignedInUser();
    if (!user) {
      errEl.textContent = 'Sign in with Google to save your expense.';
      errEl.classList.remove('hidden');
      return;
    }

    const existing = idInput ? getState().expenses.find((item) => item.id === idInput) : null;
    const now = Date.now();
    const expense = {
      id: existing ? existing.id : generateId('exp'),
      amount,
      categoryId,
      date,
      note,
      createdAt: existing ? existing.createdAt : now,
      updatedAt: now
    };

    try {
      await dbPutExpense(user.uid, expense);
      patchState({ currentMonth: getMonthKey(date) });
      closeSheet('expenseSheet');
      showToast(existing ? 'Expense updated' : 'Expense saved');
    } catch (err) {
      console.error(err);
      errEl.textContent = 'Could not save expense. Please try again.';
      errEl.classList.remove('hidden');
    }
  });

  // Delete expense with Undo toast
  document.getElementById('btnDeleteExpense').addEventListener('click', async () => {
    const id = document.getElementById('expenseIdInput').value.trim();
    if (!id) return;
    const target = getState().expenses.find((item) => item.id === id);
    if (!target) return;

    const user = await requireSignedInUser();
    if (!user) return;

    try {
      await dbDeleteExpense(id);
      closeSheet('expenseSheet');

      showToast('Expense deleted', {
        actionLabel: 'Undo',
        duration: 5000,
        onAction: async () => {
          try {
            await dbPutExpense(user.uid, target);
            showToast('Expense restored');
          } catch (err) {
            console.error(err);
            showToast('Could not restore expense');
          }
        }
      });
    } catch (err) {
      console.error(err);
      showToast('Could not delete expense');
    }
  });

  // Budget presets
  document.querySelectorAll('[data-budget-preset]').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.getElementById('budgetAmountInput').value = btn.getAttribute('data-budget-preset');
      document.getElementById('budgetFormError').classList.add('hidden');
    });
  });

  // Budget form submit
  document.getElementById('budgetForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const errEl = document.getElementById('budgetFormError');
    errEl.classList.add('hidden');
    const raw = document.getElementById('budgetAmountInput').value.trim();

    const user = await requireSignedInUser();
    if (!user) {
      errEl.textContent = 'Sign in with Google to save your monthly budget.';
      errEl.classList.remove('hidden');
      return;
    }

    if (!raw) {
      try {
        await saveUserSettings(user.uid, { monthlyBudget: null }, getState());
        closeSheet('budgetSheet');
        showToast('Monthly budget removed');
      } catch (err) {
        console.error(err);
        errEl.textContent = 'Could not update budget.';
        errEl.classList.remove('hidden');
      }
      return;
    }

    const val = roundMoney(parseFloat(raw));
    if (!Number.isFinite(val) || val <= 0 || val > 1e9) {
      errEl.textContent = 'Enter a budget greater than ₹0.';
      errEl.classList.remove('hidden');
      return;
    }

    try {
      await saveUserSettings(user.uid, { monthlyBudget: val }, getState());
      closeSheet('budgetSheet');
      showToast('Monthly budget saved');
    } catch (err) {
      console.error(err);
      errEl.textContent = 'Could not save budget.';
      errEl.classList.remove('hidden');
    }
  });

  // Clear budget
  document.getElementById('btnClearBudget').addEventListener('click', async () => {
    const user = await requireSignedInUser();
    if (!user) return;
    try {
      await saveUserSettings(user.uid, { monthlyBudget: null }, getState());
      closeSheet('budgetSheet');
      showToast('Monthly budget removed');
    } catch (err) {
      console.error(err);
      showToast('Could not remove budget');
    }
  });

  // Category form submit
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
      errEl.textContent = 'Please enter a category name (max 24 characters).';
      errEl.classList.remove('hidden');
      return;
    }

    const duplicate = getState().categories.find(
      (c) => c.name.toLowerCase() === name.toLowerCase() && c.id !== editId
    );
    if (duplicate) {
      errEl.textContent = `A category named "${name}" already exists.`;
      errEl.classList.remove('hidden');
      return;
    }

    const user = await requireSignedInUser();
    if (!user) {
      errEl.textContent = 'Sign in with Google to save custom categories.';
      errEl.classList.remove('hidden');
      return;
    }

    const existing = editId ? getState().categories.find((c) => c.id === editId) : null;
    const category = existing
      ? { ...existing, name, color, icon }
      : {
          id: generateId('cat'),
          name,
          color,
          icon,
          isDefault: false,
          order: getState().categories.length,
          createdAt: Date.now()
        };

    try {
      const saved = await dbPutCategory(user.uid, category);
      if (returnToExpenseAfterNewCategory && !existing) {
        returnToExpenseAfterNewCategory = false;
        const draft = { ...(pendingExpenseDraft || {}), categoryId: saved.id };
        pendingExpenseDraft = null;
        openAddExpenseSheet(draft);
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
    if (user) {
      try {
        await saveUserSettings(user.uid, { installHintDismissed: true }, getState());
      } catch (err) {
        console.error(err);
      }
    }
  });

  bindToastAction();
}

function maybeShowIosInstallHint() {
  const { installHintDismissed } = getState();
  if (installHintDismissed) return;
  const isStandalone = window.matchMedia?.('(display-mode: standalone)').matches || window.navigator.standalone;
  if (isStandalone) return;
  const ua = window.navigator.userAgent || '';
  const isIOS = /iPhone|iPad|iPod/i.test(ua);
  const isSafari = /Safari/i.test(ua) && !/CriOS|FxiOS|EdgiOS/i.test(ua);
  if (isIOS && isSafari) {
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
      onEditExpense: openEditExpenseSheet,
      onQuickAdd: (opts) => {
        if (opts?.resetFilters) {
          document.getElementById('searchInput').value = '';
          patchState({ searchQuery: '', selectedCategoryId: null });
        } else {
          openAddExpenseSheet();
        }
      }
    });
    if (getActiveSheetId() === 'categoriesSheet') {
      refreshCategoriesList();
    }
  };

  subscribe(rerender);
  bindEvents();

  patchState({
    user: null,
    categories: DEFAULT_CATEGORIES.map((c) => ({ ...c })),
    expenses: [],
    budget: null,
    theme: initialTheme,
    installHintDismissed: false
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
          categories: DEFAULT_CATEGORIES.map((c) => ({ ...c })),
          budget: null,
          selectedCategoryId: null
        });
        return;
      }

      patchState({ user });
      try {
        await ensureDefaultCategories(user.uid);
      } catch (err) {
        console.error('Failed to seed default categories:', err);
      }

      unsubscribeData = subscribeUserData(user.uid, {
        onExpenses: (expenses) => patchState({ expenses }),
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
        }
      });
    });
  } catch (err) {
    console.error('Firebase initialization failed:', err);
    showToast('Unable to connect sign-in service');
  }
}

bootstrap();
