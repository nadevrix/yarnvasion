// What a survivor does on the podium. Whole-body key poses on the beat; every joint chases them on its own spring,
// so the hips lead, the hands arrive late and nothing stops dead. The feet stay planted and the legs are solved from there.
export const BEAT = 0.5   // the tune of the results runs at 120 beats a minute

// A pose: hip offset, turn of hips, chest and head, hands (seen from the chest), feet on the floor, turn of the whole body, how high it jumps.
const BASE = { hip: [0, -0.03, 0], hr: [0, 0, 0], chest: [0, 0, 0], head: [0, 0, 0], R: [0.37, 0.70, 0.08], L: [-0.37, 0.70, 0.08], fR: [0.15, 0, 0], fL: [-0.15, 0, 0], yaw: 0 }
const pose = (o) => ({ ...BASE, ...o }), flip = (v) => [-v[0], v[1], v[2]], spun = (v) => [v[0], -v[1], -v[2]]
const mirror = (p) => ({ ...p, hip: flip(p.hip), hr: spun(p.hr), chest: spun(p.chest), head: spun(p.head), R: flip(p.L), L: flip(p.R), fR: flip(p.fL), fL: flip(p.fR), yaw: -p.yaw })

// 1. Step out and punch the sky, close and pull it down. Both sides, twice.
const PUNCH = pose({ hip: [0.09, -0.02, 0], hr: [0, -0.22, 0.10], chest: [-0.10, -0.30, -0.10], head: [-0.20, 0.20, 0.16], R: [0.49, 1.31, 0.10], L: [-0.28, 0.86, 0.31], fR: [0.27, 0, 0.02], fL: [-0.14, 0, 0] })
const PULL = pose({ hip: [0.03, -0.13, 0], hr: [0.10, 0.18, -0.04], chest: [0.24, 0.26, 0.04], head: [0.02, -0.12, -0.05], R: [0.22, 0.92, 0.32], L: [-0.22, 0.84, 0.32], fR: [0.27, 0, 0.02], fL: [-0.03, 0, 0.05] })
// 2. Wind up low with both fists together, open into a double biceps, then show each side.
const COIL = pose({ hip: [0, -0.17, -0.02], hr: [0.25, 0, 0], chest: [0.42, 0, 0], head: [0.05, 0, 0], R: [0.11, 0.80, 0.34], L: [-0.11, 0.80, 0.34], fR: [0.25, 0, 0], fL: [-0.25, 0, 0] })
const FLEX = pose({ hip: [0, -0.05, 0], hr: [-0.06, 0, 0], chest: [-0.24, 0, 0], head: [-0.12, 0, 0], R: [0.42, 1.24, 0.06], L: [-0.42, 1.24, 0.06], fR: [0.25, 0, 0], fL: [-0.25, 0, 0] })
const SHOW = pose({ hip: [-0.09, -0.11, 0], hr: [0, 0.35, -0.10], chest: [-0.06, 0.45, 0.14], head: [-0.05, 0.10, 0.10], R: [0.40, 1.28, 0.10], L: [-0.20, 0.78, 0.31], fR: [0.27, 0, 0.03], fL: [-0.25, 0, 0] })
// 3. Crouch, jump with a full turn, land with a fist on the boards, and rise with the chest out.
const LOAD = pose({ hip: [0, -0.21, -0.05], hr: [0.35, 0, 0], chest: [0.50, 0, 0], head: [-0.30, 0, 0], R: [0.36, 0.68, -0.18], L: [-0.36, 0.68, -0.18], fR: [0.19, 0, 0], fL: [-0.19, 0, 0] })
const FLY = pose({ hip: [0, 0.02, 0], hr: [-0.10, 0, 0], chest: [-0.18, 0, 0], head: [-0.25, 0, 0], R: [0.50, 1.29, 0.08], L: [-0.50, 1.29, 0.08], fR: [0.15, 0.13, -0.10], fL: [-0.13, 0.06, 0.04] })
const LAND = pose({ hip: [0, -0.29, -0.04], hr: [0.50, 0.12, 0], chest: [0.75, 0.10, 0], head: [-0.55, -0.15, 0], R: [0.10, 0.55, 0.26], L: [-0.52, 0.95, -0.20], fR: [0.22, 0, -0.14], fL: [-0.24, 0, 0.12] })
const HERO = pose({ hip: [0, 0, 0.02], hr: [-0.08, 0, 0], chest: [-0.22, 0, 0], head: [-0.10, 0, 0], R: [0.37, 0.70, 0.06], L: [-0.37, 0.70, 0.06], fR: [0.22, 0, 0], fL: [-0.22, 0, 0] })

// 4. Disco: point at the ceiling, then down across the body, and roll the hands.
const POINT = pose({ hip: [0.10, -0.04, 0], hr: [0, -0.15, 0.12], chest: [-0.10, -0.18, -0.10], head: [-0.22, -0.25, 0.06], R: [0.50, 1.28, 0.12], L: [-0.37, 0.70, 0.06], fR: [0.26, 0, 0.02], fL: [-0.20, 0, 0] })
const CROSS = pose({ hip: [-0.07, -0.11, 0], hr: [0, 0.22, -0.08], chest: [0.18, 0.36, 0.10], head: [0.14, 0.05, 0], R: [0.05, 0.79, 0.34], L: [-0.37, 0.70, 0.06], fR: [0.26, 0, 0.02], fL: [-0.20, 0, 0] })
const ROLL = pose({ hip: [0.07, -0.13, 0], hr: [0.06, 0.16, 0.06], chest: [0.12, 0.10, 0.04], head: [0, -0.10, 0.06], R: [0.12, 1.02, 0.32], L: [-0.12, 0.80, 0.34], fR: [0.21, 0, 0], fL: [-0.21, 0, 0] })
// 5. Sway like a field of wheat, then kick from a squat with the fists together, and take a bow.
const SWAY = pose({ hip: [0.12, -0.05, 0], hr: [0, 0, 0.12], chest: [-0.10, 0, -0.24], head: [-0.12, 0, -0.10], R: [0.55, 1.18, 0.10], L: [-0.48, 1.28, 0.10], fR: [0.24, 0, 0], fL: [-0.24, 0, 0] })
const SQUAT = pose({ hip: [0, -0.24, -0.04], hr: [0.18, 0, 0], chest: [0.12, 0, 0], head: [-0.16, 0, 0], R: [0.11, 0.90, 0.34], L: [-0.11, 0.90, 0.34], fR: [0.17, 0, 0], fL: [-0.17, 0, 0] })
const KICK = { ...SQUAT, hip: [-0.05, -0.18, -0.07], chest: [0.02, 0.10, 0.04], fR: [0.20, 0.15, 0.36] }
const BOW = pose({ hip: [0, -0.07, -0.10], hr: [0.40, 0, 0], chest: [0.70, 0, 0], head: [0.20, 0, 0], R: [0.03, 0.80, 0.34], L: [-0.52, 0.88, -0.10], fR: [0.12, 0, 0.10], fL: [-0.16, 0, -0.08] })

// Three dances for the same tune: beat → pose. A jump is written as [beat, pose, height, turns].
const swap = (n, a, b, from = 0, pace = 1) => Array.from({ length: n }, (_, i) => [from + i * pace, i % 2 ? b : a]), END = [[15, LOAD], [16, FLY, 0.62, 1], [17.35, LAND], [18.5, LAND], [19, HERO]]
const SCORES = [
  [[0, PUNCH], [1, PULL], [2, mirror(PUNCH)], [3, mirror(PULL)], [4, PUNCH], [5, PULL], [6, mirror(PUNCH)], [7, mirror(PULL)], [8, COIL], [9, FLEX], [10, SHOW], [11, mirror(SHOW)], [12, COIL], [13, FLEX], ...END],
  [...swap(4, POINT, CROSS), ...swap(4, mirror(POINT), mirror(CROSS), 4), ...swap(8, ROLL, mirror(ROLL), 8, 0.5), [12, COIL], [13, POINT], [14, mirror(POINT)], [15, LOAD], [16, FLY, 0.62, -1], [17.35, SQUAT], [18.2, POINT], [20.5, mirror(POINT)]],
  [...swap(8, SWAY, mirror(SWAY)), [8, SQUAT], ...[8.5, 10.5, 12.5].flatMap((b) => [[b, KICK], [b + 0.5, SQUAT], [b + 1, mirror(KICK)], [b + 1.5, SQUAT]]), [15, LOAD], [16, FLY, 0.70, 1], [17.35, LAND], [18.3, HERO], [19.5, BOW], [21.2, HERO]],
], LENGTH = 22, AIR = 1.3
// How fast each joint follows, and how much it overshoots.
const LAG = { hip: [19, 0.62], hr: [18, 0.60], chest: [16, 0.55], head: [13, 0.50], R: [17, 0.55], L: [17, 0.55], fR: [22, 0.95], fL: [22, 0.95] }

export function dancer(which = 0) {
  const SCORE = SCORES[which % SCORES.length], now = {}, speed = {}, arms = {}; let time = 0
  for (const k in LAG) { now[k] = [...BASE[k]]; speed[k] = [0, 0, 0] }
  /** Moves dt seconds on and returns the pose crowd.draw needs. */
  return (dt) => {
    time += dt; const beat = (time / BEAT) % LENGTH; let at = 0; while (at + 1 < SCORE.length && SCORE[at + 1][0] <= beat) at++
    const want = SCORE[at][1], fly = SCORE.find((s) => s[2]), up = Math.min(1, Math.max(0, (beat - fly[0]) / AIR)), breath = Math.sin(time * 3.1) * 0.008, n = Math.max(1, Math.ceil(dt * 120)), d = dt / n
    for (let i = 0; i < n; i++) for (const k in LAG) { const [w, z] = LAG[k]; for (let j = 0; j < 3; j++) { speed[k][j] += ((want[k][j] - now[k][j]) * w * w - speed[k][j] * 2 * w * z) * d; now[k][j] += speed[k][j] * d } }
    // A foot that travels leaves the floor.
    const lift = (k) => [now[k][0], Math.max(0, now[k][1]) + Math.min(0.10, Math.hypot(speed[k][0], speed[k][2]) * 0.075), now[k][2]], turn = up * up * (3 - 2 * up)
    return { hip: [now.hip[0], now.hip[1] + breath, now.hip[2]], hr: now.hr, chest: now.chest, head: now.head, R: now.R, L: now.L, fR: lift('fR'), fL: lift('fL'), y: 4 * up * (1 - up) * fly[2], yaw: turn * fly[3] * Math.PI * 2, beat, arms, dt }   // arms: what crowd.js remembers about where the hands really are
  }
}

// Getting up after a fall, on your back to begin with: the head clears, up on the hands, feet in, a crouch, and up. [seconds after the thud, pose]. The fourth number of a foot is how far its toes point up.
const FLAT = pose({ hip: [0, -0.43, 0.11], hr: [-1.50, 0, 0], R: [0.56, 0.90, 0.02], L: [-0.56, 0.90, 0.02], fR: [0.17, 0, 0.56, -1.25], fL: [-0.17, 0, 0.56, -1.25] })
const RISE = [
  [0, FLAT], [0.28, { ...FLAT, head: [0.24, 0.30, 0], fR: [0.18, 0, 0.55, -1.1] }], [0.50, { ...FLAT, head: [0.38, -0.26, 0], chest: [0.14, 0, 0], R: [0.50, 0.72, -0.04], L: [-0.50, 0.72, -0.04] }],
  [0.80, pose({ hip: [0.01, -0.43, 0.04], hr: [-0.42, 0.06, 0], chest: [0.36, 0.05, 0], head: [0.24, -0.10, 0.05], R: [0.40, 0.52, -0.22], L: [-0.38, 0.53, -0.20], fR: [0.17, 0.01, 0.44, -0.55], fL: [-0.16, 0.02, 0.36, -0.40] })],
  [1.05, pose({ hip: [0.02, -0.37, -0.03], hr: [0.22, 0.05, 0.03], chest: [0.42, 0.08, 0], head: [-0.22, 0, 0], R: [0.38, 0.46, -0.06], L: [-0.26, 0.60, 0.24], fR: [0.17, 0, 0.17, 0], fL: [-0.16, 0, 0.13, 0] })],
  [1.28, pose({ hip: [0, -0.24, -0.06], hr: [0.42, 0, 0], chest: [0.46, 0, 0], head: [-0.42, 0, 0], R: [0.19, 0.60, 0.27], L: [-0.19, 0.60, 0.27], fR: [0.16, 0, 0.05, 0], fL: [-0.15, 0, 0.03, 0] })],
  [1.56, pose({ hip: [0, 0.01, 0], hr: [-0.05, 0, 0], chest: [-0.10, 0, 0], head: [-0.06, 0, 0], R: [0.34, 0.72, 0.03], L: [-0.34, 0.72, 0.03], fR: [0.14, 0, 0, 0], fL: [-0.14, 0, 0, 0] })],
  [1.80, pose({ hip: [0, 0, 0], fR: [0.124, 0, 0, 0], fL: [-0.124, 0, 0, 0] })],
], DRAG = { hip: 0, hr: 0, chest: 0.02, head: 0.05, R: 0.03, L: 0.05, fR: 0, fL: 0.05 }
export const UP = 1.80
/** The pose t seconds after landing on your back. It runs through the keys without stopping at any of them. */
export function rise(t) {
  const out = {}
  for (const k in DRAG) {
    const at = Math.min(UP, Math.max(0, t - DRAG[k])); let i = 0; while (i + 2 < RISE.length && RISE[i + 1][0] <= at) i++
    const key = (n) => RISE[Math.min(RISE.length - 1, Math.max(0, n))], [a, p] = key(i), [b, q] = key(i + 1), d = b - a, u = (at - a) / d, before = key(i - 1), after = key(i + 2)
    out[k] = q[k].map((_, j) => { const v = (pose) => pose[k][j] ?? 0, m = i ? (v(q) - v(before[1])) / (b - before[0]) : 0, n = after[0] > b ? (v(after[1]) - v(p)) / (after[0] - a) : 0, uu = u * u, u3 = uu * u; return (2 * u3 - 3 * uu + 1) * v(p) + (u3 - 2 * uu + u) * d * m + (3 * uu - 2 * u3) * v(q) + (u3 - uu) * d * n })
  }
  return out
}
