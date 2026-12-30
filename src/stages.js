// The six ten-second tests. Each one is a pure function of (seed, level, time), so every player sees the same thing.
//   floor(x,z,t)   height of the ground, or null over a gap
//   act(toy,t,dt)  pushes, knocks and drift applied to a toy
//   danger(x,z,t)  0 safe … 1 deadly, what rivals look at to choose where to go
//   threat(toy,t)  seconds until something that must be jumped arrives (Infinity if nothing)
//   shades(t)      shadows of things still in the air: [x, z, size]
//   watch(toy,t)   the point everybody keeps an eye on, or null
//   draw(t,P,look) puts the pieces in the shared pools
import { HALF, ROUND, TOY } from './config.js'
import { rng, clamp, ramp } from './rng.js'

const COLS = 6, ROWS = 8, TW = (HALF.x * 2) / COLS, TD = (HALF.z * 2) / ROWS
const col = (x) => Math.floor((x + HALF.x) / TW), row = (z) => Math.floor((z + HALF.z) / TD)
const cx = (c) => -HALF.x + (c + 0.5) * TW, cz = (r) => -HALF.z + (r + 0.5) * TD
const inside = (c, r) => c >= 0 && r >= 0 && c < COLS && r < ROWS
const rect = (x, z, w = HALF.x, d = HALF.z) => Math.abs(x) <= w && Math.abs(z) <= d
const edge = (x, z, w = HALF.x, d = HALF.z) => clamp(1 - Math.min(w - Math.abs(x), d - Math.abs(z)) / 1.1, 0, 1)
/** Whatever falls out of the test gets deleted by the simulation on the way down, f seconds after it lets go. Nothing is ever cut. */
const erased = (f) => ramp(f, 0.06, 0.40)
const base = { act() {}, threat: () => Infinity, watch: () => null, shades: () => [], grip: 1, fit: { x: 3.3, z: 4.2 } }

// 1. FORGE — tiles glow and drop into the lava, wave over wave. Some never come back, and the volcano throws rocks at the rest.
function crumble(level, r) {
  const warn = Math.max(0.34, 0.95 - level * 0.07), away = 0.9, share = Math.min(0.88, 0.50 + level * 0.045), most = Math.min(36, 13 + level * 3), N = COLS * ROWS, plan = Array.from({ length: N }, () => []), fires = []
  const up = (i, t0, t1 = t0) => plan[i].every((e) => t1 < e.s || t0 >= e.back), around = (i, reach = 1) => { const c = i % COLS, q = (i / COLS) | 0, out = []; for (let x = -reach; x <= reach; x++) for (let y = -reach; y <= reach; y++) if (inside(c + x, q + y)) out.push((q + y) * COLS + c + x); return out }
  let lost = 0
  for (let s = 0.7; s + warn < ROUND - 0.2; s += warn + Math.max(0.15, 0.5 - level * 0.04)) {
    const kind = r.int(4), flip = r.int(2), set = new Uint8Array(N)
    for (let i = 0; i < N; i++) {
      const c = i % COLS, q = (i / COLS) | 0, big = level < 1 ? 1 : 0
      set[i] = up(i, s) && (kind === 0 ? r() < share : kind === 1 ? ((c >> big) + (q >> big) + flip) % 2 === 0 : kind === 2 ? ((c >> 1) + flip) % 2 === 0 || r() < share - 0.35 : ((q >> 1) + flip) % 2 === 0 || r() < share - 0.35) ? 1 : 0
    }
    // Wherever you are, a tile next to you holds.
    for (let i = 0; i < N; i++) if (up(i, s)) { const near = around(i).filter((k) => up(k, s)); if (near.every((k) => set[k])) set[near[r.int(near.length)]] = 0 }
    for (let i = 0; i < N; i++) if (set[i]) { const c = i % COLS, q = (i / COLS) | 0, rim = c === 0 || q === 0 || c === COLS - 1 || q === ROWS - 1, forever = lost < most && r() < (rim ? 0.26 : 0.13) * (1 + level * 0.12); if (forever) lost++; plan[i].push({ s, back: forever ? 99 : s + warn + away }) }
  }
  // A rock always picks a tile that is still there at that moment. The tile holds, with only a shadow on it, until the rock smashes it.
  for (let hit = 2.0; hit < ROUND - 0.4; hit += Math.max(0.3, 1.5 - level * 0.14)) {
    const free = []; for (let i = 0; i < N; i++) if (up(i, hit - warn, hit)) free.push(i)
    if (free.length < 5) continue
    const i = free[r.int(free.length)]; let back = hit + 1.4; for (const e of plan[i]) if (e.s >= hit && e.s < back + 0.3) back = Math.max(back, e.back)   // no use coming back just to fall again
    plan[i].push({ s: hit - warn, back, rock: true }); fires.push({ hit, x: cx(i % COLS), z: cz((i / COLS) | 0), side: r.sign(), c: i % COLS, q: (i / COLS) | 0 })
  }
  /** What this tile is doing: null if it is at rest, or how long ago it started to glow. */
  const now = (c, q, t) => { const list = plan[q * COLS + c], on = (e) => t >= e.s && t < e.back; return list.find((e) => e.rock && on(e)) || list.find(on) || null }   // a rock wins over a wave
  return {
    ...base, id: 'crumble', biome: 'forge', blows: fires.map((f) => f.hit),
    floor(x, z, t) { const c = col(x), q = row(z); if (!inside(c, q)) return null; const e = now(c, q, t); return !e || t - e.s < warn ? 0 : null },
    act(toy, t) { for (const f of fires) if (t >= f.hit && t < f.hit + 0.09 && toy.stun <= 0 && toy.y < 1.1) { const dx = toy.x - f.x, dz = toy.z - f.z, d = Math.hypot(dx, dz) || 0.01; if (d < 1.0) toy.knock((dx / d) * 3.6, 5.2, (dz / d) * 3.6) } },
    danger(x, z, t) {
      const c = col(x), q = row(z)
      if (!inside(c, q)) return 1
      const e = now(c, q, t) || now(c, q, t + 0.3); let d = edge(x, z) * 0.1
      if (e) { const p = Math.max(t, e.s) - e.s; d = p > warn - 0.35 ? 1 : 0.45 + 0.4 * (p / warn) }
      for (const f of fires) if (t > f.hit - warn && t < f.hit + 0.1 && Math.hypot(x - f.x, z - f.z) < 1.15) d = Math.max(d, 0.7)
      return d
    },
    shades: (t) => fires.filter((f) => t > f.hit - 1.0 && t < f.hit).map((f) => [f.x, f.z, 0.5 + 1.5 * (t - f.hit + 1.0)]),
    watch(toy, t) { let best = null, near = 5; for (const f of fires) if (t > f.hit - warn && t < f.hit) { const d = Math.hypot(toy.x - f.x, toy.z - f.z); if (d < near) { near = d; best = [f.x, f.z] } } return best },
    draw(t, P, L) {
      for (let c = 0; c < COLS; c++) for (let q = 0; q < ROWS; q++) {
        const e = now(c, q, t), p = e ? t - e.s : -1
        let x = cx(c), y = -0.35, z = cz(q), gone = 0, color = (c + q) % 2 ? L.a : L.b
        if (e?.rock && p >= warn && e.back - t > 0.25) continue   // in pieces, see below
        if (e?.rock && p < warn) { if (p > warn - 0.12) y -= 0.05 }
        else if (e && p < warn) { const f = p / warn; x += Math.sin(t * 60 + c) * 0.035 * (0.4 + f); y -= f * 0.10; color = Math.sin(p * (9 + 16 * f)) > -0.1 ? L.accent : L.fluid }
        else if (e) { const f = p - warn, left = e.back - t; if (left > 0.25) { y -= 16 * f * f; gone = erased(f); if (gone >= 1) continue } else gone = left / 0.25 }
        P.fade(gone).use(L.floor, c * 1.7, q * 1.3); P.block(x, y, z, TW - 0.05, 0.7, TD - 0.05, color)
      }
      P.fade(0)
      for (const f of fires) {
        const u = (t - f.hit + 1.15) / 1.15, after = t - f.hit, sx = f.side * 8.5
        // Chips of burning rock left behind, each on its own way and cooling down: never round, never on top of the rock.
        const tail = () => { for (let j = 0; j < 11; j++) { const v = u - 0.075 - j * 0.017; if (v <= 0 || v >= 0.97) continue; const [a, b, c] = at(v), g = j * 2.4 + f.x, r = 0.10 + j * 0.028, k = (0.17 - j * 0.010) * (0.7 + 0.3 * ((j * 5) % 3)) * ramp(v, 0, 0.1); P.use(j % 3 === 2 ? 'rock' : 'lava', j, f.z); P.rock(a + Math.cos(g) * r, b + Math.sin(g) * r - j * 0.012, c, k, k * 0.7, k * 1.25, j % 3 === 2 ? '#4b3d3a' : ['#ffb45a', '#ff8a34', '#e2561c', '#a83514'][Math.min(3, j / 3 | 0)], j + t * 8, j * 2 + t * 6) } }
        const at = (v) => [sx + (f.x - sx) * v, 1.5 * (1 - v) + 17 * v * (1 - v) + 0.35, -11 + (f.z + 11) * v]
        if (u > 0 && u < 1) {
          // A volcanic rock comes over from the volcano, tumbling, with a few embers behind.
          const [x, y, z] = at(u)
          P.fade(1 - ramp(u, 0, 0.12)); P.use('rock', f.x, f.z); P.rock(x, y, z, 1.15, 1.0, 1.1, '#6a5650', t * 5, t * 7)
          P.fade(0); tail()
        } else if (after >= 0 && after < 0.95) {
          // It goes through the tile: six pieces of floor and the rock itself tumble into the lava together.
          const color = (f.c + f.q) % 2 ? L.a : L.b, fall = 13 * after * after; tail(); P.fade(ramp(after, 0.22, 0.60))
          for (let j = 0; j < 6; j++) { const a = j % 3 - 1, b = j < 3 ? -1 : 1, v = 0.7 + ((j * 7) % 5) * 0.16; P.use(L.floor, f.c * 1.7 + a * 0.4, f.q * 1.3 + b * 0.3); P.block(f.x + a * TW * (0.32 + v * after * 0.75), -0.35 + (1.1 + (j % 2) * 1.3) * after - fall, f.z + b * TD * (0.24 + v * after * 0.75), TW * 0.31, 0.62, TD * 0.46, color, 1, a * after * 2, b * after * (2.4 + j * 0.5), -a * after * 3) }
          P.use('rock', f.x, f.z); for (let j = 0; j < 7; j++) { const g = j * 0.898 + f.x, v = 1.1 + (j % 3) * 0.7, k = 0.50 - (j % 3) * 0.10; P.rock(f.x + Math.cos(g) * (0.2 + v * after), 0.30 + (2.2 + (j % 2) * 1.8) * after - fall, f.z + Math.sin(g) * (0.2 + v * after), k, k * 0.85, k, j % 2 ? '#6a5650' : '#4b3d3a', j + after * 9, j + after * 7) }
          for (let j = 0; j < 9; j++) { const g = j * 0.698 + f.z, v = 2.2 + (j % 3) * 0.8, k = (0.11 + (j % 3) * 0.04) * (1 - after * 1.4); if (k <= 0) break; P.use('lava', j, f.x); P.rock(f.x + Math.cos(g) * v * after, 0.3 + (4.5 + (j % 4)) * after - 16 * after * after, f.z + Math.sin(g) * v * after, k, k * 0.7, k * 1.2, j % 2 ? '#ff8a34' : '#ffb45a', j + after * 14, j * 2 + after * 11) }
          P.fade(0)
        }
      }
    },
  }
}

// 2. LAB — a turret sweeps the platform. Red beams run low: jump them. Yellow beams run high: stay down. It speeds up, slows down, stops and turns back.
function sweeper(level, r) {
  const R = 4.05, RAIL = 4.52, TOWER = 1.05, LOW = 0.36, HIGH = 1.98, REST = 0.55, on = 1.0, dir = r.sign(), a0 = r() * 6.28, arms = level < 2 ? 2 : level < 6 ? 3 : 4, tall = level === 1 || level > 2
  const w = [1.2, 1.3, 1.1, 1.1, 1.2, 1.3][level] ?? 1.05 + (level - 6) * 0.14, wave = w * Math.min(0.26, 0.16 + level * 0.03), ph = r() * 6
  const cuts = level < 2 ? [r.range(3.8, 6.4)] : [r.range(3.2, 4.4), r.range(6.4, 7.8)]
  const run = (t) => w * (t + 0.018 * t * t) + wave * Math.sin(t * 2.1 + ph)
  const angle = (t) => { let a = a0, from = 0, s = dir; for (const T of cuts) { if (t < T) break; a += s * (run(T) - run(from)); from = T + REST; s = -s; if (t < from) return a } return a + s * (run(t) - run(from)) }
  const way = (t) => { let s = dir; for (const T of cuts) if (t > T + REST / 2) s = -s; return s }, still = (t, early = 0) => cuts.some((T) => t > T - early && t < T + REST)
  const rate = (t) => (still(t) ? 0.01 : w * (1 + 0.036 * t) + wave * 2.1 * Math.cos(t * 2.1 + ph))
  const each = (t, f, shift = 0) => { const a = angle(t); for (let i = 0; i < arms; i++) f(a + ((i + shift) * 6.2832) / arms) }
  return {
    ...base, id: 'sweeper', biome: 'lab', fit: { x: 2.7, z: 2.7 },
    floor: (x, z) => (Math.hypot(x, z) <= R ? 0 : null),
    /** Whoever walks into the turret puts their hands on it. */
    wall: (toy) => { const d = Math.hypot(toy.x, toy.z); return d < TOWER + 0.06 && toy.y < 1 && -(Math.sin(toy.yaw) * toy.x + Math.cos(toy.yaw) * toy.z) > d * 0.6 },
    act(toy, t, dt) {
      const d = Math.max(0.01, Math.hypot(toy.x, toy.z)), x = toy.x / d, z = toy.z / d, into = -(toy.vx * x + toy.vz * z)
      // The turret stops you before you are inside it, and you slide around it.
      if (toy.y < 1 && d - Math.max(0, into) * dt < TOWER) { const to = Math.max(d, Math.min(TOWER, d + 5 * dt)); toy.x = x * to; toy.z = z * to; if (into > 0) { toy.vx += x * into; toy.vz += z * into } }
      const hit = (a) => {
        const ux = Math.cos(a), uz = Math.sin(a), along = toy.x * ux + toy.z * uz, off = toy.z * ux - toy.x * uz
        if (along < 0.5 || Math.abs(off) > 0.28 || toy.stun > 0) return
        // Near the rim the cart is right behind the beam: you leave ahead of it, more to the side than outwards.
        const push = Math.min(8.5, Math.max(2.5 + w * d * 0.5, rate(t) * d + 3.4 * ramp(d, 2.6, 3.6))) * way(t), out = clamp((4.15 - d) * 8, 2, 6.2)
        toy.knock(ux * out - uz * push, 5.4, uz * out + ux * push)
      }
      // The carts hang from the rim. Nobody goes through them: you slip over the edge ahead of any cart that comes, and drop clear of the rail.
      if (d > R - 0.25 && d < RAIL && toy.y > -0.3) {
        const shove = (a) => { const off = toy.z * Math.cos(a) - toy.x * Math.sin(a), near = 0.66 - Math.abs(off); if (near > 0 && x * Math.cos(a) + z * Math.sin(a) > 0) { const k = (Math.sign(off) || way(t)) * Math.min(near, 7 * dt); toy.x -= z * k; toy.z += x * k } }
        if (toy.y < 0.62) each(t, shove); if (tall) each(t, shove, 0.5)
        if (d > R && toy.y <= 0.02) { const out = toy.vx * x + toy.vz * z, more = Math.max(0, 3.6 - out); toy.vx += x * more; toy.vz += z * more; toy.y = Math.max(0, toy.y); toy.vy = Math.max(TOY.gravity * dt, toy.vy) }
      }
      if (t < on || toy.stun > 0 || still(t)) return   // while it changes its mind the beam only flickers
      if (toy.y <= 0.52) each(t, hit)
      if (tall && toy.y > 0.42) each(t, hit, 0.5)
    },
    danger: (x, z) => { const d = Math.hypot(x, z); return d > R ? 1 : clamp((d - 2.9) / 1.2, 0, 1) * 0.6 + (d < 1.4 ? 0.35 : 0) },
    threat(toy, t) {
      let soon = Infinity
      const stop = cuts.find((T) => t > T - 0.1 && t < T + REST), rest = stop === undefined ? 0 : stop + REST - t
      if (t < on - 0.4 || rest > REST / 2) return soon
      const d = Math.max(1, Math.hypot(toy.x, toy.z)), own = ((toy.x * toy.vz - toy.z * toy.vx) / (d * d)) * way(t), closing = Math.max(0.35, (rest ? w : rate(t)) - own)
      each(t, (a) => {
        let gap = (Math.atan2(toy.z, toy.x) - a) * way(t) % 6.2832
        if (gap < -0.12) gap += 6.2832
        soon = Math.min(soon, rest + Math.max(0, gap - 0.28 / d) / closing)
      })
      return soon
    },
    watch(toy, t) { let best = null, near = 9; each(t, (a) => { const x = Math.cos(a) * 3, z = Math.sin(a) * 3, d = Math.hypot(toy.x - x, toy.z - z); if (d < near) { near = d; best = [x, z] } }); return best },
    draw(t, P, L) {
      const a = angle(t), grow = ramp(t, on - 0.45, on), wait = still(t, 0.35), flick = wait ? 0.55 + 0.45 * Math.abs(Math.sin(t * 26)) : 1
      // A round steel plate, a rail around its side and a fixed base in the middle.
      P.use('sheet'); P.drum(0, -0.38, 0, R * 2 + 0.1, 0.62, R * 2 + 0.1, '#7d8b93'); P.use(L.floor); P.drum(0, -0.05, 0, R * 1.93, 0.1, R * 1.93, L.a)
      P.use('steel'); P.tube(0, -0.03, 0, R * 2 + 0.14, 0.16, '#5d686d'); P.track('#39434a', '#eef3f4')
      P.use('sheet'); P.drum(0, 0.10, 0, 1.75, 0.22, 1.75, '#55636c')
      // Everything above that base is one turret and turns as one: body, column, head and lamp. Bolts, ribs and the cage around the lamp make it show.
      P.place(0, 0, 0, -a); P.use('sheet'); P.drum(0, 0.4, 0, 1.2, 0.9, 1.2, '#6d7c86'); const top = tall ? HIGH + 0.24 : 0.92
      P.use('steel'); for (let i = 0; i < 6; i++) P.stud(Math.cos(i * 1.0472 + 0.5236) * 0.48, 0.85, Math.sin(i * 1.0472 + 0.5236) * 0.48, 0.12, 0.10, 0.12, '#c5ccce')
      if (tall) {
        P.use('sheet'); P.drum(0, 1.3, 0, 0.44, 1.0, 0.44, '#6d7c86'); P.use('sheet', 2); for (let i = 0; i < 4; i++) P.block(Math.cos(i * 1.5708) * 0.23, 1.2, Math.sin(i * 1.5708) * 0.23, 0.10, 0.78, 0.13, '#c9962f', 1, -i * 1.5708)
        P.use('sheet', 5); P.drum(0, HIGH, 0, 0.86, 0.46, 0.86, '#8f9a9e'); P.use('sheet', 2); for (const y of [-0.21, 0.21]) P.tube(0, HIGH + y, 0, 0.92, 0.07, '#c9962f')
        P.use('steel'); for (let i = 0; i < arms; i++) for (const k of [-1, 1]) { const g = (i * 6.2832) / arms + k * (3.1416 / arms - 0.60); P.stud(Math.cos(g) * 0.44, HIGH, Math.sin(g) * 0.44, 0.12, 0.12, 0.12, '#dfe6e8') }   // two between each pair of nozzles
      }
      P.use('plain'); P.ball(0, top, 0, 0.60, 0.60, 0.60, wait && Math.sin(t * 26) > 0 ? '#ffe9a0' : L.accent)
      P.use('steel'); for (const g of [0, 1.5708]) P.hoop(0, top, 0, 0.72, '#c5ccce', g); P.stud(0, top + 0.33, 0, 0.17, 0.11, 0.17, '#c5ccce')
      // The collar turns, and the nozzles, the beams and the carts at the rim turn with it.
      P.place(0, 0, 0, -a); P.use('sheet', 2); P.tube(0, LOW, 0, 1.62, 0.40, '#c9962f'); P.use('steel'); for (const y of [0.17, 0.55]) P.tube(0, y, 0, 1.70, 0.07, '#aab3b6')
      for (let i = 0; i < 12; i++) if (i % (12 / arms)) P.ball(Math.cos(i * 0.5236) * 0.82, LOW, Math.sin(i * 0.5236) * 0.82, 0.15, 0.15, 0.15, '#c5ccce')
      const beam = (ang, y, hot, pale) => {
        P.place(0, 0, 0, -ang)
        const x0 = y > 1 ? 0.62 : 1.12, x1 = R + 0.10, len = (x1 - x0) * grow
        P.use('sheet', 4); P.drum(x0 - 0.16, y, 0, 0.44, 0.40, 0.44, '#3a4247', 1, 0, Math.PI / 2); P.use('steel'); for (const x of [x0 - 0.24, x0 - 0.10, x0 + 0.04]) P.hoop(x, y, 0, 0.50, '#c5ccce', Math.PI / 2)
        P.cart(y, -a * 28, '#c9962f', '#6d7c86'); P.use('sheet', 6); P.block(R + 0.22, y, 0, 0.24, 0.40, 0.40, '#c9962f'); P.use('steel'); P.hoop(R + 0.09, y, 0, 0.38, '#c5ccce', Math.PI / 2)
        if (grow <= 0) return
        P.use('lava', t * 2.3, t * 1.7); P.drum(x0 + len / 2, y, 0, 0.17 * flick, len, 0.17 * flick, t < on ? pale : hot, 1, 0, Math.PI / 2)
        // Rings of light slide out along the beam.
        for (let j = 0; j < 5; j++) { const k = (j / 5 + t * 0.8) % 1; if (k < grow) P.hoop(x0 + 0.1 + k * (x1 - x0 - 0.2), y, 0, (0.24 + 0.16 * Math.sin(k * 3.14)) * flick, pale, Math.PI / 2) }
      }
      each(t, (g) => beam(g, LOW, '#ff2036', '#ffb3b0')); if (tall) each(t, (g) => beam(g, HIGH, '#ffc21a', '#fff0b0'), 0.5)
      P.tilt(0, 0)
    },
  }
}

// 3. POLAR — the ice breaks down to a small floe, and then the floe itself starts to travel: it freezes ahead and melts behind.
function thinIce(level, r) {
  const plan = [[[5, 6], [4, 4], [3, 3]], [[4, 5], [3, 4], [3, 3]], [[4, 4], [3, 3], [3, 2]], [[4, 4], [3, 3], [2, 3]], [[3, 4], [3, 2], [2, 2]], [[3, 4], [3, 2], [2, 2]]][level] || [[3, 3], [2, 2], [2, 1]]
  const warn = Math.max(0.5, 1.1 - level * 0.07), hop = Math.max(0.45, 1.35 - level * 0.09), early = hop * 0.7, steps = [{ c: 0, q: 0, w: COLS, h: ROWS, at: -9 }]
  plan.forEach(([w, h], i) => { const p = steps[i]; steps.push({ w, h, c: p.c + r.int(p.w - w + 1), q: p.q + r.int(p.h - h + 1), at: 1.7 + i * Math.max(0.7, 1.35 - level * 0.07) }) })
  for (let at = steps[3].at + hop, back = null; at < ROUND - 0.3; at += hop) {
    const p = steps[steps.length - 1], far = level > 2 && p.h > 2 ? 2 : 1
    const ways = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1], [0, far], [0, -far]].filter(([x, z]) => p.c + x >= 0 && p.q + z >= 0 && p.c + x + p.w <= COLS && p.q + z + p.h <= ROWS && !(back && x === back[0] && z === back[1]))
    const [x, z] = ways[r.int(ways.length)]; back = [-x, -z]; steps.push({ ...p, c: p.c + x, q: p.q + z, at })
  }
  const holds = (s, c, q) => c >= s.c && q >= s.q && c < s.c + s.w && q < s.q + s.h
  const now = (t) => { let i = 0; while (i + 1 < steps.length && steps[i + 1].at <= t) i++; return i }
  /** Seconds this tile still has. Negative: how long ago it went. */
  const left = (c, q, t) => {
    const i = now(t); let on = holds(steps[i], c, q)
    if (!on && i + 1 < steps.length && t > steps[i + 1].at - early + 0.2 && holds(steps[i + 1], c, q)) on = true
    if (!on) { let k = i; while (k > 0 && !holds(steps[k - 1], c, q)) k--; return k > 0 ? steps[k].at - t : -9 }
    for (let k = i + 1; k < steps.length; k++) if (!holds(steps[k], c, q)) return steps[k].at - t
    return 9
  }
  /** Seconds since the last tile here let go. */
  const lost = (c, q, t) => { for (let k = now(t); k > 0; k--) if (holds(steps[k - 1], c, q) && !holds(steps[k], c, q)) return t - steps[k].at; return 9 }
  return {
    ...base, id: 'thinIce', biome: 'polar', grip: Math.max(0.09, 0.18 - level * 0.01),
    floor(x, z, t) { const c = col(x), q = row(z); return inside(c, q) && left(c, q, t) > 0 ? 0 : null },
    danger(x, z, t) {
      const c = col(x), q = row(z)
      if (!inside(c, q)) return 1
      const time = left(c, q, t); if (time < 0.25) return 1
      const i = now(t), s = steps[Math.min(steps.length - 1, i + 1)], mx = -HALF.x + (s.c + s.w / 2) * TW, mz = -HALF.z + (s.q + s.h / 2) * TD
      return (time < 1.9 ? 0.6 : 0) + Math.min(0.38, Math.hypot(x - mx, z - mz) * 0.10)
    },
    draw(t, P, L) {
      const i = now(t), next = steps[i + 1]
      for (let c = 0; c < COLS; c++) for (let q = 0; q < ROWS; q++) {
        const time = left(c, q, t), ice = (c * 3 + q * 5) % 4 ? L.a : L.b, f = lost(c, q, t); let x = cx(c), color = ice, gone = 0
        // The old tile sinks and gets erased, even if a new one is already freezing in its place.
        if (f < 0.42) { P.fade(erased(f)).use(L.floor, c * 1.9, q * 1.5); P.block(x, -0.3 - 1.2 * f - 5 * f * f, cz(q), TW - 0.03, 0.6, TD - 0.03, ice, 1, f * 0.7 * (c % 2 ? 1 : -1)) }
        if (next && !holds(steps[i], c, q) && holds(next, c, q) && t > next.at - early) gone = 1 - ramp(t, next.at - early, next.at - early + 0.35)
        else if (time <= 0) continue
        else if (time < warn) { x += Math.sin(t * 55 + q) * 0.03; color = Math.sin(time * 22) > 0 ? L.accent : L.a }
        P.fade(gone).use(L.floor, c * 1.9, q * 1.5); P.block(x, -0.3, cz(q), TW - 0.03, 0.6, TD - 0.03, color)
      }
      P.fade(0)
    },
  }
}

// 4. SNACKS — candy walls sweep a giant pizza while somebody keeps eating it, slice by slice.
function squeeze(level, r) {
  const v = Math.min(9, 3.9 + level * 0.45), every = Math.max(0.8, 1.95 - level * 0.13), gw = Math.max(0.95, 2.25 - level * 0.14), way = r.sign(), walls = [], RX = 3.95, RZ = 4.95
  // Slices go one after another, always next to each other, so what is left is one piece.
  const eaten = Math.min(5, 2 + ((level + 1) >> 1)), first = r.int(8), gone = new Array(8).fill(99)
  for (let i = 0, lo = first, hi = first; i < eaten; i++) { const k = i === 0 ? first : r() < 0.5 ? (lo = (lo + 7) % 8) : (hi = (hi + 1) % 8); gone[k] = 3.0 + (i * 5.2) / Math.max(1, eaten - 1) - Math.min(0.8, level * 0.2) }
  const part = (x, z) => Math.floor((((Math.atan2(z / RZ, x / RX) + 6.28319) % 6.28319) / 0.785398)) % 8
  const alive = (x, z, t) => Math.hypot(x / RX, z / RZ) <= 1 && t < gone[part(x, z)]
  const at = (w, t) => -7 + v * (t - w.s), H = 1.95, LOW = 0.62
  // A gap is only good if there is pizza behind it at the moment the wall passes.
  const room = (g, s) => { let n = 0; for (let u = -4.5; u <= 4.5; u += 0.5) { const when = s + (u + 7) / v; if (when < ROUND && alive(g - 0.45, u * way, when + 0.35) && alive(g + 0.45, u * way, when + 0.35)) n++ } return n }
  for (let s = 0.35, i = 0, g = r.range(-1.2, 1.2); s < ROUND - 1.7; s += every, i++) {
    const low = i > 0 && i % (level > 1 ? 3 : 4) === 2; let best = g, score = -1
    for (let k = 0; k < 24 && !low; k++) { const n = r.range(-2.7, 2.7), far = Math.abs(n - g), q = Math.min(5, room(n, s)) + (far > 1.3 && far < every * 2.5 ? 3 : 0) + (far < every * 2.9 ? 2 : 0) + r() * 0.5; if (q > score) { score = q; best = n } }
    g = best; walls.push({ s, g, low })
  }
  return {
    ...base, id: 'squeeze', biome: 'sweets', fit: { x: 2.9, z: 3.6 },
    floor: (x, z, t) => (alive(x, z, t) ? 0 : null),
    wall: (toy) => toy.shoved > 0 && Math.cos(toy.yaw) * way < -0.4,   // facing the wall that is coming: hands on it, heels in
    act(toy, t, dt) {
      for (const w of walls) {
        const u = at(w, t), here = toy.z * way
        if (t < w.s + 0.3 || u > 5.6 || Math.abs(here - u) > 0.66) continue
        if (w.low ? toy.y > LOW - 0.12 : toy.y > H || Math.abs(toy.x - w.g) < gw / 2 - 0.26) continue
        // Clip the corner of a gap kindly; anything else is a shove towards the edge.
        if (!w.low && Math.abs(toy.x - w.g) < gw / 2 + 0.12) { toy.x += Math.sign(w.g - toy.x) * 0.06; continue }
        if (here > u - 0.2) { toy.z += way * Math.min(u + 0.66 - here, (v + 4) * dt); toy.vz = way * Math.max(toy.vz * way, v); toy.shoved = 0.2 }   // carried off, not put in front of it at once
      }
    },
    danger(x, z, t) {
      const e = Math.hypot(x / RX, z / RZ), k = part(x, z), u = z * way
      if (e > 0.98 || t > gone[k] - 0.3) return 1
      let d = clamp((e - 0.62) / 0.36, 0, 1) * 0.35 + ramp(u, 1.5, 4.5) * 0.25 + (gone[k] - t < 1.5 ? 0.55 : 0)
      for (const w of walls) {
        const eta = (u - at(w, t)) / v
        if (w.low || eta < -0.15 || eta > 2.4 || t + eta < w.s) continue
        const miss = Math.abs(x - w.g) - gw / 2 + 0.45
        if (miss > 0) d += (0.55 + 0.1 * Math.min(miss, 4)) * (1.25 - eta / 2.4)
        break
      }
      return Math.min(d, 1)
    },
    threat(toy, t) { for (const w of walls) if (w.low) { const eta = (toy.z * way - 0.5 - at(w, t)) / v; if (eta > -0.05 && eta < 3) return eta } return Infinity },
    watch(toy, t) { for (const w of walls) { const u = at(w, t); if (t > w.s && u < toy.z * way + 0.5) return [w.low ? toy.x : w.g, u * way] } return null },
    draw(t, P, L) {
      for (let i = 0; i < 8; i++) {
        const f = t - gone[i], a = (i + 0.5) * 0.785398, out = 0.03 + (f > -1.2 && f < 0 ? 0.05 + 0.04 * Math.sin(t * 50) : 0)
        if (f > 0.45) continue
        P.fade(ramp(f, 0, 0.42)); P.slice('pizza', i, Math.cos(a) * out * 1.4, -0.24 - Math.max(0, f) * 1.2, Math.sin(a) * out * 1.4, RX * 2, 0.62, RZ * 2, f > -1.2 && Math.sin(f * 24) > 0 ? '#ff9a86' : L.a)
      }
      for (const w of walls) {
        const u = at(w, t), z = u * way; if (t < w.s || u > 6.3) continue
        P.fade(Math.max(1 - ramp(t, w.s, w.s + 0.4), ramp(u, 5.1, 6.2))).use(L.rock)
        if (w.low) { P.block(0, LOW / 2, z, HALF.x * 2, LOW, 0.6, L.accent); continue }
        const l = w.g - gw / 2 + HALF.x, rr = HALF.x - (w.g + gw / 2)
        if (l > 0.15) P.block(-HALF.x + l / 2, H / 2, z, l, H, 0.6, '#f6f1ea')
        if (rr > 0.15) P.block(HALF.x - rr / 2, H / 2, z, rr, H, 0.6, '#f6f1ea')
      }
      P.fade(0)
    },
  }
}

// 5. CANYON — a fan pushes everyone; the wind keeps turning and the floor has holes.
function gust(level, r) {
  const W = 3.67, D = 4.6, power = 3.3 + level * 0.24, every = Math.max(0.8, 2.3 - level * 0.16), blows = [], holes = new Set()
  let a = r() * 6.28
  for (let s = 0.9; s < ROUND; s += every) { blows.push({ s, a }); a += r.sign() * r.range(1.3, 2.6) }
  for (let i = 0; i < Math.min(16, 2 + level * 1.6); i++) holes.add(r.int(5) * 10 + r.int(7))
  const c5 = (x) => Math.floor((x + W) / (W * 2 / 5)), r7 = (z) => Math.floor((z + D) / (D * 2 / 7))
  const wind = (t) => { let b = null; for (const w of blows) if (t >= w.s) b = w; if (!b) return [0, 0, blows[0].a]; const k = ramp(t, b.s, b.s + 0.45) * power; return [Math.cos(b.a) * k, Math.sin(b.a) * k, b.a] }
  const hole = (x, z, t) => t > 1.1 && holes.has(c5(x) * 10 + r7(z))
  return {
    ...base, id: 'gust', biome: 'canyon', fit: { x: 2.8, z: 3.6 },
    floor: (x, z, t) => (rect(x, z, W, D) && !hole(x, z, t) ? 0 : null),
    act(toy, t, dt) { const [x, z] = wind(t); toy.x += x * dt; toy.z += z * dt },
    danger(x, z, t) {
      if (!rect(x, z, W, D) || (holes.has(c5(x) * 10 + r7(z)))) return 1
      const [wx, wz] = wind(t), k = 0.45
      const ahead = rect(x + wx * k, z + wz * k, W - 0.2, D - 0.2) && !hole(x + wx * k, z + wz * k, 9) ? 0 : 0.5
      return ahead + Math.hypot(x + wx * 0.25, z + wz * 0.25) * 0.07
    },
    wind,
    draw(t, P, L) {
      const w = W * 2 / 5, d = D * 2 / 7
      for (let c = 0; c < 5; c++) for (let q = 0; q < 7; q++) {
        let y = -0.35, gone = 0, color = (c + q) % 2 ? L.a : L.b
        if (holes.has(c * 10 + q)) { if (t > 1.1) { y -= 14 * (t - 1.1) ** 2; gone = erased(t - 1.1) } else color = L.accent; if (gone >= 1) continue }
        P.fade(gone).use(L.floor, c * 1.9, q * 2.3); P.block(-W + (c + 0.5) * w, y, -D + (q + 0.5) * d, w - 0.04, 0.7, d - 0.04, color)
      }
      P.fade(0)
      // One fan per gust: the simulation builds it before it blows and deletes it afterwards.
      blows.forEach((w, i) => { const end = blows[i + 1]?.s ?? 99, gone = Math.max(1 - ramp(t, w.s - 0.6, w.s - 0.1), ramp(t, end - 0.1, end + 0.35)); if (gone < 1) fan(P, L, -Math.cos(w.a) * 5.5, -Math.sin(w.a) * 6.5, -w.a, t, gone, ramp(t, w.s - 0.3, w.s + 0.3)) })
      const [wx, wz, ang] = wind(t), force = Math.hypot(wx, wz) / power
      for (let i = 0; i < 16 && force > 0.05; i++) {
        const k = ((t * (1.0 + (i % 4) * 0.12) + i * 0.37) % 1) * 12 - 6, s = ((i * 0.618) % 1) * 9 - 4.5, thin = 1 - Math.abs(k) / 6
        P.beam(Math.cos(ang) * k - Math.sin(ang) * s, 0.35 + (i % 4) * 0.42, Math.sin(ang) * k + Math.cos(ang) * s, (0.5 + (i % 3) * 0.4) * force * thin, 0.028, '#f0d6a2', -ang)
      }
    },
    watch(toy, t) { const [, , a] = wind(t); return [-Math.cos(a) * 5.5, -Math.sin(a) * 6.5] },
  }
}

/** An old workshop fan standing in the mud: a steel drum with a wire guard, five blades, a motor and a painted stand. It blows along its own x. */
function fan(P, L, x, z, ry, t, gone, power) {
  const y = 1.25, W = 2.7, paint = '#c9962f'
  P.fade(gone); P.place(x, 0, z, ry)
  P.use('sheet', 2); P.block(-0.05, -1.55, 0, 0.42, 2.9, 0.42, paint); P.block(-0.05, -0.12, 0, 0.5, 0.22, 2.9, paint); for (const s of [-1, 1]) P.block(-0.05, 0.62, s * 1.42, 0.3, 1.6, 0.16, paint)
  P.place(x, y, z, ry)
  P.use('sheet', 5); P.tube(0, 0, 0, W, 0.62, '#8b979c', Math.PI / 2); P.use('sheet', 9); for (const k of [-0.29, 0.29]) P.tube(k, 0, 0, W + 0.12, 0.09, '#aab3b6', Math.PI / 2)
  P.use('sheet', 1); P.drum(-0.42, 0, 0, 0.62, 0.6, 0.62, '#4d585e', 1, 0, Math.PI / 2); P.use('sheet', 3); P.drum(0.36, 0, 0, 0.42, 0.08, 0.42, '#c5ccce', 1, 0, Math.PI / 2)
  for (const size of [0.75, 1.3, 1.9]) P.hoop(0.36, 0, 0, size, '#c5ccce', Math.PI / 2)
  for (let i = 0; i < 10; i++) { P.place(x, y, z, ry, i * 0.6283); P.drum(0.36, 0.76, 0, 0.045, 1.2, 0.045, '#c5ccce') }
  // Five twisted blades. They pick up speed when the gust starts.
  P.use('steel', 1); for (let i = 0; i < 5; i++) { P.place(x, y, z, ry, t * (7 + 12 * power) + i * 1.2566); P.petal(0.05, 0.66, 0, 0.09, 1.12, 0.62, L.accent, 0.62) }
  P.tilt(0, 0); P.fade(0)
}

// 6. SEA — the raft rocks, rows of barrels roll over it and the ropes give way: trunks float off from the sides.
function raft(level, r) {
  const A = Math.min(0.34, 0.17 + level * 0.016), f1 = r.range(0.95, 1.2) + level * 0.1, f2 = r.range(0.7, 1.0) + level * 0.1, p1 = r() * 6, p2 = r() * 6, balls = [], LOGS = 8, BR = 0.55
  const v = Math.min(10, 4.4 + level * 0.45), every = Math.max(0.65, 1.8 - level * 0.12), cuts = new Array(LOGS).fill(null), loose = Math.min(5, 2 + (level >> 1))
  for (let i = 0, lo = 0, hi = LOGS - 1, side = r.sign(); i < loose; i++, side = -side) cuts[side < 0 ? lo++ : hi--] = { at: 2.8 + (i * 5) / Math.max(1, loose - 1) - Math.min(0.8, level * 0.2), side }
  const there = (i, t) => i >= 0 && i < LOGS && !(cuts[i] && t >= cuts[i].at), edges = (t) => { let lo = 0, hi = LOGS - 1; while (!there(lo, t)) lo++; while (!there(hi, t)) hi--; return [lo - LOGS / 2, hi + 1 - LOGS / 2] }
  // Barrels come in rows over five lanes. There is always a free lane, except in the full rows of later visits: those are for jumping.
  for (let s = 1.1, i = 0; s < ROUND - 1.1; s += every, i++) {
    const dir = r.sign(), full = level > 1 && i % (level > 5 ? 2 : level > 3 ? 3 : 4) === 1, n = full ? 5 : Math.min(4, 2 + (level > 0 ? 1 : 0) + (level > 3 ? 1 : 0)), [lo, hi] = edges(s)
    r.shuffle([0, 1, 2, 3, 4]).slice(0, n).forEach((lane) => balls.push({ s, dir, z: lane * 2 - 4, from: dir > 0 ? lo + 0.2 : hi - 0.2 }))
  }
  const tilt = (t) => { const k = A * ramp(t, 0.5, 2.2); return [k * Math.sin(f1 * t + p1), k * 0.8 * Math.sin(f2 * t + p2)] }
  const ballX = (b, t) => b.from + b.dir * v * Math.max(0, t - b.s), rolling = (b, t) => { if (t < b.s) return false; const x = ballX(b, t), [lo, hi] = edges(t); return b.dir > 0 ? x < hi + 0.4 : x > lo - 0.4 }
  // When each barrel runs out of raft: at the edge, or when the trunk under it lets go.
  for (const b of balls) { b.off = b.s; while (b.off < b.s + 6) { const [lo, hi] = edges(b.off), x = ballX(b, b.off); if (b.dir > 0 ? x > hi + 0.2 : x < lo - 0.2) break; b.off += 1 / 120 } }
  return {
    ...base, id: 'raft', biome: 'sea', grip: 0.55,
    floor(x, z, t) { if (!rect(x, z) || !there(Math.floor(x + LOGS / 2), t)) return null; const [a, b] = tilt(t); return -a * x - b * z },
    act(toy, t, dt) {
      if (toy.ground) { const [a, b] = tilt(t); toy.x += a * 15 * dt; toy.z += b * 15 * dt }
      for (const b of balls) {
        if (toy.stun > 0 || !rolling(b, t)) continue
        const x = ballX(b, t), [ta, tb] = tilt(t), y = -ta * x - tb * b.z + BR
        const off = Math.max(0, Math.abs(toy.x - x) - 0.18)   // it is round: clearing the top is enough
        if (off < BR && Math.abs(toy.z - b.z) < 0.9 && toy.y + 0.16 < y + 0.8 * Math.sqrt(BR * BR - off * off)) toy.knock(b.dir * 4.4, 4.6, (toy.z - b.z) * 4)
      }
    },
    danger(x, z, t) {
      const i = Math.floor(x + LOGS / 2)
      if (!rect(x, z) || !there(i, t + 0.3)) return 1
      const [a, b] = tilt(t + 0.3), [lo, hi] = edges(t + 1.3), mid = (lo + hi) / 2
      let d = Math.hypot(x - mid + a * 5, z * 0.8 + b * 5) * 0.09 + (there(i, t + 1.3) ? 0 : 0.5)
      for (const k of balls) { const q = ballX(k, t); if (t > k.s - 0.5 && (t < k.s || rolling(k, t)) && Math.abs(z - k.z) < 1.15 && (x - q) * k.dir > -0.6) d += 0.45 * (1 - Math.min(1, Math.abs(x - q) / 9)) }
      return Math.min(1, d)
    },
    threat(toy, t) {
      let soon = Infinity
      for (const b of balls) if ((rolling(b, t) || (t < b.s && t > b.s - 0.5)) && Math.abs(toy.z - b.z) < 1.1) { const e = Math.max(0, b.s - t) + ((toy.x - ballX(b, t)) * b.dir - 0.7) / Math.max(1.5, v - toy.vx * b.dir); if (e > -0.05) soon = Math.min(soon, e) }
      return soon
    },
    watch(toy, t) { let best = null, near = 7; for (const b of balls) { const x = ballX(b, t), d = Math.hypot(toy.x - x, toy.z - b.z); if (t > b.s - 0.4 && (toy.x - x) * b.dir > -0.5 && d < near && (t < b.s || rolling(b, t))) { near = d; best = [x, b.z] } } return best },
    draw(t, P, L) {
      const [a, b] = tilt(t), [lo, hi] = edges(t)
      P.tilt(b, a)
      // Eight trunks side by side with their sawn ends showing, tied with rope to two beams underneath.
      for (let i = 0; i < LOGS; i++) {
        const f = cuts[i] ? t - cuts[i].at : -9, drift = Math.max(0, f); if (f > 1.6) continue
        const lx = -3.5 + i + (cuts[i] ? cuts[i].side * drift * 1.5 : 0) + (f > -1.1 && f < 0 ? Math.sin(t * 48) * 0.035 : 0), y = -0.27 - drift * drift * 1.6, long = 10.1 + (i * 7 % 5) * 0.09, hot = f > -1.1 && f < 0 && Math.sin(f * 24) > 0
        P.fade(ramp(f, 0.7, 1.5)).use('bark', i * 0.37, i * 0.61); P.drum(lx, y, 0, 1.17, long, 0.66, hot ? L.accent : ['#8d6a4a', '#7a583c', '#94714f', '#836044'][i % 4], 1, 0, 0, Math.PI / 2)
        P.use('wood', i); P.drum(lx, y, 0, 1.02, long + 0.05, 0.54, '#d8ab74', 1, 0, 0, Math.PI / 2)
        P.fade(ramp(f, 0, 0.35)).use('knit', i); if (f < 0.35) for (const z of [-3.62, -3.44, 3.44, 3.62]) P.drum(lx, y - drift * drift * 5, z, 1.23, 0.13, 0.72, '#c9ad7c', 1, 0, 0, Math.PI / 2)
      }
      P.fade(0); for (const z of [-3.53, 3.53]) { P.use('bark', z); P.drum((lo + hi) / 2, -0.78, z, 0.5, hi - lo + 0.7, 0.5, '#6d4f37', 1, 0, Math.PI / 2) }
      for (const k of balls) {
        if (t < k.s - 0.55) continue
        const x = ballX(k, t), past = Math.max(0, t - k.off) * v, gone = Math.max(1 - ramp(t, k.s - 0.55, k.s - 0.1), ramp(past, 0.6, 2.2)); if (gone >= 1) continue
        P.fade(gone).use('wood', k.s + k.z); P.barrel(x, BR - past * past * 0.55, k.z, 1.1, 1.5, '#b07a48', 0, Math.PI / 2, 0, -k.dir * v * Math.max(0, t - k.s) / BR)
      }
      P.fade(0); P.tilt(0, 0)
    },
  }
}

const MAKERS = [crumble, squeeze, sweeper, raft, thinIce, gust]
export const TESTS = MAKERS.length

/** The order of one lap: always shuffled, and never the same test twice in a row across laps. */
function orderOf(seed, lap) {
  let order = []
  for (let i = 0; i <= lap; i++) { const last = order[TESTS - 1]; order = rng(seed + i * 977).shuffle(MAKERS); if (order[0] === last) order.push(order.shift()) }
  return order
}
const STEP_UP = 3   // the level goes up every three tests, with no ceiling: a match is meant to last a couple of minutes, and nobody gets past four or five
/** The test for a round. Every match has its own order, and each time a test comes back it is harder. */
export function stageFor(seed, round) {
  const order = orderOf(seed, Math.floor(round / TESTS)), level = Math.floor(round / STEP_UP)
  const stage = order[round % TESTS](level, rng(seed * 31 + round * 7919 + 5))
  stage.level = level
  return stage
}
