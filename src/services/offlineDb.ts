import { doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import { getDownloadURL, ref, uploadString } from 'firebase/storage';
import { db, storage } from '../firebase';

const DB_NAME = 'brandkrafte-offline-db';
const DB_VERSION = 1;
const STORE_STATE = 'appState';
const STORE_DRAFTS = 'formDrafts';
const STORE_UPLOADS = 'uploadQueue';

export interface QueuedUploadItem {
  id: string;
  ownerId: string;
  docPath: string; // e.g. users/{uid}/expenses/{id} or users/{uid}
  fieldName: string; // e.g. proofImage or logoDataUrl
  storagePath: string;
  dataUrl: string;
  createdAt: number;
}

type QueueListener = (count: number) => void;
const queueListeners = new Set<QueueListener>();

function openOfflineDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const database = req.result;
        if (!database.objectStoreNames.contains(STORE_STATE)) {
          database.createObjectStore(STORE_STATE);
        }
        if (!database.objectStoreNames.contains(STORE_DRAFTS)) {
          database.createObjectStore(STORE_DRAFTS);
        }
        if (!database.objectStoreNames.contains(STORE_UPLOADS)) {
          database.createObjectStore(STORE_UPLOADS, { keyPath: 'id' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function idbGet<T>(storeName: string, key: string): Promise<T | null> {
  const database = await openOfflineDb();
  if (!database) return null;
  return new Promise((resolve) => {
    try {
      const tx = database.transaction(storeName, 'readonly');
      const req = tx.objectStore(storeName).get(key);
      req.onsuccess = () => resolve((req.result as T) ?? null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function idbPut(storeName: string, key: string, value: unknown): Promise<void> {
  const database = await openOfflineDb();
  if (!database) return;
  return new Promise((resolve) => {
    try {
      const tx = database.transaction(storeName, 'readwrite');
      tx.objectStore(storeName).put(value, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

async function idbDelete(storeName: string, key: string): Promise<void> {
  const database = await openOfflineDb();
  if (!database) return;
  return new Promise((resolve) => {
    try {
      const tx = database.transaction(storeName, 'readwrite');
      tx.objectStore(storeName).delete(key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

// ---------- App State Persistence (Restores exact page on reload/reopen) ----------
export async function saveActiveModuleId(moduleId: string): Promise<void> {
  await idbPut(STORE_STATE, 'activeModule', moduleId);
}

export async function loadActiveModuleId(): Promise<string | null> {
  return idbGet<string>(STORE_STATE, 'activeModule');
}

// ---------- Unsaved Form Draft Persistence (IndexedDB, never localStorage) ----------
export async function saveFormDraft<T>(formKey: string, draft: T): Promise<void> {
  await idbPut(STORE_DRAFTS, formKey, {
    data: draft,
    updatedAt: Date.now(),
  });
}

export async function loadFormDraft<T>(formKey: string): Promise<T | null> {
  const record = await idbGet<{ data: T; updatedAt: number }>(STORE_DRAFTS, formKey);
  return record ? record.data : null;
}

export async function clearFormDraft(formKey: string): Promise<void> {
  await idbDelete(STORE_DRAFTS, formKey);
}

// ---------- Offline Photo / Document Upload Queue (IndexedDB -> Firebase Storage) ----------
export function subscribeUploadQueueCount(listener: QueueListener): () => void {
  queueListeners.add(listener);
  void getQueuedUploadCount().then((c) => listener(c));
  return () => {
    queueListeners.delete(listener);
  };
}

async function emitQueueCount(): Promise<void> {
  const count = await getQueuedUploadCount();
  queueListeners.forEach((fn) => fn(count));
}

export async function getQueuedUploads(): Promise<QueuedUploadItem[]> {
  const database = await openOfflineDb();
  if (!database) return [];
  return new Promise((resolve) => {
    try {
      const tx = database.transaction(STORE_UPLOADS, 'readonly');
      const req = tx.objectStore(STORE_UPLOADS).getAll();
      req.onsuccess = () => resolve((req.result as QueuedUploadItem[]) || []);
      req.onerror = () => resolve([]);
    } catch {
      resolve([]);
    }
  });
}

export async function getQueuedUploadCount(): Promise<number> {
  const items = await getQueuedUploads();
  return items.length;
}

export async function enqueueOfflineUpload(item: Omit<QueuedUploadItem, 'id' | 'createdAt'>): Promise<void> {
  const database = await openOfflineDb();
  if (!database) return;
  const fullItem: QueuedUploadItem = {
    ...item,
    id: `upl_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    createdAt: Date.now(),
  };
  await new Promise<void>((resolve) => {
    try {
      const tx = database.transaction(STORE_UPLOADS, 'readwrite');
      tx.objectStore(STORE_UPLOADS).put(fullItem);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
  await emitQueueCount();
}

let processingQueue = false;

export async function processOfflineUploadQueue(ownerId?: string): Promise<number> {
  if (processingQueue) return 0;
  if (typeof navigator !== 'undefined' && !navigator.onLine) return 0;

  processingQueue = true;
  let uploaded = 0;

  try {
    const items = await getQueuedUploads();
    const targetItems = ownerId ? items.filter((i) => i.ownerId === ownerId) : items;

    for (const item of targetItems) {
      if (typeof navigator !== 'undefined' && !navigator.onLine) break;
      try {
        const storageRef = ref(storage, item.storagePath);
        await uploadString(storageRef, item.dataUrl, 'data_url');
        const downloadUrl = await getDownloadURL(storageRef);

        const parts = item.docPath.split('/');
        if (parts.length >= 2 && parts.length % 2 === 0) {
          const [col, firstId, ...rest] = parts;
          await updateDoc(doc(db, col, firstId, ...rest), {
            [item.fieldName]: downloadUrl,
            updatedAt: serverTimestamp(),
          });
        }
        await idbDelete(STORE_UPLOADS, item.id);
        uploaded += 1;
      } catch (err) {
        const code =
          err && typeof err === 'object' && 'code' in err
            ? String((err as { code: unknown }).code)
            : '';
        // If Firebase Storage is not enabled/configured or denies access, the compressed
        // dataUrl is already durably stored in Firestore's offline cache — drop the queue
        // item so it never loops endlessly.
        if (
          code === 'storage/unauthorized' ||
          code === 'storage/bucket-not-found' ||
          code === 'storage/project-not-found' ||
          code === 'storage/invalid-argument'
        ) {
          await idbDelete(STORE_UPLOADS, item.id);
        }
      }
    }
  } finally {
    processingQueue = false;
    await emitQueueCount();
  }

  return uploaded;
}
