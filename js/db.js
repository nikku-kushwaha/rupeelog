import {
  OperationType,
  collection,
  deleteDoc,
  doc,
  getDbInstance,
  getDocs,
  handleFirestoreError,
  onSnapshot,
  query,
  setDoc,
  where,
  writeBatch
} from './firebase.js';
import { DEFAULT_CATEGORIES, PAYMENT_MODES, roundMoney } from './utils.js';

const VALID_MODES = new Set(PAYMENT_MODES.map((m) => m.id));

function normalizeMode(mode) {
  return VALID_MODES.has(mode) ? mode : 'upi';
}

function getCategoryDocId(uid, cat) {
  if (cat.docId) return cat.docId;
  return cat.isDefault ? `${uid}__${cat.id}` : cat.id;
}

function normalizeExpense(docSnap) {
  const d = docSnap.data();
  const now = Date.now();
  return {
    id: docSnap.id,
    type: 'expense',
    ownerId: d.ownerId,
    amount: roundMoney(d.amount),
    categoryId: String(d.categoryId || 'other'),
    paymentMode: normalizeMode(d.paymentMode),
    date: String(d.date || ''),
    note: String(d.note || ''),
    createdAt: Math.trunc(Number(d.createdAt ?? now)),
    updatedAt: Math.trunc(Number(d.updatedAt ?? now)),
    hasPendingWrites: Boolean(docSnap.metadata?.hasPendingWrites)
  };
}

function normalizeIncome(docSnap) {
  const d = docSnap.data();
  const now = Date.now();
  return {
    id: docSnap.id,
    type: 'income',
    ownerId: d.ownerId,
    amount: roundMoney(d.amount),
    source: String(d.source || 'salary'),
    paymentMode: normalizeMode(d.paymentMode),
    date: String(d.date || ''),
    note: String(d.note || ''),
    createdAt: Math.trunc(Number(d.createdAt ?? now)),
    updatedAt: Math.trunc(Number(d.updatedAt ?? now)),
    hasPendingWrites: Boolean(docSnap.metadata?.hasPendingWrites)
  };
}

function normalizeRecurring(docSnap) {
  const d = docSnap.data();
  const now = Date.now();
  return {
    id: docSnap.id,
    ownerId: d.ownerId,
    title: String(d.title || ''),
    amount: roundMoney(d.amount),
    categoryId: String(d.categoryId || 'other'),
    paymentMode: normalizeMode(d.paymentMode),
    dayOfMonth: Math.min(31, Math.max(1, Math.trunc(Number(d.dayOfMonth ?? 1)))),
    note: String(d.note || ''),
    lastPaidMonth: String(d.lastPaidMonth || ''),
    active: d.active !== false,
    createdAt: Math.trunc(Number(d.createdAt ?? now)),
    updatedAt: Math.trunc(Number(d.updatedAt ?? now))
  };
}

function normalizeFavorite(docSnap) {
  const d = docSnap.data();
  const now = Date.now();
  return {
    id: docSnap.id,
    ownerId: d.ownerId,
    label: String(d.label || ''),
    amount: roundMoney(d.amount),
    categoryId: String(d.categoryId || 'other'),
    paymentMode: normalizeMode(d.paymentMode),
    note: String(d.note || ''),
    order: Math.trunc(Number(d.order ?? 0)),
    createdAt: Math.trunc(Number(d.createdAt ?? now)),
    updatedAt: Math.trunc(Number(d.updatedAt ?? now))
  };
}

function normalizeCategory(docSnap) {
  const d = docSnap.data();
  const now = Date.now();
  return {
    id: String(d.slug || docSnap.id),
    docId: docSnap.id,
    ownerId: d.ownerId,
    name: String(d.name || 'Other'),
    color: String(d.color || '#64748B'),
    icon: String(d.icon || 'tag'),
    isDefault: Boolean(d.isDefault),
    order: Number(d.order ?? 999),
    createdAt: Math.trunc(Number(d.createdAt ?? now)),
    updatedAt: Math.trunc(Number(d.updatedAt ?? now))
  };
}

export async function ensureDefaultCategories(uid) {
  const db = getDbInstance();
  const catCol = collection(db, 'categories');
  const q = query(catCol, where('ownerId', '==', uid));
  let snap;
  try {
    snap = await getDocs(q);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'categories');
  }

  const existingSlugs = new Set(snap.docs.map((d) => String(d.data().slug || d.id)));
  const missing = DEFAULT_CATEGORIES.filter((cat) => !existingSlugs.has(cat.id));
  if (missing.length === 0) return;

  const batch = writeBatch(db);
  const now = Date.now();
  for (const cat of missing) {
    const docId = `${uid}__${cat.id}`;
    const ref = doc(db, 'categories', docId);
    batch.set(ref, {
      ownerId: uid,
      slug: cat.id,
      name: cat.name,
      color: cat.color,
      icon: cat.icon,
      isDefault: true,
      order: cat.order,
      createdAt: now,
      updatedAt: now
    });
  }
  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'categories');
  }
}

export function subscribeUserData(
  uid,
  { onExpenses, onIncomes, onRecurring, onFavorites, onCategories, onSettings, onSyncMeta } = {}
) {
  const db = getDbInstance();
  const metaState = {
    expenses: { pending: false, fromCache: false },
    incomes: { pending: false, fromCache: false },
    recurring: { pending: false, fromCache: false },
    favorites: { pending: false, fromCache: false },
    categories: { pending: false, fromCache: false },
    settings: { pending: false, fromCache: false }
  };

  function emitSyncMeta(key, snapshotMeta) {
    metaState[key] = {
      pending: Boolean(snapshotMeta?.hasPendingWrites),
      fromCache: Boolean(snapshotMeta?.fromCache)
    };
    const anyPending = Object.values(metaState).some((m) => m.pending);
    const anyCache = Object.values(metaState).some((m) => m.fromCache);
    onSyncMeta?.({ hasPendingWrites: anyPending, fromCache: anyCache });
  }

  const unsubs = [];

  unsubs.push(
    onSnapshot(
      query(collection(db, 'expenses'), where('ownerId', '==', uid)),
      { includeMetadataChanges: true },
      (snap) => {
        emitSyncMeta('expenses', snap.metadata);
        onExpenses?.(snap.docs.map(normalizeExpense));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'expenses')
    )
  );

  unsubs.push(
    onSnapshot(
      query(collection(db, 'incomes'), where('ownerId', '==', uid)),
      { includeMetadataChanges: true },
      (snap) => {
        emitSyncMeta('incomes', snap.metadata);
        onIncomes?.(snap.docs.map(normalizeIncome));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'incomes')
    )
  );

  unsubs.push(
    onSnapshot(
      query(collection(db, 'recurring'), where('ownerId', '==', uid)),
      { includeMetadataChanges: true },
      (snap) => {
        emitSyncMeta('recurring', snap.metadata);
        const items = snap.docs
          .map(normalizeRecurring)
          .sort((a, b) => a.dayOfMonth - b.dayOfMonth || a.title.localeCompare(b.title));
        onRecurring?.(items);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'recurring')
    )
  );

  unsubs.push(
    onSnapshot(
      query(collection(db, 'favorites'), where('ownerId', '==', uid)),
      { includeMetadataChanges: true },
      (snap) => {
        emitSyncMeta('favorites', snap.metadata);
        const items = snap.docs
          .map(normalizeFavorite)
          .sort((a, b) => a.order - b.order || a.createdAt - b.createdAt);
        onFavorites?.(items);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'favorites')
    )
  );

  unsubs.push(
    onSnapshot(
      query(collection(db, 'categories'), where('ownerId', '==', uid)),
      { includeMetadataChanges: true },
      (snap) => {
        emitSyncMeta('categories', snap.metadata);
        const items = snap.docs
          .map(normalizeCategory)
          .sort((a, b) => {
            if (a.id === 'other' && b.id !== 'other') return 1;
            if (b.id === 'other' && a.id !== 'other') return -1;
            return (a.order ?? 999) - (b.order ?? 999);
          });
        if (items.length > 0) {
          onCategories?.(items);
        }
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'categories')
    )
  );

  unsubs.push(
    onSnapshot(
      doc(db, 'settings', uid),
      { includeMetadataChanges: true },
      (snap) => {
        emitSyncMeta('settings', snap.metadata);
        onSettings?.(snap.exists() ? snap.data() : null);
      },
      (err) => handleFirestoreError(err, OperationType.GET, `settings/${uid}`)
    )
  );

  return () => {
    for (const unsub of unsubs) unsub();
  };
}

export async function putExpense(uid, expense) {
  const db = getDbInstance();
  const path = `expenses/${expense.id}`;
  const now = Math.trunc(Date.now());
  const createdAt = Math.trunc(Number(expense.createdAt ?? now));
  const payload = {
    ownerId: uid,
    amount: roundMoney(expense.amount),
    categoryId: String(expense.categoryId || 'other').slice(0, 128),
    paymentMode: normalizeMode(expense.paymentMode),
    date: String(expense.date || ''),
    note: String(expense.note || '').slice(0, 120),
    createdAt,
    updatedAt: Math.max(now, createdAt)
  };
  try {
    await setDoc(doc(db, 'expenses', expense.id), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
  return { id: expense.id, type: 'expense', ...payload };
}

export async function batchImportExpenses(uid, items) {
  const db = getDbInstance();
  const CHUNK_SIZE = 400;
  let imported = 0;
  try {
    for (let i = 0; i < items.length; i += CHUNK_SIZE) {
      const batch = writeBatch(db);
      const now = Math.trunc(Date.now());
      for (const item of items.slice(i, i + CHUNK_SIZE)) {
        const ref = doc(db, 'expenses', item.id);
        batch.set(ref, {
          ownerId: uid,
          amount: roundMoney(item.amount),
          categoryId: String(item.categoryId || 'other').slice(0, 128),
          paymentMode: normalizeMode(item.paymentMode),
          date: String(item.date || ''),
          note: String(item.note || '').slice(0, 120),
          createdAt: now,
          updatedAt: now
        });
        imported += 1;
      }
      await batch.commit();
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'expenses');
  }
  return imported;
}

export async function deleteExpense(id) {
  const db = getDbInstance();
  try {
    await deleteDoc(doc(db, 'expenses', id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `expenses/${id}`);
  }
}

export async function putIncome(uid, income) {
  const db = getDbInstance();
  const path = `incomes/${income.id}`;
  const now = Math.trunc(Date.now());
  const createdAt = Math.trunc(Number(income.createdAt ?? now));
  const payload = {
    ownerId: uid,
    amount: roundMoney(income.amount),
    source: String(income.source || 'salary').slice(0, 32),
    paymentMode: normalizeMode(income.paymentMode),
    date: String(income.date || ''),
    note: String(income.note || '').slice(0, 120),
    createdAt,
    updatedAt: Math.max(now, createdAt)
  };
  try {
    await setDoc(doc(db, 'incomes', income.id), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
  return { id: income.id, type: 'income', ...payload };
}

export async function deleteIncome(id) {
  const db = getDbInstance();
  try {
    await deleteDoc(doc(db, 'incomes', id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `incomes/${id}`);
  }
}

export async function putRecurring(uid, rec) {
  const db = getDbInstance();
  const path = `recurring/${rec.id}`;
  const now = Math.trunc(Date.now());
  const createdAt = Math.trunc(Number(rec.createdAt ?? now));
  const payload = {
    ownerId: uid,
    title: String(rec.title || '').trim().slice(0, 48),
    amount: roundMoney(rec.amount),
    categoryId: String(rec.categoryId || 'other').slice(0, 128),
    paymentMode: normalizeMode(rec.paymentMode),
    dayOfMonth: Math.min(31, Math.max(1, Math.trunc(Number(rec.dayOfMonth ?? 1)))),
    note: String(rec.note || '').slice(0, 120),
    lastPaidMonth: String(rec.lastPaidMonth || ''),
    active: rec.active !== false,
    createdAt,
    updatedAt: Math.max(now, createdAt)
  };
  try {
    await setDoc(doc(db, 'recurring', rec.id), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
  return { id: rec.id, ...payload };
}

export async function deleteRecurring(id) {
  const db = getDbInstance();
  try {
    await deleteDoc(doc(db, 'recurring', id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `recurring/${id}`);
  }
}

export async function putFavorite(uid, fav) {
  const db = getDbInstance();
  const path = `favorites/${fav.id}`;
  const now = Math.trunc(Date.now());
  const createdAt = Math.trunc(Number(fav.createdAt ?? now));
  const payload = {
    ownerId: uid,
    label: String(fav.label || '').trim().slice(0, 28),
    amount: roundMoney(fav.amount),
    categoryId: String(fav.categoryId || 'other').slice(0, 128),
    paymentMode: normalizeMode(fav.paymentMode),
    note: String(fav.note || '').slice(0, 120),
    order: Math.min(500, Math.max(0, Math.trunc(Number(fav.order ?? 0)))),
    createdAt,
    updatedAt: Math.max(now, createdAt)
  };
  try {
    await setDoc(doc(db, 'favorites', fav.id), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
  return { id: fav.id, ...payload };
}

export async function deleteFavorite(id) {
  const db = getDbInstance();
  try {
    await deleteDoc(doc(db, 'favorites', id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `favorites/${id}`);
  }
}

export async function putCategory(uid, category) {
  const db = getDbInstance();
  const docId = getCategoryDocId(uid, category);
  const path = `categories/${docId}`;
  const now = Math.trunc(Date.now());
  const createdAt = Math.trunc(Number(category.createdAt ?? now));
  const payload = {
    ownerId: uid,
    slug: String(category.id || docId).slice(0, 64),
    name: String(category.name || '').trim().slice(0, 24),
    color: String(category.color || '#64748B'),
    icon: String(category.icon || 'tag').slice(0, 32),
    isDefault: Boolean(category.isDefault),
    order: Number(category.order ?? 0),
    createdAt,
    updatedAt: Math.max(now, createdAt)
  };
  try {
    await setDoc(doc(db, 'categories', docId), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
  return { id: payload.slug, docId, ...payload };
}

export async function deleteCategory(uid, category, fallbackSlug = 'other') {
  const db = getDbInstance();
  const docId = getCategoryDocId(uid, category);
  const expQuery = query(
    collection(db, 'expenses'),
    where('ownerId', '==', uid)
  );
  let snap;
  try {
    snap = await getDocs(expQuery);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'expenses');
  }

  const affectedDocs = snap.docs.filter((expDoc) => expDoc.data().categoryId === category.id);
  const now = Math.trunc(Date.now());
  const CHUNK_SIZE = 450;

  try {
    for (let i = 0; i < affectedDocs.length; i += CHUNK_SIZE) {
      const batch = writeBatch(db);
      for (const expDoc of affectedDocs.slice(i, i + CHUNK_SIZE)) {
        const data = expDoc.data();
        const createdAt = Math.trunc(Number(data.createdAt ?? now));
        batch.set(expDoc.ref, {
          ...data,
          categoryId: fallbackSlug,
          createdAt,
          updatedAt: Math.max(now, createdAt)
        });
      }
      await batch.commit();
    }
    await deleteDoc(doc(db, 'categories', docId));
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `categories/${docId}`);
  }
  return affectedDocs.length;
}

export async function saveUserSettings(uid, partial, currentSettings = {}) {
  const db = getDbInstance();
  const path = `settings/${uid}`;
  const budgetVal = Object.prototype.hasOwnProperty.call(partial, 'monthlyBudget')
    ? partial.monthlyBudget
    : currentSettings.budget;
  const normalizedBudget = budgetVal && Number(budgetVal) > 0 ? roundMoney(budgetVal) : null;
  const theme = partial.theme === 'dark' || partial.theme === 'light'
    ? partial.theme
    : (currentSettings.theme === 'dark' ? 'dark' : 'light');
  const installHintDismissed = typeof partial.installHintDismissed === 'boolean'
    ? partial.installHintDismissed
    : Boolean(currentSettings.installHintDismissed);

  const payload = {
    ownerId: uid,
    monthlyBudget: normalizedBudget,
    theme,
    installHintDismissed,
    updatedAt: Math.trunc(Date.now())
  };

  try {
    await setDoc(doc(db, 'settings', uid), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
  return payload;
}
