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

import {
  buildLedgerCsv,
  getDateRangeBounds,
  getDueDateForMonth,
  mapImportedCsvRows,
  parseCsvText,
  parseSmartEntry
} from '../js/utils.js';

import {
  getDueRecurringItems,
  getPaymentModeBreakdown,
  getSpendingInsights,
  getTrendData
} from '../js/state.js';

test('parseSmartEntry parses INR expenses, income, payment modes, and k/L units', () => {
  const e1 = parseSmartEntry('250 lunch upi', DEFAULT_CATEGORIES);
  assert.equal(e1.type, 'expense');
  assert.equal(e1.amount, 250);
  assert.equal(e1.categoryId, 'food');
  assert.equal(e1.paymentMode, 'upi');

  const e2 = parseSmartEntry('₹1,200 petrol cash', DEFAULT_CATEGORIES);
  assert.equal(e2.amount, 1200);
  assert.equal(e2.categoryId, 'fuel');
  assert.equal(e2.paymentMode, 'cash');

  const e3 = parseSmartEntry('1.5k shoes card', DEFAULT_CATEGORIES);
  assert.equal(e3.amount, 1500);
  assert.equal(e3.categoryId, 'shopping');
  assert.equal(e3.paymentMode, 'credit_card');

  const inc = parseSmartEntry('45000 salary bank', DEFAULT_CATEGORIES);
  assert.equal(inc.type, 'income');
  assert.equal(inc.source, 'salary');
  assert.equal(inc.amount, 45000);
  assert.equal(inc.paymentMode, 'net_banking');

  assert.equal(parseSmartEntry('just words no amount', DEFAULT_CATEGORIES), null);
});

test('buildLedgerCsv and CSV import roundtrip skip duplicates and support DD/MM/YYYY', () => {
  const cats = new Map(DEFAULT_CATEGORIES.map((c) => [c.id, c]));
  const expenses = [
    { id: 'exp_1', date: '2026-12-10', categoryId: 'food', paymentMode: 'upi', amount: 320.5, note: 'Dosa, filter coffee', createdAt: 1 }
  ];
  const incomes = [
    { id: 'inc_1', date: '2026-12-01', source: 'salary', paymentMode: 'net_banking', amount: 50000, note: 'Monthly salary', createdAt: 0 }
  ];
  const csv = buildLedgerCsv(expenses, incomes, cats);
  assert.ok(csv.startsWith('\uFEFF'));
  const parsedRows = parseCsvText(csv);
  assert.equal(parsedRows.length, 3);
  assert.deepEqual(parsedRows[0], ['Date', 'Type', 'Category / Source', 'Payment Mode', 'Amount (INR)', 'Note']);

  // Importing same file skips duplicate expense and ignores Income rows
  const dupResult = mapImportedCsvRows(parsedRows, DEFAULT_CATEGORIES, expenses);
  assert.equal(dupResult.valid.length, 0);
  assert.equal(dupResult.skippedDuplicates, 1);

  // Importing bank-style CSV with DD/MM/YYYY
  const bankRows = parseCsvText('Date,Description,Debit,Mode\n15/12/2026,Metro card,"₹500.00",Cash\nbad-date,Oops,100,UPI');
  const bankResult = mapImportedCsvRows(bankRows, DEFAULT_CATEGORIES, []);
  assert.equal(bankResult.valid.length, 1);
  assert.equal(bankResult.valid[0].date, '2026-12-15');
  assert.equal(bankResult.valid[0].amount, 500);
  assert.equal(bankResult.valid[0].paymentMode, 'cash');
  assert.equal(bankResult.invalidCount, 1);
});

test('getDueDateForMonth and getDateRangeBounds handle month lengths and custom swap', () => {
  assert.equal(getDueDateForMonth('2026-02', 31), '2026-02-28');
  assert.equal(getDueDateForMonth('2024-02', 31), '2024-02-29');
  assert.equal(getDueDateForMonth('2026-04', 31), '2026-04-30');

  const custom = getDateRangeBounds('custom', '2026-12', '2026-12-20', '2026-12-05', '2026-12-28');
  assert.equal(custom.start, '2026-12-05');
  assert.equal(custom.end, '2026-12-20');

  const wk = getDateRangeBounds('week', '2026-12', '', '', '2026-12-28');
  assert.equal(wk.start, '2026-12-28'); // Monday
  assert.equal(wk.end, '2026-12-28');
});

test('state computes income savings, payment breakdown, trend, insights, and recurring due', () => {
  patchState({
    categories: DEFAULT_CATEGORIES,
    currentMonth: '2026-12',
    dateRangeMode: 'month',
    budget: 20000,
    searchQuery: '',
    selectedCategoryId: null,
    selectedPaymentMode: null,
    entryTypeFilter: 'all',
    expenses: [
      { id: 'exp_1', date: '2026-12-05', categoryId: 'rent', paymentMode: 'net_banking', amount: 12000, note: 'Rent', createdAt: 1 },
      { id: 'exp_2', date: '2026-12-10', categoryId: 'food', paymentMode: 'upi', amount: 2000, note: 'Food', createdAt: 2 },
      { id: 'exp_3', date: '2026-11-15', categoryId: 'food', paymentMode: 'cash', amount: 1000, note: 'Nov food', createdAt: 3 }
    ],
    incomes: [
      { id: 'inc_1', date: '2026-12-01', source: 'salary', paymentMode: 'net_banking', amount: 50000, note: 'Dec salary', createdAt: 1 }
    ],
    recurring: [
      { id: 'rec_1', title: 'Wi-Fi', amount: 999, categoryId: 'bills', paymentMode: 'upi', dayOfMonth: 15, note: '', lastPaidMonth: '', active: true },
      { id: 'rec_2', title: 'Rent', amount: 12000, categoryId: 'rent', paymentMode: 'net_banking', dayOfMonth: 1, note: '', lastPaidMonth: '2026-12', active: true }
    ]
  });

  const summary = getMonthlySummary('2026-12');
  assert.equal(summary.incomeTotal, 50000);
  assert.equal(summary.total, 14000);
  assert.equal(summary.netSavings, 36000);
  assert.equal(summary.savingsRate, 72);

  const modes = getPaymentModeBreakdown('2026-12');
  assert.equal(modes.items[0].modeId, 'net_banking');
  assert.equal(modes.items[0].amount, 12000);
  assert.equal(modes.items[1].modeId, 'upi');

  const trend = getTrendData(6);
  assert.equal(trend.months.length, 6);
  assert.equal(trend.maxVal, 50000);
  assert.equal(trend.months[5].monthKey, '2026-12');
  assert.equal(trend.months[4].expense, 1000);

  const insights = getSpendingInsights('2026-12');
  assert.equal(insights.topExpenses[0].id, 'exp_1');
  assert.equal(insights.highestDay.date, '2026-12-05');

  const due = getDueRecurringItems('2026-12');
  assert.equal(due.length, 1);
  assert.equal(due[0].id, 'rec_1');
});

import { buildJsonBackup, parseJsonBackup } from '../js/utils.js';

test('buildJsonBackup and parseJsonBackup perform lossless roundtrip and strip metadata', () => {
  const backupJson = buildJsonBackup({
    budget: 25000,
    categories: [
      ...DEFAULT_CATEGORIES,
      { id: 'cat_pets1', ownerId: 'u1', name: 'Pets', color: '#14B8A6', icon: 'heart-pulse', isDefault: false, order: 18, createdAt: 100, updatedAt: 100 }
    ],
    expenses: [
      { id: 'exp_abc1', type: 'expense', ownerId: 'u1', hasPendingWrites: true, date: '2026-12-12', amount: 650.5, categoryId: 'cat_pets1', paymentMode: 'upi', note: 'Dog food', createdAt: 200, updatedAt: 210 }
    ],
    incomes: [
      { id: 'inc_abc1', type: 'income', ownerId: 'u1', date: '2026-12-01', amount: 55000, source: 'salary', paymentMode: 'net_banking', note: 'Salary', createdAt: 150, updatedAt: 150 }
    ],
    recurring: [
      { id: 'rec_abc1', ownerId: 'u1', title: 'Broadband', amount: 999, categoryId: 'recharge', paymentMode: 'upi', dayOfMonth: 5, note: 'Fiber', lastPaidMonth: '2026-12', active: true, createdAt: 120, updatedAt: 120 }
    ],
    favorites: [
      { id: 'fav_abc1', ownerId: 'u1', label: 'Chai', amount: 20, categoryId: 'cafe', paymentMode: 'cash', note: 'Morning chai', order: 0, createdAt: 130, updatedAt: 130 }
    ]
  });

  const rawObj = JSON.parse(backupJson);
  assert.equal(rawObj.app, 'RupeeLog');
  assert.equal(rawObj.version, 1);
  assert.equal(rawObj.categories.length, 1);
  assert.equal('ownerId' in rawObj.expenses[0], false);
  assert.equal('hasPendingWrites' in rawObj.expenses[0], false);

  const parsed = parseJsonBackup(backupJson);
  assert.equal(parsed.error, null);
  assert.equal(parsed.counts.expenses, 1);
  assert.equal(parsed.counts.incomes, 1);
  assert.equal(parsed.counts.recurring, 1);
  assert.equal(parsed.counts.favorites, 1);
  assert.equal(parsed.counts.categories, 1);
  assert.equal(parsed.data.monthlyBudget, 25000);
  assert.equal(parsed.data.expenses[0].amount, 650.5);
  assert.equal(parsed.data.expenses[0].categoryId, 'cat_pets1');
});

test('parseJsonBackup rejects invalid JSON and sanitizes bad fields/IDs', () => {
  assert.ok(parseJsonBackup('not json').error);
  assert.ok(parseJsonBackup('[]').error);
  assert.ok(parseJsonBackup('{"foo":"bar"}').error);

  const dirty = JSON.stringify({
    monthlyBudget: -50,
    categories: [
      { id: 'bad/id', name: 'Gym Pass', color: 'not-hex', icon: 'invalid-icon', isDefault: false, createdAt: 500, updatedAt: 100 }
    ],
    expenses: [
      { id: 'bad id', amount: 300, date: '2026-12-10', categoryId: 'bad/id', paymentMode: 'crypto', note: 'Monthly pass', createdAt: 600, updatedAt: 200 },
      { id: 'exp_bad', amount: -10, date: '2026-12-10', categoryId: 'food' },
      { id: 'exp_bad2', amount: 100, date: '10-12-2026', categoryId: 'food' }
    ]
  });

  const res = parseJsonBackup(dirty);
  assert.equal(res.error, null);
  assert.equal(res.data.monthlyBudget, null);
  assert.equal(res.data.categories.length, 1);
  assert.match(res.data.categories[0].id, /^cat_[A-Za-z0-9_-]{1,59}$/);
  assert.equal(res.data.categories[0].color, '#0D9488');
  assert.equal(res.data.categories[0].icon, 'tag');
  assert.equal(res.data.categories[0].updatedAt, 500);
  assert.equal(res.data.expenses.length, 1);
  assert.match(res.data.expenses[0].id, /^exp_[A-Za-z0-9_-]{1,59}$/);
  assert.equal(res.data.expenses[0].categoryId, res.data.categories[0].id);
  assert.equal(res.data.expenses[0].paymentMode, 'upi');
  assert.equal(res.data.expenses[0].updatedAt, 600);
});

