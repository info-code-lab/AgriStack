const DB_NAME = 'farmer_id_studio_local';
const DB_VERSION = 1;

export const STORES = {
  APP_SETTINGS: 'app_settings',
  TEMPLATES: 'templates',
  TEMPLATE_ASSETS: 'template_assets',
  USER_PREFERENCES: 'user_preferences',
  ENCRYPTED_PROJECTS: 'encrypted_projects',
} as const;

export type StoreName = (typeof STORES)[keyof typeof STORES];

let dbPromise: Promise<IDBDatabase> | null = null;

export function isIndexedDbAvailable(): boolean {
  return typeof indexedDB !== 'undefined';
}

export function openLocalDatabase(): Promise<IDBDatabase> {
  if (!isIndexedDbAvailable()) {
    return Promise.reject(new Error('IndexedDB is unavailable in this environment.'));
  }
  if (dbPromise) return dbPromise;

  dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORES.APP_SETTINGS)) {
        db.createObjectStore(STORES.APP_SETTINGS, {keyPath: 'key'});
      }
      if (!db.objectStoreNames.contains(STORES.TEMPLATES)) {
        db.createObjectStore(STORES.TEMPLATES, {keyPath: 'templateId'});
      }
      if (!db.objectStoreNames.contains(STORES.TEMPLATE_ASSETS)) {
        db.createObjectStore(STORES.TEMPLATE_ASSETS, {keyPath: 'assetId'});
      }
      if (!db.objectStoreNames.contains(STORES.USER_PREFERENCES)) {
        db.createObjectStore(STORES.USER_PREFERENCES, {keyPath: 'key'});
      }
      if (!db.objectStoreNames.contains(STORES.ENCRYPTED_PROJECTS)) {
        db.createObjectStore(STORES.ENCRYPTED_PROJECTS, {keyPath: 'projectId'});
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => {
      dbPromise = null;
      reject(request.error ?? new Error('Failed to open local IndexedDB.'));
    };
  });

  return dbPromise;
}

export async function idbGet<T>(storeName: StoreName, key: IDBValidKey): Promise<T | undefined> {
  const db = await openLocalDatabase();
  return new Promise<T | undefined>((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    const req = tx.objectStore(storeName).get(key);
    req.onsuccess = () => resolve(req.result as T | undefined);
    req.onerror = () => reject(req.error);
  });
}

export async function idbGetAll<T>(storeName: StoreName): Promise<T[]> {
  const db = await openLocalDatabase();
  return new Promise<T[]>((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    const req = tx.objectStore(storeName).getAll();
    req.onsuccess = () => resolve((req.result as T[]) ?? []);
    req.onerror = () => reject(req.error);
  });
}

export async function idbPut<T>(storeName: StoreName, value: T): Promise<void> {
  const db = await openLocalDatabase();
  return new Promise<void>((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    tx.objectStore(storeName).put(value);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function idbDelete(storeName: StoreName, key: IDBValidKey): Promise<void> {
  const db = await openLocalDatabase();
  return new Promise<void>((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    tx.objectStore(storeName).delete(key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function idbClearStore(storeName: StoreName): Promise<void> {
  const db = await openLocalDatabase();
  return new Promise<void>((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    tx.objectStore(storeName).clear();
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function getLocalStorageInspection(): Promise<{
  databaseName: string;
  templateCount: number;
  assetCount: number;
  encryptedProjectCount: number;
  hasSettings: boolean;
}> {
  if (!isIndexedDbAvailable()) {
    return {
      databaseName: DB_NAME,
      templateCount: 0,
      assetCount: 0,
      encryptedProjectCount: 0,
      hasSettings: false,
    };
  }
  const [templates, assets, encrypted, settings] = await Promise.all([
    idbGetAll(STORES.TEMPLATES),
    idbGetAll(STORES.TEMPLATE_ASSETS),
    idbGetAll(STORES.ENCRYPTED_PROJECTS),
    idbGet(STORES.APP_SETTINGS, 'default'),
  ]);
  return {
    databaseName: DB_NAME,
    templateCount: templates.length,
    assetCount: assets.length,
    encryptedProjectCount: encrypted.length,
    hasSettings: Boolean(settings),
  };
}
