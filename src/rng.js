// Small seeded generator: the same seed gives the same match on every phone.
export function rng(seed) {
  let a = seed >>> 0
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  next.range = (lo, hi) => lo + (hi - lo) * next()
  next.int = (n) => Math.floor(next() * n)
  next.sign = () => (next() < 0.5 ? -1 : 1)
  next.shuffle = (list) => {
    const out = [...list]
    for (let i = out.length - 1; i > 0; i--) { const j = next.int(i + 1);[out[i], out[j]] = [out[j], out[i]] }
    return out
  }
  return next
}
export const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v)
export const lerp = (a, b, k) => a + (b - a) * k
export const ramp = (t, from, to) => clamp((t - from) / (to - from), 0, 1)
