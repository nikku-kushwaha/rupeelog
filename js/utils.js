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
