import { renderDonutChart, renderTrendChart } from './chart.js';
import { renderIcon } from './icons.js';
import {
  getCategoriesMap,
  getCategoryBreakdown,
  getDueRecurringItems,
  getExpenseCountForCategory,
  getFilteredLedgerEntries,
  getGroupedByDate,
  getInRangeExpenses,
  getInRangeIncomes,
  getMonthlySummary,
  getPaymentModeBreakdown,
  getSpendingInsights,
  getState,
  getTrendData
} from './state.js';
import {
  COLOR_PALETTE,
  ICON_KEYS,
  INCOME_SOURCES,
  PAYMENT_MODES,
  escapeHtml,
  formatCompactINR,
  formatDateHeading,
  formatINR,
  formatMonthLabel,
  formatShortDate,
  getIncomeSourceMeta,
  getMonthKey,
  getPaymentModeMeta,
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
  document.getElementById('btnInstallApp').innerHTML = renderIcon('install', { size: 17 });
  document.getElementById('btnOpenRecurring').innerHTML = renderIcon('repeat', { size: 17 });
  document.getElementById('btnOpenExport').innerHTML =
    `${renderIcon('download', { size: 16 })}<span>Export</span>`;
  document.getElementById('btnDismissInstallTip').innerHTML = renderIcon('x', { size: 16 });
  document.getElementById('btnPrevMonth').innerHTML = renderIcon('chevron-left', { size: 19 });
  document.getElementById('btnNextMonth').innerHTML = renderIcon('chevron-right', { size: 19 });
  document.getElementById('searchIcon').innerHTML = renderIcon('search', { size: 16 });
  document.getElementById('btnClearSearch').innerHTML = renderIcon('x', { size: 14 });
  document.getElementById('smartEntryIcon').innerHTML = renderIcon('wand', { size: 17 });
  document.getElementById('recurringTitleIcon').innerHTML = renderIcon('repeat', { size: 15 });
  document.getElementById('importDropIcon').innerHTML = renderIcon('upload', { size: 22 });
  document.getElementById('btnFabAdd').innerHTML =
    `${renderIcon('plus', { size: 22, strokeWidth: 2.6 })}<span>Add</span>`;
  document.getElementById('btnDownloadCsv').innerHTML =
    `${renderIcon('download', { size: 17 })}<span>Download CSV</span>`;
  document.getElementById('btnShareCsv').innerHTML =
    `${renderIcon('share', { size: 17 })}<span>Share CSV</span>`;
  document.getElementById('btnPrintPdf').innerHTML =
    `${renderIcon('printer', { size: 17 })}<span>Save / Print PDF Report</span>`;
  document.getElementById('btnOpenImport').innerHTML =
    `${renderIcon('upload', { size: 17 })}<span>Import CSV Expenses</span>`;
  document.getElementById('btnDownloadJson').innerHTML =
    `${renderIcon('download', { size: 17 })}<span>Download JSON Backup</span>`;
  document.getElementById('lblRestoreJson').innerHTML =
    `${renderIcon('upload', { size: 17 })}<span>Restore JSON Backup</span>`;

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
    btn.innerHTML = renderIcon(isDark ? 'sun' : 'moon', { size: 17 });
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

export function renderSyncPill(status, signedIn) {
  const el = document.getElementById('syncPill');
  if (!el) return;
  el.classList.remove('hidden', 'is-idle', 'is-local', 'is-synced', 'is-syncing', 'is-offline', 'is-pending');
  if (!signedIn) {
    if (status === 'offline') {
      el.classList.add('is-offline');
      el.title = 'Offline — changes stay safely on this device';
      el.innerHTML = `${renderIcon('cloud-off', { size: 12 })}<span>Offline</span>`;
    } else {
      el.classList.add('is-local');
      el.title = 'Local-first — saved privately on this device. Sign in anytime for cloud sync.';
      el.innerHTML = `${renderIcon('smartphone', { size: 12 })}<span>On device</span>`;
    }
    return;
  }
  if (status === 'offline') {
    el.classList.add('is-offline');
    el.title = 'Offline — queued changes will sync when reconnected';
    el.innerHTML = `${renderIcon('cloud-off', { size: 12 })}<span>Offline</span>`;
  } else if (status === 'pending' || status === 'syncing') {
    el.classList.add('is-syncing');
    el.title = 'Syncing changes to your Google account';
    el.innerHTML = `${renderIcon('cloud', { size: 12 })}<span>Syncing</span>`;
  } else {
    el.classList.add('is-synced');
    el.title = 'Synced to your Google account';
    el.innerHTML = `${renderIcon('cloud', { size: 12 })}<span>Synced</span>`;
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

export function renderSmartPreview(parsed) {
  const preview = document.getElementById('smartPreview');
  const btn = document.getElementById('btnSmartSave');
  if (!parsed) {
    preview.classList.add('hidden');
    btn.classList.add('hidden');
    return;
  }
  const catsMap = getCategoriesMap();
  const modeMeta = getPaymentModeMeta(parsed.paymentMode);
  const label = parsed.type === 'income'
    ? `Income · ${getIncomeSourceMeta(parsed.source).label}`
    : (catsMap.get(parsed.categoryId)?.name || 'Other');
  preview.innerHTML = `
    <span class="smart-tag${parsed.type === 'income' ? ' is-income' : ''}">${parsed.type === 'income' ? '+' : ''}${escapeHtml(formatINR(parsed.amount))}</span>
    <span class="smart-tag">${escapeHtml(label)}</span>
    <span class="smart-tag">${escapeHtml(modeMeta.shortLabel)}</span>
    <span class="smart-note-preview">${escapeHtml(parsed.note)}</span>
  `;
  preview.classList.remove('hidden');
  btn.classList.remove('hidden');
}

export function renderAll({
  onSelectCategory,
  onSelectPaymentMode,
  onEditEntry,
  onQuickAdd,
  onSelectFavorite,
  onOpenFavorites,
  onPayRecurring,
  onOpenRecurring,
  onSelectTrendMonth
} = {}) {
  const state = getState();
  const todayMonth = getMonthKey(getTodayISO());
  const summary = getMonthlySummary(state.currentMonth);
  const isPaymentTab = state.chartTab === 'payment';
  const breakdown = isPaymentTab
    ? getPaymentModeBreakdown(state.currentMonth)
    : getCategoryBreakdown(state.currentMonth);
  const trendData = getTrendData(state.trendRange === '12m' ? 12 : 6);
  const insights = getSpendingInsights(state.currentMonth);
  const dueRecurring = getDueRecurringItems(state.currentMonth);
  const filtered = getFilteredLedgerEntries();

  renderAuthButton(state.user);
  renderSyncPill(state.syncStatus, Boolean(state.user));

  // Period / Month controls
  document.getElementById('monthLabel').textContent = state.dateRangeMode === 'month'
    ? formatMonthLabel(state.currentMonth)
    : summary.rangeLabel;
  document.getElementById('btnJumpToday').classList.toggle(
    'hidden',
    state.dateRangeMode === 'month' && state.currentMonth === todayMonth
  );
  document.querySelectorAll('[data-range-mode]').forEach((btn) => {
    btn.classList.toggle('is-active', btn.getAttribute('data-range-mode') === state.dateRangeMode);
  });
  document.getElementById('customRangeRow').classList.toggle('hidden', state.dateRangeMode !== 'custom');

  // Hero Summary Card
  document.getElementById('summaryEyebrow').textContent = state.dateRangeMode === 'month'
    ? 'Monthly expenses'
    : `${summary.rangeLabel} expenses`;
  document.getElementById('monthlyTotal').textContent = formatINR(summary.total);
  const totalEntries = summary.count + summary.incomeCount;
  document.getElementById('monthlyCount').textContent =
    `${totalEntries} ${totalEntries === 1 ? 'entry' : 'entries'}`;

  document.getElementById('summaryIncome').textContent = formatINR(summary.incomeTotal);
  const netEl = document.getElementById('summaryNetSavings');
  netEl.textContent = `${summary.netSavings >= 0 ? '' : '-'}${formatINR(Math.abs(summary.netSavings))}`;
  netEl.classList.toggle('is-positive', summary.netSavings > 0);
  netEl.classList.toggle('is-negative', summary.netSavings < 0);
  document.getElementById('summarySavingsRate').textContent = summary.savingsRate !== null
    ? `${summary.savingsRate}%`
    : '—';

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
      budgetSub.textContent = `${formatINR(Math.abs(summary.budgetRemaining))} over your ${formatINR(summary.budget)} limit`;
    } else if (summary.budgetStatus === 'warning') {
      budgetValue.classList.add('is-warning');
      budgetFill.classList.add('is-warning');
      budgetSub.textContent = `${formatINR(summary.budgetRemaining)} left of ${formatINR(summary.budget)} budget`;
    } else {
      budgetSub.textContent = `${formatINR(summary.budgetRemaining)} left of ${formatINR(summary.budget)} budget`;
    }
  } else {
    budgetTrack.classList.add('hidden');
    budgetValue.textContent = 'Set limit';
    budgetSub.textContent = 'Tap to track spending against a monthly target';
  }

  // Insights Card
  document.getElementById('insightPeriodTag').textContent = insights.isCurrentMonth
    ? `Day ${insights.daysElapsed}/${insights.daysInPeriod}`
    : `${insights.daysInPeriod}d`;
  document.getElementById('insightDailyAvg').textContent = formatCompactINR(insights.dailyAvg);
  document.getElementById('insightProjLabel').textContent = insights.isCurrentMonth ? 'Projected' : 'Period total';
  document.getElementById('insightProjected').textContent = formatCompactINR(insights.projectedTotal);
  document.getElementById('insightTopDay').textContent = insights.highestDay
    ? formatCompactINR(insights.highestDay.total)
    : '—';

  const topListEl = document.getElementById('topExpensesList');
  const catsMap = getCategoriesMap();
  if (insights.topExpenses.length === 0) {
    topListEl.innerHTML = `<p class="insight-empty">Your top 3 expenses will show here.</p>`;
  } else {
    topListEl.innerHTML = insights.topExpenses.map((exp, idx) => {
      const cat = catsMap.get(exp.categoryId) || { name: 'Other', color: '#64748B', icon: 'tag' };
      return `
        <button type="button" class="top-exp-row" data-open-entry="expense:${escapeHtml(exp.id)}">
          <span class="top-exp-rank">${idx + 1}</span>
          <span class="top-exp-label">${escapeHtml(exp.note || cat.name)}</span>
          <span class="top-exp-cat">${escapeHtml(cat.name)}</span>
          <span class="top-exp-amt tabular-nums">${escapeHtml(formatINR(exp.amount))}</span>
        </button>
      `;
    }).join('');
    topListEl.querySelectorAll('[data-open-entry]').forEach((el) => {
      el.addEventListener('click', () => {
        const [kind, id] = el.getAttribute('data-open-entry').split(':');
        onEditEntry?.(kind, id);
      });
    });
  }

  // Breakdown Card (Category | Payment)
  document.querySelectorAll('[data-chart-tab]').forEach((btn) => {
    btn.classList.toggle('is-active', btn.getAttribute('data-chart-tab') === state.chartTab);
  });
  document.getElementById('btnManageCategories').classList.toggle('hidden', isPaymentTab);

  const activeChartId = isPaymentTab ? state.selectedPaymentMode : state.selectedCategoryId;
  const chartClickHandler = isPaymentTab ? onSelectPaymentMode : onSelectCategory;
  renderDonutChart(document.getElementById('donutChartContainer'), breakdown, {
    activeCategoryId: activeChartId,
    onSelectCategory: chartClickHandler
  });

  const breakdownEl = document.getElementById('categoryBreakdown');
  if (breakdown.items.length === 0) {
    breakdownEl.innerHTML = `<p class="breakdown-empty">Add an expense to see your ${isPaymentTab ? 'payment mode' : 'category'} breakdown.</p>`;
  } else {
    breakdownEl.innerHTML = breakdown.items.map((item) => {
      const isActive = activeChartId === item.categoryId;
      const pctDisplay = item.percentage < 1 && item.percentage > 0 ? '<1%' : `${Math.round(item.percentage)}%`;
      return `
        <button type="button" class="breakdown-row${isActive ? ' is-active' : ''}" data-filter-item="${escapeHtml(item.categoryId)}" aria-pressed="${isActive}">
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
    breakdownEl.querySelectorAll('[data-filter-item]').forEach((btn) => {
      btn.addEventListener('click', () => chartClickHandler?.(btn.getAttribute('data-filter-item')));
    });
  }

  // Trend Chart Card
  document.querySelectorAll('[data-trend-range]').forEach((btn) => {
    btn.classList.toggle('is-active', btn.getAttribute('data-trend-range') === state.trendRange);
  });
  renderTrendChart(document.getElementById('trendChartContainer'), trendData, {
    activeMonthKey: state.activeTrendMonth || state.currentMonth,
    onSelectMonth: onSelectTrendMonth
  });

  // Quick-Add Favorites strip
  renderFavoritesStrip(state.favorites, catsMap, onSelectFavorite, onOpenFavorites);

  // Recurring Due Reminders
  renderRecurringCard(dueRecurring, catsMap, onPayRecurring, onOpenRecurring);

  // Ledger toolbar
  document.querySelectorAll('[data-entry-type]').forEach((btn) => {
    btn.classList.toggle('is-active', btn.getAttribute('data-entry-type') === state.entryTypeFilter);
  });
  document.getElementById('btnClearSearch').classList.toggle('hidden', !state.searchQuery.trim());
  renderCategoryChips(state, getCategoryBreakdown(state.currentMonth), onSelectCategory);
  renderPaymentChips(state, onSelectPaymentMode);

  const filteredExpSum = roundMoney(filtered.filter((i) => i.type === 'expense').reduce((s, e) => s + e.amount, 0));
  const filteredIncSum = roundMoney(filtered.filter((i) => i.type === 'income').reduce((s, e) => s + e.amount, 0));
  const parts = [`${filtered.length} shown`];
  if (filteredExpSum > 0) parts.push(`-${formatINR(filteredExpSum)}`);
  if (filteredIncSum > 0) parts.push(`+${formatINR(filteredIncSum)}`);
  document.getElementById('filteredSummary').textContent = filtered.length > 0 ? parts.join(' · ') : '';

  renderLedgerList(filtered, state, onEditEntry, onQuickAdd);
}

function renderFavoritesStrip(favorites, catsMap, onSelectFavorite, onOpenFavorites) {
  const el = document.getElementById('favoritesStrip');
  const chips = favorites.map((fav) => {
    const cat = catsMap.get(fav.categoryId) || { color: '#0D9488', icon: 'star' };
    return `
      <button type="button" class="fav-chip" data-fav-id="${escapeHtml(fav.id)}">
        <span class="fav-dot" style="background:${escapeHtml(cat.color)}"></span>
        <span class="fav-label">${escapeHtml(fav.label)}</span>
        <span class="fav-amt tabular-nums">${escapeHtml(formatINR(fav.amount))}</span>
      </button>
    `;
  });
  chips.push(`
    <button type="button" class="fav-chip fav-chip-add" id="btnAddFavChip">
      ${renderIcon('plus', { size: 14 })}<span>${favorites.length ? 'Add' : 'Save 1-tap shortcut'}</span>
    </button>
  `);
  el.innerHTML = chips.join('');
  el.querySelectorAll('[data-fav-id]').forEach((btn) => {
    btn.addEventListener('click', () => onSelectFavorite?.(btn.getAttribute('data-fav-id')));
  });
  document.getElementById('btnAddFavChip')?.addEventListener('click', () => onOpenFavorites?.());
}

function renderRecurringCard(dueItems, catsMap, onPayRecurring, onOpenRecurring) {
  const listEl = document.getElementById('recurringDueList');
  if (dueItems.length === 0) {
    listEl.innerHTML = `
      <div class="recurring-empty-row">
        <span>No pending monthly bills for this month.</span>
        <button type="button" class="text-btn text-btn-sm" id="btnInlineAddRecurring">+ Add bill</button>
      </div>
    `;
    document.getElementById('btnInlineAddRecurring')?.addEventListener('click', () => onOpenRecurring?.());
    return;
  }

  listEl.innerHTML = dueItems.slice(0, 4).map((item) => {
    const cat = catsMap.get(item.categoryId) || { color: '#64748B', icon: 'repeat' };
    const statusText = item.status === 'overdue'
      ? `Overdue · ${formatShortDate(item.dueDate)}`
      : item.status === 'today'
        ? 'Due today'
        : `Due ${formatShortDate(item.dueDate)}`;
    return `
      <div class="recurring-due-row">
        <span class="cat-icon-badge" style="background:${hexToRgba(cat.color, 0.16)};color:${escapeHtml(cat.color)}">
          ${renderIcon(cat.icon, { size: 17 })}
        </span>
        <div class="recurring-due-info">
          <span class="recurring-due-title">${escapeHtml(item.title)}</span>
          <span class="recurring-due-meta is-${item.status}">${escapeHtml(statusText)} · ${escapeHtml(formatINR(item.amount))}</span>
        </div>
        <button type="button" class="pay-now-btn" data-pay-rec="${escapeHtml(item.id)}">Pay</button>
      </div>
    `;
  }).join('');

  listEl.querySelectorAll('[data-pay-rec]').forEach((btn) => {
    btn.addEventListener('click', () => onPayRecurring?.(btn.getAttribute('data-pay-rec')));
  });
}

function renderCategoryChips(state, breakdown, onSelectCategory) {
  const chipsEl = document.getElementById('categoryChips');
  const activeId = state.selectedCategoryId;
  const usedIds = new Set(breakdown.items.map((i) => i.categoryId));
  const ordered = [
    ...state.categories.filter((c) => usedIds.has(c.id)),
    ...state.categories.filter((c) => !usedIds.has(c.id))
  ];
  chipsEl.innerHTML = [
    `<button type="button" role="tab" aria-selected="${!activeId}" class="filter-chip${!activeId ? ' is-active' : ''}" data-chip-cat="">All</button>`,
    ...ordered.map((cat) => {
      const sel = activeId === cat.id;
      return `<button type="button" role="tab" aria-selected="${sel}" class="filter-chip${sel ? ' is-active' : ''}" data-chip-cat="${escapeHtml(cat.id)}"><span class="chip-dot" style="background:${escapeHtml(cat.color)}"></span><span>${escapeHtml(cat.name)}</span></button>`;
    })
  ].join('');
  chipsEl.querySelectorAll('[data-chip-cat]').forEach((chip) => {
    chip.addEventListener('click', () => onSelectCategory?.(chip.getAttribute('data-chip-cat') || null));
  });
}

function renderPaymentChips(state, onSelectPaymentMode) {
  const el = document.getElementById('paymentChips');
  const active = state.selectedPaymentMode;
  el.innerHTML = [
    `<button type="button" class="filter-chip filter-chip-sm${!active ? ' is-active' : ''}" data-chip-mode="">All modes</button>`,
    ...PAYMENT_MODES.map((m) => {
      const sel = active === m.id;
      return `<button type="button" class="filter-chip filter-chip-sm${sel ? ' is-active' : ''}" data-chip-mode="${escapeHtml(m.id)}">${escapeHtml(m.shortLabel)}</button>`;
    })
  ].join('');
  el.querySelectorAll('[data-chip-mode]').forEach((chip) => {
    chip.addEventListener('click', () => onSelectPaymentMode?.(chip.getAttribute('data-chip-mode') || null));
  });
}

function renderLedgerList(filtered, state, onEditEntry, onQuickAdd) {
  const listEl = document.getElementById('expenseList');
  const hasFilters = Boolean(
    state.searchQuery.trim() || state.selectedCategoryId || state.selectedPaymentMode || state.entryTypeFilter !== 'all'
  );
  const totalInRange = getInRangeExpenses().length + getInRangeIncomes().length;

  if (filtered.length === 0) {
    if (totalInRange === 0) {
      listEl.innerHTML = `
        <div class="empty-state">
          <div class="empty-icon">${renderIcon('wallet', { size: 24 })}</div>
          <p class="empty-title">No entries in ${escapeHtml(getMonthlySummary().rangeLabel)}</p>
          <p class="empty-desc">${state.user ? 'Use Quick Add above or tap + Add to log an expense or income.' : 'Saved privately on this device. Sign in anytime to sync across devices.'}</p>
          <button type="button" id="btnEmptyAdd" class="btn btn-primary">${renderIcon('plus', { size: 17 })}<span>Add first entry</span></button>
        </div>
      `;
      document.getElementById('btnEmptyAdd')?.addEventListener('click', () => onQuickAdd?.());
    } else if (hasFilters) {
      listEl.innerHTML = `
        <div class="empty-state">
          <div class="empty-icon">${renderIcon('search', { size: 22 })}</div>
          <p class="empty-title">No matching entries</p>
          <p class="empty-desc">Try clearing your search or filters.</p>
          <button type="button" id="btnResetFilters" class="btn btn-secondary">Clear filters</button>
        </div>
      `;
      document.getElementById('btnResetFilters')?.addEventListener('click', () => onQuickAdd?.({ resetFilters: true }));
    }
    return;
  }

  const catsMap = getCategoriesMap();
  const todayISO = getTodayISO();
  const groups = getGroupedByDate(filtered);

  listEl.innerHTML = groups.map((group) => {
    const daySummary = [];
    if (group.incomeTotal > 0) daySummary.push(`<span class="day-inc">+${escapeHtml(formatINR(group.incomeTotal))}</span>`);
    if (group.expenseTotal > 0) daySummary.push(`<span>${escapeHtml(formatINR(group.expenseTotal))}</span>`);

    const rowsHtml = group.items.map((item) => {
      const modeMeta = getPaymentModeMeta(item.paymentMode);
      const pendingDot = item.hasPendingWrites ? '<span class="pending-dot" title="Pending sync"></span>' : '';
      if (item.type === 'income') {
        const src = getIncomeSourceMeta(item.source);
        return `
          <button type="button" class="expense-row is-income" data-entry-kind="income" data-entry-id="${escapeHtml(item.id)}">
            <span class="cat-icon-badge" style="background:${hexToRgba(src.color, 0.16)};color:${escapeHtml(src.color)}">
              ${renderIcon(src.icon, { size: 18 })}
            </span>
            <div class="expense-main">
              <span class="expense-category">${escapeHtml(src.label)} ${pendingDot}</span>
              <span class="expense-subline">
                <span class="mode-tag">${escapeHtml(modeMeta.shortLabel)}</span>
                ${item.note ? `<span class="expense-note">${escapeHtml(item.note)}</span>` : ''}
              </span>
            </div>
            <span class="expense-amount is-income tabular-nums">+${escapeHtml(formatINR(item.amount))}</span>
          </button>
        `;
      }
      const cat = catsMap.get(item.categoryId) || { name: 'Other', color: '#64748B', icon: 'tag' };
      return `
        <button type="button" class="expense-row" data-entry-kind="expense" data-entry-id="${escapeHtml(item.id)}">
          <span class="cat-icon-badge" style="background:${hexToRgba(cat.color, 0.16)};color:${escapeHtml(cat.color)}">
            ${renderIcon(cat.icon, { size: 18 })}
          </span>
          <div class="expense-main">
            <span class="expense-category">${escapeHtml(cat.name)} ${pendingDot}</span>
            <span class="expense-subline">
              <span class="mode-tag">${escapeHtml(modeMeta.shortLabel)}</span>
              ${item.note ? `<span class="expense-note">${escapeHtml(item.note)}</span>` : ''}
            </span>
          </div>
          <span class="expense-amount tabular-nums">${escapeHtml(formatINR(item.amount))}</span>
        </button>
      `;
    }).join('');

    return `
      <div class="date-group">
        <div class="date-group-head">
          <span>${escapeHtml(formatDateHeading(group.date, todayISO))}</span>
          <span class="day-totals tabular-nums">${daySummary.join(' · ')}</span>
        </div>
        <div class="date-group-card">${rowsHtml}</div>
      </div>
    `;
  }).join('');

  listEl.querySelectorAll('[data-entry-id]').forEach((row) => {
    row.addEventListener('click', () => {
      onEditEntry?.(row.getAttribute('data-entry-kind'), row.getAttribute('data-entry-id'));
    });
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

/* Form Pickers */
export function renderExpenseCategoryPicker(selectedId) {
  const { categories } = getState();
  const grid = document.getElementById('expenseCategoryGrid');
  grid.innerHTML = categories.map((cat) => {
    const sel = cat.id === selectedId;
    return `
      <button type="button" class="cat-pick-btn${sel ? ' is-selected' : ''}" data-pick-cat="${escapeHtml(cat.id)}" role="radio" aria-checked="${sel}">
        <span class="cat-pick-icon" style="background:${hexToRgba(cat.color, 0.16)};color:${escapeHtml(cat.color)}">${renderIcon(cat.icon, { size: 17 })}</span>
        <span class="cat-pick-name">${escapeHtml(cat.name)}</span>
      </button>
    `;
  }).join('');
  grid.querySelectorAll('[data-pick-cat]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const catId = btn.getAttribute('data-pick-cat');
      grid.dataset.selectedId = catId;
      grid.querySelectorAll('[data-pick-cat]').forEach((el) => {
        const m = el.getAttribute('data-pick-cat') === catId;
        el.classList.toggle('is-selected', m);
        el.setAttribute('aria-checked', m ? 'true' : 'false');
      });
    });
  });
  grid.dataset.selectedId = selectedId;
}

export function renderIncomeSourcePicker(selectedId) {
  const grid = document.getElementById('incomeSourceGrid');
  grid.innerHTML = INCOME_SOURCES.map((src) => {
    const sel = src.id === selectedId;
    return `
      <button type="button" class="cat-pick-btn${sel ? ' is-selected' : ''}" data-pick-src="${escapeHtml(src.id)}" role="radio" aria-checked="${sel}">
        <span class="cat-pick-icon" style="background:${hexToRgba(src.color, 0.16)};color:${escapeHtml(src.color)}">${renderIcon(src.icon, { size: 17 })}</span>
        <span class="cat-pick-name">${escapeHtml(src.label)}</span>
      </button>
    `;
  }).join('');
  grid.querySelectorAll('[data-pick-src]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const srcId = btn.getAttribute('data-pick-src');
      grid.dataset.selectedId = srcId;
      grid.querySelectorAll('[data-pick-src]').forEach((el) => {
        const m = el.getAttribute('data-pick-src') === srcId;
        el.classList.toggle('is-selected', m);
        el.setAttribute('aria-checked', m ? 'true' : 'false');
      });
    });
  });
  grid.dataset.selectedId = selectedId;
}

export function renderPaymentModePicker(selectedMode = 'upi') {
  const grid = document.getElementById('paymentModeGrid');
  grid.innerHTML = PAYMENT_MODES.map((m) => {
    const sel = m.id === selectedMode;
    return `
      <button type="button" class="mode-pill-btn${sel ? ' is-selected' : ''}" data-pick-mode="${escapeHtml(m.id)}" role="radio" aria-checked="${sel}">
        ${escapeHtml(m.shortLabel)}
      </button>
    `;
  }).join('');
  grid.querySelectorAll('[data-pick-mode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const mode = btn.getAttribute('data-pick-mode');
      grid.dataset.selected = mode;
      grid.querySelectorAll('[data-pick-mode]').forEach((el) => {
        const m = el.getAttribute('data-pick-mode') === mode;
        el.classList.toggle('is-selected', m);
        el.setAttribute('aria-checked', m ? 'true' : 'false');
      });
    });
  });
  grid.dataset.selected = selectedMode;
}

export function populateSelectOptions(catSelectId, modeSelectId) {
  const { categories } = getState();
  const catSel = document.getElementById(catSelectId);
  if (catSel) {
    catSel.innerHTML = categories.map((c) => `<option value="${escapeHtml(c.id)}">${escapeHtml(c.name)}</option>`).join('');
  }
  const modeSel = document.getElementById(modeSelectId);
  if (modeSel) {
    modeSel.innerHTML = PAYMENT_MODES.map((m) => `<option value="${escapeHtml(m.id)}">${escapeHtml(m.label)}</option>`).join('');
  }
}

export function renderRecurringManageList({ onEdit, onDelete, onPayNow } = {}) {
  const { recurring, currentMonth } = getState();
  const catsMap = getCategoriesMap();
  const listEl = document.getElementById('recurringManageList');
  if (recurring.length === 0) {
    listEl.innerHTML = `<p class="breakdown-empty">No recurring bills saved yet.</p>`;
    return;
  }
  listEl.innerHTML = recurring.map((rec) => {
    const cat = catsMap.get(rec.categoryId) || { name: 'Other', color: '#64748B', icon: 'repeat' };
    const paid = rec.lastPaidMonth === currentMonth;
    return `
      <div class="manage-cat-row">
        <span class="cat-icon-badge" style="background:${hexToRgba(cat.color, 0.15)};color:${escapeHtml(cat.color)}">${renderIcon(cat.icon, { size: 17 })}</span>
        <div class="manage-cat-info">
          <span class="manage-cat-name">${escapeHtml(rec.title)} · ${escapeHtml(formatINR(rec.amount))}</span>
          <span class="manage-cat-meta">Day ${rec.dayOfMonth} · ${escapeHtml(getPaymentModeMeta(rec.paymentMode).shortLabel)} · ${paid ? 'Paid this month' : 'Pending'}</span>
        </div>
        <div class="manage-cat-actions">
          ${!paid ? `<button type="button" class="pay-now-btn pay-now-sm" data-rec-pay="${escapeHtml(rec.id)}">Pay</button>` : ''}
          <button type="button" class="icon-action-sm" data-rec-edit="${escapeHtml(rec.id)}" aria-label="Edit">${renderIcon('edit', { size: 14 })}</button>
          <button type="button" class="icon-action-sm is-danger" data-rec-del="${escapeHtml(rec.id)}" aria-label="Delete">${renderIcon('trash', { size: 14 })}</button>
        </div>
      </div>
    `;
  }).join('');
  listEl.querySelectorAll('[data-rec-pay]').forEach((b) => b.addEventListener('click', () => onPayNow?.(b.getAttribute('data-rec-pay'))));
  listEl.querySelectorAll('[data-rec-edit]').forEach((b) => b.addEventListener('click', () => onEdit?.(b.getAttribute('data-rec-edit'))));
  listEl.querySelectorAll('[data-rec-del]').forEach((b) => b.addEventListener('click', () => onDelete?.(b.getAttribute('data-rec-del'))));
}

export function renderFavoritesManageList({ onDelete } = {}) {
  const { favorites } = getState();
  const catsMap = getCategoriesMap();
  const listEl = document.getElementById('favoritesManageList');
  if (favorites.length === 0) {
    listEl.innerHTML = `<p class="breakdown-empty">No quick-add favorites saved yet.</p>`;
    return;
  }
  listEl.innerHTML = favorites.map((fav) => {
    const cat = catsMap.get(fav.categoryId) || { name: 'Other', color: '#64748B', icon: 'star' };
    return `
      <div class="manage-cat-row">
        <span class="cat-icon-badge" style="background:${hexToRgba(cat.color, 0.15)};color:${escapeHtml(cat.color)}">${renderIcon(cat.icon, { size: 17 })}</span>
        <div class="manage-cat-info">
          <span class="manage-cat-name">${escapeHtml(fav.label)} · ${escapeHtml(formatINR(fav.amount))}</span>
          <span class="manage-cat-meta">${escapeHtml(cat.name)} · ${escapeHtml(getPaymentModeMeta(fav.paymentMode).shortLabel)}</span>
        </div>
        <button type="button" class="icon-action-sm is-danger" data-fav-del="${escapeHtml(fav.id)}" aria-label="Delete">${renderIcon('trash', { size: 14 })}</button>
      </div>
    `;
  }).join('');
  listEl.querySelectorAll('[data-fav-del]').forEach((b) => b.addEventListener('click', () => onDelete?.(b.getAttribute('data-fav-del'))));
}

/* Export Sheet */
export function populateExportSheet(canShareFiles) {
  const state = getState();
  const rangeExps = getInRangeExpenses();
  const rangeIncs = getInRangeIncomes();
  const rangeExpTotal = roundMoney(rangeExps.reduce((s, e) => s + Number(e.amount || 0), 0));
  const allExpTotal = roundMoney(state.expenses.reduce((s, e) => s + Number(e.amount || 0), 0));
  const rangeCount = rangeExps.length + rangeIncs.length;
  const allCount = state.expenses.length + state.incomes.length;

  document.getElementById('exportMonthOptionTitle').textContent = getMonthlySummary().rangeLabel;
  document.getElementById('exportMonthTotal').textContent = formatINR(rangeExpTotal);
  document.getElementById('exportMonthMeta').textContent =
    `${rangeExps.length} expenses · ${rangeIncs.length} income`;

  document.getElementById('exportAllTotal').textContent = formatINR(allExpTotal);
  document.getElementById('exportAllMeta').textContent =
    `${state.expenses.length} expenses · ${state.incomes.length} income (all time)`;

  const monthRadio = document.querySelector('input[name="exportScope"][value="month"]');
  const allRadio = document.querySelector('input[name="exportScope"][value="all"]');
  if (rangeCount === 0 && allCount > 0) allRadio.checked = true;
  else monthRadio.checked = true;

  document.getElementById('btnShareCsv').classList.toggle('hidden', !canShareFiles);
  updateExportButtonsState();
}

export function updateExportButtonsState() {
  const state = getState();
  const scope = document.querySelector('input[name="exportScope"]:checked')?.value || 'month';
  const count = scope === 'all'
    ? state.expenses.length + state.incomes.length
    : getInRangeExpenses().length + getInRangeIncomes().length;
  document.getElementById('btnDownloadCsv').disabled = count === 0;
  document.getElementById('btnShareCsv').disabled = count === 0;
}

/* Print-friendly PDF Report builder */
export function buildPrintReportHtml() {
  const state = getState();
  const summary = getMonthlySummary();
  const catBreak = getCategoryBreakdown();
  const modeBreak = getPaymentModeBreakdown();
  const expenses = getInRangeExpenses().sort((a, b) => a.date.localeCompare(b.date));
  const incomes = getInRangeIncomes().sort((a, b) => a.date.localeCompare(b.date));
  const catsMap = getCategoriesMap();

  const catRows = catBreak.items.map((i) =>
    `<tr><td>${escapeHtml(i.name)}</td><td class="num">${i.count}</td><td class="num">${Math.round(i.percentage)}%</td><td class="num">${escapeHtml(formatINR(i.amount))}</td></tr>`
  ).join('');
  const modeRows = modeBreak.items.map((i) =>
    `<tr><td>${escapeHtml(i.name)}</td><td class="num">${i.count}</td><td class="num">${Math.round(i.percentage)}%</td><td class="num">${escapeHtml(formatINR(i.amount))}</td></tr>`
  ).join('');
  const ledgerRows = [
    ...expenses.map((e) => ({ date: e.date, type: 'Expense', cat: catsMap.get(e.categoryId)?.name || 'Other', mode: getPaymentModeMeta(e.paymentMode).shortLabel, amt: e.amount, note: e.note || '' })),
    ...incomes.map((i) => ({ date: i.date, type: 'Income', cat: getIncomeSourceMeta(i.source).label, mode: getPaymentModeMeta(i.paymentMode).shortLabel, amt: i.amount, note: i.note || '' }))
  ].sort((a, b) => a.date.localeCompare(b.date)).map((r) =>
    `<tr><td>${escapeHtml(r.date)}</td><td>${escapeHtml(r.type)}</td><td>${escapeHtml(r.cat)}</td><td>${escapeHtml(r.mode)}</td><td>${escapeHtml(r.note)}</td><td class="num">${r.type === 'Income' ? '+' : ''}${escapeHtml(formatINR(r.amt))}</td></tr>`
  ).join('');

  return `
    <div class="pr-header">
      <div><h1>RupeeLog Report</h1><p>${escapeHtml(summary.rangeLabel)} · Generated ${escapeHtml(formatShortDate(getTodayISO()))}</p></div>
    </div>
    <div class="pr-stats">
      <div><span>Total Expenses</span><strong>${escapeHtml(formatINR(summary.total))}</strong></div>
      <div><span>Total Income</span><strong>${escapeHtml(formatINR(summary.incomeTotal))}</strong></div>
      <div><span>Net Savings</span><strong>${escapeHtml(formatINR(summary.netSavings))}</strong></div>
    </div>
    ${catRows ? `<h2>By Category</h2><table class="pr-table"><thead><tr><th>Category</th><th class="num">Count</th><th class="num">Share</th><th class="num">Amount</th></tr></thead><tbody>${catRows}</tbody></table>` : ''}
    ${modeRows ? `<h2>By Payment Mode</h2><table class="pr-table"><thead><tr><th>Mode</th><th class="num">Count</th><th class="num">Share</th><th class="num">Amount</th></tr></thead><tbody>${modeRows}</tbody></table>` : ''}
    <h2>Transactions (${expenses.length + incomes.length})</h2>
    <table class="pr-table"><thead><tr><th>Date</th><th>Type</th><th>Category / Source</th><th>Mode</th><th>Note</th><th class="num">Amount</th></tr></thead><tbody>${ledgerRows || '<tr><td colspan="6">No entries for this period.</td></tr>'}</tbody></table>
  `;
}

/* Category Manager Pickers & List */
export function renderCategoryPickers(selectedColor, selectedIcon) {
  const colorEl = document.getElementById('colorPicker');
  colorEl.innerHTML = COLOR_PALETTE.map((hex) => {
    const active = hex.toLowerCase() === String(selectedColor).toLowerCase();
    return `<button type="button" class="color-swatch${active ? ' is-selected' : ''}" style="background:${hex}" data-color="${hex}" role="radio" aria-checked="${active}" aria-label="Color ${hex}"></button>`;
  }).join('');
  colorEl.dataset.selected = selectedColor;
  colorEl.querySelectorAll('[data-color]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const hex = btn.getAttribute('data-color');
      colorEl.dataset.selected = hex;
      colorEl.querySelectorAll('[data-color]').forEach((el) => {
        const m = el.getAttribute('data-color') === hex;
        el.classList.toggle('is-selected', m);
        el.setAttribute('aria-checked', m ? 'true' : 'false');
      });
    });
  });

  const iconEl = document.getElementById('iconPicker');
  iconEl.innerHTML = ICON_KEYS.map((key) => {
    const active = key === selectedIcon;
    return `<button type="button" class="icon-option${active ? ' is-selected' : ''}" data-icon="${key}" role="radio" aria-checked="${active}" aria-label="Icon ${key}">${renderIcon(key, { size: 16 })}</button>`;
  }).join('');
  iconEl.dataset.selected = selectedIcon;
  iconEl.querySelectorAll('[data-icon]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const key = btn.getAttribute('data-icon');
      iconEl.dataset.selected = key;
      iconEl.querySelectorAll('[data-icon]').forEach((el) => {
        const m = el.getAttribute('data-icon') === key;
        el.classList.toggle('is-selected', m);
        el.setAttribute('aria-checked', m ? 'true' : 'false');
      });
    });
  });
}

export function renderManageCategoriesList({ onEditCategory, onDeleteCategory } = {}) {
  const { categories } = getState();
  const listEl = document.getElementById('categoriesList');
  listEl.innerHTML = categories.map((cat) => {
    const usageCount = getExpenseCountForCategory(cat.id);
    const meta = `${cat.isDefault ? 'Default' : 'Custom'} · ${usageCount} ${usageCount === 1 ? 'expense' : 'expenses'}`;
    const deleteBtn = !cat.isDefault
      ? `<button type="button" class="icon-action-sm is-danger" data-del-cat="${escapeHtml(cat.id)}" aria-label="Delete ${escapeHtml(cat.name)}">${renderIcon('trash', { size: 15 })}</button>`
      : '';
    return `
      <div class="manage-cat-row">
        <span class="cat-icon-badge" style="background:${hexToRgba(cat.color, 0.15)};color:${escapeHtml(cat.color)}">${renderIcon(cat.icon, { size: 17 })}</span>
        <div class="manage-cat-info">
          <span class="manage-cat-name">${escapeHtml(cat.name)}</span>
          <span class="manage-cat-meta">${escapeHtml(meta)}</span>
        </div>
        <div class="manage-cat-actions">
          <button type="button" class="icon-action-sm" data-edit-cat="${escapeHtml(cat.id)}" aria-label="Edit ${escapeHtml(cat.name)}">${renderIcon('edit', { size: 15 })}</button>
          ${deleteBtn}
        </div>
      </div>
    `;
  }).join('');
  listEl.querySelectorAll('[data-edit-cat]').forEach((b) => b.addEventListener('click', () => onEditCategory?.(b.getAttribute('data-edit-cat'))));
  listEl.querySelectorAll('[data-del-cat]').forEach((b) => b.addEventListener('click', () => onDeleteCategory?.(b.getAttribute('data-del-cat'))));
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
