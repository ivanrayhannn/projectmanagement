import { describe, expect, it } from 'vitest'
import { checkFigcraft } from './figcraftZip'

// A file as FigCraft 0.20 web saves it (host mode, figcraft:save): document.json is deflated with
// zip64 sizes (0xFFFFFFFF in the central directory, the real size in the zip64 extra field).
const FIGCRAFT_WEB_SAVE = Buffer.from('UEsDBC0AAAAIAAAAIQAc9BhT//////////8NABQAZG9jdW1lbnQuanNvbgEAEAAAAwAAAAAAAAACAAAAAAAAqlZKyy/KTSxRslJKy0xPLkpMK1HSUSpLLSrOzM9TsjLUUcrMTUxP9cxLSa1QsoqO1VHKS8xNVbJSSs0tKKlU0lEqSExPLVayijYESeWngNjVSoZKVtVKmSlg/VD1AYnpqQqGSjpKJZUFIP0gfUo6SkmJydnpRfmleSkgLUVKVgZ6lmYG5hYmxjpK6Si8JBReopKVoZ5BrY5SWk5+Ocj+WB2lgqL8knyI8dVKKallmckgi/zy81KxW2RoaG5mYm5gBrUJwQVbheDC7SrKL0ksAYeLUkF+UUlRYmaJUq2OUnJGZk5KUWqeklW0UayOUnlmSkkGyLEGOkoZqZnpGSVgTq2OkhHIj6BgMYIHY1BqckliXnoOyIkQpysVIQkVJBal5pWAwzEpJxUUSEp5oPjKAQVkUWJeMSj2QKGvZ6BjAMWGegY6JkYmegY6hmYGegYIF1mAVMCdBJLTUUrLzMkBBV81LF6K83MyU5R0lJLzc/KLQO4Fx4mFqYGlhYEJNKTgPHBAwXnwcMovSEzOLKkER5GOUllmcWZSTqqSVUlRaaqOEpo/amNra3WU8lIrSuJBIWOso1RcUpkDSkagxFaWWJSZmATmVoOclJOaDIoAkItjdZSQZKNjQRFRWgQKrnhw2gKl3ZT85NLc1LySeLBvoLqS83NBYmBeLQAAAP//AwBQSwMECgAAAAAAAAAhAG5Q22OFAQAAhQEAAA0AAAB0aHVtYm5haWwucG5niVBORw0KGgoAAAANSUhEUgAAAKAAAAB4CAYAAAB1ovlvAAABTElEQVR4nO3UQQ0AMAwDsWoaf35Fs8G4j00gn1Pu7r6ByKmGQYDkPCApAZISICkBkhIgKQGSEiApAZISICkBkhIgKQGSEiApAZISICkBkhIgKQGSEiApAZISICkBkhIgKQGSEiApAZISICkBkhIgKQGSEiApAZISICkBkhIgKQGSEiApAZISICkBkhIgKQGSEiApAZISICkBkhIgKQGSEiApAZISICkBkhIgKQGSEiApAZISICkBkhIgKQGSEiApAZISICkBkhIgKQGSEiApAZISICkBkhIgKQGSEiApAZISICkBkhIgKQGSEiApAZISICkBkhIgKQGSEiApAZISICkBkhIgKQGSEiApAZISICkBkhIgKQGSEiApAZISICkBkhIgKQGSEiApAZISICkBkhIgKQGSEiApAZISICkBkhIgKQGSEiApAZISIFP6KJUEfVrkdKEAAAAASUVORK5CYIJQSwECLQMtAAAACAAAACEAHPQYU///////////DQAUAAAAAAAAAAAApIEAAAAAZG9jdW1lbnQuanNvbgEAEAAAAwAAAAAAAAACAAAAAAAAUEsBAgoDCgAAAAAAAAAhAG5Q22OFAQAAhQEAAA0AAAAAAAAAAAAAAKSBPwIAAHRodW1ibmFpbC5wbmdQSwUGAAAAAAIAAgCKAAAA7wMAAAAA', 'base64')

/** The same file with the zip64 uncompressed size of document.json set to `size`. */
function withZip64Size(size: bigint) {
  const copy = Buffer.from(FIGCRAFT_WEB_SAVE)
  const central = copy.indexOf(Buffer.from([0x50, 0x4b, 0x01, 0x02]))
  const nameLen = copy.readUInt16LE(central + 28)
  const extra = central + 46 + nameLen
  expect(copy.readUInt16LE(extra)).toBe(0x0001)
  copy.writeBigUInt64LE(size, extra + 4)
  return copy
}

describe('checkFigcraft with zip64 entries (FigCraft web saves)', () => {
  it('accepts a save from the FigCraft web editor and keeps its thumbnail', () => {
    const result = checkFigcraft(FIGCRAFT_WEB_SAVE)
    expect(result.ok).toBe(true)
    if (result.ok) expect(result.thumbnail?.subarray(1, 4).toString('latin1')).toBe('PNG')
  })

  it('still refuses a document.json whose zip64 size is over the limit', () => {
    const result = checkFigcraft(withZip64Size(300n * 1024n * 1024n))
    expect(result).toMatchObject({ ok: false, reason: 'document_too_large' })
  })
})
