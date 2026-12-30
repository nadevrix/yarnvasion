// Recorded effects (splashes, a clock, a circuit breaker, blows, a heart, clapping, the portal) packed by art/sounds.sh, and eight tracks, one per world, cut by art/music.sh. All CC0.
import CUTS from './sounds.json'

let ctx = null, out = null, muted = false
export function unlock() {
  if (!ctx) { const A = window.AudioContext || window.webkitAudioContext; if (!A) return; ctx = new A(); out = ctx.createGain(); const c = ctx.createDynamicsCompressor(); out.gain.value = muted ? 0 : 0.5; out.connect(c).connect(ctx.destination) }
  if (ctx.state !== 'running') ctx.resume()
  if (!band) { band = ctx.createGain(); band.gain.value = 1; band.connect(out); taped(); if (wanted) keep(wanted.name) }
}
export const mute = (v) => { muted = v; if (out) out.gain.setTargetAtTime(v ? 0 : 0.5, ctx.currentTime, 0.02) }
let tape = null
/** Unpacked sound takes a lot of memory. Nothing here goes above 15 kHz, so 32000 samples a second keep everything and need a third less than what phones use. */
let bench; const unpack = (bytes) => { try { bench ??= new OfflineAudioContext(2, 1, 32000) } catch { bench = ctx } return bench.decodeAudioData(bytes) }
/** One recorded effect. rate below 1 sounds bigger and heavier. last: only the end of it, that many seconds. */
function play(name, vol, rate = 1, wait = 0, last = 0) {
  if (!ctx || ctx.state !== 'running' || !tape) return
  const src = ctx.createBufferSource(), g = ctx.createGain(), [from, len] = CUTS[name], skip = last ? Math.max(0, len - last * rate) : 0; src.buffer = tape; src.playbackRate.value = rate; g.gain.value = vol; src.connect(g).connect(out); src.start(ctx.currentTime + wait, from + skip, len - skip)
}
const HEAVY = { mud: 0.6, lava: 0.78 }   // thick liquids splash lower
export const sfx = {
  jump: () => play('air', 0.16, 0.72 + Math.random() * 0.1),
  stamp: () => { play('wood', 0.8); play('tock', 0.6, 0.7) },
  page: () => play('air', 0.34, 1.75),
  hit: () => { play('whack', 0.9, 0.8); play('body', 0.8, 1.1) },
  splash: (mine, liquid) => { const k = HEAVY[liquid] ?? 1; if (mine) play('splash', 1.5, 0.92 * k); play('drop' + (1 + ((Math.random() * 3) | 0)), mine ? 0.9 : 0.5, (0.85 + Math.random() * 0.3) * k); if (liquid === 'lava') play('steam', mine ? 0.5 : 0.2, 1, 0.1) },
  change: () => { play('on', 1.1); play('body', 0.7, 0.55, 0.01) },
  /** A real clock: quiet for most of the test, close to your ear for the last three seconds. */
  tick: (left) => play(left % 2 ? 'tick' : 'tock', left <= 3 ? 1.4 : 0.42),
  off: () => { play('off', 1.2); play('body', 0.6, 0.55); play('machine', 0.4, 0.9, 0.05) },
  /** Behind the glass, so it is small and far away. */
  slap: () => play('whack', 0.42, 1.55),
  thud: () => { play('body', 0.55, 0.95 + Math.random() * 0.15); play('wood', 0.2) },
  click: () => play('tock', 0.7, 1.3),
  /** Out of the coat: cloth, and a small click when it is in the hand. */
  stow: () => { play('tock', 0.34, 1.3) },
  unholster: () => { play('air', 0.42, 1.5); play('tock', 0.5, 1.9, 0.14) },
  /** The pistol: it winds up, fires, the floor opens, and somebody goes down it. big: the one on the wall. */
  charge: (len, big) => play('pull', big ? 0.9 : 0.6, big ? 0.8 : 1, 0, len),
  zap: (big) => play('portal', big ? 1.3 : 1.0, big ? 0.7 : 1),
  drop: () => play('suck', 0.6, 0.8),
  /** A whole hall clapping for you. */
  win: () => play('crowd', 0.6),
}

// ---- Music
// Every test has ten seconds of its own: a new world drops straight into the first beat of its track, and ten seconds is a whole number of beats.
// Every world has three cuts: each match starts on a different one, and the next plays when that world comes back.
const SLOT = 10.4, TRACKS = { menu: [1.0, 35.909], end: [1.0, 25.0], forge: 3, lab: 3, polar: 3, sweets: 3, canyon: 3, sea: 3 }
let band = null, playing = null, wanted = null
const files = {}, tunes = {}
/** Called once the game is on screen, so the music never delays the first picture. */
export function fetchMusic() { for (const name of ['sounds', ...Object.keys(TRACKS)]) files[name] ??= fetch(name === 'sounds' ? './art/sounds.wav' : `./art/music/${name}.mp3`).then((r) => { if (!r.ok) throw new Error(`sound ${name}: ${r.status}`); return r.arrayBuffer() }) }
async function taped() { try { fetchMusic(); tape = await unpack(await files.sounds) } catch (e) { console.warn(e.message) } }
/** A track takes 8 MB once it is unpacked, so only the one playing and the next one are; the rest wait as the small files they came in. */
let kept = []
function keep(...names) {
  kept = names.filter(Boolean); if (!ctx) return
  for (const name of Object.keys(tunes)) if (!kept.includes(name)) delete tunes[name]
  for (const name of kept) tunes[name] ??= load(name)
}
async function load(name) {
  try { fetchMusic(); const tune = await unpack((await files[name]).slice(0)); if (!kept.includes(name)) return; tunes[name] = tune; if (wanted?.name === name && !playing) begin() } catch (e) { delete tunes[name]; console.warn(e.message) }
}
function begin() {
  const { name, part, since } = wanted, late = (performance.now() - since) / 1000, loop = Array.isArray(TRACKS[name]), src = ctx.createBufferSource(), g = ctx.createGain(), now = ctx.currentTime
  if (!loop && late > 10) return
  src.buffer = tunes[name]; src.connect(g).connect(band)
  g.gain.setValueAtTime(loop ? 0.0001 : 1, now); if (loop) { g.gain.linearRampToValueAtTime(0.8, now + 0.5); src.loop = true; [src.loopStart, src.loopEnd] = TRACKS[name]; src.start(now, 1.0) } else src.start(now, part * SLOT + late, SLOT - late)
  playing = { src, g }
}
function drop(fade) { if (!playing) return; const { src, g } = playing, now = ctx.currentTime; playing = null; g.gain.cancelScheduledValues(now); g.gain.setTargetAtTime(0, now, fade / 3); src.stop(now + fade + 0.1) }
/** late: seconds of this test already gone. next: the world that comes after, to have its track ready. */
export function music(name, level = 0, late = 0, next = null) {
  keep(name, next)
  if (wanted?.name === name && Array.isArray(TRACKS[name])) return
  wanted = { name, part: level % (TRACKS[name] | 0 || 1), since: performance.now() - Math.max(0, late) * 1000 }
  if (!ctx) return
  drop(0.3); if (tunes[name] instanceof AudioBuffer) begin()
}
/** The simulation is switched off: the tune slows down like a tape and stops. */
export function powerDown() { wanted = null; keep('end'); if (!playing) return; playing.src.playbackRate.setTargetAtTime(0.05, ctx.currentTime, 0.28); drop(1.1) }
/** Two thumps, for the last three seconds of a test. */
export const heart = () => play('heart', 1.1)
document.addEventListener('visibilitychange', () => { if (!ctx) return; if (document.hidden) ctx.suspend(); else ctx.resume() })
