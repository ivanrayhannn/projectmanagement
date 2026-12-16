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

export function writeJSON(s: KVStorage, key: string, value: unknown): void {
  try {
    s.setItem(key, JSON.stringify(value))
  } catch {
    /* quota or privacy mode: keep working in memory */
  }
}
