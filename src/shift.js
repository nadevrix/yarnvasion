// What goes on behind the glass. The scientist at the left lives on coffee, the one at the right knits. Each has a door: COFFEE and YARN.
// Everything follows from the round and its clock, so the two never get out of step.
import { clamp, ramp } from './rng.js'

const ease = (v) => v * v * (3 - 2 * v), rise = (t, a, b) => ease(ramp(t, a, b)), during = (t, a, b, c, d) => rise(t, a, b) * (1 - rise(t, c, d)), mix = (a, b, k) => a + (b - a) * k
// One scene per test, drawn by lot. In even tests the left one runs out of coffee; in odd ones the right one runs out of patience.
export const SLAP = 5.3
export const act = (round, seed) => { const coin = Math.abs(Math.sin(seed * 0.137 + round * 47.13) * 43758.5) % 1 < 0.5; return round % 2 ? (coin ? 'slap' : 'argue') : coin ? 'watch' : 'knit' }
/** What the right one fetches, a new colour every time. */
export const YARNS = ['#f0c04a', '#4aa3d8', '#e87fb0', '#7fc65a', '#f08a3c']

export const DOOR = 4.0
// Next to each of them there is a lever, and it only moves when somebody moves it, with the mind: whoever has been at the desk the longest throws theirs, and that is what changes the test.
export const LEVER = { x: 2.98, y: -0.70, z: -11.56, long: 0.40, swing: 0.52 }
/** Where the lever of that side is, -1..1. */
export const lever = (side, round, t) => { const r = round % 2 === side ? round : round - 1, d = ((r - side) / 2) & 1 ? 1 : -1; return r === round ? d * (2 * ease(ramp(t, 0.02, 0.30)) - 1) : d }
/** And its knob, in the world. */
export const knob = (side, round, t) => { const s = side ? 1 : -1, a = s * lever(side, round, t) * LEVER.swing + (round % 2 === side ? 0.10 * Math.exp(-9 * Math.max(0, t - 0.28)) * Math.sin(Math.max(0, t - 0.28) * 38) : 0.05 * rise(t, 9.4, 9.9) * Math.sin(t * 57)); return [s * LEVER.x + Math.sin(a) * LEVER.long, LEVER.y + Math.cos(a) * LEVER.long, LEVER.z] }
const BACK = -13.2, SPOT = -12.42, HOME = 1.95
/** Standing with a mug, the other hand on the hip and a long sip now and then. sip: 0..1 */
export const coffee = (sip) => ({ mug: 1, handR: [0.19 - 0.13 * sip, 0.86 + 0.23 * sip, 0.37 + 0.03 * sip, 1], handL: [-0.40, 0.70, 0.10, 1], nod: -0.30 * sip, bow: -0.10 * sip })

/** side 0 stands at the left, 1 at the right. fallen: 0..1 right after somebody drops. aim: where to look, -1..1. */
export function duty(side, { round, t, seed, fallen, aim, time }) {
  const s = side ? 1 : -1, scene = act(round, seed), out = round % 2 === side, enters = round > 0 && !out, leave = scene === 'slap' ? 7.8 : 7.1
  const gone = out ? ramp(t, leave, leave + 1.7) : 0, back = enters ? ramp(t, 0.5, 2.2) : 1, on = Math.min(1 - gone, back)
  // The way to the door has two straight legs with a round corner, so nobody walks through the frame: along the desk first, then straight out.
  const side1 = 0.40, walk = 1 - on, across = ease(clamp(walk / side1, 0, 1)), deep = clamp((walk - side1 * 0.72) / (1 - side1 * 0.72), 0, 1), through = deep * deep * (2 - deep), moving = walk > 0 && walk < 1 ? 1 : 0
  const go = gone > 0, heading = go ? mix(s * 1.45, s * 3.1416, rise(walk, side1 * 0.6, side1 * 1.25)) : mix(-s * 1.2, 0, rise(walk, side1 * 0.5, side1 * 1.1)), faced = go ? 1 - rise(walk, 0, 0.12) : rise(on, 0.86, 1)
  // As in a lift: once inside they turn round, the door shuts on them and only then are they gone.
  const about = go ? rise(t, leave + 1.35, leave + 1.85) : 0, shutAt = leave + 1.95
  const o = {
    who: side, open: Math.max(out ? rise(t, leave + 0.25, leave + 0.65) * (1 - rise(t, leave + 1.62, shutAt)) : 0, enters ? rise(t, 0.2, 0.55) * (1 - rise(t, 1.6, 1.95)) : 0),
    x: s * mix(HOME, DOOR, across), z: mix(SPOT, BACK - 1.75, through), away: go && t > shutAt,
    yaw: heading * (1 - faced) * (1 - about), stride: (across * 1.33 + through * 3) * 1.75, speed: moving * 2.6,
    note: faced, nod: 0.10 * faced, turn: faced * (aim * 0.5 + Math.sin(time * 0.7 + side) * 0.12), twist: 0, tilt: 0, bow: 0, rush: 0, flick: 0, shut: 0, stars: 0, sleep: 0, mug: 0, tip: 0, ball: 0, knit: 0, grab: 0, mind: 0, will: 0, lift: 0, shiver: 0, sway: 0, book: 1, seed: side ? 3 : 0,
  }
  /** Moves a hand to p with weight w, from wherever it already was. */
  const hand = (name, p, w) => { if (w <= 0) return; const was = o[name]; o[name] = was ? [mix(was[0], p[0], w), mix(was[1], p[1], w), mix(was[2], p[2], w), mix(was[3], 1, w)] : [p[0], p[1], p[2], w] }
  const step = (from, to, a, b) => { const k = ramp(t, a, b), e = ease(k); if (k <= 0 || gone > 0) return;   // on the way out only the door counts
     o.x = mix(from, to, e); if (k < 1) { const m = Math.min(1, 6 * k * (1 - k)); o.stride = Math.abs(o.x - from) * 1.75; o.speed = 16 * k * (1 - k); o.yaw = Math.sign(to - from) * 1.45 * m; if (o.note !== undefined) o.note = 1 - m } }
  let engaged = 1 - faced

  if (side === 0) {
    const full = round > 0 && (!out || t < 5.0)
    if (round > 0) {   // always with the mug; when it is empty, out for another one
      const sip = faced * (out ? during(t, 1.8, 2.3, 2.9, 3.3) + during(t, 3.9, 4.4, 5.2, 5.6) * 1.25 : during(t, 2.7, 3.1, 3.5, 3.8) * (scene === 'argue' ? 0 : 1)); delete o.note; Object.assign(o, coffee(sip)); o.steam = full ? 1 : 0
      if (out) {   // not a drop left
        const dry = during(t, 5.5, 5.8, 6.7, 7.0); engaged = Math.max(engaged, dry); o.tip = dry; o.nod += 0.42 * dry; hand('handR', [0.06, 0.98 + 0.05 * Math.sin(t * 20) * dry, 0.52, 1], dry); o.turn = 0.12 * dry * Math.sin(t * 5)
      }
    } else {   // a long yawn: time for a coffee
      const yawn = during(t, 4.6, 5.3, 6.4, 6.9); engaged = Math.max(engaged, yawn); o.nod -= 0.38 * yawn; o.bow = -0.16 * yawn; hand('handL', [-0.52, 1.36, 0.02], yawn); hand('handR', [0.52, 1.36, 0.02], yawn); o.shut = ramp(yawn, 0.25, 0.8); o.tilt = 0.12 * yawn * Math.sin(t * 2.5)
    }
  } else if (enters && t < 3.3) {   // in with a fresh ball of yarn, and onto the desk with it
    const put = rise(t, 2.5, 3.0); o.ball = 1 - rise(t, 2.95, 3.0); o.note = 0; delete o.note; hand('handR', [mix(0.205, 0.20, put), mix(0.78, 0.86, put), mix(0.36, 0.62, put)], 1 - rise(t, 3.0, 3.3)); hand('handL', [-mix(0.205, 0.20, put), mix(0.78, 0.86, put), mix(0.36, 0.62, put)], 1 - rise(t, 3.0, 3.3)); o.bow = 0.22 * during(t, 2.4, 2.8, 3.0, 3.3); engaged = 1
  }

  if (scene === 'watch' && side === 1 && (!enters || t >= 3.3)) {   // hand over the brow, leaning in, then everything goes on paper
    const look = during(t, 3.5, 3.9, 6.0, 6.4); engaged = Math.max(engaged, look); o.note = faced * (enters ? rise(t, 3.3, 3.7) : 1); if (enters) o.book = rise(t, 3.3, 3.65)
    o.bow = 0.30 * look; o.turn = o.turn * (1 - look) + aim * 1.1 * look; hand('handL', [-0.13, 1.37, 0.33], look); o.rush = during(t, 6.3, 6.7, 9.0, 9.45)
  }
  if (scene === 'knit' && side === 1 && (!enters || t >= 3.3)) {   // click, click, click
    // Telepathy, but with weight: first it only shivers on the desk, one side comes loose, it bobs up a little too far, hangs, and swings behind the hand that calls it.
    const a = enters ? 3.3 : 0.5, u = t - a, v = t - 8.05, w = time * 9, bob = (x, k, f) => (x > 0 ? Math.exp(-k * x) * Math.sin(f * x) : 0), pull = ease(ramp(u, 0.80, 1.65)) - ease(ramp(v, 0.25, 1.0)), k = during(t, a + 1.55, a + 1.9, 8.0, 8.3)
    const loose = u - 0.42, lift = (loose > 0 ? 1 - Math.exp(-5.5 * loose) * (Math.cos(8 * loose) + 0.6 * Math.sin(8 * loose)) : 0) * (1 - ease(ramp(v, 0.72, 1.22)))
    o.mind = during(t, a, a + 0.45, a + 1.6, a + 1.95) + during(t, 7.95, 8.25, 9.0, 9.3); o.knit = pull; o.grab = k; o.lift = lift
    o.shiver = during(u, 0.08, 0.32, 0.46, 0.75) + 0.12 * o.mind; o.sway = 0.42 * bob(loose, 3.2, 7) - 0.55 * bob(u - 0.85, 2.6, 5.5) + 0.55 * bob(v - 0.28, 2.6, 5.5)
    const lead = ease(ramp(u, 0.6, 1.35)) * (1 - ease(ramp(v, 0.1, 0.7)))   // the hand goes first, the thing follows
    if (enters && t < 9.2) delete o.note; else { o.note = t > 5 ? rise(t, 9.2, 9.5) : 1 - rise(t, 0.2, 0.5); o.book = t > 5 ? rise(t, 9.2, 9.5) : 1 - rise(t, 0.2, 0.5); if (t < 9.2 && t > 0.5) delete o.note }
    engaged = Math.max(engaged, 0.7); o.nod = 0.30 * k; o.turn = o.turn * 0.3 + 0.5 * o.mind * (1 - 0.7 * pull); o.tilt = 0.05 * Math.sin(time * 1.4)
    hand('handR', [mix(0.46, 0.20, lead), mix(0.86, 1.04, during(u, 0.35, 0.7, 1.0, 1.6) + during(v, 0, 0.3, 0.7, 1.1)) + 0.008 * Math.sin(time * 31) * o.mind, mix(0.50, 0.44, lead)], o.mind); hand('handL', [-0.27, 0.70, 0.16], o.mind)
    o.bow += 0.10 * o.mind; o.nod += 0.10 * o.mind
    hand('handR', [0.15 + 0.03 * Math.sin(w), 0.86 + 0.035 * Math.cos(w), 0.40], k); hand('handL', [-0.15 - 0.03 * Math.sin(w), 0.86 - 0.035 * Math.cos(w), 0.40], k)
  }
  if (scene === 'slap' && side === 1) {   // dozes off on duty, until it hurts
    step(HOME, 2.75, 1.7, 2.4); const nap = rise(t, 2.2, 3.1) * (t < SLAP ? 1 : 0), u = t - SLAP, ouch = u > 0 ? Math.exp(-2.6 * u) : 0; engaged = Math.max(engaged, during(t, 1.7, 2.0, 7.0, 7.6))
    o.nod += nap * (0.42 + 0.07 * Math.sin(t * 3.2)); o.tilt = -nap * 0.20 - ouch * 0.75 * Math.cos(u * 13); o.bow = nap * 0.14; o.shut = Math.max(ramp(nap, 0.15, 0.9), u > 0 ? 1 - ramp(u, 0.16, 0.34) : 0)
    o.sleep = during(t, 2.9, 3.2, SLAP - 0.1, SLAP); o.stars = during(u, 0.02, 0.1, 1.3, 1.7); o.flick = ouch * Math.sin(u * 24) * 0.9; o.turn = o.turn * (1 - engaged) + (u > 0 ? ouch * 0.9 * Math.cos(u * 11) - 0.75 * during(u, 0.5, 0.8, 1.4, 1.8) : 0)
    o.twist = ouch * 0.5; if (u > 0) { o.x += 0.16 * during(u, 0, 0.06, 0.25, 0.6); step(2.75, HOME, 7.0, 7.6) }
    if (nap > 0) hand('handL', [-0.24, 0.62, 0.20], nap); else if (u > 0) hand('handL', [-0.27, 1.18, 0.28], during(u, 0.12, 0.35, 1.1, 1.4))   // rubbing the cheek
  }
  if (scene === 'slap' && side === 0) {   // notices, walks over, winds up
    const wind = during(t, 4.75, 5.1, 5.2, 5.3), hit = during(t, 5.2, 5.31, 5.6, 6.0), scold = during(t, 5.75, 5.95, 6.4, 6.6), w = Math.max(wind, hit, scold), sum = wind + hit + scold; engaged = Math.max(engaged, during(t, 3.1, 3.4, 7.5, 7.8))
    if (t > 3.1) o.turn = o.turn * (1 - engaged) + 0.8 * during(t, 3.1, 3.4, 3.5, 3.8); step(-HOME, 1.48, 3.6, 4.8)
    o.twist = -0.75 * wind + 0.95 * hit; o.bow += 0.16 * hit + 0.08 * scold
    if (w > 0) hand('handL', [(-0.66 * wind + 0.16 * hit - 0.20 * scold) / sum, (1.22 * wind + 1.24 * hit + (1.16 + 0.07 * Math.sin(t * 22)) * scold) / sum, (-0.12 * wind + 0.62 * hit + 0.52 * scold) / sum], w)
    step(1.48, -HOME, 6.6, 7.7)
    o.yaw = mix(o.yaw, 1.2, during(t, 4.4, 4.8, 6.6, 6.9))   // faces the other one the whole time
  }
  if (scene === 'argue' && (t >= 2.4)) {   // whose coffee is it?
    const row = during(t, 2.4, 2.8, 6.6, 7.0); engaged = Math.max(engaged, row); o.yaw += -s * 0.85 * row
    if (side === 0) { const no = during(t, 2.8, 3.0, 5.0, 5.4), sip = during(t, 5.4, 5.8, 6.4, 6.7); o.yaw += s * 1.2 * no; Object.assign(o, coffee(sip)); o.steam = 1; o.turn = no * 0.45 * Math.sin(t * 7.5) }   // mine
    else { const point = during(t, 2.6, 2.9, 4.8, 5.1), palm = during(t, 5.7, 6.0, 6.7, 7.0); o.bow = point * (0.12 + 0.07 * Math.sin(t * 9)); hand('handL', [-0.24, 1.10 + 0.11 * Math.sin(t * 9), 0.56], point); hand('handL', [-0.05, 1.30, 0.36], palm); o.turn = palm * 0.35 * Math.sin(t * 6); o.nod += 0.28 * palm }
  }
  // The antennas light up, the head turns to the lever and at the first instant of the next test it is thrown. Nobody has to walk over there.
  // Whoever has a hand free points with it; the one with the notebook keeps hold of it and does it all with the head. When it lets go, the antennas whip back.
  const will = out ? 1 - rise(t, 0.40, 0.85) : rise(t, 9.5, 9.85), push = lever(side, round, t) * s, u = t - 0.26, whip = out && u > 0 ? Math.exp(-4.5 * u) : 0
  if (will > 0) {
    o.will = will; engaged = Math.max(engaged, will); o.rush *= 1 - will; o.turn = mix(o.turn, s * 0.62 + 0.10 * push, will); o.nod += 0.13 * will - 0.10 * whip * Math.sin(u * 15); o.tilt += -0.10 * push * will; o.bow += 0.05 * will; o.flick += 0.45 * whip * Math.sin(u * 26)
    if (!side) hand('handL', [-0.46 + 0.10 * push, 0.96 + 0.05 * Math.abs(push) + 0.006 * Math.sin(time * 31), 0.42], will)
  }
  // Somebody fell: one cannot believe it, the other writes it all down. Nobody celebrates, this is science.
  const f = fallen * (1 - engaged)
  if (f > 0.01) { if (side === 0) { o.turn += f * 0.34 * Math.sin(time * 7); o.nod += 0.16 * f; if (!o.mug) hand('handL', [-0.05, 1.30, 0.36], f) } else { o.rush = Math.max(o.rush, f); o.nod += 0.10 * f * Math.sin(time * 9) } }
  // The doorway is narrower than a scientist with the elbows out: they go through with the arms folded in front.
  const tight = rise(walk, 0.16, 0.34); if (walk > 0 && !o.mind) o.book = Math.min(o.book, 1 - rise(walk, 0.02, 0.15))   // and the notebook in its pocket
  if (tight > 0 && o.ball <= 0.5) { if (!o.mug) hand('handR', [0.10, 0.80, 0.33], tight); hand('handL', [-0.10, o.mug ? 0.78 : 0.74, 0.33], tight) }
  return o
}
