import type { JarRecord, PreferencesState, ProjectConfig, StoredBinary } from './types';
import { DEFAULT_PREFERENCES } from './types';

const DB_NAME = 'PackItUpDB';
const DB_VERSION = 2;

const STORE_JARS = 'jars';
const STORE_JAR_ASSETS = 'jarAssets';
const STORE_PROJECTS = 'projects';
const STORE_PROJECT_EDITS = 'projectEdits';
const STORE_PREFERENCES = 'preferences';
const STORE_MEDIA_BIN = 'packitup_media_bin';

export interface StoredMediaBinRecord {
  id: string;
  scope: 'project' | 'global';
  projectId: string | null;
  name: string;
  originalFileName: string;
  kind: 'image' | 'audio' | 'video';
  mimeType: string;
  sizeBytes: number;
  width?: number;
  height?: number;
  durationSec?: number;
  thumbnailDataUrl?: string;
  waveformPeaks?: number[];
  blob?: Blob;
  nativePath?: string;
  parentId?: string;
  inSec?: number;
  outSec?: number;
  createdAt: number;
}

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_JARS)) {
        db.createObjectStore(STORE_JARS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_JAR_ASSETS)) {
        const s = db.createObjectStore(STORE_JAR_ASSETS, { keyPath: 'key' });
        s.createIndex('ownerId', 'ownerId', { unique: false });
      }
      if (!db.objectStoreNames.contains(STORE_PROJECTS)) {
        db.createObjectStore(STORE_PROJECTS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_PROJECT_EDITS)) {
        const s = db.createObjectStore(STORE_PROJECT_EDITS, { keyPath: 'key' });
        s.createIndex('ownerId', 'ownerId', { unique: false });
      }
      if (!db.objectStoreNames.contains(STORE_PREFERENCES)) {
        db.createObjectStore(STORE_PREFERENCES, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_MEDIA_BIN)) {
        const s = db.createObjectStore(STORE_MEDIA_BIN, { keyPath: 'id' });
        s.createIndex('scope', 'scope', { unique: false });
        s.createIndex('projectId', 'projectId', { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Failed to open IndexedDB'));
  });
  return dbPromise;
}

function reqToPromise<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('IndexedDB request failed'));
  });
}

function txDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('IndexedDB transaction failed'));
    tx.onabort = () => reject(tx.error ?? new Error('IndexedDB transaction aborted'));
  });
}

export async function getAllJars(): Promise<JarRecord[]> {
  const db = await openDb();
  const tx = db.transaction(STORE_JARS, 'readonly');
  const rows = await reqToPromise(tx.objectStore(STORE_JARS).getAll() as IDBRequest<JarRecord[]>);
  return rows.sort((a, b) => b.importedAt - a.importedAt);
}

export async function putJarRecord(jar: JarRecord): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(STORE_JARS, 'readwrite');
  tx.objectStore(STORE_JARS).put(jar);
  await txDone(tx);
}

export async function deleteJar(jarId: string): Promise<void> {
  const db = await openDb();
  const tx = db.transaction([STORE_JARS, STORE_JAR_ASSETS], 'readwrite');
  tx.objectStore(STORE_JARS).delete(jarId);
  const idx = tx.objectStore(STORE_JAR_ASSETS).index('ownerId');
  const keys = await reqToPromise(idx.getAllKeys(jarId));
  const store = tx.objectStore(STORE_JAR_ASSETS);
  for (const k of keys) {
    store.delete(k);
  }
  await txDone(tx);
}

export async function putJarAssetsBatch(assets: StoredBinary[]): Promise<void> {
  if (assets.length === 0) return;
  const db = await openDb();
  const tx = db.transaction(STORE_JAR_ASSETS, 'readwrite');
  const store = tx.objectStore(STORE_JAR_ASSETS);
  for (const a of assets) {
    store.put(a);
  }
  await txDone(tx);
}

export async function getJarAsset(jarId: string, path: string): Promise<StoredBinary | undefined> {
  const db = await openDb();
  const tx = db.transaction(STORE_JAR_ASSETS, 'readonly');
  return reqToPromise(
    tx.objectStore(STORE_JAR_ASSETS).get(`${jarId}::${path}`) as IDBRequest<StoredBinary | undefined>
  );
}

export interface AssetIndexEntry {
  path: string;
  mimeType: string;
  sizeBytes: number;
  width?: number;
  height?: number;
}

export async function getJarAssetIndex(jarId: string): Promise<AssetIndexEntry[]> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_JAR_ASSETS, 'readonly');
    const idx = tx.objectStore(STORE_JAR_ASSETS).index('ownerId');
    const out: AssetIndexEntry[] = [];
    const cursorReq = idx.openCursor(IDBKeyRange.only(jarId));
    cursorReq.onsuccess = () => {
      const cursor = cursorReq.result;
      if (cursor) {
        const val = cursor.value as StoredBinary;
        out.push({
          path: val.path,
          mimeType: val.mimeType,
          sizeBytes: val.data.byteLength,
          width: val.width,
          height: val.height,
        });
        cursor.continue();
      } else {
        resolve(out);
      }
    };
    cursorReq.onerror = () => reject(cursorReq.error ?? new Error('Cursor failed'));
  });
}

export async function getAllProjects(): Promise<ProjectConfig[]> {
  const db = await openDb();
  const tx = db.transaction(STORE_PROJECTS, 'readonly');
  const rows = await reqToPromise(
    tx.objectStore(STORE_PROJECTS).getAll() as IDBRequest<ProjectConfig[]>
  );
  return rows.sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function putProject(project: ProjectConfig): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(STORE_PROJECTS, 'readwrite');
  tx.objectStore(STORE_PROJECTS).put(project);
  await txDone(tx);
}

export async function deleteProject(projectId: string): Promise<void> {
  const db = await openDb();
  const tx = db.transaction([STORE_PROJECTS, STORE_PROJECT_EDITS], 'readwrite');
  tx.objectStore(STORE_PROJECTS).delete(projectId);
  const idx = tx.objectStore(STORE_PROJECT_EDITS).index('ownerId');
  const keys = await reqToPromise(idx.getAllKeys(projectId));
  const store = tx.objectStore(STORE_PROJECT_EDITS);
  for (const k of keys) {
    store.delete(k);
  }
  await txDone(tx);
}

export async function putProjectEdit(edit: StoredBinary): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(STORE_PROJECT_EDITS, 'readwrite');
  tx.objectStore(STORE_PROJECT_EDITS).put(edit);
  await txDone(tx);
}

export async function putProjectEditsBatch(edits: StoredBinary[]): Promise<void> {
  if (edits.length === 0) return;
  const db = await openDb();
  const tx = db.transaction(STORE_PROJECT_EDITS, 'readwrite');
  const store = tx.objectStore(STORE_PROJECT_EDITS);
  for (const e of edits) store.put(e);
  await txDone(tx);
}

export async function deleteProjectEdit(projectId: string, path: string): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(STORE_PROJECT_EDITS, 'readwrite');
  tx.objectStore(STORE_PROJECT_EDITS).delete(`${projectId}::${path}`);
  await txDone(tx);
}

export async function getProjectEdits(projectId: string): Promise<StoredBinary[]> {
  const db = await openDb();
  const tx = db.transaction(STORE_PROJECT_EDITS, 'readonly');
  const idx = tx.objectStore(STORE_PROJECT_EDITS).index('ownerId');
  return reqToPromise(idx.getAll(projectId) as IDBRequest<StoredBinary[]>);
}

export async function getPreferences(): Promise<PreferencesState> {
  try {
    const db = await openDb();
    const tx = db.transaction(STORE_PREFERENCES, 'readonly');
    const row = await reqToPromise(
      tx.objectStore(STORE_PREFERENCES).get('global') as IDBRequest<
        ({ id: string } & PreferencesState) | undefined
      >
    );
    if (!row) return { ...DEFAULT_PREFERENCES };
    return {
      ...DEFAULT_PREFERENCES,
      ...row,
    };
  } catch {
    return { ...DEFAULT_PREFERENCES };
  }
}

export async function savePreferences(prefs: PreferencesState): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(STORE_PREFERENCES, 'readwrite');
  tx.objectStore(STORE_PREFERENCES).put({ id: 'global', ...prefs });
  await txDone(tx);
}

// Media Bin store — strictly isolated from project edits and exports
export async function getAllMediaBinRecords(): Promise<StoredMediaBinRecord[]> {
  const db = await openDb();
  const tx = db.transaction(STORE_MEDIA_BIN, 'readonly');
  const rows = await reqToPromise(
    tx.objectStore(STORE_MEDIA_BIN).getAll() as IDBRequest<StoredMediaBinRecord[]>
  );
  return rows.sort((a, b) => b.createdAt - a.createdAt);
}

export async function putMediaBinRecord(rec: StoredMediaBinRecord): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(STORE_MEDIA_BIN, 'readwrite');
  tx.objectStore(STORE_MEDIA_BIN).put(rec);
  await txDone(tx);
}

export async function deleteMediaBinRecord(id: string): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(STORE_MEDIA_BIN, 'readwrite');
  tx.objectStore(STORE_MEDIA_BIN).delete(id);
  await txDone(tx);
}

export async function clearMediaBinRecords(
  scope: 'project' | 'global',
  projectId: string | null
): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(STORE_MEDIA_BIN, 'readwrite');
  const store = tx.objectStore(STORE_MEDIA_BIN);
  const all = await reqToPromise(store.getAll() as IDBRequest<StoredMediaBinRecord[]>);
  for (const r of all) {
    if (scope === 'global' && r.scope === 'global') {
      store.delete(r.id);
    } else if (scope === 'project' && r.scope === 'project' && r.projectId === projectId) {
      store.delete(r.id);
    }
  }
  await txDone(tx);
}
