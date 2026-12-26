import {
  getMonthKey,
  getTodayISO,
  roundMoney,
  shiftMonth
} from './utils.js';

const listeners = new Set();

const state = {
  user: null,
  expenses: [],
  categories: [],
  currentMonth: getMonthKey(getTodayISO()),
  searchQuery: '',
  selectedCategoryId: null,
  budget: null,
  theme: 'light',
  installHintDismissed: false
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

export function getMonthExpenses(monthKey = state.currentMonth) {
  return state.expenses.filter((exp) => getMonthKey(exp.date) === monthKey);
}

export function getMonthlySummary(monthKey = state.currentMonth) {
  const monthExpenses = getMonthExpenses(monthKey);
  const total = roundMoney(monthExpenses.reduce((sum, exp) => sum + Number(exp.amount || 0), 0));
  const count = monthExpenses.length;

  const prevMonthKey = shiftMonth(monthKey, -1);
  const prevExpenses = getMonthExpenses(prevMonthKey);
  const prevTotal = roundMoney(prevExpenses.reduce((sum, exp) => sum + Number(exp.amount || 0), 0));
  const delta = prevExpenses.length > 0 ? roundMoney(total - prevTotal) : null;
  const deltaPct = prevExpenses.length > 0 && prevTotal > 0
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
    count,
    prevMonthKey,
    prevTotal,
    delta,
    deltaPct,
    budget,
    budgetRatio,
    budgetPct,
    budgetRemaining,
    budgetStatus
  };
}

export function getCategoryBreakdown(monthKey = state.currentMonth) {
  const monthExpenses = getMonthExpenses(monthKey);
  const catsMap = getCategoriesMap();
  const totals = new Map();
  let grandTotal = 0;

  for (const exp of monthExpenses) {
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

export function getFilteredExpenses() {
  const monthExpenses = getMonthExpenses(state.currentMonth);
  const catsMap = getCategoriesMap();
  const query = state.searchQuery.trim().toLowerCase();

  return monthExpenses
    .filter((exp) => {
      if (state.selectedCategoryId && exp.categoryId !== state.selectedCategoryId) {
        return false;
      }
      if (!query) return true;
      const cat = catsMap.get(exp.categoryId);
      const catName = (cat?.name || '').toLowerCase();
      const note = (exp.note || '').toLowerCase();
      const amountStr = String(exp.amount || '');
      const dateStr = String(exp.date || '');
      return (
        catName.includes(query) ||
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

export function getGroupedByDate(expenses) {
  const groups = new Map();
  for (const exp of expenses) {
    const dateKey = exp.date || getTodayISO();
    if (!groups.has(dateKey)) {
      groups.set(dateKey, { date: dateKey, subtotal: 0, items: [] });
    }
    const group = groups.get(dateKey);
    group.items.push(exp);
    group.subtotal = roundMoney(group.subtotal + Number(exp.amount || 0));
  }
  return Array.from(groups.values());
}

export function getExpenseCountForCategory(categoryId) {
  return state.expenses.filter((exp) => exp.categoryId === categoryId).length;
}
