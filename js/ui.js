import { renderDonutChart } from './chart.js';
import { renderIcon } from './icons.js';
import {
  getCategoriesMap,
  getCategoryBreakdown,
  getExpenseCountForCategory,
  getFilteredExpenses,
  getGroupedByDate,
  getMonthExpenses,
  getMonthlySummary,
  getState
} from './state.js';
import {
  COLOR_PALETTE,
  ICON_KEYS,
  escapeHtml,
  formatDateHeading,
  formatINR,
  formatMonthLabel,
  getMonthKey,
  getTodayISO,
  hexToRgba,
  roundMoney
} from './utils.js';

let activeSheetId = null;
let toastTimer = null;
let currentToastAction = null;

export function getActiveSheetId() {
  return activeSheetId;
}

export function initStaticIcons() {
  document.getElementById('btnInstallApp').innerHTML = renderIcon('install', { size: 18 });
  document.getElementById('btnOpenExport').innerHTML =
    `${renderIcon('download', { size: 16 })}<span>CSV</span>`;
  document.getElementById('btnDismissInstallTip').innerHTML = renderIcon('x', { size: 16 });
  document.getElementById('btnPrevMonth').innerHTML = renderIcon('chevron-left', { size: 19 });
  document.getElementById('btnNextMonth').innerHTML = renderIcon('chevron-right', { size: 19 });
  document.getElementById('searchIcon').innerHTML = renderIcon('search', { size: 17 });
  document.getElementById('btnClearSearch').innerHTML = renderIcon('x', { size: 14 });
  document.getElementById('btnFabAdd').innerHTML =
    `${renderIcon('plus', { size: 22, strokeWidth: 2.6 })}<span>Add</span>`;
  document.getElementById('btnDownloadCsv').innerHTML =
    `${renderIcon('download', { size: 17 })}<span>Download CSV</span>`;
  document.getElementById('btnShareCsv').innerHTML =
    `${renderIcon('share', { size: 17 })}<span>Share CSV</span>`;

  document.querySelectorAll('[data-close-sheet]').forEach((btn) => {
    btn.innerHTML = renderIcon('x', { size: 18 });
  });
}

export function applyThemeUI(theme) {
  const isDark = theme === 'dark';
  document.documentElement.setAttribute('data-theme', isDark ? 'dark' : 'light');
  const meta = document.getElementById('metaThemeColor');
  if (meta) meta.setAttribute('content', isDark ? '#0A1214' : '#F2F6F5');
  const btn = document.getElementById('btnToggleTheme');
  if (btn) {
    btn.innerHTML = renderIcon(isDark ? 'sun' : 'moon', { size: 18 });
    btn.setAttribute('aria-label', isDark ? 'Switch to light mode' : 'Switch to dark mode');
    btn.title = isDark ? 'Light mode' : 'Dark mode';
  }
}

export function renderAuthButton(user) {
  const btn = document.getElementById('btnAuth');
  if (!btn) return;
  if (user) {
    const label = user.displayName || user.email || 'Account';
    const initial = label.trim().charAt(0).toUpperCase() || 'U';
    const avatarHtml = user.photoURL
      ? `<img class="auth-avatar" src="${escapeHtml(user.photoURL)}" alt="" referrerpolicy="no-referrer" />`
      : `<span class="auth-avatar" aria-hidden="true">${escapeHtml(initial)}</span>`;
    btn.classList.add('is-signed-in');
    btn.setAttribute('aria-label', `Signed in as ${label}. Tap to sign out`);
    btn.title = `Signed in as ${label} (tap to sign out)`;
    btn.innerHTML = `${avatarHtml}${renderIcon('log-out', { size: 15 })}`;
  } else {
    btn.classList.remove('is-signed-in');
    btn.setAttribute('aria-label', 'Sign in with Google');
    btn.title = 'Sign in with Google';
    btn.innerHTML = `${renderIcon('user', { size: 15 })}<span>Sign in</span>`;
  }
}

export function showAuthFallback(standaloneUrl, message = 'Pop-up sign-in was blocked or unavailable.') {
  const banner = document.getElementById('authFallbackBanner');
  const text = document.getElementById('authFallbackText');
  const link = document.getElementById('authFallbackLink');
  if (!banner || !text || !link) return;
  text.textContent = message;
  link.href = standaloneUrl;
  banner.classList.remove('hidden');
}

export function hideAuthFallback() {
  document.getElementById('authFallbackBanner')?.classList.add('hidden');
}

export function renderAll({ onSelectCategory, onEditExpense, onQuickAdd } = {}) {
  const state = getState();
  const todayMonth = getMonthKey(getTodayISO());
  const summary = getMonthlySummary(state.currentMonth);
  const breakdown = getCategoryBreakdown(state.currentMonth);
  const filtered = getFilteredExpenses();

  renderAuthButton(state.user);

  // Month bar
  document.getElementById('monthLabel').textContent = formatMonthLabel(state.currentMonth);
  document.getElementById('btnJumpToday').classList.toggle('hidden', state.currentMonth === todayMonth);

  // Summary card
  document.getElementById('monthlyTotal').textContent = formatINR(summary.total);
  document.getElementById('monthlyCount').textContent =
    `${summary.count} ${summary.count === 1 ? 'expense' : 'expenses'}`;

  const deltaEl = document.getElementById('monthlyDelta');
  if (summary.delta !== null) {
    deltaEl.classList.remove('hidden', 'is-up', 'is-down', 'is-flat');
    if (summary.delta > 0) {
      deltaEl.classList.add('is-up');
      const pctText = summary.deltaPct !== null ? ` (${summary.deltaPct}%)` : '';
      deltaEl.innerHTML = `${renderIcon('trending-up', { size: 13 })} +${formatINR(summary.delta)}${pctText}`;
    } else if (summary.delta < 0) {
      deltaEl.classList.add('is-down');
      const pctText = summary.deltaPct !== null ? ` (${Math.abs(summary.deltaPct)}%)` : '';
      deltaEl.innerHTML = `${renderIcon('trending-down', { size: 13 })} -${formatINR(Math.abs(summary.delta))}${pctText}`;
    } else {
      deltaEl.classList.add('is-flat');
      deltaEl.textContent = 'Same as last month';
    }
  } else {
    deltaEl.classList.add('hidden');
  }

  // Budget bar
  const budgetTitle = document.getElementById('budgetTitle');
  const budgetValue = document.getElementById('budgetValue');
  const budgetTrack = document.getElementById('budgetTrack');
  const budgetFill = document.getElementById('budgetFill');
  const budgetSub = document.getElementById('budgetSub');

  budgetValue.classList.remove('is-warning', 'is-over');
  budgetFill.classList.remove('is-warning', 'is-over');
  budgetTitle.innerHTML = `${renderIcon('target', { size: 14 })}<span>Monthly budget</span>`;

  if (summary.budget) {
    budgetTrack.classList.remove('hidden');
    budgetValue.textContent = `${summary.budgetPct}% used`;
    budgetFill.style.width = `${Math.min(summary.budgetRatio * 100, 100).toFixed(1)}%`;

    if (summary.budgetStatus === 'over') {
      budgetValue.classList.add('is-over');
      budgetFill.classList.add('is-over');
      budgetSub.textContent =
        `${formatINR(Math.abs(summary.budgetRemaining))} over your ${formatINR(summary.budget)} limit`;
    } else if (summary.budgetStatus === 'warning') {
      budgetValue.classList.add('is-warning');
      budgetFill.classList.add('is-warning');
      budgetSub.textContent =
        `${formatINR(summary.budgetRemaining)} left of ${formatINR(summary.budget)} budget`;
    } else {
      budgetSub.textContent =
        `${formatINR(summary.budgetRemaining)} left of ${formatINR(summary.budget)} budget`;
    }
  } else {
    budgetTrack.classList.add('hidden');
    budgetValue.textContent = 'Set limit';
    budgetSub.textContent = 'Tap to track spending against a monthly target';
  }

  // Donut chart
  renderDonutChart(document.getElementById('donutChartContainer'), breakdown, {
    activeCategoryId: state.selectedCategoryId,
    onSelectCategory
  });

  // Category breakdown bars
  const breakdownEl = document.getElementById('categoryBreakdown');
  if (breakdown.items.length === 0) {
    breakdownEl.innerHTML = `<p class="breakdown-empty">Add an expense to see your category breakdown.</p>`;
  } else {
    breakdownEl.innerHTML = breakdown.items.map((item) => {
      const isActive = state.selectedCategoryId === item.categoryId;
      const pctDisplay = item.percentage < 1 && item.percentage > 0
        ? '<1%'
        : `${Math.round(item.percentage)}%`;
      return `
        <button
          type="button"
          class="breakdown-row${isActive ? ' is-active' : ''}"
          data-filter-category="${escapeHtml(item.categoryId)}"
          aria-pressed="${isActive ? 'true' : 'false'}"
        >
          <span class="cat-icon-badge" style="background:${hexToRgba(item.color, 0.16)};color:${escapeHtml(item.color)}">
            ${renderIcon(item.icon, { size: 18 })}
          </span>
          <div class="breakdown-info">
            <div class="breakdown-line">
              <span class="breakdown-name">${escapeHtml(item.name)}</span>
              <span class="breakdown-meta">
                <span class="breakdown-pct tabular-nums">${pctDisplay}</span>
                <span class="breakdown-amt tabular-nums">${escapeHtml(formatINR(item.amount))}</span>
              </span>
            </div>
            <div class="breakdown-bar-track" style="background:${hexToRgba(item.color, 0.14)}">
              <div class="breakdown-bar-fill" style="width:${Math.max(item.percentage, 3).toFixed(1)}%;background:${escapeHtml(item.color)}"></div>
            </div>
          </div>
        </button>
      `;
    }).join('');

    breakdownEl.querySelectorAll('[data-filter-category]').forEach((btn) => {
      btn.addEventListener('click', () => onSelectCategory?.(btn.getAttribute('data-filter-category')));
    });
  }

  // Search clear button visibility
  document.getElementById('btnClearSearch').classList.toggle('hidden', !state.searchQuery.trim());

  // Category filter chips
  renderCategoryChips(state, breakdown, onSelectCategory);

  // Filtered summary count
  const filteredTotal = roundMoney(filtered.reduce((s, e) => s + Number(e.amount || 0), 0));
  const filteredSummaryEl = document.getElementById('filteredSummary');
  if (state.searchQuery.trim() || state.selectedCategoryId) {
    filteredSummaryEl.textContent = `${filtered.length} shown · ${formatINR(filteredTotal)}`;
  } else {
    filteredSummaryEl.textContent = filtered.length > 0 ? `${filtered.length} total` : '';
  }

  // Expense list grouped by date
  renderExpenseList(filtered, state, onEditExpense, onQuickAdd);
}

function renderCategoryChips(state, breakdown, onSelectCategory) {
  const chipsEl = document.getElementById('categoryChips');
  const activeId = state.selectedCategoryId;

  // Prioritize categories used this month, then remaining categories
  const usedIds = new Set(breakdown.items.map((i) => i.categoryId));
  const ordered = [
    ...state.categories.filter((c) => usedIds.has(c.id)),
    ...state.categories.filter((c) => !usedIds.has(c.id))
  ];

  const allActive = !activeId;
  const html = [
    `<button type="button" role="tab" aria-selected="${allActive}" class="filter-chip${allActive ? ' is-active' : ''}" data-chip-cat="">All</button>`,
    ...ordered.map((cat) => {
      const isSelected = activeId === cat.id;
      return `
        <button
          type="button"
          role="tab"
          aria-selected="${isSelected}"
          class="filter-chip${isSelected ? ' is-active' : ''}"
          data-chip-cat="${escapeHtml(cat.id)}"
        >
          <span class="chip-dot" style="background:${escapeHtml(cat.color)}"></span>
          <span>${escapeHtml(cat.name)}</span>
        </button>
      `;
    })
  ].join('');

  chipsEl.innerHTML = html;
  chipsEl.querySelectorAll('[data-chip-cat]').forEach((chip) => {
    chip.addEventListener('click', () => {
      const catId = chip.getAttribute('data-chip-cat') || null;
      onSelectCategory?.(catId);
    });
  });
}

function renderExpenseList(filtered, state, onEditExpense, onQuickAdd) {
  const listEl = document.getElementById('expenseList');
  const hasFilters = Boolean(state.searchQuery.trim() || state.selectedCategoryId);
  const monthTotalCount = getMonthExpenses(state.currentMonth).length;

  if (filtered.length === 0) {
    if (monthTotalCount === 0) {
      listEl.innerHTML = `
        <div class="empty-state">
          <div class="empty-icon">${renderIcon('wallet', { size: 24 })}</div>
          <p class="empty-title">No expenses in ${escapeHtml(formatMonthLabel(state.currentMonth))}</p>
          <p class="empty-desc">${state.user ? 'Add your first INR expense to start tracking this month.' : 'Sign in with Google when you save to keep your expenses synced privately.'}</p>
          <button type="button" id="btnEmptyAdd" class="btn btn-primary">
            ${renderIcon('plus', { size: 17 })}
            <span>Add first expense</span>
          </button>
        </div>
      `;
      document.getElementById('btnEmptyAdd')?.addEventListener('click', () => onQuickAdd?.());
    } else if (hasFilters) {
      listEl.innerHTML = `
        <div class="empty-state">
          <div class="empty-icon">${renderIcon('search', { size: 22 })}</div>
          <p class="empty-title">No matching expenses</p>
          <p class="empty-desc">Try clearing your search or choosing another category.</p>
          <button type="button" id="btnResetFilters" class="btn btn-secondary">Clear filters</button>
        </div>
      `;
      document.getElementById('btnResetFilters')?.addEventListener('click', () => {
        onQuickAdd?.({ resetFilters: true });
      });
    }
    return;
  }

  const catsMap = getCategoriesMap();
  const todayISO = getTodayISO();
  const groups = getGroupedByDate(filtered);

  listEl.innerHTML = groups.map((group) => {
    const rowsHtml = group.items.map((exp) => {
      const cat = catsMap.get(exp.categoryId) || {
        name: 'Other',
        color: '#64748B',
        icon: 'tag'
      };
      const noteText = exp.note?.trim()
        ? `<span class="expense-note">${escapeHtml(exp.note.trim())}</span>`
        : '';
      return `
        <button type="button" class="expense-row" data-expense-id="${escapeHtml(exp.id)}">
          <span class="cat-icon-badge" style="background:${hexToRgba(cat.color, 0.14)};color:${escapeHtml(cat.color)}">
            ${renderIcon(cat.icon, { size: 18 })}
          </span>
          <div class="expense-main">
            <span class="expense-category">${escapeHtml(cat.name)}</span>
            ${noteText}
          </div>
          <span class="expense-amount tabular-nums">${escapeHtml(formatINR(exp.amount))}</span>
        </button>
      `;
    }).join('');

    return `
      <div class="date-group">
        <div class="date-group-head">
          <span>${escapeHtml(formatDateHeading(group.date, todayISO))}</span>
          <span class="tabular-nums">${escapeHtml(formatINR(group.subtotal))}</span>
        </div>
        <div class="date-group-card">
          ${rowsHtml}
        </div>
      </div>
    `;
  }).join('');

  listEl.querySelectorAll('[data-expense-id]').forEach((row) => {
    row.addEventListener('click', () => onEditExpense?.(row.getAttribute('data-expense-id')));
  });
}

/* Sheet Controls */
export function openSheet(sheetId) {
  hideToast();
  if (activeSheetId && activeSheetId !== sheetId) {
    closeSheet(activeSheetId, { immediate: true });
  }
  const sheet = document.getElementById(sheetId);
  const backdrop = document.getElementById('sheetBackdrop');
  if (!sheet || !backdrop) return;

  activeSheetId = sheetId;
  backdrop.classList.remove('hidden');
  sheet.classList.remove('hidden');
  document.body.style.overflow = 'hidden';

  requestAnimationFrame(() => {
    backdrop.classList.add('is-open');
    sheet.classList.add('is-open');
  });
}

export function closeSheet(sheetId = activeSheetId, { immediate = false } = {}) {
  if (!sheetId) return;
  const sheet = document.getElementById(sheetId);
  const backdrop = document.getElementById('sheetBackdrop');
  if (!sheet || !backdrop) return;

  sheet.classList.remove('is-open');
  if (!immediate) backdrop.classList.remove('is-open');

  const finalize = () => {
    sheet.classList.add('hidden');
    if (activeSheetId === sheetId) {
      backdrop.classList.add('hidden');
      activeSheetId = null;
      document.body.style.overflow = '';
    }
  };

  if (immediate) finalize();
  else setTimeout(finalize, 220);
}

/* Add / Edit Expense Picker */
export function renderExpenseCategoryPicker(selectedId) {
  const { categories } = getState();
  const grid = document.getElementById('expenseCategoryGrid');
  grid.innerHTML = categories.map((cat) => {
    const isSelected = cat.id === selectedId;
    return `
      <button
        type="button"
        class="cat-pick-btn${isSelected ? ' is-selected' : ''}"
        data-pick-cat="${escapeHtml(cat.id)}"
        role="radio"
        aria-checked="${isSelected ? 'true' : 'false'}"
      >
        <span class="cat-pick-icon" style="background:${hexToRgba(cat.color, 0.16)};color:${escapeHtml(cat.color)}">
          ${renderIcon(cat.icon, { size: 17 })}
        </span>
        <span class="cat-pick-name">${escapeHtml(cat.name)}</span>
      </button>
    `;
  }).join('');

  grid.querySelectorAll('[data-pick-cat]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const catId = btn.getAttribute('data-pick-cat');
      grid.dataset.selectedId = catId;
      grid.querySelectorAll('[data-pick-cat]').forEach((el) => {
        const match = el.getAttribute('data-pick-cat') === catId;
        el.classList.toggle('is-selected', match);
        el.setAttribute('aria-checked', match ? 'true' : 'false');
      });
    });
  });

  grid.dataset.selectedId = selectedId;
}

/* Export Sheet Population */
export function populateExportSheet(canShareFiles) {
  const state = getState();
  const monthExpenses = getMonthExpenses(state.currentMonth);
  const monthTotal = roundMoney(monthExpenses.reduce((s, e) => s + Number(e.amount || 0), 0));
  const allTotal = roundMoney(state.expenses.reduce((s, e) => s + Number(e.amount || 0), 0));

  document.getElementById('exportMonthOptionTitle').textContent = formatMonthLabel(state.currentMonth);
  document.getElementById('exportMonthTotal').textContent = formatINR(monthTotal);
  document.getElementById('exportMonthMeta').textContent =
    `${monthExpenses.length} ${monthExpenses.length === 1 ? 'expense' : 'expenses'}`;

  document.getElementById('exportAllTotal').textContent = formatINR(allTotal);
  document.getElementById('exportAllMeta').textContent =
    `${state.expenses.length} ${state.expenses.length === 1 ? 'expense' : 'expenses'} across all months`;

  // Auto-select "All" if current month is empty but other months have data
  const monthRadio = document.querySelector('input[name="exportScope"][value="month"]');
  const allRadio = document.querySelector('input[name="exportScope"][value="all"]');
  if (monthExpenses.length === 0 && state.expenses.length > 0) {
    allRadio.checked = true;
  } else {
    monthRadio.checked = true;
  }

  document.getElementById('btnShareCsv').classList.toggle('hidden', !canShareFiles);
  updateExportButtonsState();
}

export function updateExportButtonsState() {
  const state = getState();
  const scope = document.querySelector('input[name="exportScope"]:checked')?.value || 'month';
  const count = scope === 'all' ? state.expenses.length : getMonthExpenses(state.currentMonth).length;
  const disabled = count === 0;
  document.getElementById('btnDownloadCsv').disabled = disabled;
  document.getElementById('btnShareCsv').disabled = disabled;
}

/* Category Manager Pickers & List */
export function renderCategoryPickers(selectedColor, selectedIcon) {
  const colorEl = document.getElementById('colorPicker');
  colorEl.innerHTML = COLOR_PALETTE.map((hex) => {
    const active = hex.toLowerCase() === String(selectedColor).toLowerCase();
    return `
      <button
        type="button"
        class="color-swatch${active ? ' is-selected' : ''}"
        style="background:${hex}"
        data-color="${hex}"
        role="radio"
        aria-checked="${active}"
        aria-label="Color ${hex}"
      ></button>
    `;
  }).join('');
  colorEl.dataset.selected = selectedColor;
  colorEl.querySelectorAll('[data-color]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const hex = btn.getAttribute('data-color');
      colorEl.dataset.selected = hex;
      colorEl.querySelectorAll('[data-color]').forEach((el) => {
        const match = el.getAttribute('data-color') === hex;
        el.classList.toggle('is-selected', match);
        el.setAttribute('aria-checked', match ? 'true' : 'false');
      });
    });
  });

  const iconEl = document.getElementById('iconPicker');
  iconEl.innerHTML = ICON_KEYS.map((key) => {
    const active = key === selectedIcon;
    return `
      <button
        type="button"
        class="icon-option${active ? ' is-selected' : ''}"
        data-icon="${key}"
        role="radio"
        aria-checked="${active}"
        aria-label="Icon ${key}"
      >${renderIcon(key, { size: 16 })}</button>
    `;
  }).join('');
  iconEl.dataset.selected = selectedIcon;
  iconEl.querySelectorAll('[data-icon]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const key = btn.getAttribute('data-icon');
      iconEl.dataset.selected = key;
      iconEl.querySelectorAll('[data-icon]').forEach((el) => {
        const match = el.getAttribute('data-icon') === key;
        el.classList.toggle('is-selected', match);
        el.setAttribute('aria-checked', match ? 'true' : 'false');
      });
    });
  });
}

export function renderManageCategoriesList({ onEditCategory, onDeleteCategory } = {}) {
  const { categories } = getState();
  const listEl = document.getElementById('categoriesList');

  listEl.innerHTML = categories.map((cat) => {
    const usageCount = getExpenseCountForCategory(cat.id);
    const metaParts = [];
    metaParts.push(cat.isDefault ? 'Default' : 'Custom');
    metaParts.push(`${usageCount} ${usageCount === 1 ? 'expense' : 'expenses'}`);

    const deleteBtn = !cat.isDefault
      ? `<button type="button" class="icon-action-sm is-danger" data-del-cat="${escapeHtml(cat.id)}" aria-label="Delete ${escapeHtml(cat.name)}">${renderIcon('trash', { size: 15 })}</button>`
      : '';

    return `
      <div class="manage-cat-row">
        <span class="cat-icon-badge" style="background:${hexToRgba(cat.color, 0.15)};color:${escapeHtml(cat.color)}">
          ${renderIcon(cat.icon, { size: 17 })}
        </span>
        <div class="manage-cat-info">
          <span class="manage-cat-name">${escapeHtml(cat.name)}</span>
          <span class="manage-cat-meta">${escapeHtml(metaParts.join(' · '))}</span>
        </div>
        <div class="manage-cat-actions">
          <button type="button" class="icon-action-sm" data-edit-cat="${escapeHtml(cat.id)}" aria-label="Edit ${escapeHtml(cat.name)}">${renderIcon('edit', { size: 15 })}</button>
          ${deleteBtn}
        </div>
      </div>
    `;
  }).join('');

  listEl.querySelectorAll('[data-edit-cat]').forEach((btn) => {
    btn.addEventListener('click', () => onEditCategory?.(btn.getAttribute('data-edit-cat')));
  });
  listEl.querySelectorAll('[data-del-cat]').forEach((btn) => {
    btn.addEventListener('click', () => onDeleteCategory?.(btn.getAttribute('data-del-cat')));
  });
}

/* Toast */
export function showToast(message, { actionLabel = null, onAction = null, duration = 3200 } = {}) {
  const toast = document.getElementById('toast');
  const msgEl = document.getElementById('toastMessage');
  const actionBtn = document.getElementById('toastAction');

  clearTimeout(toastTimer);
  msgEl.textContent = message;
  currentToastAction = onAction;

  if (actionLabel && typeof onAction === 'function') {
    actionBtn.textContent = actionLabel;
    actionBtn.classList.remove('hidden');
  } else {
    actionBtn.classList.add('hidden');
  }

  toast.classList.remove('hidden');
  requestAnimationFrame(() => toast.classList.add('is-open'));

  toastTimer = setTimeout(() => hideToast(), duration);
}

export function hideToast() {
  const toast = document.getElementById('toast');
  toast.classList.remove('is-open');
  clearTimeout(toastTimer);
  currentToastAction = null;
  setTimeout(() => toast.classList.add('hidden'), 220);
}

export function bindToastAction() {
  document.getElementById('toastAction')?.addEventListener('click', () => {
    const fn = currentToastAction;
    hideToast();
    if (typeof fn === 'function') fn();
  });
}
