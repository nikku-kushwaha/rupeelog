import assert from 'node:assert/strict';
import test from 'node:test';

import {
  DEFAULT_CATEGORIES,
  buildExpensesCsv,
  escapeCsvField,
  formatAmountPlain,
  formatCompactINR,
  formatDateHeading,
  formatINR,
  formatMonthLabel,
  getMonthKey,
  getTodayISO,
  roundMoney,
  shiftMonth
} from '../js/utils.js';

import {
  getCategoryBreakdown,
  getFilteredExpenses,
  getGroupedByDate,
  getMonthlySummary,
  patchState
} from '../js/state.js';

test('roundMoney eliminates floating point drift', () => {
  assert.equal(roundMoney(0.1 + 0.2), 0.3);
  assert.equal(roundMoney(149.995), 150);
  assert.equal(roundMoney(-0), 0);
  assert.equal(roundMoney('not-a-number'), 0);
});

test('formatINR uses Indian digit grouping and smart decimals', () => {
  assert.equal(formatINR(0), '₹0');
  assert.equal(formatINR(1250), '₹1,250');
  assert.equal(formatINR(124500), '₹1,24,500');
  assert.equal(formatINR(12450000), '₹1,24,50,000');
  assert.equal(formatINR(149.5), '₹149.50');
  assert.equal(formatINR(149.25), '₹149.25');
  assert.equal(formatINR(500, { forceDecimals: true }), '₹500.00');
});

test('formatCompactINR handles k, L, and Cr thresholds', () => {
  assert.equal(formatCompactINR(850), '₹850');
  assert.equal(formatCompactINR(25000), '₹25k');
  assert.equal(formatCompactINR(1500), '₹1.5k');
  assert.equal(formatCompactINR(125000), '₹1.25L');
  assert.equal(formatCompactINR(2500000), '₹25L');
  assert.equal(formatCompactINR(15000000), '₹1.5Cr');
});

test('local date helpers avoid UTC shifts and handle year rollover', () => {
  const localMidnight = new Date(2026, 11, 26, 0, 5, 0);
  assert.equal(getTodayISO(localMidnight), '2026-12-26');
  assert.equal(getMonthKey('2026-12-01'), '2026-12');
  assert.equal(shiftMonth('2026-12', 1), '2027-01');
  assert.equal(shiftMonth('2026-01', -1), '2025-12');
  assert.equal(formatMonthLabel('2026-12'), 'December 2026');
  assert.equal(formatDateHeading('2026-12-26', '2026-12-26'), 'Today');
  assert.equal(formatDateHeading('2026-12-25', '2026-12-26'), 'Yesterday');
});

test('escapeCsvField applies RFC 4180 quoting and formula neutralization', () => {
  assert.equal(escapeCsvField('Chai & samosa'), 'Chai & samosa');
  assert.equal(escapeCsvField('Dinner, "rooftop"'), '"Dinner, ""rooftop"""');
  assert.equal(escapeCsvField('line1\nline2'), '"line1\nline2"');
  assert.equal(escapeCsvField('=SUM(A1:A5)'), "'=SUM(A1:A5)");
  assert.equal(escapeCsvField('+91 98765'), "'+91 98765");
  assert.equal(escapeCsvField('-discount'), "'-discount");
  assert.equal(escapeCsvField('@cmd'), "'@cmd");
});

test('buildExpensesCsv outputs UTF-8 BOM, header, ascending dates, and plain INR amounts', () => {
  const cats = new Map(DEFAULT_CATEGORIES.map((c) => [c.id, c]));
  const expenses = [
    { id: '2', date: '2026-12-15', categoryId: 'food', amount: 420.5, note: 'Biryani, extra raita', createdAt: 2 },
    { id: '1', date: '2026-12-02', categoryId: 'groceries', amount: 1850, note: '=evil()', createdAt: 1 },
    { id: '3', date: '2026-12-15', categoryId: 'unknown', amount: 100, note: 'Misc', createdAt: 3 }
  ];

  const csv = buildExpensesCsv(expenses, cats);
  assert.ok(csv.startsWith('\uFEFF'), 'CSV should start with UTF-8 BOM');
  const lines = csv.slice(1).trimEnd().split('\r\n');
  assert.equal(lines.length, 4);
  assert.equal(lines[0], 'Date,Category,Amount (INR),Note');
  assert.equal(lines[1], "2026-12-02,Groceries,1850,'=evil()");
  assert.equal(lines[2], '2026-12-15,Food,420.50,"Biryani, extra raita"');
  assert.equal(lines[3], '2026-12-15,Other,100,Misc');
});

test('formatAmountPlain keeps integers clean and paise two-decimal', () => {
  assert.equal(formatAmountPlain(1200), '1200');
  assert.equal(formatAmountPlain(1200.5), '1200.50');
  assert.equal(formatAmountPlain(0.1 + 0.2), '0.30');
});

test('state selectors aggregate monthly totals, deltas, budgets, breakdown, and grouping', () => {
  patchState({
    categories: DEFAULT_CATEGORIES,
    currentMonth: '2026-12',
    budget: 2000,
    searchQuery: '',
    selectedCategoryId: null,
    expenses: [
      { id: 'a', date: '2026-11-20', categoryId: 'food', amount: 1000, note: 'Prev month', createdAt: 1 },
      { id: 'b', date: '2026-12-10', categoryId: 'food', amount: 1200, note: 'Lunch', createdAt: 2 },
      { id: 'c', date: '2026-12-10', categoryId: 'transport', amount: 500, note: 'Metro card', createdAt: 3 },
      { id: 'd', date: '2026-12-05', categoryId: 'groceries', amount: 100.1, note: 'Milk', createdAt: 4 },
      { id: 'e', date: '2026-12-05', categoryId: 'groceries', amount: 200.2, note: 'Veggies', createdAt: 5 }
    ]
  });

  const summary = getMonthlySummary('2026-12');
  assert.equal(summary.total, 2000.3);
  assert.equal(summary.count, 4);
  assert.equal(summary.prevTotal, 1000);
  assert.equal(summary.delta, 1000.3);
  assert.equal(summary.budgetStatus, 'over');

  const breakdown = getCategoryBreakdown('2026-12');
  assert.equal(breakdown.total, 2000.3);
  assert.equal(breakdown.items[0].categoryId, 'food');
  assert.equal(breakdown.items[0].amount, 1200);
  assert.equal(breakdown.items[1].categoryId, 'transport');
  assert.equal(breakdown.items[2].categoryId, 'groceries');
  assert.equal(breakdown.items[2].amount, 300.3);

  const grouped = getGroupedByDate(getFilteredExpenses());
  assert.equal(grouped.length, 2);
  assert.equal(grouped[0].date, '2026-12-10');
  assert.equal(grouped[0].subtotal, 1700);
  assert.equal(grouped[1].date, '2026-12-05');
  assert.equal(grouped[1].subtotal, 300.3);

  // Search filter
  patchState({ searchQuery: 'metro' });
  assert.equal(getFilteredExpenses().length, 1);
  assert.equal(getFilteredExpenses()[0].id, 'c');

  // Category filter
  patchState({ searchQuery: '', selectedCategoryId: 'groceries' });
  assert.equal(getFilteredExpenses().length, 2);
});

test('DEFAULT_CATEGORIES has 18 unique built-in categories matching schema limits', () => {
  assert.equal(DEFAULT_CATEGORIES.length, 18);
  const ids = new Set(DEFAULT_CATEGORIES.map((c) => c.id));
  assert.equal(ids.size, 18);
  for (const cat of DEFAULT_CATEGORIES) {
    assert.match(cat.id, /^[a-zA-Z0-9_-]{1,64}$/);
    assert.ok(cat.name.length >= 1 && cat.name.length <= 24, `Invalid name: ${cat.name}`);
    assert.match(cat.color, /^#[0-9a-fA-F]{6}$/);
    assert.equal(cat.isDefault, true);
  }
  assert.equal(DEFAULT_CATEGORIES[DEFAULT_CATEGORIES.length - 1].id, 'other');
});
