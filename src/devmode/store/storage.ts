// Key/value persistence. localStorage in the browser, an in-memory map elsewhere (tests).

export interface KVStorage {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem(key: string): void
}

export function memoryStorage(): KVStorage {
  const m = new Map<string, string>()
  return {
    getItem: (k) => (m.has(k) ? m.get(k)! : null),
    setItem: (k, v) => void m.set(k, v),
    removeItem: (k) => void m.delete(k),
  }
}

export function defaultStorage(): KVStorage {
  try {
    if (typeof localStorage !== 'undefined') return localStorage
  } catch {
    /* access can throw in sandboxed contexts */
  }
  return memoryStorage()
}

export const STORAGE_PREFIX = 'figcraft-devmode:'
export const storageKeys = {
  edits: (docKey: string) => `${STORAGE_PREFIX}edits:${docKey}`,
  handoff: (docKey: string) => `${STORAGE_PREFIX}handoff:${docKey}`,
  annotations: (docKey: string) => `${STORAGE_PREFIX}annotations:${docKey}`,
  showAnnotations: `${STORAGE_PREFIX}showAnnotations`,
  handoffShowAll: `${STORAGE_PREFIX}handoffShowAll`,
  devMode: `${STORAGE_PREFIX}devMode`,
  colorFormat: `${STORAGE_PREFIX}colorFormat`,
  inspectTab: `${STORAGE_PREFIX}inspectTab`,
  codeGenerator: `${STORAGE_PREFIX}codeGenerator`,
}

export function readJSON<T>(s: KVStorage, key: string): T | undefined {
  try {
    const raw = s.getItem(key)
    return raw == null ? undefined : (JSON.parse(raw) as T)
  } catch {
    return undefined
  }
}

// Write failures (quota, privacy mode) are reported once per session so the UI can warn.
type WriteFailureListener = (key: string, error: unknown) => void
const failureListeners = new Set<WriteFailureListener>()
let failureReported = false

/** Called on the first failed write of the session only. Returns an unsubscribe function. */
export function onStorageWriteFailure(l: WriteFailureListener): () => void {
  failureListeners.add(l)
  return () => failureListeners.delete(l)
}

export function storageWriteFailed(): boolean {
  return failureReported
}

/** Test helper. */
export function resetStorageWriteFailure(): void {
  failureReported = false
}

/** Returns false when the value could not be stored; the app keeps working in memory. */
export function writeJSON(s: KVStorage, key: string, value: unknown): boolean {
  try {
    s.setItem(key, JSON.stringify(value))
    return true
  } catch (err) {
    if (!failureReported) {
      failureReported = true
      failureListeners.forEach((l) => l(key, err))
    }
    return false
  }
}
