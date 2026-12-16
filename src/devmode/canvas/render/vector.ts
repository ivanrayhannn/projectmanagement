import type { VectorNetwork } from '../../model/types'

const f = (n: number) => Math.round(n * 1000) / 1000

function segmentCommand(net: VectorNetwork, si: number, reversed: boolean): { from: number; to: number; cmd: string } {
  const s = net.segments[si]
  const [ia, ib] = reversed ? [s.b, s.a] : [s.a, s.b]
  const [ta, tb] = reversed ? [s.tb, s.ta] : [s.ta, s.tb]
  const a = net.vertices[ia]
  const b = net.vertices[ib]
  const straight = !ta[0] && !ta[1] && !tb[0] && !tb[1]
  const cmd = straight
    ? `L${f(b.x)} ${f(b.y)}`
    : `C${f(a.x + ta[0])} ${f(a.y + ta[1])} ${f(b.x + tb[0])} ${f(b.y + tb[1])} ${f(b.x)} ${f(b.y)}`
  return { from: ia, to: ib, cmd }
}

/** Open/closed path through all segments (used for strokes). */
export function networkStrokePath(net: VectorNetwork): string {
  let d = ''
  let last = -1
  net.segments.forEach((_, i) => {
    const { from, to, cmd } = segmentCommand(net, i, false)
    if (from !== last) {
      const v = net.vertices[from]
      d += `M${f(v.x)} ${f(v.y)}`
    }
    d += cmd
    last = to
  })
  return d
}

/** Closed path for filled regions; returns null when the network defines none. */
export function networkFillPath(net: VectorNetwork): { d: string; rule: 'nonzero' | 'evenodd' } | null {
  if (!net.regions?.length) return null
  let d = ''
  let rule: 'nonzero' | 'evenodd' = 'nonzero'
  for (const region of net.regions) {
    if (/even/i.test(region.winding)) rule = 'evenodd'
    for (const loop of region.loops) {
      if (!loop.length) continue
      let cur = -1
      let start = -1
      loop.forEach((si, idx) => {
        const s = net.segments[si]
        if (!s) return
        let reversed = false
        if (idx === 0) {
          // Orient the first segment so that it connects to the second one.
          const next = net.segments[loop[1]]
          reversed = !!next && (s.a === next.a || s.a === next.b) && s.b !== next.a && s.b !== next.b
          start = reversed ? s.b : s.a
          const v = net.vertices[start]
          d += `M${f(v.x)} ${f(v.y)}`
          cur = start
        } else {
          reversed = s.a !== cur
        }
        const { to, cmd } = segmentCommand(net, si, reversed)
        d += cmd
        cur = to
      })
      d += 'Z'
    }
  }
  return { d, rule }
}
