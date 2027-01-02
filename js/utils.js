export const DEFAULT_CATEGORIES = [
  { id: 'food', name: 'Food', color: '#FF6B4A', icon: 'utensils', isDefault: true, order: 0 },
  { id: 'groceries', name: 'Groceries', color: '#10B981', icon: 'shopping-basket', isDefault: true, order: 1 },
  { id: 'transport', name: 'Transport', color: '#0EA5E9', icon: 'car', isDefault: true, order: 2 },
  { id: 'bills', name: 'Bills', color: '#3B82F6', icon: 'receipt', isDefault: true, order: 3 },
  { id: 'shopping', name: 'Shopping', color: '#EC4899', icon: 'shopping-bag', isDefault: true, order: 4 },
  { id: 'health', name: 'Health', color: '#EF4444', icon: 'heart-pulse', isDefault: true, order: 5 },
  { id: 'entertainment', name: 'Entertainment', color: '#F59E0B', icon: 'film', isDefault: true, order: 6 },
  { id: 'rent', name: 'Rent', color: '#0F766E', icon: 'home', isDefault: true, order: 7 },
  { id: 'fuel', name: 'Fuel', color: '#EA580C', icon: 'fuel', isDefault: true, order: 8 },
  { id: 'cafe', name: 'Tea & Cafe', color: '#B45309', icon: 'coffee', isDefault: true, order: 9 },
  { id: 'recharge', name: 'Recharge', color: '#06B6D4', icon: 'smartphone', isDefault: true, order: 10 },
  { id: 'education', name: 'Education', color: '#2563EB', icon: 'graduation-cap', isDefault: true, order: 11 },
  { id: 'travel', name: 'Travel', color: '#0284C7', icon: 'plane', isDefault: true, order: 12 },
  { id: 'investments', name: 'Investments', color: '#059669', icon: 'trending-up', isDefault: true, order: 13 },
  { id: 'insurance', name: 'Insurance', color: '#475569', icon: 'shield-check', isDefault: true, order: 14 },
  { id: 'gifts', name: 'Gifts', color: '#DB2777', icon: 'gift', isDefault: true, order: 15 },
  { id: 'self-care', name: 'Self Care', color: '#D97706', icon: 'sparkles', isDefault: true, order: 16 },
  { id: 'other', name: 'Other', color: '#64748B', icon: 'tag', isDefault: true, order: 17 }
];

export const PAYMENT_MODES = [
  { id: 'upi', label: 'UPI', shortLabel: 'UPI', color: '#0D9488', icon: 'smartphone' },
  { id: 'cash', label: 'Cash', shortLabel: 'Cash', color: '#16A34A', icon: 'banknote' },
  { id: 'credit_card', label: 'Credit Card', shortLabel: 'Credit', color: '#F59E0B', icon: 'credit-card' },
  { id: 'debit_card', label: 'Debit Card', shortLabel: 'Debit', color: '#3B82F6', icon: 'credit-card' },
  { id: 'net_banking', label: 'NetBanking', shortLabel: 'Bank', color: '#64748B', icon: 'landmark' }
];

export const INCOME_SOURCES = [
  { id: 'salary', label: 'Salary', color: '#10B981', icon: 'briefcase' },
  { id: 'freelance', label: 'Freelance', color: '#0EA5E9', icon: 'zap' },
  { id: 'business', label: 'Business', color: '#0D9488', icon: 'trending-up' },
  { id: 'investment', label: 'Returns', color: '#059669', icon: 'landmark' },
  { id: 'gift', label: 'Gift', color: '#EC4899', icon: 'gift' },
  { id: 'refund', label: 'Refund', color: '#F59E0B', icon: 'rotate-ccw' },
  { id: 'other', label: 'Other', color: '#64748B', icon: 'tag' }
];

export const COLOR_PALETTE = [
  '#FF6B4A', '#F97316', '#F59E0B', '#10B981',
  '#0D9488', '#0EA5E9', '#3B82F6', '#475569',
  '#EC4899', '#EF4444', '#14B8A6', '#64748B'
];

export const ICON_KEYS = [
  'utensils', 'shopping-basket', 'car', 'receipt',
  'shopping-bag', 'heart-pulse', 'film', 'tag',
  'coffee', 'home', 'fuel', 'gift',
  'graduation-cap', 'plane', 'smartphone', 'shield-check',
  'sparkles', 'trending-up', 'book', 'briefcase'
];

export function getPaymentModeMeta(modeId) {
  return PAYMENT_MODES.find((m) => m.id === modeId) || PAYMENT_MODES[0];
}

export function getIncomeSourceMeta(sourceId) {
  return INCOME_SOURCES.find((s) => s.id === sourceId) || INCOME_SOURCES[INCOME_SOURCES.length - 1];
}

const inrWholeFormatter = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  minimumFractionDigits: 0,
  maximumFractionDigits: 0
});

const inrPaiseFormatter = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2
});

const monthLabelFormatter = new Intl.DateTimeFormat('en-IN', {
  month: 'long',
  year: 'numeric'
});

const shortMonthFormatter = new Intl.DateTimeFormat('en-IN', {
  month: 'short'
});

const shortDateFormatter = new Intl.DateTimeFormat('en-IN', {
  day: 'numeric',
  month: 'short',
  year: 'numeric'
});

const shortWeekdayDateFormatter = new Intl.DateTimeFormat('en-IN', {
  weekday: 'short',
  day: 'numeric',
  month: 'short'
});

export function roundMoney(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return 0;
  const rounded = Math.round((num + Number.EPSILON) * 100) / 100;
  return Object.is(rounded, -0) ? 0 : rounded;
}

export function formatINR(amount, { forceDecimals = false } = {}) {
  const clean = roundMoney(amount);
  const hasPaise = Math.abs(clean - Math.trunc(clean)) > 0.0001;
  return forceDecimals || hasPaise
    ? inrPaiseFormatter.format(clean)
    : inrWholeFormatter.format(clean);
}

export function formatCompactINR(amount) {
  const clean = roundMoney(amount);
  const abs = Math.abs(clean);
  const sign = clean < 0 ? '-' : '';
  if (abs >= 1e7) {
    const val = roundMoney(abs / 1e7);
    return `${sign}₹${trimTrailingZeros(val.toFixed(val >= 10 ? 1 : 2))}Cr`;
  }
  if (abs >= 1e5) {
    const val = roundMoney(abs / 1e5);
    return `${sign}₹${trimTrailingZeros(val.toFixed(val >= 10 ? 1 : 2))}L`;
  }
  if (abs >= 1e3) {
    const val = roundMoney(abs / 1e3);
    return `${sign}₹${trimTrailingZeros(val.toFixed(val >= 10 ? 0 : 1))}k`;
  }
  return `${sign}₹${trimTrailingZeros(clean.toFixed(2))}`;
}

function trimTrailingZeros(str) {
  return str.replace(/\.0+$/, '').replace(/(\.\d*[1-9])0+$/, '$1');
}

export function formatAmountPlain(amount) {
  const clean = roundMoney(amount);
  const hasPaise = Math.abs(clean - Math.trunc(clean)) > 0.0001;
  return hasPaise ? clean.toFixed(2) : String(Math.trunc(clean));
}

export function pad2(n) {
  return String(n).padStart(2, '0');
}

export function getTodayISO(now = new Date()) {
  return `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}`;
}

export function parseLocalDate(isoDate) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(isoDate || ''));
  if (!match) return new Date(NaN);
  const [, y, m, d] = match;
  return new Date(Number(y), Number(m) - 1, Number(d));
}

export function shiftDays(isoDate, delta) {
  const d = parseLocalDate(isoDate);
  if (Number.isNaN(d.getTime())) return getTodayISO();
  d.setDate(d.getDate() + delta);
  return getTodayISO(d);
}

export function getDaysInMonth(monthKey) {
  const match = /^(\d{4})-(\d{2})$/.exec(String(monthKey || ''));
  if (!match) return 30;
  return new Date(Number(match[1]), Number(match[2]), 0).getDate();
}

export function getDueDateForMonth(monthKey, dayOfMonth) {
  const maxDay = getDaysInMonth(monthKey);
  const clamped = Math.min(maxDay, Math.max(1, Math.trunc(Number(dayOfMonth) || 1)));
  return `${monthKey}-${pad2(clamped)}`;
}

export function getMonthKey(input = new Date()) {
  if (typeof input === 'string') {
    const match = /^(\d{4})-(\d{2})/.exec(input);
    if (match) return `${match[1]}-${match[2]}`;
    const parsed = parseLocalDate(input);
    if (!Number.isNaN(parsed.getTime())) {
      return `${parsed.getFullYear()}-${pad2(parsed.getMonth() + 1)}`;
    }
  }
  if (input instanceof Date && !Number.isNaN(input.getTime())) {
    return `${input.getFullYear()}-${pad2(input.getMonth() + 1)}`;
  }
  return getTodayISO().slice(0, 7);
}

export function shiftMonth(monthKey, delta) {
  const match = /^(\d{4})-(\d{2})$/.exec(String(monthKey || ''));
  if (!match) return getMonthKey();
  const year = Number(match[1]);
  const monthIndex = Number(match[2]) - 1 + delta;
  const shifted = new Date(year, monthIndex, 1);
  return `${shifted.getFullYear()}-${pad2(shifted.getMonth() + 1)}`;
}

export function formatMonthLabel(monthKey) {
  const match = /^(\d{4})-(\d{2})$/.exec(String(monthKey || ''));
  if (!match) return String(monthKey || '');
  const d = new Date(Number(match[1]), Number(match[2]) - 1, 1);
  return monthLabelFormatter.format(d);
}

export function formatShortMonth(monthKey) {
  const match = /^(\d{4})-(\d{2})$/.exec(String(monthKey || ''));
  if (!match) return String(monthKey || '');
  const d = new Date(Number(match[1]), Number(match[2]) - 1, 1);
  return shortMonthFormatter.format(d);
}

export function formatDateHeading(isoDate, todayISO = getTodayISO()) {
  const date = parseLocalDate(isoDate);
  const today = parseLocalDate(todayISO);
  if (Number.isNaN(date.getTime())) return String(isoDate || '');
  const diffDays = Math.round((today.getTime() - date.getTime()) / 86400000);
  if (diffDays === 0) return 'Today';
  if (diffDays === 1) return 'Yesterday';
  if (date.getFullYear() === today.getFullYear()) {
    return shortWeekdayDateFormatter.format(date);
  }
  return shortDateFormatter.format(date);
}

export function formatShortDate(isoDate) {
  const date = parseLocalDate(isoDate);
  if (Number.isNaN(date.getTime())) return String(isoDate || '');
  return shortDateFormatter.format(date);
}

export function getDateRangeBounds(mode, currentMonth, customStart = '', customEnd = '', todayISO = getTodayISO()) {
  if (mode === 'week') {
    const today = parseLocalDate(todayISO);
    const day = today.getDay(); // 0=Sun..6=Sat
    const diffToMon = day === 0 ? -6 : 1 - day;
    const start = shiftDays(todayISO, diffToMon);
    return { start, end: todayISO, label: 'This week' };
  }
  if (mode === 'last30') {
    return { start: shiftDays(todayISO, -29), end: todayISO, label: 'Last 30 days' };
  }
  if (mode === 'custom' && /^\d{4}-\d{2}-\d{2}$/.test(customStart) && /^\d{4}-\d{2}-\d{2}$/.test(customEnd)) {
    const [start, end] = customStart <= customEnd ? [customStart, customEnd] : [customEnd, customStart];
    return { start, end, label: `${formatShortDate(start)} – ${formatShortDate(end)}` };
  }
  const days = getDaysInMonth(currentMonth);
  return {
    start: `${currentMonth}-01`,
    end: `${currentMonth}-${pad2(days)}`,
    label: formatMonthLabel(currentMonth)
  };
}

export function escapeCsvField(value, { neutralizeFormula = true } = {}) {
  let str = value === null || value === undefined ? '' : String(value);
  if (neutralizeFormula && str.length > 0 && /^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildExpensesCsv(expenses, categoriesMap = new Map()) {
  const header = ['Date', 'Category', 'Amount (INR)', 'Note'].join(',');
  const sorted = [...expenses].sort((a, b) => {
    const cmp = String(a.date || '').localeCompare(String(b.date || ''));
    if (cmp !== 0) return cmp;
    return (a.createdAt || 0) - (b.createdAt || 0);
  });

  const rows = sorted.map((exp) => {
    const cat = categoriesMap.get(exp.categoryId);
    const catName = cat ? cat.name : 'Other';
    return [
      escapeCsvField(exp.date || '', { neutralizeFormula: false }),
      escapeCsvField(catName, { neutralizeFormula: true }),
      formatAmountPlain(exp.amount),
      escapeCsvField(exp.note || '', { neutralizeFormula: true })
    ].join(',');
  });

  return `\uFEFF${[header, ...rows].join('\r\n')}\r\n`;
}

export function buildLedgerCsv(expenses, incomes = [], categoriesMap = new Map()) {
  const header = ['Date', 'Type', 'Category / Source', 'Payment Mode', 'Amount (INR)', 'Note'].join(',');
  const combined = [
    ...expenses.map((e) => ({
      date: e.date || '',
      type: 'Expense',
      label: categoriesMap.get(e.categoryId)?.name || 'Other',
      mode: getPaymentModeMeta(e.paymentMode).label,
      amount: e.amount,
      note: e.note || '',
      createdAt: e.createdAt || 0
    })),
    ...incomes.map((inc) => ({
      date: inc.date || '',
      type: 'Income',
      label: getIncomeSourceMeta(inc.source).label,
      mode: getPaymentModeMeta(inc.paymentMode).label,
      amount: inc.amount,
      note: inc.note || '',
      createdAt: inc.createdAt || 0
    }))
  ].sort((a, b) => {
    const cmp = a.date.localeCompare(b.date);
    if (cmp !== 0) return cmp;
    return a.createdAt - b.createdAt;
  });

  const rows = combined.map((item) => [
    escapeCsvField(item.date, { neutralizeFormula: false }),
    escapeCsvField(item.type, { neutralizeFormula: false }),
    escapeCsvField(item.label, { neutralizeFormula: true }),
    escapeCsvField(item.mode, { neutralizeFormula: true }),
    formatAmountPlain(item.amount),
    escapeCsvField(item.note, { neutralizeFormula: true })
  ].join(','));

  return `\uFEFF${[header, ...rows].join('\r\n')}\r\n`;
}

/* RFC 4180 CSV parser for client-side CSV import */
export function parseCsvText(rawText) {
  const text = String(rawText || '').replace(/^\uFEFF/, '');
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field.trim());
      field = '';
    } else if (ch === '\r' || ch === '\n') {
      if (ch === '\r' && text[i + 1] === '\n') i += 1;
      row.push(field.trim());
      if (row.some((cell) => cell !== '')) rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }
  row.push(field.trim());
  if (row.some((cell) => cell !== '')) rows.push(row);
  return rows;
}

function normalizeImportDate(raw) {
  const s = String(raw || '').trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const dmy = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(s);
  if (dmy) {
    const [, d, m, y] = dmy;
    return `${y}-${pad2(Number(m))}-${pad2(Number(d))}`;
  }
  return '';
}

function parseImportAmount(raw) {
  const cleaned = String(raw || '')
    .replace(/[₹$,\s]/g, '')
    .replace(/^'/, '');
  const val = parseFloat(cleaned);
  return Number.isFinite(val) && val > 0 ? roundMoney(val) : 0;
}

function detectPaymentMode(raw) {
  const s = String(raw || '').toLowerCase();
  if (s.includes('cash')) return 'cash';
  if (s.includes('credit') || s === 'cc') return 'credit_card';
  if (s.includes('debit') || s === 'dc') return 'debit_card';
  if (s.includes('bank') || s.includes('neft') || s.includes('imps') || s.includes('rtgs')) return 'net_banking';
  return 'upi';
}

export function mapImportedCsvRows(csvRows, categories = DEFAULT_CATEGORIES, existingExpenses = []) {
  if (!Array.isArray(csvRows) || csvRows.length < 2) {
    return { valid: [], skippedDuplicates: 0, invalidCount: 0, error: 'CSV needs a header row and at least one entry.' };
  }

  const headers = csvRows[0].map((h) => h.toLowerCase().trim());
  const findCol = (keywords) => headers.findIndex((h) => keywords.some((k) => h.includes(k)));

  const dateCol = findCol(['date']);
  const typeCol = findCol(['type']);
  const catCol = findCol(['category']);
  const modeCol = findCol(['payment', 'mode', 'method']);
  const amountCol = findCol(['amount', 'debit', 'withdrawal', 'inr', 'value']);
  const noteCol = findCol(['note', 'description', 'narration', 'memo', 'remark']);

  if (dateCol < 0 || amountCol < 0) {
    return {
      valid: [],
      skippedDuplicates: 0,
      invalidCount: 0,
      error: 'Could not find Date and Amount columns in the CSV header.'
    };
  }

  const catLookup = new Map();
  for (const cat of categories) {
    catLookup.set(cat.name.toLowerCase(), cat.id);
    catLookup.set(cat.id.toLowerCase(), cat.id);
  }

  const existingKeys = new Set(
    existingExpenses.map((e) => `${e.date}|${formatAmountPlain(e.amount)}|${(e.note || '').trim().toLowerCase()}`)
  );

  const valid = [];
  let skippedDuplicates = 0;
  let invalidCount = 0;

  for (let i = 1; i < csvRows.length; i += 1) {
    const r = csvRows[i];
    if (typeCol >= 0 && String(r[typeCol] || '').toLowerCase().includes('income')) {
      continue;
    }
    const date = normalizeImportDate(r[dateCol]);
    const amount = parseImportAmount(r[amountCol]);
    if (!date || amount <= 0 || amount > 1e9) {
      invalidCount += 1;
      continue;
    }

    const rawCat = catCol >= 0 ? String(r[catCol] || '').replace(/^'/, '').trim().toLowerCase() : '';
    const categoryId = catLookup.get(rawCat) || 'other';
    const paymentMode = modeCol >= 0 ? detectPaymentMode(r[modeCol]) : 'upi';
    const note = noteCol >= 0 ? String(r[noteCol] || '').replace(/^'/, '').trim().slice(0, 120) : '';

    const key = `${date}|${formatAmountPlain(amount)}|${note.toLowerCase()}`;
    if (existingKeys.has(key)) {
      skippedDuplicates += 1;
      continue;
    }
    existingKeys.add(key);

    valid.push({
      id: generateId('exp'),
      date,
      amount,
      categoryId,
      paymentMode,
      note
    });
  }

  return { valid, skippedDuplicates, invalidCount, error: null };
}

/* Local rule-based Smart Quick Entry parser (zero AI API cost) */
const CATEGORY_KEYWORDS = [
  { id: 'cafe', words: ['chai', 'tea', 'coffee', 'cafe', 'starbucks', 'ccd', 'latte', 'cappuccino', 'espresso'] },
  { id: 'food', words: ['lunch', 'dinner', 'breakfast', 'brunch', 'biryani', 'pizza', 'burger', 'swiggy', 'zomato', 'snack', 'snacks', 'dosa', 'samosa', 'roti', 'food', 'meal', 'restaurant', 'momos', 'maggi'] },
  { id: 'groceries', words: ['grocery', 'groceries', 'milk', 'veggies', 'vegetables', 'fruits', 'dmart', 'blinkit', 'zepto', 'instamart', 'bigbasket', 'rice', 'atta', 'bread', 'eggs', 'kirana', 'sabzi'] },
  { id: 'fuel', words: ['petrol', 'diesel', 'fuel', 'cng', 'gas', 'ev', 'hp', 'indianoil', 'bharat'] },
  { id: 'transport', words: ['auto', 'cab', 'uber', 'ola', 'rapido', 'metro', 'bus', 'rickshaw', 'toll', 'parking', 'train', 'taxi'] },
  { id: 'rent', words: ['rent', 'flat', 'pg', 'hostel', 'landlord', 'maintenance'] },
  { id: 'recharge', words: ['recharge', 'jio', 'airtel', 'vi', 'broadband', 'wifi', 'dth', 'fastag', 'sim', 'mobile'] },
  { id: 'bills', words: ['electricity', 'bill', 'water', 'cylinder', 'lpg', 'postpaid', 'utility', 'emi', 'loan'] },
  { id: 'shopping', words: ['amazon', 'flipkart', 'myntra', 'ajio', 'clothes', 'shoes', 'shirt', 'jeans', 'jacket', 'shopping', 'bag', 'watch'] },
  { id: 'health', words: ['medicine', 'pharmacy', 'doctor', 'hospital', 'clinic', 'apollo', 'tablet', 'test', 'lab', 'dentist', 'health'] },
  { id: 'entertainment', words: ['movie', 'netflix', 'spotify', 'hotstar', 'prime', 'cinema', 'game', 'concert', 'party', 'bookmyshow'] },
  { id: 'education', words: ['fees', 'tuition', 'course', 'udemy', 'book', 'books', 'college', 'school', 'exam', 'stationery'] },
  { id: 'travel', words: ['flight', 'hotel', 'trip', 'vacation', 'goibibo', 'makemytrip', 'booking', 'airbnb', 'irctc', 'ticket'] },
  { id: 'investments', words: ['sip', 'mutual', 'stock', 'stocks', 'fd', 'ppf', 'nps', 'gold', 'zerodha', 'groww', 'invest'] },
  { id: 'insurance', words: ['insurance', 'lic', 'policy', 'premium', 'mediclaim'] },
  { id: 'gifts', words: ['gift', 'birthday', 'wedding', 'shagun', 'festival', 'diwali', 'rakhi', 'cake'] },
  { id: 'self-care', words: ['salon', 'haircut', 'gym', 'fitness', 'skincare', 'grooming', 'spa', 'barber', 'makeup'] }
];

const INCOME_KEYWORDS = [
  { source: 'salary', words: ['salary', 'payroll', 'stipend', 'wages'] },
  { source: 'freelance', words: ['freelance', 'client', 'project', 'invoice', 'gig'] },
  { source: 'business', words: ['business', 'sale', 'sales', 'profit', 'revenue'] },
  { source: 'investment', words: ['dividend', 'interest', 'returns', 'cashback', 'fd interest'] },
  { source: 'refund', words: ['refund', 'return', 'reimburse', 'reimbursement'] },
  { source: 'gift', words: ['pocket money', 'bonus', 'gift received'] }
];

export function parseSmartEntry(input, categories = DEFAULT_CATEGORIES) {
  const raw = String(input || '').trim();
  if (!raw) return null;

  // Extract amount (supports ₹1,200.50, 1200, 1.5k, 500)
  const amtMatch = /(?:₹|rs\.?|inr)?\s*(\d[\d,]*(?:\.\d{1,2})?)\s*(k|l)?\b/i.exec(raw);
  if (!amtMatch) return null;

  let amount = parseFloat(amtMatch[1].replace(/,/g, ''));
  const unit = (amtMatch[2] || '').toLowerCase();
  if (unit === 'k') amount *= 1000;
  if (unit === 'l') amount *= 100000;
  amount = roundMoney(amount);
  if (!Number.isFinite(amount) || amount <= 0 || amount > 1e9) return null;

  const lower = raw.toLowerCase();
  const tokens = lower.split(/[^a-z0-9]+/).filter(Boolean);

  // Detect payment mode
  let paymentMode = 'upi';
  let modeToken = '';
  if (tokens.includes('cash')) { paymentMode = 'cash'; modeToken = 'cash'; }
  else if (tokens.includes('credit') || tokens.includes('cc')) { paymentMode = 'credit_card'; modeToken = 'credit'; }
  else if (tokens.includes('debit') || tokens.includes('dc')) { paymentMode = 'debit_card'; modeToken = 'debit'; }
  else if (tokens.includes('card')) { paymentMode = 'credit_card'; modeToken = 'card'; }
  else if (tokens.includes('bank') || tokens.includes('netbanking') || tokens.includes('neft')) { paymentMode = 'net_banking'; modeToken = 'bank'; }
  else if (tokens.includes('upi') || tokens.includes('gpay') || tokens.includes('phonepe') || tokens.includes('paytm')) {
    paymentMode = 'upi';
    modeToken = 'upi';
  }

  // Detect income vs expense
  let type = 'expense';
  let source = 'salary';
  for (const item of INCOME_KEYWORDS) {
    if (item.words.some((w) => (w.includes(' ') ? lower.includes(w) : tokens.includes(w)))) {
      type = 'income';
      source = item.source;
      break;
    }
  }
  if (tokens.includes('income') || tokens.includes('received') || tokens.includes('credited')) {
    type = 'income';
  }

  // Match custom or built-in category
  let categoryId = 'other';
  const catIds = new Set(categories.map((c) => c.id));
  for (const cat of categories) {
    if (tokens.includes(cat.name.toLowerCase()) || lower.includes(cat.name.toLowerCase())) {
      categoryId = cat.id;
      break;
    }
  }
  if (categoryId === 'other') {
    for (const entry of CATEGORY_KEYWORDS) {
      if (catIds.has(entry.id) && entry.words.some((w) => tokens.includes(w))) {
        categoryId = entry.id;
        break;
      }
    }
  }

  // Build clean note from remaining words
  let note = raw.replace(amtMatch[0], ' ');
  note = note.replace(/\b(upi|gpay|phonepe|paytm|cash|credit|debit|card|netbanking|bank|neft|cc|dc|income|received|credited|rs\.?|inr)\b/gi, ' ');
  note = note.replace(/\s+/g, ' ').trim();
  if (note) note = note.charAt(0).toUpperCase() + note.slice(1);
  note = note.slice(0, 120);

  return {
    type,
    amount,
    categoryId,
    source,
    paymentMode,
    date: getTodayISO(),
    note: note || (type === 'income' ? getIncomeSourceMeta(source).label : (categories.find((c) => c.id === categoryId)?.name || 'Expense'))
  };
}

export function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function generateId(prefix = 'id') {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return `${prefix}_${globalThis.crypto.randomUUID()}`;
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 9)}`;
}

export function hexToRgba(hex, alpha = 0.14) {
  const clean = String(hex || '#64748B').replace('#', '');
  const full = clean.length === 3
    ? clean.split('').map((ch) => ch + ch).join('')
    : clean.padEnd(6, '0').slice(0, 6);
  const r = parseInt(full.slice(0, 2), 16);
  const g = parseInt(full.slice(2, 4), 16);
  const b = parseInt(full.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

const VALID_PAYMENT_MODE_IDS = new Set(PAYMENT_MODES.map((m) => m.id));
const VALID_INCOME_SOURCE_IDS = new Set(INCOME_SOURCES.map((s) => s.id));
const DEFAULT_CAT_SLUGS = new Set(DEFAULT_CATEGORIES.map((c) => c.id));
const VALID_ICON_SET = new Set(ICON_KEYS.concat(DEFAULT_CATEGORIES.map((c) => c.icon)));

function sanitizeTimestamp(val, fallback) {
  const num = Math.trunc(Number(val));
  return Number.isFinite(num) && num > 0 ? num : fallback;
}

export function buildJsonBackup({
  expenses = [],
  incomes = [],
  recurring = [],
  favorites = [],
  categories = [],
  budget = null
} = {}) {
  const stripMeta = (item) => {
    const { ownerId, docId, hasPendingWrites, type, ...rest } = item || {};
    return rest;
  };
  const customCategories = categories
    .filter((c) => c && !c.isDefault && !DEFAULT_CAT_SLUGS.has(c.id))
    .map(stripMeta);

  const payload = {
    app: 'RupeeLog',
    version: 1,
    exportedAt: new Date().toISOString(),
    monthlyBudget: budget && Number(budget) > 0 ? roundMoney(budget) : null,
    categories: customCategories,
    expenses: expenses.map(stripMeta),
    incomes: incomes.map(stripMeta),
    recurring: recurring.map(stripMeta),
    favorites: favorites.map(stripMeta)
  };
  return JSON.stringify(payload, null, 2);
}

export function parseJsonBackup(rawText) {
  let parsed;
  try {
    parsed = JSON.parse(String(rawText || ''));
  } catch {
    return { data: null, counts: null, error: 'Invalid JSON file. Please choose a RupeeLog backup.' };
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { data: null, counts: null, error: 'Backup file format is not recognized.' };
  }
  const hasAnyCollection = ['expenses', 'incomes', 'recurring', 'favorites', 'categories']
    .some((k) => Array.isArray(parsed[k]));
  if (!hasAnyCollection) {
    return { data: null, counts: null, error: 'Backup file does not contain any RupeeLog data.' };
  }

  const now = Math.trunc(Date.now());
  const catIdRemap = new Map();
  const categories = [];
  if (Array.isArray(parsed.categories)) {
    for (let i = 0; i < parsed.categories.length; i += 1) {
      const c = parsed.categories[i];
      if (!c || typeof c !== 'object') continue;
      const rawId = String(c.id || c.slug || '').trim();
      if (c.isDefault || DEFAULT_CAT_SLUGS.has(rawId)) continue;
      const name = String(c.name || '').trim().slice(0, 24);
      if (!name) continue;
      const safeId = /^cat_[A-Za-z0-9_-]{1,59}$/.test(rawId) ? rawId : generateId('cat');
      if (rawId && rawId !== safeId) catIdRemap.set(rawId, safeId);
      const color = /^#[0-9a-fA-F]{6}$/.test(String(c.color || '')) ? String(c.color) : '#0D9488';
      const icon = VALID_ICON_SET.has(c.icon) ? c.icon : 'tag';
      const order = Math.min(1000, Math.max(0, Math.trunc(Number(c.order ?? (DEFAULT_CATEGORIES.length + i)))));
      const createdAt = sanitizeTimestamp(c.createdAt, now);
      const updatedAt = Math.max(createdAt, sanitizeTimestamp(c.updatedAt, createdAt));
      categories.push({ id: safeId, name, color, icon, isDefault: false, order, createdAt, updatedAt });
    }
  }

  const mapCatId = (raw) => {
    const id = String(raw || 'other').trim().slice(0, 64);
    if (catIdRemap.has(id)) return catIdRemap.get(id);
    return /^[A-Za-z0-9_-]{1,64}$/.test(id) ? id : 'other';
  };

  const expenses = [];
  if (Array.isArray(parsed.expenses)) {
    for (const e of parsed.expenses) {
      if (!e || typeof e !== 'object') continue;
      const amount = roundMoney(e.amount);
      const date = String(e.date || '').trim();
      if (!Number.isFinite(amount) || amount <= 0 || amount > 1e9) continue;
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
      const rawId = String(e.id || '').trim();
      const id = /^exp_[A-Za-z0-9_-]{1,59}$/.test(rawId) ? rawId : generateId('exp');
      const createdAt = sanitizeTimestamp(e.createdAt, now);
      const updatedAt = Math.max(createdAt, sanitizeTimestamp(e.updatedAt, createdAt));
      expenses.push({
        id,
        amount,
        categoryId: mapCatId(e.categoryId),
        paymentMode: VALID_PAYMENT_MODE_IDS.has(e.paymentMode) ? e.paymentMode : 'upi',
        date,
        note: String(e.note || '').slice(0, 120),
        createdAt,
        updatedAt
      });
    }
  }

  const incomes = [];
  if (Array.isArray(parsed.incomes)) {
    for (const inc of parsed.incomes) {
      if (!inc || typeof inc !== 'object') continue;
      const amount = roundMoney(inc.amount);
      const date = String(inc.date || '').trim();
      if (!Number.isFinite(amount) || amount <= 0 || amount > 1e9) continue;
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
      const rawId = String(inc.id || '').trim();
      const id = /^inc_[A-Za-z0-9_-]{1,59}$/.test(rawId) ? rawId : generateId('inc');
      const createdAt = sanitizeTimestamp(inc.createdAt, now);
      const updatedAt = Math.max(createdAt, sanitizeTimestamp(inc.updatedAt, createdAt));
      incomes.push({
        id,
        amount,
        source: VALID_INCOME_SOURCE_IDS.has(inc.source) ? inc.source : 'other',
        paymentMode: VALID_PAYMENT_MODE_IDS.has(inc.paymentMode) ? inc.paymentMode : 'upi',
        date,
        note: String(inc.note || '').slice(0, 120),
        createdAt,
        updatedAt
      });
    }
  }

  const recurring = [];
  if (Array.isArray(parsed.recurring)) {
    for (const r of parsed.recurring) {
      if (!r || typeof r !== 'object') continue;
      const title = String(r.title || '').trim().slice(0, 48);
      const amount = roundMoney(r.amount);
      if (!title || !Number.isFinite(amount) || amount <= 0 || amount > 1e9) continue;
      const rawId = String(r.id || '').trim();
      const id = /^rec_[A-Za-z0-9_-]{1,59}$/.test(rawId) ? rawId : generateId('rec');
      const createdAt = sanitizeTimestamp(r.createdAt, now);
      const updatedAt = Math.max(createdAt, sanitizeTimestamp(r.updatedAt, createdAt));
      const lastPaidMonth = /^\d{4}-\d{2}$/.test(String(r.lastPaidMonth || '')) ? String(r.lastPaidMonth) : '';
      recurring.push({
        id,
        title,
        amount,
        categoryId: mapCatId(r.categoryId),
        paymentMode: VALID_PAYMENT_MODE_IDS.has(r.paymentMode) ? r.paymentMode : 'upi',
        dayOfMonth: Math.min(31, Math.max(1, Math.trunc(Number(r.dayOfMonth ?? 1)))),
        note: String(r.note || '').slice(0, 120),
        lastPaidMonth,
        active: r.active !== false,
        createdAt,
        updatedAt
      });
    }
  }

  const favorites = [];
  if (Array.isArray(parsed.favorites)) {
    for (let i = 0; i < parsed.favorites.length; i += 1) {
      const f = parsed.favorites[i];
      if (!f || typeof f !== 'object') continue;
      const label = String(f.label || '').trim().slice(0, 28);
      const amount = roundMoney(f.amount);
      if (!label || !Number.isFinite(amount) || amount <= 0 || amount > 1e9) continue;
      const rawId = String(f.id || '').trim();
      const id = /^fav_[A-Za-z0-9_-]{1,59}$/.test(rawId) ? rawId : generateId('fav');
      const createdAt = sanitizeTimestamp(f.createdAt, now);
      const updatedAt = Math.max(createdAt, sanitizeTimestamp(f.updatedAt, createdAt));
      favorites.push({
        id,
        label,
        amount,
        categoryId: mapCatId(f.categoryId),
        paymentMode: VALID_PAYMENT_MODE_IDS.has(f.paymentMode) ? f.paymentMode : 'upi',
        note: String(f.note || label).slice(0, 120),
        order: Math.min(500, Math.max(0, Math.trunc(Number(f.order ?? i)))),
        createdAt,
        updatedAt
      });
    }
  }

  const rawBudget = Number(parsed.monthlyBudget);
  const monthlyBudget = Number.isFinite(rawBudget) && rawBudget > 0 && rawBudget <= 1e9
    ? roundMoney(rawBudget)
    : null;

  const counts = {
    expenses: expenses.length,
    incomes: incomes.length,
    recurring: recurring.length,
    favorites: favorites.length,
    categories: categories.length,
    total: expenses.length + incomes.length + recurring.length + favorites.length + categories.length
  };

  if (counts.total === 0 && monthlyBudget === null) {
    return { data: null, counts, error: 'No valid entries found in this backup file.' };
  }

  return {
    data: { expenses, incomes, recurring, favorites, categories, monthlyBudget },
    counts,
    error: null
  };
}

