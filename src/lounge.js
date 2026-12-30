// Where people wait for a match: a cage in the aliens' own room, with a podium to hop on. Same rules as a test, but nothing here can hurt you.
import { BIOMES } from './config.js'
import { clamp } from './rng.js'

const W = 3.4, BACK = -4.6, FRONT = 3.6
export const LOUNGE = {
  id: 'lounge', biome: 'lab', level: 0, grip: 1, still: true, fit: { x: W, z: 3.6 }, blows: [],
  floor: (x, z) => { const d = Math.hypot(x, z); return d < 1.12 ? 0.36 : d < 1.5 ? 0.18 : 0 },
  // The bars stop you before you go through them. Pushing you back afterwards would make you tremble against them.
  act(toy, t, dt) { const side = clamp(toy.x, -W, W), deep = clamp(toy.z, BACK, FRONT); if (Math.abs(side + toy.vx * dt) >= W) { toy.x = side; if (side * toy.vx > 0) toy.vx = 0 } if (deep + toy.vz * dt >= FRONT || deep + toy.vz * dt <= BACK) { toy.z = deep; if ((deep > 0) === (toy.vz > 0)) toy.vz = 0 } },
  /** Whoever leans on the bars holds on to them. */
  wall: (toy) => { const nx = Math.sin(toy.yaw), nz = Math.cos(toy.yaw); return (Math.abs(toy.x) > W - 0.06 && toy.x * nx > 0 && Math.abs(nx) > 0.6) || (toy.z < BACK + 0.06 && nz < -0.6) },
  danger: () => 0, threat: () => Infinity, watch: () => null, shades: () => [],
  draw(t, P) { P.use('sheet'); P.drum(0, 0.03, 0, 3.0, 0.3, 3.0, BIOMES.lab.b); P.use('wood'); P.drum(0, 0.2, 0, 2.24, 0.32, 2.24, '#c08a52')
    // The cage. The front is down: its bars have sunk into a slot in the floor, so you can see who is inside.
    const X = W + 0.42, Z = BACK - 0.42, F = FRONT + 0.42, deep = F - Z, H = 2.5, YELLOW = '#c9962f', rail = (x, y, z, w, h, d, seed) => { P.use('sheet', seed, seed * 0.7, 0.45); P.block(x, y, z, w, h, d, YELLOW) }
    P.use('steel'); for (let i = 1; i < 14; i++) P.drum(-X + (i * X) / 7, H / 2, Z, 0.09, H, 0.09, '#aeb8bb')
    for (const s of [-1, 1]) for (let i = 1; i < 11; i++) P.drum(s * X, H / 2, Z + (i * deep) / 11, 0.09, H, 0.09, '#aeb8bb')
    for (const y of [0.09, H]) { rail(0, y, Z, X * 2, 0.18, 0.24, y); for (const s of [-1, 1]) rail(s * X, y, Z + deep / 2, 0.24, 0.18, deep, s + y) }
    for (const s of [-1, 1]) for (const z of [Z, F]) { P.use('sheet', s, z); P.block(s * X, H / 2 + 0.05, z, 0.34, H + 0.3, 0.34, '#55636c'); rail(s * X, H + 0.22, z, 0.42, 0.12, 0.42, s * z); rail(s * X, 0.10, z, 0.46, 0.2, 0.46, z) }
    P.use('sheet', 3, 1); P.block(0, 0.02, F, X * 2 - 0.4, 0.07, 0.44, '#55636c'); for (const s of [-1, 1]) rail(0, 0.035, F + s * 0.19, X * 2 - 0.4, 0.08, 0.08, s * 2)
    P.use('plain'); P.block(0, 0.058, F, X * 2 - 0.5, 0.01, 0.20, '#12191c'); P.use('steel'); for (let i = 1; i < 14; i++) P.stud(-X + (i * X) / 7, 0.06, F, 0.13, 0.10, 0.13, '#c5ccce')
  },
}
/** Each seat has its own spot around the podium. */
export const spotOf = (n) => { const a = 0.6 + n * 2.4; return [Math.cos(a) * 2.3, Math.sin(a) * 2.1 + 0.6] }
