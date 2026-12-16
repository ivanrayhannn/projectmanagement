// Inter (variable, normal style) from @fontsource-variable/inter, already a dependency and loaded by
// main.tsx for the canvas. An SVG drawn through <img> cannot use the page's web fonts or fetch
// external ones, so the font files are inlined as data URLs before rasterising.
import interLatinUrl from '@fontsource-variable/inter/files/inter-latin-wght-normal.woff2?url'
import interLatinExtUrl from '@fontsource-variable/inter/files/inter-latin-ext-wght-normal.woff2?url'

export interface FontFaceSource {
  /** CSS family name as used by the renderer (text.ts fontFamilyCss). */
  family: string
  /** Matches any of these family names inside the SVG's font-family attributes. */
  match: RegExp
  url: string
  unicodeRange: string
  /** Include only when the SVG text has a character for which this returns true. */
  needed?: (text: string) => boolean
}

export const INTER_FACES: FontFaceSource[] = [
  {
    family: 'Inter Variable',
    match: /Inter/,
    url: interLatinUrl,
    unicodeRange: 'U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD',
  },
  {
    family: 'Inter Variable',
    match: /Inter/,
    url: interLatinExtUrl,
    unicodeRange: 'U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+0304,U+0308,U+0329,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C0,U+2113,U+2C60-2C7F,U+A720-A7FF',
    needed: (text) => /[Ā-˿ᴀ-ᶿḀ-ỿ₠-⃀Ⱡ-Ɀ꜠-ꟿ]/.test(text),
  },
]

export type FontFetcher = (url: string) => Promise<ArrayBuffer>

const cache = new Map<string, Promise<string | null>>()

function toBase64(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf)
  let bin = ''
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(bin)
}

const defaultFetch: FontFetcher = async (url) => {
  const res = await fetch(url)
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  return res.arrayBuffer()
}

function dataUrl(url: string, fetcher: FontFetcher): Promise<string | null> {
  let p = cache.get(url)
  if (!p) {
    p = fetcher(url).then((b) => `data:font/woff2;base64,${toBase64(b)}`, () => null)
    cache.set(url, p)
  }
  return p
}

export interface EmbedResult {
  svg: string
  /** Families that were inlined. */
  embedded: string[]
  /** Families used by the SVG that could not be inlined (the browser falls back to system fonts). */
  missing: string[]
}

/** Text content of an SVG string (rough: everything outside tags). */
function svgText(svg: string): string {
  return svg.replace(/<[^>]*>/g, '')
}

/**
 * Inlines the fonts an SVG uses as @font-face data URLs. Families other than Inter are reported in
 * `missing`: the project ships no other font files, so the rasteriser falls back to system-ui.
 */
export async function embedFonts(svg: string, fetcher: FontFetcher = defaultFetch, faces: FontFaceSource[] = INTER_FACES): Promise<EmbedResult> {
  const families = new Set<string>()
  for (const m of svg.matchAll(/font-family="([^"]*)"/g)) {
    const first = m[1].replace(/&quot;/g, '"').split(',')[0].trim().replace(/^["']|["']$/g, '')
    if (first) families.add(first)
  }
  if (!families.size) return { svg, embedded: [], missing: [] }
  const text = svgText(svg)
  const rules: string[] = []
  const embedded = new Set<string>()
  const missing = new Set<string>()
  for (const fam of families) {
    const own = faces.filter((f) => f.match.test(fam))
    if (!own.length) {
      missing.add(fam)
      continue
    }
    let ok = false
    for (const f of own) {
      if (f.needed && !f.needed(text)) continue
      const src = await dataUrl(f.url, fetcher)
      if (!src) continue
      ok = true
      rules.push(`@font-face{font-family:"${f.family}";font-style:normal;font-weight:100 900;src:url(${src}) format("woff2");unicode-range:${f.unicodeRange};}`)
    }
    ;(ok ? embedded : missing).add(fam)
  }
  if (!rules.length) return { svg, embedded: [], missing: [...missing] }
  const style = `<defs><style>${rules.join('')}</style></defs>`
  return { svg: svg.replace(/^(<svg[^>]*>)/, `$1${style}`), embedded: [...embedded], missing: [...missing] }
}
