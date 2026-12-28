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
import { DEFAULT_CATEGORIES, roundMoney } from './utils.js';

function getCategoryDocId(uid, cat) {
  if (cat.docId) return cat.docId;
  return cat.isDefault ? `${uid}__${cat.id}` : cat.id;
}

function normalizeExpense(docSnap) {
  const d = docSnap.data();
  const now = Date.now();
  return {
    id: docSnap.id,
    ownerId: d.ownerId,
    amount: roundMoney(d.amount),
    categoryId: String(d.categoryId || 'other'),
    date: String(d.date || ''),
    note: String(d.note || ''),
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

export function subscribeUserData(uid, { onExpenses, onCategories, onSettings } = {}) {
  const db = getDbInstance();

  const expQuery = query(collection(db, 'expenses'), where('ownerId', '==', uid));
  const unsubExpenses = onSnapshot(
    expQuery,
    (snap) => {
      const items = snap.docs.map(normalizeExpense);
      onExpenses?.(items);
    },
    (err) => handleFirestoreError(err, OperationType.LIST, 'expenses')
  );

  const catQuery = query(collection(db, 'categories'), where('ownerId', '==', uid));
  const unsubCategories = onSnapshot(
    catQuery,
    (snap) => {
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
  );

  const settingsRef = doc(db, 'settings', uid);
  const unsubSettings = onSnapshot(
    settingsRef,
    (snap) => {
      if (snap.exists()) {
        onSettings?.(snap.data());
      } else {
        onSettings?.(null);
      }
    },
    (err) => handleFirestoreError(err, OperationType.GET, `settings/${uid}`)
  );

  return () => {
    unsubExpenses();
    unsubCategories();
    unsubSettings();
  };
}

export async function putExpense(uid, expense) {
  const db = getDbInstance();
  const path = `expenses/${expense.id}`;
  const now = Date.now();
  const payload = {
    ownerId: uid,
    amount: roundMoney(expense.amount),
    categoryId: String(expense.categoryId || 'other').slice(0, 128),
    date: String(expense.date || ''),
    note: String(expense.note || '').slice(0, 120),
    createdAt: Number(expense.createdAt || now),
    updatedAt: Number(expense.updatedAt || now)
  };
  try {
    await setDoc(doc(db, 'expenses', expense.id), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
  return { id: expense.id, ...payload };
}

export async function deleteExpense(id) {
  const db = getDbInstance();
  const path = `expenses/${id}`;
  try {
    await deleteDoc(doc(db, 'expenses', id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function putCategory(uid, category) {
  const db = getDbInstance();
  const docId = getCategoryDocId(uid, category);
  const path = `categories/${docId}`;
  const now = Date.now();
  const payload = {
    ownerId: uid,
    slug: String(category.id || docId).slice(0, 64),
    name: String(category.name || '').trim().slice(0, 24),
    color: String(category.color || '#64748B'),
    icon: String(category.icon || 'tag').slice(0, 32),
    isDefault: Boolean(category.isDefault),
    order: Number(category.order ?? 0),
    createdAt: Number(category.createdAt || now),
    updatedAt: now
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
  const now = Date.now();
  const CHUNK_SIZE = 450;

  try {
    // Reassign affected expenses in chunks well below Firestore's 500-op batch limit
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
    updatedAt: Date.now()
  };

  try {
    await setDoc(doc(db, 'settings', uid), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
  return payload;
}
