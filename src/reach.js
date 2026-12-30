// Arms that go around things instead of through them. Hands chase the place the dance wants, and slide over the body, the hair, the legs and each other.
import * as T from 'three'

const V = () => new T.Vector3(), a1 = V(), a2 = V(), c = V(), n = V(), q = V(), u = V(), w = V(), pole = V(), M = new T.Matrix3()
// Along the arm: which half, how far, how thick it is there. The first part of the upper arm is always inside the sleeve of the shirt.
const UPPER = [[0.70, 0.074], [0.92, 0.074]], FORE = [[0.18, 0.070], [0.45, 0.070], [0.72, 0.080], [0.98, 0.094], [1.26, 0.062]], WIDE = 0.076, HAND = 0.092
/** A block with round edges: matrix (from the arms' space to its own), half sizes and how round. skip: the upper arm may touch it; soft: the forearm too. */
export const block = (x, y, z, round, skip = false) => ({ to: new T.Matrix4(), half: new T.Vector3(x, y, z).subScalar(round), round, skip })

/** How deep the ball (at, radius) is in the block; n is left pointing out. */
function deep(b, at, radius) {
  c.copy(at).applyMatrix4(b.to); const h = b.half, dx = Math.abs(c.x) - h.x, dy = Math.abs(c.y) - h.y, dz = Math.abs(c.z) - h.z
  if (dx > 0 || dy > 0 || dz > 0) n.set(Math.max(dx, 0) * Math.sign(c.x), Math.max(dy, 0) * Math.sign(c.y), Math.max(dz, 0) * Math.sign(c.z))
  else if (dx > dy && dx > dz) n.set(Math.sign(c.x) * 1e-4, 0, 0); else if (dz > dy) n.set(0, 0, Math.sign(c.z) * 1e-4); else n.set(0, Math.sign(c.y) * 1e-4, 0)
  const l = n.length(), inside = dx <= 0 && dy <= 0 && dz <= 0 ? Math.max(dx, dy, dz) : l, over = b.round + radius - inside
  if (over > 0) n.divideScalar(l).applyMatrix3(M.setFromMatrix4(b.to).transpose()); return over
}
/** Where two sticks pass closest: how far along each. */
function meet(p1, d1, p2, d2) {
  w.copy(p1).sub(p2); const a = d1.dot(d1), e = d2.dot(d2), f = d2.dot(w), g = d1.dot(w), b = d1.dot(d2), k = a * e - b * b, lim = (v) => Math.min(1, Math.max(0, v))
  let s = k > 1e-9 ? lim((b * f - g * e) / k) : 0, t = lim((b * s + f) / e); s = lim((b * t - g) / a); return [s, t]
}

export function reacher(joint, long) {
  const arm = (t) => ({ side: t === 'R' ? 1 : -1, s: joint['arm' + t], p: V(), e: V(), to: V() })
  /** The elbow that goes with a hand, folded down and out. */
  function fold(m, out) { a1.copy(m.p).sub(m.s); const d = Math.min(a1.length(), long * 1.99); a1.normalize(); pole.set(m.side * 0.75, -1, -0.35).addScaledVector(a1, -pole.dot(a1)).normalize(); return out.copy(m.s).addScaledVector(a1, d / 2).addScaledVector(pole, Math.sqrt(long * long - d * d / 4)) }
  function bones(m) { u.copy(m.e).sub(m.s).normalize(); m.e.copy(m.s).addScaledVector(u, long); u.copy(m.p).sub(m.e); const l = u.length() || 1; m.p.copy(m.e).addScaledVector(u, long / l) }
  return {
    fresh: () => ({ R: arm('R'), L: arm('L'), cold: true }),
    /** st: from fresh(). want: { R, L } places for the hands. solids: blocks, already placed. */
    move(st, want, solids, dt) {
      const pair = [st.R, st.L]; st.R.to.set(...want.R); st.L.to.set(...want.L)
      if (st.cold) { st.cold = false; for (const m of pair) { m.p.copy(m.to); fold(m, m.e) } }
      const steps = Math.min(12, Math.max(1, Math.ceil(dt * 180))), far = 7 * dt / steps
      for (let i = 0; i < steps; i++) {
        for (const m of pair) { a2.copy(m.to); if (m.to.z > 0.24) { const x = m.side * m.to.x, k = Math.min(1, Math.max(0, (0.31 - m.p.z) / 0.12)); if (x < 0.32) { a2.x = m.side * (x + (0.34 - x) * k); a2.z += 0.08 * k } }   // to the belly from the side: first forward, then in
          a2.sub(m.s); a2.setLength(Math.min(a2.length(), long * 1.98)).add(m.s).sub(m.p); const l = a2.length(); if (l > far) a2.multiplyScalar(far / l); m.p.add(a2); m.e.lerp(fold(m, q), 0.25) }
        for (let k = 0; k < 5; k++) {
          for (const m of pair) {
            bones(m)
            for (const b of solids) {
              if (!b.skip) for (const [at, r] of UPPER) { const o = deep(b, q.lerpVectors(m.s, m.e, at), r); if (o > 0) m.e.addScaledVector(n, o / at) }
              for (const [at, r] of FORE) { if (b.soft && at < 0.9) continue; const o = deep(b, q.lerpVectors(m.e, m.p, at), r); if (o > 0) { m.p.addScaledVector(n, o * Math.max(0.25, at) * 0.9); m.e.addScaledVector(n, o * Math.max(0, 1 - at) * 0.9) } }
            }
          }
          // The other arm: hand against hand, and each forearm against the whole of the other one.
          const [m, o] = pair; for (const [x, y, half] of [[m, o, 0], [m, o, 1], [o, m, 1]]) {
            u.copy(x.p).sub(x.e).multiplyScalar(1.22); const v = a2.copy(half ? y.e : y.p).sub(half ? y.s : y.e); if (!half) v.multiplyScalar(1.22)
            const from = half ? y.s : y.e, [s, t] = meet(x.e, u, from, v), min = (s > 0.6 ? HAND : WIDE) + (!half && t > 0.6 ? HAND : WIDE)
            n.copy(x.e).addScaledVector(u, s).sub(q.copy(from).addScaledVector(v, t)); const d = n.length(); if (d >= min || d < 1e-5) continue
            n.multiplyScalar((min - d) / d / 2); x.p.addScaledVector(n, Math.max(0.3, s)); x.e.addScaledVector(n, 1 - s); if (half) y.e.sub(n); else { y.p.addScaledVector(n, -Math.max(0.3, t)); y.e.addScaledVector(n, t - 1) }
          }
        }
        bones(st.R); bones(st.L)
      }
      return st
    },
  }
}
