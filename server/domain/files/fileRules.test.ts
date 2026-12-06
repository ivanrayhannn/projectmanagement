import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { checkContent, checkMeta, FILE_RULES } from './fileRules'
import { diskStore } from './fileStore'

describe('checkMeta (same rules as the browser)', () => {
  const none = new Set<string>()
  it('takes an allowed file', () => {
    expect(checkMeta({ name: 'FSD Lead v1.2.docx', size: 2048 }, none)).toBeNull()
    expect(checkMeta({ name: 'photo.JPEG', size: 1 }, none)).toBeNull()
  })
  it('refuses other types, empty and large files', () => {
    expect(checkMeta({ name: 'setup.exe', size: 10 }, none)).toBe('.exe files are not allowed.')
    expect(checkMeta({ name: 'README', size: 10 }, none)).toBe('Files without an extension are not allowed.')
    expect(checkMeta({ name: 'a.pdf', size: 0 }, none)).toBe('The file is empty.')
    expect(checkMeta({ name: 'a.pdf', size: FILE_RULES.maxFileBytes + 1 }, none)).toBe('It is just over the 25.0 MB limit for a file.')
    expect(checkMeta({ name: 'a.pdf', size: 30 * 1024 * 1024 }, none)).toBe('It is 30.0 MB; a file can be up to 25.0 MB.')
  })
  it('refuses names that cannot be stored, are too long or are taken', () => {
    expect(checkMeta({ name: 'a\u0007.pdf', size: 1 }, none)).toBe('The file name holds characters that cannot be stored.')
    expect(checkMeta({ name: '../secret.pdf', size: 1 }, none)).toBe('Send the file name without folders.')
    expect(checkMeta({ name: `${'x'.repeat(117)}.pdf`, size: 1 }, none)).toBe('The name is 121 characters; the limit is 120. Rename the file and try again.')
    expect(checkMeta({ name: 'Scope.PDF', size: 1 }, new Set(['scope.pdf']))).toBe('A file with this name is already attached.')
  })
})

describe('checkContent', () => {
  it('needs the first bytes to fit the extension', () => {
    expect(checkContent('pdf', new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d]))).toBeNull()
    expect(checkContent('xlsx', new Uint8Array([0x50, 0x4b, 0x03, 0x04]))).toBeNull()
    expect(checkContent('pdf', new Uint8Array([0x4d, 0x5a, 0x90]))).toBe('The content is not a PDF, although the name ends in .pdf.')
    expect(checkContent('xlsx', new Uint8Array([0x25, 0x50]))).toBe('The content is not an Excel workbook, although the name ends in .xlsx.')
  })
})

describe('diskStore', () => {
  it('keeps, reads and removes bytes by key, and refuses keys it did not make', async () => {
    const root = await mkdtemp(join(tmpdir(), 'dxhub-store-'))
    const store = diskStore(root)
    const key = `${crypto.randomUUID()}/${crypto.randomUUID()}`
    await store.put(key, new Uint8Array([1, 2, 3]))
    expect(await store.get(key)).toEqual(new Uint8Array([1, 2, 3]))
    await store.remove(key)
    expect(await store.get(key)).toBeNull()
    await expect(store.put('../outside', new Uint8Array([1]))).rejects.toThrow('Invalid storage key')
    await rm(root, { recursive: true, force: true })
  })
})
