// How rivals decide. They read the same test a person sees; skill sets how fast and how well they react.
import { TOY } from './config.js'

const RING = [0.6, 1.2, 1.9, 2.7, 3.6].flatMap((r, k) => Array.from({ length: 8 }, (_, i) => { const a = (i / 8) * Math.PI * 2 + (k % 2) * 0.39; return [Math.cos(a) * r, Math.sin(a) * r, r] }))

export function think(toy, stage, t, dt, match) {
  const m = toy.mind, s = toy.skill, dice = match.dice
  // Clumsy toys drift off now and then: they wander instead of looking.
  m.daze = Math.max(0, (m.daze ?? 0) - dt)
  if (m.daze <= 0 && dice() < (1 - s) * 0.17 * (1 + stage.level * 0.3) * dt) {
    m.daze = 0.5 + dice() * 1.1 * (1 - s); const a = dice() * 6.283, r = dice() * 2.6
    m.x = toy.x + Math.cos(a) * r; m.z = toy.z + Math.sin(a) * r
  }
  m.wait = (m.wait ?? dice() * 0.2) - dt
  if (m.wait <= 0 && m.daze <= 0) {
    m.wait = 0.05 + (1 - s) * (0.25 + dice() * 0.35)
    const blur = (1 - s) * 0.42
    // Nobody likes standing in a pile.
    const rush = stage.danger(toy.x, toy.z, t + 0.4) > 0.45   // unless the floor is about to go
    const crowd = (x, z) => { let n = 0; for (const o of match.toys) if (o !== toy && !o.out) { const d = Math.hypot(o.x - x, o.z - z); if (d < 1.25) n += 1.25 - d } return Math.min(rush ? 0.06 : 0.24, n * 0.13) }
    let best = Math.max(stage.danger(toy.x, toy.z, t + 0.12), stage.danger(toy.x, toy.z, t + 0.4) * 0.8) - 0.05 + dice() * blur + crowd(toy.x, toy.z), bx = 0, bz = 0
    for (const [x, z, r] of RING) {
      const far = r / TOY.speed
      let d = stage.danger(toy.x + x, toy.z + z, t + far) + dice() * blur + r * 0.012 + crowd(toy.x + x, toy.z + z)
      if (d < best) d = Math.max(d, stage.danger(toy.x + x * 0.35, toy.z + z * 0.35, t + far * 0.35) - 0.1, stage.danger(toy.x + x * 0.7, toy.z + z * 0.7, t + far * 0.7) - 0.1)
      if (d < best) { best = d; bx = x; bz = z }
    }
    m.x = toy.x + bx; m.z = toy.z + bz
  }
  const dx = (m.x ?? toy.x) - toy.x, dz = (m.z ?? toy.z) - toy.z, d = Math.hypot(dx, dz)
  const go = d > 0.12 ? Math.min(1, d * 1.8) / d : 0
  toy.wx = dx * go; toy.wz = dz * go
  if (stage.wind) { const [wx, wz] = stage.wind(t - (1 - s) * 0.45); toy.wx -= (wx / TOY.speed) * (0.72 + 0.28 * s); toy.wz -= (wz / TOY.speed) * (0.72 + 0.28 * s) }

  // On slippery floors, brake before the edge.
  const v = Math.hypot(toy.vx, toy.vz)
  if (stage.grip < 0.6 && toy.ground && v > 0.8) { const stop = (v / (2 * TOY.accel * stage.grip)) * (0.55 + 0.6 * s); if (stage.danger(toy.x + toy.vx * stop, toy.z + toy.vz * stop, t + stop) >= 1) { toy.wx = -toy.vx / v; toy.wz = -toy.vz / v } }

  // Things to jump over: each one is a fresh chance to get it wrong.
  const eta = stage.threat(toy, t)
  if (eta < 0.75 && !m.seen) { m.seen = true; m.late = (dice() - 0.45) * (1 - s) * 0.12; m.miss = dice() < (1 - s) * Math.min(0.12, 0.03 + stage.level * 0.02) }
  if (eta > 0.9) m.seen = false
  if (m.seen && !m.miss && toy.ground && eta < 0.17 + m.late) toy.jump()
}
