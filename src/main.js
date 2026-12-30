// Runs the show: menu → simulation on → ten-second tests → simulation off → the aliens look at what is left.
import * as T from 'three'
import '@fontsource/bungee/latin-400.css'
import '@fontsource/rubik/latin-600.css'
import '@fontsource/rubik/latin-800.css'
import './style.css'
import { BIOMES, COLORS, SHOES, SKINS, HAIRS, HAIR_COLORS, HATS, WEARS, ALIENS, RIVALS, ROUND } from './config.js'
import { Shapes, scan, film, loadMaterials } from './matter.js'
import { loadCrowd } from './crowd.js'
import { createWorld } from './world.js'
import { createInput } from './input.js'
import { createUi } from './ui.js'
import { Match, Toy, rivals, STEP } from './sim.js'
import { stageFor } from './stages.js'
import { act, coffee, SLAP } from './shift.js'
import { dancer, rise, UP } from './dance.js'
import { createPortal, drawn, holstered, cannon, yarns, opening, fallen as depth, SHOT, HOME } from './portal.js'
import { rng, clamp, lerp, ramp } from './rng.js'
import { t, keep, setLanguage, language } from './text.js'
import { LOUNGE, spotOf } from './lounge.js'
import { sit, place, board, findRoom, newRoom, anyRoom, who } from './online.js'
import { nickname } from './names.js'
import { unlock, sfx, music, fetchMusic, powerDown } from './audio.js'

const box = document.getElementById('game'), canvas = document.getElementById('view'), root = document.getElementById('ui')
root.dataset.screen = 'load'
const renderer = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' })
renderer.debug.checkShaderErrors = import.meta.env.DEV; renderer.shadowMap.enabled = true; renderer.shadowMap.type = T.PCFSoftShadowMap
const scene = new T.Scene(), camera = new T.PerspectiveCamera(42, 0.5625, 0.5, 90)
let ratio = Math.min(devicePixelRatio || 1, 1.75)
function resize() { const w = box.clientWidth, h = box.clientHeight; renderer.setPixelRatio(ratio); renderer.setSize(w, h, false); film.view.value.setX(canvas.width).setY(canvas.height); camera.aspect = w / h; camera.fov = 42 * clamp(0.5625 / camera.aspect, 1, 1.22); camera.updateProjectionMatrix() }
addEventListener('resize', () => { resize(); stand() }); resize()
/** On the title screen the picture moves up as much as it takes for the wardrobe not to hide the feet. */
function stand() {
  const card = root.querySelector('.wardrobe'), sign = root.querySelector('#menu header'), h = box.clientHeight, w = box.clientWidth; if (trip) return; frameAt = null; camera.clearViewOffset(); if (mode !== 'menu' || root.dataset.screen !== 'menu' || !card || !sign) return
  // Everything that matters has to fit between the sign and the wardrobe: from the tips of the antennas down to the edge of the stand, with both of them whole.
  const top = box.getBoundingClientRect().top, ceiling = sign.getBoundingClientRect().bottom - top, ground = card.getBoundingClientRect().top - top, still = camera.clone(); still.position.set(...CAMS.menu[0]); still.lookAt(...CAMS.menu[1]); still.updateMatrixWorld()
  const at = (x, y, z) => { const p = new T.Vector3(x, y, z).project(still); return [p.x * w / 2, (1 - p.y) / 2 * h] }, head = at(1.34, 2.46, -1.8)[1], feet = at(0, 0.06, 1.05)[1], side = at(1.96, 1, -1.8)[0]
  const k = Math.min(1, (ground - ceiling) / (feet - head), w / 2 / side), y = feet - ground / k
  if (k < 1 || y > 0) { frameAt = [(w - w / k) / 2, y, w / k, h / k]; camera.setViewOffset(w, h, ...frameAt) }
}
let frameAt = null, trip = null

const CAMS = { play: [[0, 9.7, 12.7], [0, 0, -0.9]], menu: [[0, 1.9, 7.2], [0, 0.34, 0]], end: [[0, 8.6, 14.6], [0, -3.1, 0.4]], lobby: [[0, 7.6, 11.6], [0, 0.2, -1.1]] }
const eye = new T.Vector3(...CAMS.menu[0]), aim = new T.Vector3(...CAMS.menu[1])
const saved = keep.get('look', null)
const look = { skin: SKINS[1], shirt: COLORS[0], pants: COLORS[6], feet: COLORS[2], hair: 'quiff', hairColor: HAIR_COLORS[0], hat: 'none', hatColor: COLORS[2], wear: 'none', wearColor: COLORS[5], shoes: '' }   // shoes: 'mine' once somebody picks a colour for them
if (saved?.hair) for (const k in look) if (saved[k]) look[k] = saved[k]
// Five haircuts per match, a different five each time.
const outfit = (i, r) => { const c = () => COLORS[r.int(COLORS.length)], from = (r.hair ??= r.int(HAIRS.length - 1)); return { skin: SKINS[r.int(5)], shirt: COLORS[(i * 3 + 1) % COLORS.length], pants: c(), feet: c(), hair: HAIRS[(from + i % 5) % (HAIRS.length - 1)], hairColor: HAIR_COLORS[r.int(HAIR_COLORS.length)], hat: i % 2 ? HATS[1 + ((i >> 1) + r.int(3)) % (HATS.length - 1)] : 'none', hatColor: c(), wear: r() < 0.55 ? WEARS[1 + r.int(WEARS.length - 1)] : 'none', wearColor: c() } }

/** Deals the shoes. Whoever already has a colour keeps it; the rest get what is left, in an order that depends only on the seed, so every phone in a room sees the same. */
function shoes(toys, seed, own) {
  const r = rng(seed + 77), left = [...SHOES]; for (let i = left.length - 1; i > 0; i--) { const j = r.int(i + 1);[left[i], left[j]] = [left[j], left[i]] }
  const give = (toy, feet) => { left.splice(left.indexOf(feet), 1); toy.look = { ...toy.look, feet } }, rest = []
  for (const toy of [...toys].sort((a, b) => a.id - b.id)) { const c = own(toy); if (left.includes(c)) give(toy, c); else rest.push(toy) }
  for (const toy of rest) give(toy, left[0] ?? SHOES[toy.id % SHOES.length])
}
/** In a room it goes by the seat, starting at a colour that depends on the room: the same shoes while waiting and while playing. */
const seat = (code, n) => SHOES[([...code].reduce((a, c) => a * 31 + c.charCodeAt(0), 7) + n) % SHOES.length]
const fresh = () => { if (look.shoes) return; let c; do c = SHOES[(Math.random() * SHOES.length) | 0]; while (c === look.feet); look.feet = c }

let mode = 'menu', kind = 'rivals', match = null, me = null, clock = 0, since = 0, acc = 0, shock = 0, cast = [], sunk = [], shake = 0
const [clouds] = await Promise.all([new T.TextureLoader().loadAsync('./art/clouds.webp'), loadMaterials('./art/materials.webp')]); canvas.addEventListener('webglcontextrestored', () => loadMaterials('./art/materials.webp')); clouds.wrapS = T.MirroredRepeatWrapping
root.querySelector('#load')?.remove()
const shapes = new Shapes(scene), crowd = await loadCrowd(scene), world = createWorld(scene, clouds)
const portal = createPortal(scene)
const ui = createUi(root, { start: (which) => play(which), look: (l) => { keep.set('look', l); sfx.click(); since = 0 }, results: () => { sfx.click(); room?.done() }, again: () => (kind === 'online' ? leave(toRoom) : play(kind)), home: () => (mode === 'end' || mode === 'lobby' ? leave(home) : home()), online: openOnline, quick: () => enter(anyRoom, 3), create: () => enter(newRoom), join: (code) => enter(async () => ((await findRoom(code)) ? code : null)) })
const input = createInput(canvas, ui.el.jump)
// Browsers keep a page silent until somebody touches it. With a finger that only counts when it is lifted, hence so many events; and it is also tried at once (below), for the places that allow it.
for (const e of ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown']) addEventListener(e, unlock, true)
setLanguage(language())

const go = (m) => { mode = m; since = 0; if (m !== 'menu') camera.clearViewOffset() }
function home() {
  // Only whoever comes from somewhere else drops in: looking at the online page and going back is not a trip.
  const back = mode === 'menu' && landing.thud; landing.back = back; if (!back) { arrive(); fresh() }
  room?.leave(); room = null; ending = null; ui.tags([]); go('menu'); music('menu'); world.showRoom(true); scan.on.value = 0; ui.menu(look, keep.get('best', 0)); stand(); if (!back) { above(0, 2.62, -0.75, 0.80, HOME); ui.el.menu.classList.add('arrive') }
}

// ---- From one place to the next. A scientist opens a hole under your feet (see portal.js); from the cage everybody goes at once, and the one that shoots is the big one on the wall.
/** Nobody just appears: whatever comes next, you drop into it. */
const landing = { at: 0, thud: false }, sky = { at: null, from: 0 }
/** Opens the one in the sky, turned towards the camera, that people come out of. */
const above = (x, y, z, r, colors) => Object.assign(sky, { at: { x, y, z }, r, colors, from: clock })
function arrive() { trip = null; portal.ground(null); world.under('#fff', 0); landing.at = clock; landing.thud = false; landing.arms = {} }
/** What people see of your fall into the menu: out of the sky and down on your back, a small bounce, a moment to think about it, and up again. */
function landed(floor) {
  const t = clock - landing.at, hit = 0.62, wait = 0.12, u = ramp(t, wait, hit), b = t - hit, ease = (v) => v * v * (3 - 2 * v), up = ease(ramp(b, 0.90, 1.50)), lie = b < 0 ? 1 : 0, still = b >= 0 && b < UP, dt = Math.min(0.1, Math.max(0, clock - (landing.last ?? clock))); landing.last = clock
  if (b > 0 && !landing.thud) { landing.thud = true; sfx.thud(); world.dust(0, floor, 0, 9, '#c9b48e'); ui.el.menu.classList.remove('arrive') }
  return { hidden: t < wait, u, y: b < 0 ? lerp(sky.at.y - 0.35, floor, u * u) : floor + Math.max(0, 2.0 * b - 6.8 * b * b), z: (sky.at?.z || 0) * (1 - u), scale: lerp(0.3, 1, ramp(u, 0, 0.5)), spin: (1 - u) * 5, lie, up, away: 0.74 * lie, dance: still ? { ...rise(b), arms: landing.arms, dt } : undefined, sure: 1 - ramp(b, UP - 0.22, UP), dizzy: b > 0 && b < 0.58, fear: b < 0 ? 1 : 0, squash: b > 0 && b < 0.6 ? -0.26 * Math.exp(-9 * b) * Math.cos(24 * b) : 0, calm: ramp(b, UP, UP + 0.5) }
}
/** then: what to do at the other end. to: the world that waits there. at: for the cage, the moment of the room's clock when the match begins. */
function leave(then, { to = null, at = 0 } = {}) {
  if (trip) return
  const wide = !!at, shot = wide ? 0.24 : 1.00, spot = where(wide)
  if (!spot) return then()
  const b = BIOMES[to]; trip = { t: 0, rate: 1, wide, shot, then, at, since, spot, colors: b ? yarns(b) : HOME, fired: false, fell: false, drawn: wide }
  root.dataset.screen = 'wait'; ui.tags([]); if (wide) sfx.charge(shot, wide)
}
/** Where the floor has to open: under you, wherever you are and however you are lying. */
function where(wide) {
  if (wide) return { x: 0, y: 0, z: -0.45, high: 0.5, r: 3.5 }
  if (mode === 'menu') return { x: 0, y: 0.22, z: 0, r: 0.82 }
  if (mode === 'lobby') return { x: me.x, y: 0, z: me.z, high: 0.4, r: 0.95 }
  const c = mode === 'end' && cast.find((c) => c.me); if (!c) return null
  if (c.top) return { x: c.x, y: 0.62, z: c.z, r: 0.80 }
  const [x, , z] = c.now || [c.x, 0, c.z]; return { x: x - Math.sin(c.yaw) * 0.74, y: 0, z: z - Math.cos(c.yaw) * 0.74, r: 1.12 }
}
// In a hurry? Touch the screen and it goes faster. Not in the cage: there everybody leaves at the same time.
addEventListener('pointerdown', () => { if (trip && !trip.wide && trip.t > 0.1) trip.rate = 2.4 })
/** Moves the trip on and says when it is over. */
function travel(dt) {
  const o = trip; o.t += dt * o.rate; const s = o.t - o.shot
  if (!o.hung && !o.wide && o.t > 0.30) { o.hung = true; sfx.stow() }
  if (!o.drawn && o.t > 0.44) { o.drawn = true; sfx.unholster(); sfx.charge((o.shot - o.t) / o.rate, false) }
  if (s >= 0 && !o.fired) { o.fired = true; sfx.zap(o.wide); shake = o.wide ? 0.3 : 0.16; world.dust(o.spot.x, o.spot.y, o.spot.z, o.wide ? 26 : 12, o.colors[0]); for (let i = 0; i < 10; i++) { const a = i * 0.628, v = 1.4 + Math.random() * 1.6; world.cube(o.spot.x, o.spot.y + 0.1, o.spot.z, Math.cos(a) * v, 2.6 + Math.random() * 2.4, Math.sin(a) * v, o.colors[i % 2], 0.08, 0.8, 'wool') } }
  if (s >= SHOT.drop && !o.fell) { o.fell = true; sfx.drop() }
  const open = opening(s, o.spot.r); portal.ground(o.spot, open, o.colors, clock, { hot: ramp(s, 0.68, SHOT.end), pass: s > SHOT.drop + 0.12 ? s - SHOT.drop - 0.12 : 0 }); world.under(o.colors[0], 0.75 * clamp(open / o.spot.r, 0, 1))
  if (s < SHOT.end && !(o.at && room && room.now() > o.at - 40)) return
  trip = null; portal.ground(null); world.under('#fff', 0); o.then(); if (mode === 'play' && match.t < 0.1) { match.rain = true; above(0, 4.5, -0.6, match.toys.length > 1 ? 1.9 : 1.4, o.colors); eye.set(0, 6.4, 8.2); aim.set(0, 2.6, -0.8) }
}
/** The scientist with the gun: turns to you, clips the pen on the notebook and hangs it from the hip with one hand while the other one pulls the pistol out of the holster, aims, puts it back, and leans over to see how it went. base: the pose they were in. */
function shooter(who, base) {
  const o = trip, s = o.t - o.shot, up = ramp(o.t, 0, 0.26), soft = (v) => v * v * (3 - 2 * v), pull = ramp(o.t, 0.45, 0.74) * (1 - ramp(s, 0.42, 0.68)), reach = ramp(pull, 0.32, 1), over = soft(reach) + 0.16 * Math.sin(reach * Math.PI) * reach, dig = soft(ramp(o.t, 0.22, 0.42)) * (1 - soft(pull)), kick = s > 0 ? Math.exp(-7 * s) * Math.min(1, s * 40) : 0, ease = up * up * (3 - 2 * up), k = base.scale, edge = Math.min(0.30, o.spot.r * 0.4), dx = base.x - o.spot.x, dz = base.z - o.spot.z, d = Math.hypot(dx, dz) || 1
  const to = { x: o.spot.x + (dx / d) * edge, y: o.spot.y, z: o.spot.z + (dz / d) * edge }, yaw = Math.atan2(-dx, -dz)
  crowd.draw(ALIENS[who], { ...base, yaw: base.yaw + wrap(yaw - base.yaw) * ease, book: 1 - ramp(o.t, 0, 0.42), handR: [lerp(0.375, 0.21, over), 0.63 + 0.22 * soft(ramp(pull, 0, 0.40)) - 0.05 * over + 0.09 * kick, lerp(0.055, 0.40, over) - 0.14 * kick, soft(ramp(o.t, 0.12, 0.38))], handL: [-0.40, 0.66, 0.10, soft(ramp(o.t, 0.30, 0.44))], nod: (base.nod || 0) * (1 - ease) + 0.16 * ease + 0.20 * dig, bow: 0.10 * dig - 0.10 * kick + 0.10 * ramp(s, 0.25, 0.6), rush: 0 }, clock)
  const tip = drawn(crowd, portal, crowd.hand, to, k * 1.45, pull, ramp(o.t, 0.70, o.shot) * (1 - ramp(s, 0, 0.3)), o.colors, clock, ALIENS[who].suit)
  portal.ray(tip, to, s < 0 ? 0 : 1 - ramp(s, 0.06, 0.26), o.colors, clock)
}
/** A scientist with nothing to shoot at: the pistol stays in its holster. */
function scientist(who, pose) { crowd.draw(ALIENS[who], pose, clock); if (pose.grasp === undefined) holstered(crowd, ALIENS[who].suit) }
/** Somebody over the hole. First they look down, arms going round; then they go. wait: how much later than the first one. */
const plunge = (wait = 0) => { const s = trip.t - trip.shot, f = depth(s, wait), open = s > SHOT.open[0]; return { down: f, gone: f > 2.3, air: f > 0 ? 1 : 0, vy: f > 0 ? -7 : 0, fear: 1, teeter: open && f <= 0 ? 1 : 0, nod: open && f <= 0 ? 0.55 : 0, clasp: 0, squash: Math.min(0.24, f * 0.3), dance: undefined, joy: false, dizzy: false } }

function play(which) { const seed = (Math.random() * 1e9) | 0; sfx.click(); leave(() => start(which, seed), { to: stageFor(seed, 0).biome }) }
function start(which, seed = (Math.random() * 1e9) | 0) {
  kind = which; const r = rng(seed)
  me = new Toy(0, t('you'), look)
  match = new Match({ seed, toys: which === 'rivals' ? [me, ...rivals((i) => outfit(i, r))] : [me], hooks }); shoes(match.toys, seed, (o) => (o === me ? look.feet : null))
  curtain()
}
const hooks = {
  change: (s) => { load(s); sfx.change() }, jump: (toy) => { if (toy === me) { sfx.jump(); sudden = true } }, hit: (toy) => { if (toy === me) { sfx.hit(); shake = 0.35; sudden = true } shock = Math.max(shock, 0.2) },
  splash: (toy) => {
    if (mode === 'skip') return
    if (kind === 'online' && !toy.remote) room?.fell(toy.id, toy.outAt)
    sunk.push({ toy, t: 0, x: toy.x, y: toy.y, z: toy.z }); world.splash(toy.x, toy.z, toy.look.shirt); sfx.splash(toy === me, BIOMES[match.stage.biome].liquid); shock = 1.7; if (toy === me) shake = 0.3
  },
}
function curtain() {
  trip = null; portal.ground(null); sunk = []; world.calm()
  world.showRoom(false); world.label(t('doors'), t('motto')); load(match.stage); sfx.change(); acc = 0; ui.show('play'); go('play'); input.read()
}

// ---- Online. The room (online.js) only passes messages; everything you see still happens in here.
let room = null, scene2 = null, ending = null, sudden = false, skippable = false
const online = () => ui.el.online.firstChild && root.dataset.screen === 'online'
function openOnline(note = '') { sfx.click(); ui.online(typeof note === 'string' ? note : ''); board().then((b) => { if (online()) ui.winners(b.top) }, () => { if (online()) ui.notice(t('offline')) }) }
async function enter(find, tries = 1) {
  sfx.click(); ui.notice(t('wait'), true)
  try { const code = await find(); if (!online()) return; if (!code) return ui.notice(t('noRoom')); join(code, () => { if (tries > 1) enter(find, tries - 1); else ui.notice(t('full')) }) } catch { if (online()) ui.notice(t('offline')) }
}
function join(code, full) {
  const mine = sit(code, look, {
    hi: (m) => { if (room !== mine) return; if (m.play) begin(m.play, true); else leave(() => { if (room !== mine) return; if (scene2) begin(scene2, !scene2.cast.some((c) => c.n === room.n)); else lounge() }) },
    in: (m) => { if (mode === 'lobby') guest(m); else if (mode === 'end') { ui.company(nickname(m.name)); sfx.click() } }, bye: (m) => { if (mode === 'lobby') match.toys = match.toys.filter((o) => o.id !== m.n || o === me) },
    host: () => { if (scene2) for (const toy of match.toys) if (toy.skill !== null) { toy.remote = room.host !== room.n; toy.mind = {}; toy.fix = null } },
    start: (m) => { const mine = m.cast.some((c) => c.n === room.n); scene2 = m; if (mode === 'lobby' && !trip && mine && m.at - room.now() > 700) return leave(() => { if (scene2) begin(scene2, false) }, { to: stageFor(m.seed, 0).biome, at: m.at }); if ((mode === 'lobby' && !trip) || (mine && ['play', 'fell', 'watch', 'end'].includes(mode) && !trip)) begin(m, !mine) },
    count: (m) => { if (m.at && ['play', 'fell', 'watch'].includes(mode)) { ui.card('joined'); sfx.click() } },
    s: (m) => {
      const live = m.t >= 0; if (trip || !match?.online || live === !!match.stage.still || !['play', 'fell', 'watch', 'lobby'].includes(mode)) return
      if (live && Math.floor(m.t / ROUND) !== match.round) return   // from before or after the switch: the next one is a tenth of a second away
      for (const p of m.p) { const toy = match.toys.find((o) => o.id === p[0]); if (toy?.remote && !toy.out) place(toy, p, live ? match.time - m.t : 0.05) }
    },
    o: (m) => {
      scene2?.outs?.push([m.n, m.t]); if (!match?.online || match.stage.still || mode === 'end') return
      const toy = match.toys.find((o) => o.id === m.n); if (!toy || toy.out) return
      toy.out = true; toy.outAt = m.t; if (toy.remote) hooks.splash(toy)
    },
    end: (m) => { scene2 = null; if (match?.online && !match.stage.still && mode !== 'end') ending = { rank: m.rank, at: clock } },
    lost: (why) => { if (room !== mine) return; const before = !online(); if (before) home(); room = null; if (why === 'full') return full(); if (before) openOnline(t('lost')); else ui.notice(t('offline')) },
  })
  room = mine; scene2 = null
}
function guest({ n, name, look }) { const toy = Object.assign(new Toy(n, nickname(name), { ...look, feet: seat(room.code, n) }), { remote: true, person: true }); [toy.x, toy.z] = spotOf(n); match.toys = [...match.toys.filter((o) => o.id !== n), toy] }
function lounge() {
  kind = 'online'; ending = null; me = new Toy(room.n, t('you'), { ...look, feet: seat(room.code, room.n) }); match = new Match({ seed: 1, toys: [me], online: true, stage: LOUNGE, hooks }); [me.x, me.z] = spotOf(room.n); me.yaw = Math.atan2(-me.x, -me.z)
  for (const p of room.people.values()) if (p.n !== room.n) guest(p)
  arrive(); above(me.x, 4.1, me.z - 0.7, 0.95, HOME); me.y = 3.5; me.vy = -1; me.ground = false; me.lands = true
  room.back(); world.showRoom(true); scan.on.value = 0; acc = 0; go('lobby'); eye.set(...CAMS.lobby[0]); aim.set(...CAMS.lobby[1]); music('menu'); ui.lobby(room); input.read()
}
/** After the results: into the waiting room, or straight to watch if the others have already started again. */
function toRoom() { if (!room) return home(); if (scene2 && !(room.pub && scene2.cast.length === 1)) { room.back(); begin(scene2, true) } else lounge() }
function begin(scene, late) {
  const { seed, at, cast, bots } = (scene2 = { outs: [], ...scene }), r = rng(seed), mine = (c) => !late && c.n === room.n
  const toys = [...cast.map((c) => Object.assign(new Toy(c.n, mine(c) ? t('you') : nickname(c.name), c.look), { person: true, remote: !mine(c) })), ...bots.map((n) => Object.assign(new Toy(n, RIVALS[n - 100][0], outfit(n - 100, r), RIVALS[n - 100][1]), { remote: late || room.host !== room.n }))]
  shoes(toys, seed, (o) => (o.person ? seat(room.code, o.id) : null))
  kind = 'online'; ending = null; me = toys.find((o) => !o.remote && o.person) || Object.assign(new Toy(-1, '', look), { out: true })
  match = new Match({ seed, toys, online: true, hooks }); for (const [n, time] of scene2.outs) { const toy = toys.find((o) => o.id === n); if (toy) { toy.out = true; toy.outAt = time } }
  const now = (room.now() - at) / 1000; if (now > 1) match.jumpTo(now)
  curtain(); if (me.out) { go('watch'); ui.watch(t('late')) }
}
/** The clock of the room drives the match, so every phone sees the same test at the same instant. */
function follow() {
  const goal = (room.now() - scene2.at) / 1000
  if (goal - match.time > 6) { const before = match.round; match.jumpTo(goal); if (match.round !== before) load(match.stage) }
  for (let i = 0; i < 400 && match.time + STEP <= goal; i++) match.step()
}

function load(stage) { world.setBiome(stage.biome, match.seed + match.round); scan.on.value = 1; scan.z.value = -16; if (mode !== 'skip') { ui.card(stage.id); music(stage.biome, stage.level + (match.seed % 3), match.t, stageFor(match.seed, match.round + 1).biome) } }

/** The simulation goes dark and every toy drops into the room. */
const SCOOP = { x: -1.75, z: 1.75, yaw: 0.5, far: 0.62 }   // the middle of the body, and where the carrier looks
// Where everybody else ends up: middle of the body and direction. Worked out so nobody touches a scientist, their way in, the podium or each other.
const FLOOR = [[1.94, 3.00, 1.20], [2.63, 1.04, 4.71], [-0.46, 3.20, -1.15], [2.98, -0.93, 4.95], [-2.18, -0.91, 2.31], [-0.65, -2.45, 3.00], [1.35, -2.42, -0.05], [-2.64, -2.94, -1.53], [2.38, -2.49, 0.06], [-3.57, -1.30, -0.12]]
function finale() {
  sunk = []; world.calm()
  if (ending) { match.order = ending.rank.flatMap(([n, time]) => { const toy = match.toys.find((o) => o.id === n); return toy ? [Object.assign(toy, { out: true, outAt: time })] : [] }); ending = null; ui.tags([]) }
  const order = match.ranking(), r = rng(match.seed + 5), rows = order.map((toy) => ({ name: toy === me ? t('you') : toy.name, me: toy === me, time: toy.out ? toy.outAt : match.time, color: toy.look.shirt }))
  const place = order.indexOf(me) + 1, time = me.out ? me.outAt : match.time, solo = kind === 'endless', best = keep.get('best', 0), record = solo && time > best
  if (record) keep.set('best', time)
  // Alone there is nobody to compare with but yourself: your five longest runs, and where this one goes.
  let board = null
  if (solo) {
    const run = { time, stage: match.stage.id, biome: match.stage.biome }, runs = [...keep.get('runs', best ? [{ time: best }] : []), run].sort((a, b) => b.time - a.time), at = runs.indexOf(run), row = (r, i) => ({ rank: i + 1, time: r.time, name: r.stage ? t(r.stage)[0] : t('before'), color: BIOMES[r.biome]?.fluid[1] || '#8f9a9e', me: r === run })
    keep.set('runs', runs.slice(0, 50)); board = runs.slice(0, 5).map(row); if (at > 4) board[4] = row(run, at); while (board.length < 5) board.push(null)
  }
  // Somebody gets picked up: second place, or you when you play alone. They land right where a scientist can crouch and slide both arms under them.
  Object.assign(SCOOP, solo ? { x: 0.1, z: 1.5, yaw: 0.35 } : { x: -1.75, z: 1.75, yaw: 0.5 }); const lifted = solo ? 0 : 1
  cast = order.map((toy, i) => {
    const top = !solo && i === 0, held = i === lifted, [mx, mz, yaw] = top ? [0, 0.2, 0] : held ? [SCOOP.x, SCOOP.z, SCOOP.yaw - Math.PI / 2] : FLOOR[(i - 2) % FLOOR.length], feet = top ? 0 : 0.74
    return { me: toy === me, look: toy.look, x: mx + Math.sin(yaw) * feet, z: mz + Math.cos(yaw) * feet, y: 7 + i * 0.35, vy: 0, yaw, lie: top ? 0 : 1, top, held, seed: i, squash: 0, sv: 0, thud: false }
  })
  sfx.off(); powerDown(); setTimeout(() => { if (mode === 'end') music('end') }, 1400); world.showRoom(true); scan.on.value = 1; scan.z.value = -16; go('end'); root.dataset.screen = 'wait'
  setTimeout(() => {
    if (mode !== 'end') return
    if (!solo && place === 1) sfx.win()
    ui.end({ title: solo ? t('lasted', time.toFixed(1)) : place === 1 ? t('win') : place ? t('place', place) : t('wonBy', order[0].name), sub: solo ? t('tests', match.round) : place > 1 && kind === 'online' ? t('wonBy', order[0].name) : place ? t('lasted', time.toFixed(1)) : '', again: kind === 'online' && t('toRoom'), rows: board || rows, head: solo ? t('board') : t('ranking'), record })
  }, 1500)
}

/** Bodies lag behind every push and settle back; jumps and landings blend instead of snapping. */
function wobble(o, dt) {
  o.airK = lerp(o.airK ?? 0, o.ground ? 0 : 1, 1 - Math.exp(-dt * 18)); o.jx ??= 0; o.jz ??= 0; o.ux ??= 0; o.uz ??= 0
  const n = Math.max(1, Math.ceil(dt * 120)), d = dt / n
  for (let i = 0; i < n; i++) { o.ux += ((o.vx * 0.062 - o.jx) * 190 - o.ux * 8) * d; o.uz += ((o.vz * 0.062 - o.jz) * 190 - o.uz * 8) * d; o.jx += o.ux * d; o.jz += o.uz * d }
  o.jx = clamp(o.jx, -0.6, 0.6); o.jz = clamp(o.jz, -0.6, 0.6)
}

const near = (v, to, dt, rate = 10) => lerp(v ?? 0, to, 1 - Math.exp(-dt * rate)), wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a))
/** What the body does besides running: eyes on the danger, arms out against others, balance on the edge, knees on landing. */
function react(toy, dt) {
  const s = match.stage, still = toy.ground && toy.stun <= 0 && !toy.falling, seen = still ? s.watch(toy, match.t) : null
  let turn = 0, push = 0, edge = 0
  if (seen) { const a = wrap(Math.atan2(seen[0] - toy.x, seen[1] - toy.z) - toy.yaw); if (Math.abs(a) < 2.4) turn = clamp(a, -1.05, 1.05) }
  if (still) {
    for (const other of match.toys) if (other !== toy && !other.out && !other.falling) { const dx = other.x - toy.x, dz = other.z - toy.z, d = Math.hypot(dx, dz); if (d < 1.0 && Math.sin(toy.yaw) * dx + Math.cos(toy.yaw) * dz > d * 0.55) push = 1 }
    if (s.wall?.(toy)) push = 1
    if (Math.hypot(toy.vx, toy.vz) < 2.2) for (let i = 0; i < 6; i++) if (s.floor(toy.x + Math.cos(i * 1.047) * 0.42, toy.z + Math.sin(i * 1.047) * 0.42, match.t) === null) { edge = 1; break }
  }
  toy.turn = near(toy.turn, turn, dt, 8); toy.watch = near(toy.watch, seen ? 1 : 0, dt, 6); toy.reach = near(toy.reach, push, dt, 12); toy.teeter = near(toy.teeter, edge, dt, 9); toy.stoop = Math.max(0, -toy.squash - 0.04) * 1.5
  if (toy.ground && toy.wasUp && toy.fell < -5) world.dust(toy.x, toy.y, toy.z, 6, BIOMES[s.biome].a)
  if (toy.ground && toy.lands) { toy.lands = false; sfx.thud() }
  toy.wasUp = !toy.ground; toy.fell = toy.vy
}

// A dressmaker's pin over your own toy, so you never lose it. It bobs, and its woollen head leans back a little when you run.
const pin = { x: 0, z: 0 }
function drawPin(toy, dt) {
  if (Math.hypot(pin.x - toy.x, pin.z - toy.z) > 2.5) { pin.x = toy.x; pin.z = toy.z }
  const k = 1 - Math.exp(-9 * dt); pin.x += (toy.x - pin.x) * k; pin.z += (toy.z - pin.z) * k
  const y = toy.y + 2.02 + 0.12 * (1 + Math.sin(clock * 5)), lean = (v) => clamp(v * 0.55, -0.26, 0.26)
  shapes.place(toy.x, y, toy.z, 0, lean(pin.z - toy.z), -lean(pin.x - toy.x)); shapes.use('plain').cone(0, 0.27, 0, 0.09, 0.54, 0.09, '#f2f6f7', 1, Math.PI); shapes.skein(0, 0.66, 0, 0.40, '#ffd21f', clock * 0.6, 0.35); shapes.tilt(0, 0)
}

/** In the cage, when the floor goes: whoever is in the middle first, and the ones by the bars get pulled in. */
function sink(toy) {
  const { spot, wide, t } = trip, mine = wide || toy === me, d = Math.hypot(toy.x - spot.x, toy.z - spot.z), far = d > spot.r * 0.80, wait = far ? 0.17 : wide ? 0.14 * Math.min(1, d / spot.r) : 0, p = mine ? plunge(wait) : null
  if (p?.gone) return
  // Whoever stands out of its reach, in a corner, is sucked in through the air and only then falls.
  const k = p && far ? ramp(t - trip.shot, SHOT.open[0], SHOT.drop + wait) : 0, near = 1 - (1 - (spot.r * 0.60) / d) * k, x = spot.x + (toy.x - spot.x) * near, z = spot.z + (toy.z - spot.z) * near, up = Math.sin(Math.PI * k) * Math.min(0.9, 0.35 + (d - spot.r * 0.60) * 0.2)
  if (!p || t < trip.shot || k > 0 && k < 1) world.spot(x, toy.y, z, 1.05)
  crowd.draw(toy.look, { x, y: toy.y - (p?.down || 0) + up, z, yaw: toy.yaw + (p?.down || 0) * 0.5, seed: toy.id, fear: 1, ...(p || {}), ...(up > 0.01 ? { air: 1, vy: 5 * (0.5 - k), teeter: 0, tumble: Math.sin(Math.PI * k) * 0.5 } : {}) }, clock)
}
const poses = new WeakMap()   // what is drawn of each toy: the toy itself, with a few things on top
function drawToys(dt) {
  // Whoever has just gone in keeps going down, slower in lava and mud.
  const slow = BIOMES[match.stage.biome].liquid === 'water' ? 6.5 : 3.0
  for (const s of sunk) { s.t += dt; crowd.draw(s.toy.look, { x: s.x, y: s.y - 2.3 * (1 - Math.exp(-slow * s.t)), z: s.z, yaw: s.toy.yaw, air: 1, vy: -4, tumble: s.toy.tumble + s.t * 2 * Math.exp(-3 * s.t), fear: 1, seed: s.toy.id }, clock) }
  sunk = sunk.filter((s) => s.t < 0.9)
  for (const toy of match.toys) {
    if (toy.out || (toy.remote && match.stage.still && !toy.seen)) continue   // in the waiting room, only whoever is really there
    if (trip) { sink(toy); continue }
    wobble(toy, dt); react(toy, dt)
    // The first test begins with everybody flying out of the one in the sky, one after another. Only what you see flies: they can already run.
    const pour = match.rain && match.round === 0 ? ramp(match.t, 0.045 * (toy.id % 6), 0.045 * (toy.id % 6) + 0.50) : 1, flies = pour < 1 && sky.at; if (flies) { toy.pours = true; if (pour <= 0) continue } else if (toy.pours) { toy.pours = false; toy.squashV = -5; world.dust(toy.x, toy.y, toy.z, 6, BIOMES[match.stage.biome].a); if (toy === me) sfx.thud() }
    const pose = flies ? { x: lerp(sky.at.x, toy.x, pour), y: lerp(sky.at.y - 0.4, toy.y, pour * pour) + 0.9 * pour * (1 - pour), z: lerp(sky.at.z + 0.2, toy.z, pour), scale: lerp(0.3, 1, ramp(pour, 0, 0.5)), tumble: (1 - pour) * 6, air: 1, vy: -7 } : { x: toy.x, y: toy.y, z: toy.z, vy: toy.vy, scale: toy.lands ? lerp(0.3, 1, ramp(clock - sky.from, 0, 0.22)) : 1, tumble: toy.falling || toy.stun > 0 ? toy.tumble : 0, air: toy.airK }
    const y = toy.falling ? null : match.stage.floor(toy.x, toy.z, match.t)
    if (y !== null) world.spot(toy.x, y, toy.z, 1.05 * clamp(1 - (toy.y - y) * 0.22, 0.4, 1))
    if (toy === me) world.spot(toy.x, (y ?? toy.y) + 0.004, toy.z, 1.5)
    crowd.draw(toy.look, Object.assign(poses.get(toy) || poses.set(toy, Object.create(toy)).get(toy), { speed: Math.hypot(toy.vx, toy.vz), ...pose, dizzy: toy.stun > 0 && !toy.falling, fear: flies || toy.falling || toy.airK > 0.5 || match.t < 0.9 || match.stage.danger(toy.x, toy.z, match.t) > 0.5 ? 1 : 0, seed: toy.id }), clock)
    if (toy === me && !toy.falling) drawPin(toy, dt)
  }
}

/** Nicknames of the real people, over their heads. */
function names() {
  camera.updateMatrixWorld(); const list = []
  for (const toy of match.toys) if (toy !== me && !toy.out && !toy.falling && (toy.seen || !match.stage.still)) { P.set(toy.x, toy.y + 2.02, toy.z).project(camera); list.push({ id: toy.id, name: toy.name, x: (P.x + 1) / 2, y: (1 - P.y) / 2 }) }
  ui.tags(list)
}

function drawEnd(dt) {
  if (cast.some((c) => c.top)) { shapes.use('sheet'); shapes.drum(0, 0.18, 0.2, 2.7, 0.36, 2.7, '#8f9a9e'); shapes.use('wood'); shapes.drum(0, 0.46, 0.2, 1.9, 0.32, 1.9, '#c08a52') }
  // Two scientists take notes. A third one crouches, slides both arms under whoever is to be lifted and stands up with them.
  // If you leave before that, nobody gets lifted; and if you were already in their arms, they open them and hop back.
  const now = trip ? trip.since : since, mineHeld = cast.some((c) => c.me && c.held), loose = trip && mineHeld ? ramp(trip.t - trip.shot, SHOT.open[0], SHOT.drop + 0.05) : 0
  const taken = ramp(now, 2.75, 2.95), ease = (v) => v * v * (3 - 2 * v), lift = ease(ramp(now, 3.0, 3.8))
  const near = [SCOOP.x - Math.sin(SCOOP.yaw) * SCOOP.far, SCOOP.z - Math.cos(SCOOP.yaw) * SCOOP.far, SCOOP.yaw]
  ;[near, [3.4, -4.2, -0.5], [-3.5, -4.0, 0.5]].forEach(([x, z, yaw], i) => {
    // They set off and brake softly; the feet follow the distance, and the notebook goes up once they stand still.
    const go = 0.7 + i * 0.12, walk = ramp(since, go, go + 1.3), from = x < 0 ? -8.5 : 8.5, gone = ease(walk), px = lerp(from, x, gone), faced = ease(ramp(since, go + 1.0, go + 1.45)), carrier = i === 0
    world.spot(px, 0, z, 1.8)
    const back = carrier ? 0.85 * ease(loose) : 0
    const pose = { x: px - Math.sin(yaw) * back, y: 0.25 * Math.sin(Math.PI * loose) * (carrier ? 1 : 0), z: z - Math.cos(yaw) * back, scale: 1.65, yaw: lerp(from < 0 ? 1.57 : -1.57, yaw, faced), stride: Math.abs(px - from) * 1.75, speed: 16 * walk * (1 - walk), lean: carrier ? 0 : faced * 0.12, nod: faced * (0.10 + Math.sin(clock * 2 + i) * 0.06),
      note: carrier ? undefined : ramp(since, go + 1.15, go + 1.75), stoop: carrier ? ease(ramp(now, 2.2, 2.7)) * (1 - lift) : 0, grasp: carrier ? ease(ramp(now, 2.2, 2.8)) * (1 - loose) : undefined, carry: ramp(now, 2.05, 2.45) * (1 - loose), turn: carrier ? 0.3 * Math.sin(clock * 1.3) * lift : 0, seed: i * 2 }
    if (trip && i === (trip.spot.x < 0 ? 2 : 1)) shooter((i + 1) % 3, pose); else scientist((i + 1) % 3, pose)
  })
  for (const c of cast) {
    const floor = c.top ? 0.62 : 0, mine = c.held, off = trip && c.me && trip.t >= trip.shot ? plunge() : null; if (off?.gone) continue
    c.vy -= 26 * dt; c.y += c.vy * dt
    if (c.y < floor) { if (!c.thud) { c.thud = true; if (c.seed < 5) sfx.thud(); c.sv = -5 } c.y = floor; c.vy = c.vy < -4 ? -c.vy * 0.22 : 0 }
    c.sv += (-c.squash * 240 - c.sv * 12) * dt; c.squash = clamp(c.squash + c.sv * dt, -0.35, 0.3)
    const party = c.top && since > 1.4, moves = party ? (c.moves ??= dancer(match.seed))(dt) : null, held = mine ? taken : 0, g = crowd.arms
    const x = held ? lerp(c.x, g.x - Math.cos(SCOOP.yaw) * 0.74, held) : c.x, y = held ? lerp(c.y, g.y - 0.19, held) : c.y, z = held ? lerp(c.z, g.z + Math.sin(SCOOP.yaw) * 0.74, held) : c.z
    c.now = off ? c.now : [x, y, z]; if (off) { crowd.draw(c.look, { x: c.now[0], y: c.now[1] - off.down, z: c.now[2], yaw: c.yaw, lie: c.lie, hang: mine ? 1 - off.air : 0, seed: c.seed, tumble: 0, ...off, teeter: c.top ? off.teeter : 0, squash: 0 }, clock); continue }
    world.spot(mine ? x + Math.cos(SCOOP.yaw) * 0.74 : x, floor, mine ? z - Math.sin(SCOOP.yaw) * 0.74 : z, 1.3)
    crowd.draw(c.look, { x, y, z, yaw: c.yaw, lie: c.lie, joy: party, dizzy: !c.top && !(mine && lift > 0.4), fear: mine ? lift : 0, hang: mine ? lift : 0, squash: c.squash, seed: c.seed, tumble: 0, ...(moves && { dance: moves, sure: ramp(since, 1.4, 1.75), y: y + moves.y, yaw: c.yaw + moves.yaw }) }, clock)
  }
}

/** On the title screen the picture is squeezed between the panels; k: 0 like that, 1 the whole room. */
function widen(k) { const w = box.clientWidth, h = box.clientHeight, [x, y, a, b] = frameAt; camera.setViewOffset(w, h, x * (1 - k), y * (1 - k), lerp(a, w, k), lerp(b, h, k)) }
/** The camera follows whoever fell: up over the edge, down the hole, faster and faster. */
const down = new T.Vector3(), look2 = new T.Vector3()
function dive() {
  const { t, shot, spot } = trip, ease = (v) => v * v * (3 - 2 * v), u = ramp(t - shot, ...SHOT.dive)
  if (frameAt) widen(ease(ramp(t, 0, 0.40)))
  // First a step closer, looking at whoever stands there. Then up over the edge, always looking at the hole, and in.
  const near = ease(ramp(t, 0, shot + 0.3)) * (trip.wide ? -0.30 : 0.26), over = ease(ramp(u, 0, 0.72)), rim = spot.y + 1.6 + spot.r * 1.3
  camera.position.lerp(down.set(spot.x, spot.y + 1.2, spot.z), near); const { x, y, z } = camera.position
  camera.position.set(lerp(x, spot.x, over), u < 0.55 ? lerp(y, rim, ease(u / 0.55)) : lerp(rim, spot.y + 0.62, ((u - 0.55) / 0.45) ** 1.6), lerp(z, spot.z + 0.05, over))
  look2.copy(aim).lerp(down.set(spot.x, spot.y + 0.7, spot.z), ease(ramp(t, 0, shot))).lerp(down.set(spot.x, spot.y - 2 * ramp(u, 0.45, 0.9), spot.z - 0.15), ease(ramp(u, 0, 0.4))); camera.lookAt(look2)
}
let prev = performance.now(), slow = 0, fallen = 0, heard = 0
function frame(now) {
  const dt = import.meta.env.DEV && window.sim?.still ? window.sim.push || 0 : Math.min(0.1, (now - prev) / 1000); prev = now; if (import.meta.env.DEV && window.sim) window.sim.push = 0; clock += dt; since += dt; shock = Math.max(0, shock - dt); fallen = lerp(fallen, shock > 0 ? 1 : 0, 1 - Math.exp(-dt * 7)); shake = Math.max(0, shake - dt)
  world.tick(dt); portal.rest(); if (trip) travel(dt)
  if (sky.at) { const s = clock - sky.from, k = ramp(s, 0.52, 0.80), r = sky.r * (1 - k * k) * (0.55 + 0.45 * ramp(s, 0, 0.12)); portal.sky(sky.at, r, sky.colors, clock, { tilt: 0.95, pass: s < 0.5 ? s : 0 }); if (k >= 1) { sky.at = null; portal.sky(null) } }
  if (mode === 'play' || mode === 'fell') {
    const c = input.read(); if (me.skill === null) { me.wx = c.x; me.wz = c.z } if (c.jump) me.jump()
    if (kind === 'online') { if (scene2) follow() } else { acc += dt; while (acc >= STEP) { acc -= STEP; if (!match.over) match.step(); else break } }
    if (mode === 'play' && (me.out || match.over)) go('fell')
    if (mode === 'fell' && since > 1.2 && kind === 'online') { go('watch'); skippable = false; ui.watch(t('watching', match.alive.length + 1)) } else if (mode === 'fell' && since > 1.2) { go('skip'); while (!match.over && match.time < 900) match.step(); finale() }
  }
  if (mode === 'watch' && scene2) {
    follow()
    // Among friends, once only bots are left you can ask for the results. In a quick match nobody is told who was a bot, so there you watch how it ends, or leave.
    if (!skippable && !room.pub && scene2.cast.some((c) => c.n === room.n) && match.toys.every((o) => !o.person || o.out) && match.toys.includes(me)) { skippable = true; ui.watch(t('watching', match.toys.filter((o) => o.outAt > me.outAt || !o.out).length + 1), true) }
  }
  if (mode === 'lobby' && !trip) { const c = input.read(); me.wx = c.x; me.wz = c.z; if (c.jump) me.jump(); acc = Math.min(acc + dt, 0.25); while (acc >= STEP) { acc -= STEP; match.step() } }
  if (room && match?.online && !trip && ['play', 'fell', 'watch', 'lobby'].includes(mode)) { room.share(match.toys, match.stage.still ? -1 : match.time, sudden); sudden = false }
  if (ending && clock - ending.at > 1.4 && ['play', 'fell', 'watch'].includes(mode)) finale()
  if (scan.on.value) { scan.z.value += dt * (mode === 'end' ? 46 : 40); if (scan.z.value > 13) scan.on.value = 0 }

  const cam = CAMS[mode === 'menu' ? 'menu' : mode === 'end' ? 'end' : mode === 'lobby' ? 'lobby' : 'play'], k = 1 - Math.exp(-dt * 7)
  // The camera stays close and drifts with your toy.
  const near = (cam === CAMS.play || cam === CAMS.lobby) && me && !me.out ? 1 : 0, fx = near * clamp(me?.x ?? 0, -4, 4) * 0.5, fz = near * clamp(me?.z ?? 0, -5, 5) * 0.34
  eye.lerp(P.set(cam[0][0] + fx, cam[0][1], cam[0][2] + fz), k); aim.lerp(P.set(cam[1][0] + fx, cam[1][1] + (mode === 'lobby' && !trip && room?.goAt ? 1.5 * ramp((room.goAt - room.now()) / 1000, 2.8, 1.8) : 0), cam[1][2] + fz), k); camera.position.copy(eye)
  if (shake) { camera.position.x += Math.sin(clock * 90) * shake * 0.4; camera.position.y += Math.cos(clock * 77) * shake * 0.3 }
  if (trip) dive(); else camera.lookAt(aim)
  if (!trip && frameAt && mode === 'menu') { const v = ramp(clock - landing.at, 0.55, 1.0), k = 1 - v * v * (3 - 2 * v); if (k > 0 || landing.set) widen(k); landing.set = k > 0 }

  if (mode === 'menu') {
    world.room(shapes, clock); shapes.use('sheet'); shapes.drum(0, -0.02, 0, 2.7, 0.3, 2.7, '#8f9a9e'); shapes.use('wood'); shapes.drum(0, 0.1, 0, 2.1, 0.24, 2.1, '#c08a52'); world.spot(0, 0.22, 0, 1.3)
    const hop = landing.back ? 0 : Math.max(0, 1 - since * 2.4), fell = landed(0.22), fall = trip ? plunge() : null
    // They look up at one scientist and then at the other, holding their own hands. When a gun comes out, only at the gun.
    const glance = lerp(Math.tanh(4 * Math.sin(clock * 0.9 + 0.6)), -1, trip ? ramp(trip.t, 0, 0.2) : 0) * fell.up, yaw = lerp(0.75, 0, fell.up)
    if (!fall?.gone && !fell.hidden) crowd.draw(look, { x: Math.sin(yaw + fell.spin) * fell.away, y: fell.y + Math.sin(hop * Math.PI) * 0.35 * fell.up - (fall?.down || 0), z: Math.cos(yaw + fell.spin) * fell.away + fell.z, scale: fell.scale, yaw: yaw + fell.spin, pivot: glance * 0.34, turn: glance * 0.52, nod: -0.16 * fell.up, lie: fell.lie, dance: fell.dance, sure: fell.sure, dizzy: fell.dizzy, squash: fell.squash, fear: fell.fear || (hop > 0 && fell.up === 1) ? 1 : 0, clasp: Math.min(fell.calm, 1 - hop * 3), seed: 3, ...(trip && trip.t > 0.12 ? { ...fall, nod: fall.nod || -0.1, clasp: 1 - ramp(trip.t, 0.1, 0.3), dance: fell.dance } : {}) }, clock)
    scientist(1, { x: 1.34, y: 0, z: -1.80, scale: 1.36, yaw: -0.55, seed: 4, ...coffee(trip ? 0 : 0.5 - 0.5 * Math.cos(Math.max(0, (clock * 0.22) % 1 - 0.6) * 15.7)), ...(trip && { nod: 0.22 * ramp(trip.t, 0.3, 0.7), bow: 0.12 * ramp(trip.t, 0.5, 0.9) }) }); world.mug(shapes, crowd, clock, 0.78)
    const left = { x: -1.30, y: 0, z: -1.70, scale: 1.36, yaw: 0.55, note: 1, seed: 1 }; if (trip) shooter(0, left); else scientist(0, left)
  } else if (mode === 'end') { world.room(shapes, clock); drawEnd(dt) } else if (mode === 'lobby') {
    world.room(shapes, clock); LOUNGE.draw(0, shapes); drawToys(dt); ui.stick(trip ? null : input.stick); if (!trip) { names(); ui.waiting(room) }
    for (const s of [-1, 1]) { const pose = { x: s * 2.2, y: 0, z: -6.15, scale: 1.65, yaw: -s * 0.25, note: 1, seed: s + 2, nod: 0.12 + 0.05 * Math.sin(clock * 2 + s), turn: clamp((me.x - s * 2.3) * 0.12, -0.6, 0.6) }; if (trip && !trip.wide && s < 0) shooter(0, pose); else scientist(s < 0 ? 0 : 1, pose) }
    // The big gun comes out of the wall while the last seconds are counted.
    const left = room?.goAt ? (room.goAt - room.now()) / 1000 : 9, out = trip?.wide ? 1 : trip ? 0 : ramp(left, 2.6, 0.9), s = trip?.wide ? trip.t - trip.shot : -1, mark = { x: 0, y: 0, z: -0.45 }, colors = trip?.wide ? trip.colors : HOME
    const tip = cannon(shapes, crowd, portal, { x: 0, y: 5.25, z: -8.35 }, mark, out, trip?.wide ? 1 - ramp(s, 0, 0.3) : 0.5 * ramp(left, 1.6, 0), colors, clock); if (trip?.wide) portal.ray(tip, mark, s < 0 ? 0 : 1 - ramp(s, 0.06, 0.30), colors, clock, 2.2)
  } else {
    match.stage.draw(match.t, shapes, { ...BIOMES[match.stage.biome], fluid: BIOMES[match.stage.biome].fluid[0] })
    world.drawProps(shapes, clock); world.hole(shapes, crowd, clock, { fallen, x: me.x, seed: match.seed % 997, round: match.round, t: match.t })
    if (heard < SLAP && match.t >= SLAP && act(match.round, match.seed % 997) === 'slap') sfx.slap()
    for (const b of match.stage.blows || []) if (heard < b && match.t >= b) sfx.thud()
    heard = match.t
    for (const [x, z, size] of match.stage.shades(match.t)) for (let i = 0; i < 3; i++) world.spot(x, 0.004 * i, z, size)   // three times: this one has to be seen
    drawToys(dt); ui.hud(match, kind === 'endless'); ui.stick(mode === 'watch' ? null : input.stick); if (kind === 'online') { if (match.t > 1.7) names(); else ui.tags([]) }   // the sign with the new test goes first
  }
  if (import.meta.env.DEV && window.sim?.peek) { const { at, to, cast: poses } = window.sim.peek; if (poses) crowd.flush(); camera.position.set(...at); camera.lookAt(...to); for (const [who, pose, time] of poses || []) crowd.draw(who === 'me' ? look : who.hair ? { ...look, ...who } : ALIENS[who], pose, time ?? clock) }   // a close look at a pose
  // A slow device gets fewer pixels. Always before drawing: a new size wipes the canvas, and after it that would show as a dark blink.
  slow = lerp(slow, dt > 0.024 ? 1 : 0, 0.02); if (slow > 0.6 && ratio > 0.75) { ratio = Math.max(0.75, ratio - 0.25); slow = 0; resize() }
  world.effects(dt, shapes); shapes.flush(); crowd.flush(mode === 'menu'); renderer.render(scene, camera)
}
const P = new T.Vector3()

// Warm every shader up front, so the first change of world does not stutter.
world.setBiome('forge'); stageFor(1, 0).draw(1, shapes, { ...BIOMES.forge, fluid: '#f00' }); stageFor(1, 2).draw(2, shapes, { ...BIOMES.lab, fluid: '#f00' }); world.drawProps(shapes, 0)
for (const list of [HATS.map((hat) => ({ hat })), HAIRS.map((hair) => ({ hair, hat: 'none' })), WEARS.map((wear) => ({ wear }))]) { for (const extra of list) crowd.draw({ ...look, ...extra }, { x: 0, y: 0, z: 0, dizzy: extra.wear === 'none', joy: extra.wear === 'pack', fear: extra.wear === 'cape' ? 1 : 0 }, 0); for (const a of ALIENS) crowd.draw(a, { x: 0, y: 0, z: 0, note: 1 }, 0); shapes.flush(); crowd.flush(); renderer.compile(scene, camera); renderer.render(scene, camera) }
world.splash(0, 0); world.effects(0.2); shapes.flush(); crowd.flush(); renderer.compile(scene, camera)
// The graphics card only finishes a shader the first time it is really drawn, so everything hidden gets drawn once behind the loading screen.
{ const was = []; scene.traverse((o) => { was.push([o, o.visible, o.frustumCulled]); o.visible = true; o.frustumCulled = false }); renderer.render(scene, camera); for (const [o, seen, culled] of was) { o.visible = seen; o.frustumCulled = culled } }
home()
if (import.meta.env.DEV) window.sim = { get match() { return match }, get me() { return me }, get trip() { return trip }, play, leave, toRoom, start, home, finale, dancer, renderer, world, shapes, auto: (s = 1) => { me.skill = s }, get room() { return room }, go: (r) => { while (match.round < r) match.next(); match.time = match.round * 10 }, get mode() { return mode } }
fetchMusic(); unlock(); renderer.setAnimationLoop(frame)
