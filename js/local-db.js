import { DEFAULT_CATEGORIES, PAYMENT_MODES, roundMoney } from './utils.js';

const LOCAL_DB_NAME = 'rupeelog_local_v1';
const LOCAL_DB_VERSION = 1;
const LS_PREFIX = 'rupeelog_local_fb_';
const VALID_MODES = new Set(PAYMENT_MODES.map((m) => m.id));

let localDb = null;
let useFallback = false;

function hasIndexedDB() {
  try {
    return typeof indexedDB !== 'undefined' && indexedDB !== null;
  } catch {
    return false;
  }
}

function readLs(storeName) {
  try {
    const raw = localStorage.getItem(`${LS_PREFIX}${storeName}`);
    if (!raw) return storeName === 'settings' ? {} : [];
    return JSON.parse(raw);
  } catch {
    return storeName === 'settings' ? {} : [];
  }
}

function writeLs(storeName, data) {
  try {
    localStorage.setItem(`${LS_PREFIX}${storeName}`, JSON.stringify(data));
  } catch (err) {
    console.warn('localStorage write failed:', err);
  }
}

function reqToPromise(req) {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function txDone(tx) {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error('IndexedDB transaction aborted'));
  });
}

function openLocalDB() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(LOCAL_DB_NAME, LOCAL_DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      for (const name of ['expenses', 'incomes', 'recurring', 'favorites', 'categories']) {
        if (!db.objectStoreNames.contains(name)) {
          db.createObjectStore(name, { keyPath: 'id' });
        }
      }
      if (!db.objectStoreNames.contains('settings')) {
        db.createObjectStore('settings', { keyPath: 'key' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function sortCategories(items) {
  return [...items].sort((a, b) => {
    if (a.id === 'other' && b.id !== 'other') return 1;
    if (b.id === 'other' && a.id !== 'other') return -1;
    return (a.order ?? 999) - (b.order ?? 999);
  });
}

export async function initLocalDB() {
  if (localDb || useFallback) return;

  if (!hasIndexedDB()) {
    useFallback = true;
    seedFallbackCategories();
    return;
  }

  try {
    localDb = await openLocalDB();
    const existing = await getAllLocal('categories');
    const existingIds = new Set(existing.map((c) => c.id));
    const missing = DEFAULT_CATEGORIES.filter((c) => !existingIds.has(c.id));
    if (missing.length > 0) {
      const tx = localDb.transaction('categories', 'readwrite');
      const store = tx.objectStore('categories');
      const now = Math.trunc(Date.now());
      for (const cat of missing) {
        store.put({ ...cat, createdAt: now, updatedAt: now });
      }
      await txDone(tx);
    }
  } catch (err) {
    console.warn('IndexedDB unavailable, using localStorage fallback:', err);
    useFallback = true;
    seedFallbackCategories();
  }
}

function seedFallbackCategories() {
  const existing = readLs('categories');
  const existingIds = new Set((Array.isArray(existing) ? existing : []).map((c) => c.id));
  const missing = DEFAULT_CATEGORIES.filter((c) => !existingIds.has(c.id));
  if (missing.length > 0) {
    const now = Math.trunc(Date.now());
    const merged = [
      ...(Array.isArray(existing) ? existing : []),
      ...missing.map((c) => ({ ...c, createdAt: now, updatedAt: now }))
    ];
    writeLs('categories', merged);
  }
}

export async function requestPersistentStorage() {
  try {
    if (navigator.storage && typeof navigator.storage.persist === 'function') {
      const already = await navigator.storage.persisted();
      if (!already) return await navigator.storage.persist();
      return true;
    }
  } catch {
    // Ignore on unsupported browsers
  }
  return false;
}

export async function getAllLocal(storeName) {
  if (useFallback) {
    const raw = readLs(storeName);
    if (!Array.isArray(raw)) return [];
    return storeName === 'categories' ? sortCategories(raw) : raw;
  }
  const tx = localDb.transaction(storeName, 'readonly');
  const items = (await reqToPromise(tx.objectStore(storeName).getAll())) || [];
  return storeName === 'categories' ? sortCategories(items) : items;
}

export async function putLocal(storeName, item) {
  if (useFallback) {
    const list = readLs(storeName);
    const next = Array.isArray(list) ? [...list] : [];
    const idx = next.findIndex((i) => i.id === item.id);
    if (idx >= 0) next[idx] = { ...item };
    else next.push({ ...item });
    writeLs(storeName, next);
    return item;
  }
  const tx = localDb.transaction(storeName, 'readwrite');
  tx.objectStore(storeName).put(item);
  await txDone(tx);
  return item;
}

export async function deleteLocal(storeName, id) {
  if (useFallback) {
    const list = readLs(storeName);
    writeLs(storeName, (Array.isArray(list) ? list : []).filter((i) => i.id !== id));
    return;
  }
  const tx = localDb.transaction(storeName, 'readwrite');
  tx.objectStore(storeName).delete(id);
  await txDone(tx);
}

export async function deleteLocalCategory(catId, fallbackSlug = 'other') {
  const expenses = await getAllLocal('expenses');
  const now = Math.trunc(Date.now());
  for (const exp of expenses) {
    if (exp.categoryId === catId) {
      await putLocal('expenses', { ...exp, categoryId: fallbackSlug, updatedAt: now });
    }
  }
  await deleteLocal('categories', catId);
}

export async function getLocalSetting(key, defaultValue = null) {
  if (useFallback) {
    const settings = readLs('settings');
    return Object.prototype.hasOwnProperty.call(settings, key) ? settings[key] : defaultValue;
  }
  const tx = localDb.transaction('settings', 'readonly');
  const record = await reqToPromise(tx.objectStore('settings').get(key));
  return record ? record.value : defaultValue;
}

export async function setLocalSetting(key, value) {
  if (useFallback) {
    const settings = readLs('settings');
    settings[key] = value;
    writeLs('settings', settings);
    return;
  }
  const tx = localDb.transaction('settings', 'readwrite');
  tx.objectStore('settings').put({ key, value });
  await txDone(tx);
}

export async function loadAllLocalSnapshot() {
  await initLocalDB();
  const [expenses, incomes, recurring, favorites, categories, budget, installHintDismissed] =
    await Promise.all([
      getAllLocal('expenses'),
      getAllLocal('incomes'),
      getAllLocal('recurring'),
      getAllLocal('favorites'),
      getAllLocal('categories'),
      getLocalSetting('monthlyBudget', null),
      getLocalSetting('installHintDismissed', false)
    ]);

  return {
    expenses: expenses.map((e) => ({
      ...e,
      type: 'expense',
      amount: roundMoney(e.amount),
      paymentMode: VALID_MODES.has(e.paymentMode) ? e.paymentMode : 'upi'
    })),
    incomes: incomes.map((i) => ({
      ...i,
      type: 'income',
      amount: roundMoney(i.amount),
      paymentMode: VALID_MODES.has(i.paymentMode) ? i.paymentMode : 'upi'
    })),
    recurring: recurring.sort((a, b) => (a.dayOfMonth ?? 1) - (b.dayOfMonth ?? 1)),
    favorites: favorites.sort((a, b) => (a.order ?? 0) - (b.order ?? 0)),
    categories: categories.length ? sortCategories(categories) : DEFAULT_CATEGORIES.map((c) => ({ ...c })),
    budget: budget && Number(budget) > 0 ? roundMoney(budget) : null,
    installHintDismissed: Boolean(installHintDismissed)
  };
}

export async function clearLocalUserData() {
  await initLocalDB();
  if (useFallback) {
    for (const name of ['expenses', 'incomes', 'recurring', 'favorites']) {
      writeLs(name, []);
    }
    const cats = readLs('categories');
    writeLs('categories', (Array.isArray(cats) ? cats : []).filter((c) => c.isDefault));
    const settings = readLs('settings');
    settings.monthlyBudget = null;
    writeLs('settings', settings);
    return;
  }
  const allCats = await getAllLocal('categories');
  const tx = localDb.transaction(['expenses', 'incomes', 'recurring', 'favorites', 'categories', 'settings'], 'readwrite');
  for (const name of ['expenses', 'incomes', 'recurring', 'favorites']) {
    tx.objectStore(name).clear();
  }
  const catStore = tx.objectStore('categories');
  for (const cat of allCats) {
    if (!cat.isDefault) catStore.delete(cat.id);
  }
  tx.objectStore('settings').put({ key: 'monthlyBudget', value: null });
  await txDone(tx);
}

export async function countLocalRecords() {
  const snap = await loadAllLocalSnapshot();
  const customCats = snap.categories.filter((c) => !c.isDefault).length;
  return {
    expenses: snap.expenses.length,
    incomes: snap.incomes.length,
    recurring: snap.recurring.length,
    favorites: snap.favorites.length,
    customCategories: customCats,
    total: snap.expenses.length + snap.incomes.length + snap.recurring.length + snap.favorites.length + customCats,
    snapshot: snap
  };
}

export async function putManyLocal(storeName, items) {
  await initLocalDB();
  if (!Array.isArray(items) || items.length === 0) return 0;
  if (useFallback) {
    const existing = readLs(storeName);
    const map = new Map((Array.isArray(existing) ? existing : []).map((i) => [i.id, i]));
    for (const item of items) map.set(item.id, item);
    writeLs(storeName, Array.from(map.values()));
    return items.length;
  }
  const tx = localDb.transaction(storeName, 'readwrite');
  const store = tx.objectStore(storeName);
  for (const item of items) {
    store.put(item);
  }
  await txDone(tx);
  return items.length;
}
