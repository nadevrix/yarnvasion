// The match itself: toys, physics, falling and the ten-second switch. No drawing here, so it also runs in tests.
import { ROUND, TOY, FLUID_Y, RIVALS } from './config.js'
import { stageFor } from './stages.js'
import { rng, clamp } from './rng.js'
import { think } from './rivals.js'

export const STEP = 1 / 60

export class Toy {
  constructor(id, name, look, skill = null) {
    Object.assign(this, { id, name, look, skill, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, yaw: 0, stun: 0, coyote: 0, wantJump: 0, shoved: 0, ground: true, falling: false, out: false, outAt: 0, wx: 0, wz: 0, squash: 0, squashV: 0, stride: 0, tumble: 0, mind: {} })
  }
  knock(x, y, z) { this.vx = x; this.vy = y; this.vz = z; this.ground = false; this.stun = TOY.stun; this.squashV = 4; this.hit = true }
  jump() { this.wantJump = 0.14 }
}

export class Match {
  /** hooks: { change(stage), splash(toy), jump(toy), hit(toy) } — all optional.
   *  Online, each phone moves only its own toys. The others are `remote`: they coast here until news of them arrives, and the room says when it is over. */
  constructor({ seed, toys, hooks = {}, online = false, stage = null }) {
    this.online = online; this.seed = seed; this.toys = toys; this.hooks = hooks; this.time = 0; this.round = 0; this.over = false; this.dice = rng(seed + 99)
    this.stage = stage || stageFor(seed, 0)
    toys.forEach((toy, i) => { const a = (i / toys.length) * 6.283, r = toys.length > 1 ? 1.9 + (i % 2) * 0.9 : 0; toy.x = Math.cos(a) * r; toy.z = Math.sin(a) * r * 1.2 + 0.5; toy.yaw = Math.atan2(-toy.x, 1) })
  }
  get t() { return this.time - this.round * ROUND }
  get alive() { return this.toys.filter((t) => !t.out) }

  step(dt = STEP) {
    if (this.over) return
    this.time += dt
    if (this.time >= (this.round + 1) * ROUND && !this.stage.still) this.next()
    const { stage, toys } = this, t = this.t
    for (const toy of toys) if (!toy.out && toy.skill !== null && !toy.remote) think(toy, stage, t, dt, this)
    for (const toy of toys) if (!toy.out) this.move(toy, stage, t, dt)
    for (let i = 0; i < toys.length; i++) for (let j = i + 1; j < toys.length; j++) bump(toys[i], toys[j], stage, t, dt)
    const left = this.alive.length
    if (!this.online && (left === 0 || (toys.length > 1 && left === 1))) this.over = true
  }

  /** Straight to a moment of the match, for somebody who comes in late. */
  jumpTo(time) { this.time = time; this.round = Math.floor(time / ROUND); this.stage = stageFor(this.seed, this.round) }

  next() {
    this.round++
    this.stage = stageFor(this.seed, this.round)
    const { x, z } = this.stage.fit, disc = this.stage.id === 'sweeper'
    for (const toy of this.toys) {
      if (toy.out || toy.falling) continue
      toy.x = clamp(toy.x, -x, x); toy.z = clamp(toy.z, -z, z)
      for (let i = 0; i < 12 && this.stage.floor(toy.x, toy.z, 0) === null; i++) { toy.x *= 0.92; toy.z *= 0.92 }   // the new floor may be round
      const d = Math.hypot(toy.x, toy.z)
      if (disc && d > 3) { toy.x *= 3 / d; toy.z *= 3 / d } else if (disc && d < 1.4) { const k = 1.4 / Math.max(d, 0.05); toy.x = toy.x * k || 1.4; toy.z *= k }
      Object.assign(toy, { y: Math.max(toy.y, 0.05), vx: 0, vz: 0, vy: 4.6, ground: false, stun: 0, mind: {} })
    }
    this.hooks.change?.(this.stage)
  }

  move(toy, stage, t, dt) {
    toy.stun = Math.max(0, toy.stun - dt); toy.shoved = Math.max(0, toy.shoved - dt); toy.wantJump = Math.max(0, toy.wantJump - dt); toy.coyote = Math.max(0, toy.coyote - dt)
    const free = toy.stun <= 0 && !toy.falling
    let wx = free ? toy.wx : 0, wz = free ? toy.wz : 0
    const len = Math.hypot(wx, wz); if (len > 1) { wx /= len; wz /= len }
    const rate = TOY.accel * (toy.ground ? stage.grip : TOY.air * (toy.stun > 0 ? 0.05 : 1)) * dt
    const dx = wx * TOY.speed - toy.vx, dz = wz * TOY.speed - toy.vz, need = Math.hypot(dx, dz), k = need > rate ? rate / need : 1
    toy.vx += dx * k; toy.vz += dz * k
    if (toy.wantJump > 0 && toy.coyote > 0 && free) { toy.vy = TOY.jump; toy.ground = false; toy.coyote = toy.wantJump = 0; toy.squashV = 3.4; this.hooks.jump?.(toy) }
    toy.vy -= TOY.gravity * dt
    toy.hit = false
    stage.act(toy, t, dt)
    if (toy.hit) this.hooks.hit?.(toy)
    toy.x += toy.vx * dt; toy.z += toy.vz * dt; toy.y += toy.vy * dt
    if (toy.fix) { const k = 1 - Math.exp(-dt * 14), f = toy.fix; toy.x += f[0] * k; toy.y += f[1] * k; toy.z += f[2] * k; for (let i = 0; i < 3; i++) f[i] *= 1 - k }
    const y = toy.falling ? null : stage.floor(toy.x, toy.z, t)
    // A floor that swings up catches you even while you are still rising.
    if (y !== null && toy.vy > 0 && toy.y < y && toy.y > y - 0.9) toy.y = y
    if (y !== null && toy.y <= y + (toy.ground ? 0.16 : 0) && toy.vy <= 0 && toy.y > y - 0.9) {
      if (!toy.ground) toy.squashV = Math.max(-7, toy.vy * 0.55)
      toy.y = y; toy.vy = 0; toy.ground = true; toy.coyote = 0.09
    } else toy.ground = false
    if (toy.y < (y === null ? 0 : Math.min(0, y)) - 0.55 && !toy.falling && !toy.remote) toy.falling = true   // below the floor under you, not below a fixed height
    if (toy.y < FLUID_Y && toy.remote) toy.y = FLUID_Y; else if (toy.y < FLUID_Y) { toy.out = true; toy.outAt = this.time - Math.min(STEP, (FLUID_Y - toy.y) / Math.max(1, -toy.vy)); if (!this.online) this.untie(toy); this.hooks.splash?.(toy) }
    const speed = Math.hypot(toy.vx, toy.vz)
    toy.stride += speed * dt * 2.7
    if (len > 0.15 && free) { let turn = Math.atan2(wx, wz) - toy.yaw; turn = Math.atan2(Math.sin(turn), Math.cos(turn)); toy.yaw += turn * Math.min(1, dt * 13) }
    toy.tumble = toy.falling || toy.stun > 0 ? toy.tumble + dt * 7 : toy.tumble * 0.8
    toy.squashV += (-toy.squash * 260 - toy.squashV * 13) * dt; toy.squash = clamp(toy.squash + toy.squashV * dt, -0.42, 0.34)
  }

  /** Two who drop off the same tile go in at the very same instant. Somebody has to be first: one hundredth apart, and in doubt it goes to the player. */
  untie(toy) {
    const tied = () => this.toys.find((o) => o !== toy && o.out && Math.abs(o.outAt - toy.outAt) < 0.0099), other = tied(), way = other?.skill === null ? -0.01 : 0.01
    while (tied()) toy.outAt += way
  }

  /** Final order: whoever lasted longest first. */
  ranking() { return this.order || [...this.toys].sort((a, b) => (b.out ? b.outAt : 1e9) - (a.out ? a.outAt : 1e9)) }
}

/** Two bodies touch. They are never put apart at once, which would look like a jump in space: what they were closing in this step is undone, and any overlap that is left slides out at a walking pace. */
function bump(a, b, stage, t, dt) {
  const tall = Math.abs(a.y - b.y)
  if (a.out || b.out || a.falling || b.falling || tall > 1.3) return
  const dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz) || 0.01, mild = a.skill !== null && b.skill !== null, over = TOY.r * (mild ? 1.7 : 2) - d   // rivals squeeze past each other, not past you
  if (over <= 0) return
  // Coming down on somebody's head: you slide off, more and more as you sink, and they feel the weight.
  const above = tall > 0.45, firm = clamp((1.3 - tall) / 0.4, 0, 1), top = a.y > b.y ? a : b, low = top === a ? b : a
  if (above && top.vy < -1.6 && !top.remote) { if (low.squash > -0.05 && top.vy < -3) low.squashV = -3.2; top.vy += (-1.6 - top.vy) * firm * 0.5 }
  const nx = d > 0.02 ? dx / d : Math.sin(a.yaw), nz = d > 0.02 ? dz / d : Math.cos(a.yaw), rel = (a.vx - b.vx) * nx + (a.vz - b.vz) * nz
  const apart = Math.min(over, (above ? 0 : Math.max(0, rel) * dt) + (above ? 3.4 : 3.8) * firm * dt)
  for (const [toy, way] of [[a, -1], [b, 1]]) {
    if (toy.remote) continue
    const share = above ? (toy === top ? 0.8 : 0.2) : 0.5, x = toy.x + nx * apart * way * share, z = toy.z + nz * apart * way * share
    if (mild && stage.floor(x, z, t) === null) continue   // and they never push each other over the edge
    toy.x = x; toy.z = z
  }
  if (rel > 0 && !above) { const k = rel * (mild ? 0.1 : 0.55); if (!a.remote) { a.vx -= nx * k; a.vz -= nz * k } if (!b.remote) { b.vx += nx * k; b.vz += nz * k } }
}

export const rivals = (look) => RIVALS.map(([name, skill], i) => new Toy(i + 1, name, look(i), skill))
