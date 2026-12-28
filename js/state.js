import {
  PAYMENT_MODES,
  getDateRangeBounds,
  getDaysInMonth,
  getDueDateForMonth,
  getIncomeSourceMeta,
  getMonthKey,
  getPaymentModeMeta,
  getTodayISO,
  parseLocalDate,
  roundMoney,
  shiftMonth
} from './utils.js';

const listeners = new Set();

const state = {
  user: null,
  expenses: [],
  incomes: [],
  recurring: [],
  favorites: [],
  categories: [],
  currentMonth: getMonthKey(getTodayISO()),
  dateRangeMode: 'month', // 'month' | 'week' | 'last30' | 'custom'
  customStart: '',
  customEnd: '',
  searchQuery: '',
  entryTypeFilter: 'all', // 'all' | 'expense' | 'income'
  selectedCategoryId: null,
  selectedPaymentMode: null,
  chartTab: 'category', // 'category' | 'payment'
  trendRange: '6m', // '6m' | '12m'
  activeTrendMonth: null,
  budget: null,
  theme: 'light',
  installHintDismissed: false,
  syncStatus: 'idle' // 'idle' | 'synced' | 'syncing' | 'offline' | 'pending'
};

export function getState() {
  return state;
}

export function subscribe(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function notify() {
  for (const listener of listeners) {
    listener(state);
  }
}

export function patchState(partial) {
  Object.assign(state, partial);
  notify();
}

export function getCategoriesMap() {
  const map = new Map();
  for (const cat of state.categories) {
    map.set(cat.id, cat);
  }
  return map;
}

export function getActiveDateBounds() {
  return getDateRangeBounds(
    state.dateRangeMode,
    state.currentMonth,
    state.customStart,
    state.customEnd,
    getTodayISO()
  );
}

export function getMonthExpenses(monthKey = state.currentMonth) {
  return state.expenses.filter((exp) => getMonthKey(exp.date) === monthKey);
}

export function getMonthIncomes(monthKey = state.currentMonth) {
  return state.incomes.filter((inc) => getMonthKey(inc.date) === monthKey);
}

export function getInRangeExpenses() {
  const { start, end } = getActiveDateBounds();
  return state.expenses.filter((exp) => exp.date >= start && exp.date <= end);
}

export function getInRangeIncomes() {
  const { start, end } = getActiveDateBounds();
  return state.incomes.filter((inc) => inc.date >= start && inc.date <= end);
}

export function getMonthlySummary(monthKey = state.currentMonth) {
  const useRange = state.dateRangeMode !== 'month' && monthKey === state.currentMonth;
  const expenses = useRange ? getInRangeExpenses() : getMonthExpenses(monthKey);
  const incomes = useRange ? getInRangeIncomes() : getMonthIncomes(monthKey);

  const total = roundMoney(expenses.reduce((sum, e) => sum + Number(e.amount || 0), 0));
  const incomeTotal = roundMoney(incomes.reduce((sum, i) => sum + Number(i.amount || 0), 0));
  const netSavings = roundMoney(incomeTotal - total);
  const savingsRate = incomeTotal > 0 ? Math.round((netSavings / incomeTotal) * 100) : null;
  const count = expenses.length;
  const incomeCount = incomes.length;

  const prevMonthKey = shiftMonth(monthKey, -1);
  const prevExpenses = getMonthExpenses(prevMonthKey);
  const prevTotal = roundMoney(prevExpenses.reduce((sum, exp) => sum + Number(exp.amount || 0), 0));
  const delta = !useRange && prevExpenses.length > 0 ? roundMoney(total - prevTotal) : null;
  const deltaPct = !useRange && prevExpenses.length > 0 && prevTotal > 0
    ? Math.round(((total - prevTotal) / prevTotal) * 100)
    : null;

  const budget = state.budget && state.budget > 0 ? roundMoney(state.budget) : null;
  const budgetRatio = budget ? total / budget : 0;
  const budgetPct = budget ? Math.round(budgetRatio * 100) : 0;
  const budgetRemaining = budget ? roundMoney(budget - total) : null;
  const budgetStatus = !budget
    ? 'none'
    : budgetRatio > 1
      ? 'over'
      : budgetRatio >= 0.8
        ? 'warning'
        : 'safe';

  return {
    monthKey,
    total,
    incomeTotal,
    netSavings,
    savingsRate,
    count,
    incomeCount,
    prevMonthKey,
    prevTotal,
    delta,
    deltaPct,
    budget,
    budgetRatio,
    budgetPct,
    budgetRemaining,
    budgetStatus,
    rangeLabel: getActiveDateBounds().label
  };
}

export function getCategoryBreakdown(monthKey = state.currentMonth) {
  const expenses = state.dateRangeMode !== 'month' && monthKey === state.currentMonth
    ? getInRangeExpenses()
    : getMonthExpenses(monthKey);
  const catsMap = getCategoriesMap();
  const totals = new Map();
  let grandTotal = 0;

  for (const exp of expenses) {
    const amt = Number(exp.amount || 0);
    if (amt <= 0) continue;
    const catId = catsMap.has(exp.categoryId) ? exp.categoryId : 'other';
    const prev = totals.get(catId) || { amount: 0, count: 0 };
    totals.set(catId, { amount: roundMoney(prev.amount + amt), count: prev.count + 1 });
    grandTotal = roundMoney(grandTotal + amt);
  }

  const items = [];
  for (const [categoryId, entry] of totals.entries()) {
    const cat = catsMap.get(categoryId) || {
      id: 'other',
      name: 'Other',
      color: '#64748B',
      icon: 'tag'
    };
    const percentage = grandTotal > 0 ? (entry.amount / grandTotal) * 100 : 0;
    items.push({
      categoryId: cat.id,
      name: cat.name,
      color: cat.color,
      icon: cat.icon,
      amount: entry.amount,
      count: entry.count,
      percentage
    });
  }

  items.sort((a, b) => b.amount - a.amount);
  return { total: grandTotal, items };
}

export function getPaymentModeBreakdown(monthKey = state.currentMonth) {
  const expenses = state.dateRangeMode !== 'month' && monthKey === state.currentMonth
    ? getInRangeExpenses()
    : getMonthExpenses(monthKey);
  const totals = new Map();
  let grandTotal = 0;

  for (const exp of expenses) {
    const amt = Number(exp.amount || 0);
    if (amt <= 0) continue;
    const meta = getPaymentModeMeta(exp.paymentMode);
    const prev = totals.get(meta.id) || { amount: 0, count: 0 };
    totals.set(meta.id, { amount: roundMoney(prev.amount + amt), count: prev.count + 1 });
    grandTotal = roundMoney(grandTotal + amt);
  }

  const items = PAYMENT_MODES
    .filter((m) => totals.has(m.id))
    .map((m) => {
      const entry = totals.get(m.id);
      return {
        categoryId: m.id,
        modeId: m.id,
        name: m.label,
        color: m.color,
        icon: m.icon,
        amount: entry.amount,
        count: entry.count,
        percentage: grandTotal > 0 ? (entry.amount / grandTotal) * 100 : 0
      };
    })
    .sort((a, b) => b.amount - a.amount);

  return { total: grandTotal, items };
}

export function getTrendData(monthsCount = state.trendRange === '12m' ? 12 : 6) {
  const endMonth = state.currentMonth;
  const result = [];
  let maxVal = 0;

  for (let i = monthsCount - 1; i >= 0; i -= 1) {
    const mKey = shiftMonth(endMonth, -i);
    const expense = roundMoney(
      state.expenses
        .filter((e) => getMonthKey(e.date) === mKey)
        .reduce((s, e) => s + Number(e.amount || 0), 0)
    );
    const income = roundMoney(
      state.incomes
        .filter((inc) => getMonthKey(inc.date) === mKey)
        .reduce((s, inc) => s + Number(inc.amount || 0), 0)
    );
    if (expense > maxVal) maxVal = expense;
    if (income > maxVal) maxVal = income;
    result.push({ monthKey: mKey, expense, income, net: roundMoney(income - expense) });
  }

  return { months: result, maxVal };
}

export function getSpendingInsights(monthKey = state.currentMonth) {
  const expenses = state.dateRangeMode !== 'month'
    ? getInRangeExpenses()
    : getMonthExpenses(monthKey);
  const total = roundMoney(expenses.reduce((s, e) => s + Number(e.amount || 0), 0));
  const todayISO = getTodayISO();
  const todayMonth = getMonthKey(todayISO);

  let daysElapsed = getDaysInMonth(monthKey);
  let daysInPeriod = daysElapsed;

  if (state.dateRangeMode !== 'month') {
    const { start, end } = getActiveDateBounds();
    const s = parseLocalDate(start);
    const e = parseLocalDate(end);
    daysInPeriod = Math.max(1, Math.round((e - s) / 86400000) + 1);
    daysElapsed = daysInPeriod;
  } else if (monthKey === todayMonth) {
    daysElapsed = Math.max(1, parseLocalDate(todayISO).getDate());
  }

  const dailyAvg = expenses.length > 0 ? roundMoney(total / daysElapsed) : 0;
  const projectedTotal = state.dateRangeMode === 'month' && monthKey === todayMonth
    ? roundMoney(dailyAvg * daysInPeriod)
    : total;

  const byDay = new Map();
  for (const exp of expenses) {
    const d = exp.date || todayISO;
    byDay.set(d, roundMoney((byDay.get(d) || 0) + Number(exp.amount || 0)));
  }

  let highestDay = null;
  for (const [date, amt] of byDay.entries()) {
    if (!highestDay || amt > highestDay.total) {
      highestDay = { date, total: amt };
    }
  }

  const topExpenses = [...expenses]
    .sort((a, b) => Number(b.amount) - Number(a.amount))
    .slice(0, 3);

  return {
    dailyAvg,
    projectedTotal,
    daysElapsed,
    daysInPeriod,
    highestDay,
    topExpenses,
    isCurrentMonth: state.dateRangeMode === 'month' && monthKey === todayMonth
  };
}

export function getDueRecurringItems(monthKey = state.currentMonth) {
  const todayISO = getTodayISO();
  return state.recurring
    .filter((r) => r.active !== false && r.lastPaidMonth !== monthKey)
    .map((r) => {
      const dueDate = getDueDateForMonth(monthKey, r.dayOfMonth);
      const status = dueDate < todayISO ? 'overdue' : dueDate === todayISO ? 'today' : 'upcoming';
      return { ...r, dueDate, status };
    })
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate));
}

export function getFilteredExpenses() {
  const expenses = getInRangeExpenses();
  const catsMap = getCategoriesMap();
  const query = state.searchQuery.trim().toLowerCase();

  return expenses
    .filter((exp) => {
      if (state.selectedCategoryId && exp.categoryId !== state.selectedCategoryId) return false;
      if (state.selectedPaymentMode && exp.paymentMode !== state.selectedPaymentMode) return false;
      if (!query) return true;
      const catName = (catsMap.get(exp.categoryId)?.name || '').toLowerCase();
      const modeName = getPaymentModeMeta(exp.paymentMode).label.toLowerCase();
      const note = (exp.note || '').toLowerCase();
      const amountStr = String(exp.amount || '');
      const dateStr = String(exp.date || '');
      return (
        catName.includes(query) ||
        modeName.includes(query) ||
        note.includes(query) ||
        amountStr.includes(query) ||
        dateStr.includes(query)
      );
    })
    .sort((a, b) => {
      const dateCmp = String(b.date || '').localeCompare(String(a.date || ''));
      if (dateCmp !== 0) return dateCmp;
      return (b.createdAt || 0) - (a.createdAt || 0);
    });
}

export function getFilteredIncomes() {
  const incomes = getInRangeIncomes();
  const query = state.searchQuery.trim().toLowerCase();

  return incomes
    .filter((inc) => {
      if (state.selectedCategoryId) return false;
      if (state.selectedPaymentMode && inc.paymentMode !== state.selectedPaymentMode) return false;
      if (!query) return true;
      const srcName = getIncomeSourceMeta(inc.source).label.toLowerCase();
      const modeName = getPaymentModeMeta(inc.paymentMode).label.toLowerCase();
      const note = (inc.note || '').toLowerCase();
      const amountStr = String(inc.amount || '');
      return srcName.includes(query) || modeName.includes(query) || note.includes(query) || amountStr.includes(query);
    })
    .sort((a, b) => {
      const dateCmp = String(b.date || '').localeCompare(String(a.date || ''));
      if (dateCmp !== 0) return dateCmp;
      return (b.createdAt || 0) - (a.createdAt || 0);
    });
}

export function getFilteredLedgerEntries() {
  const showExp = state.entryTypeFilter !== 'income';
  const showInc = state.entryTypeFilter !== 'expense';
  const list = [
    ...(showExp ? getFilteredExpenses().map((e) => ({ ...e, type: 'expense' })) : []),
    ...(showInc ? getFilteredIncomes().map((i) => ({ ...i, type: 'income' })) : [])
  ];
  return list.sort((a, b) => {
    const dateCmp = String(b.date || '').localeCompare(String(a.date || ''));
    if (dateCmp !== 0) return dateCmp;
    return (b.createdAt || 0) - (a.createdAt || 0);
  });
}

export function getGroupedByDate(entries) {
  const groups = new Map();
  for (const item of entries) {
    const dateKey = item.date || getTodayISO();
    if (!groups.has(dateKey)) {
      groups.set(dateKey, { date: dateKey, subtotal: 0, expenseTotal: 0, incomeTotal: 0, items: [] });
    }
    const group = groups.get(dateKey);
    group.items.push(item);
    const amt = Number(item.amount || 0);
    if (item.type === 'income') {
      group.incomeTotal = roundMoney(group.incomeTotal + amt);
    } else {
      group.expenseTotal = roundMoney(group.expenseTotal + amt);
      group.subtotal = roundMoney(group.subtotal + amt);
    }
  }
  return Array.from(groups.values());
}

export function getExpenseCountForCategory(categoryId) {
  return state.expenses.filter((exp) => exp.categoryId === categoryId).length;
}
