import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'

// Where attachment bytes live (PRD: object storage). The app sees a FileStore; this one keeps files
// on the server's disk under UPLOAD_DIR (default storage/uploads), and an object storage bucket can
// take its place behind the same three calls. Keys are made by the server from ids only
// ("<projectId>/<attachmentId>"), never from a file name, so nothing can reach outside the root.

export type FileStore = {
  put(key: string, bytes: Uint8Array): Promise<void>
  get(key: string): Promise<Uint8Array | null>
  remove(key: string): Promise<void>
}

const KEY = /^[0-9a-f-]{36}\/[0-9a-f-]{36}$/

export function diskStore(root: string): FileStore {
  const path = (key: string) => {
    if (!KEY.test(key)) throw new Error('Invalid storage key')
    return join(resolve(root), key)
  }
  return {
    async put(key, bytes) {
      const target = path(key)
      await mkdir(dirname(target), { recursive: true })
      // Written aside and renamed, so a reader never sees half a file.
      await writeFile(`${target}.part`, bytes)
      await rename(`${target}.part`, target)
    },
    async get(key) {
      try {
        return new Uint8Array(await readFile(path(key)))
      } catch (error) {
        if ((error as { code?: string }).code === 'ENOENT') return null
        throw error
      }
    },
    async remove(key) {
      await rm(path(key), { force: true })
    },
  }
}

/** The store the server uses: UPLOAD_DIR, or storage/uploads under the working folder. */
export const fileStore = (): FileStore => diskStore(process.env.UPLOAD_DIR ?? join(process.cwd(), 'storage', 'uploads'))
