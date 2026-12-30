// Draws every person and alien. All bodies go in one call: their bones are written to a small texture and the shader bends them.
import * as T from 'three'
import { matter, shadowOf, Pool, LAYER, tight, tone } from './matter.js'
import { clamp, lerp, ramp } from './rng.js'
import { reacher, block } from './reach.js'
import { barcode } from './label.js'

// Everybody comes from a planet of wool, scientists included: skin and clothes are knitted. Turn it off to go back to skin, cotton, denim and leather.
const WOOL = !(import.meta.env?.DEV && location.search.includes('piel')), yarn = (layer) => (WOOL ? 'wool' : layer)
const DARK = '#17131c', WHITE = '#f1ece2'
const PARENT = { hips: null, chest: 'hips', head: 'chest', armR: 'chest', foreR: 'armR', armL: 'chest', foreL: 'armL', legR: 'hips', shinR: 'legR', footR: 'shinR', legL: 'hips', shinL: 'legL', footL: 'shinL' }
// What each accessory is made of. Hats and gear take the colour the player picks, except the box, which is just a box.
const STUFF = { hat_cap: 'denim', hat_beanie: 'knit', hat_cone: 'leather', hat_crown: 'steel', hat_spinner: 'cotton', hat_pom: 'knit', hat_cuff: 'knit', hat_bucket: 'denim', hat_box: 'card', hat_bow: 'cotton', wear_pack: 'denim', wear_scarf: 'knit', wear_cape: 'cotton', wear_float: 'leather', wear_skirt: 'knit' }
// A bow sits on top of the hair, however thick it is.
const BOW = { none: [-0.020, -0.020, -0.020], afro: [0.070, 0.090, 0.050], flat: [0.012, 0.015, 0.012], spikes: [0.030, 0.030, 0.045], mohawk: [-0.015, -0.015, -0.015] }
const OPEN = -0.611   // the arms are modelled 35 degrees wider than they hang
const E = new T.Euler(), Q = new T.Quaternion(), P = new T.Vector3(), S = new T.Vector3(), R = new T.Matrix4(), ONE = new T.Vector3(1, 1, 1)

export async function loadCrowd(scene, max = 24) {
  const raw = await (await fetch('./art/toys.bin')).arrayBuffer(), size = new DataView(raw).getUint32(0, true), index = JSON.parse(new TextDecoder().decode(new Uint8Array(raw, 4, size))), base = 4 + size
  const read = (Kind, [at, n]) => new Kind(raw, base + at, n), names = index.bones
  const geometry = (p) => { const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(read(Float32Array, p.at.v), 3)); g.setAttribute('normal', new T.BufferAttribute(read(Float32Array, p.at.n), 3)); g.setIndex(new T.BufferAttribute(read(Uint16Array, p.at.t), 1)); if (p.at.extra) g.setAttribute('aBone', new T.BufferAttribute(read(Float32Array, p.at.extra), 4)); return g }

  const colors = names.length * 3, width = colors + 7, joint = Object.fromEntries(names.map((n, i) => [n, new T.Vector3(...index.joints[i])]))
  const gap = Object.fromEntries(names.map((n) => [n, PARENT[n] ? joint[n].clone().sub(joint[PARENT[n]]) : joint[n].clone()]))
  // Elbows fold towards the front, around an axis square to the arm.
  const elbow = Object.fromEntries(['R', 'L'].map((k) => ['fore' + k, gap['fore' + k].clone().cross(new T.Vector3(0, 0, 1)).normalize()]))
  const limb = { armR: 1, foreR: 1, armL: 1, foreL: 1 }
  /** One kind of body (people or scientists): its mesh and the texture that holds everybody's bones. */
  function species(name, room) {
    const data = new Float32Array(width * room * 4), sheet = new T.DataTexture(data, width, room, T.RGBAFormat, T.FloatType)
    const pose = { uPose: { value: sheet }, uColors: { value: colors } }, near = geometry(index.parts[name]), far = geometry(index.parts[name + '_far']), mesh = new T.InstancedMesh(near, matter('person', pose), room)
    mesh.customDepthMaterial = shadowOf('person', pose); mesh.frustumCulled = false; mesh.castShadow = mesh.receiveShadow = true; mesh.count = 0
    for (let i = 0; i < room; i++) mesh.setMatrixAt(i, R.identity()); scene.add(mesh)
    return { data, sheet, mesh, near, far, room, count: 0 }
  }
  const people = species('body', max), aliens = species('scientist', 8)
  // The skirt is cloth: every point follows the hips at the waist and the thighs at the hem. It is drawn for everybody, and whoever does not wear one folds it away.
  const skirt = (() => {
    const g = geometry(index.parts.wear_skirt), at = g.attributes.position, n = at.count, bone = new Float32Array(n * 4), v = new Float32Array(n * 3), soft = (a, b, x) => { const k = clamp((x - a) / (b - a), 0, 1); return k * k * (3 - 2 * k) }
    for (let i = 0; i < n; i++) { const x = at.getX(i) + joint.hips.x, y = at.getY(i) + joint.hips.y, z = at.getZ(i) + joint.hips.z; v.set([x, y, z], i * 3); bone.set([6, 0.92 * (1 - soft(0.47, 0.605, y)), 0, soft(-0.13, 0.13, x)], i * 4) }
    g.setAttribute('position', new T.BufferAttribute(v, 3)); g.setAttribute('aBone', new T.BufferAttribute(bone, 4))
    const mesh = new T.InstancedMesh(g, people.mesh.material, max); mesh.customDepthMaterial = people.mesh.customDepthMaterial; mesh.frustumCulled = false; mesh.castShadow = mesh.receiveShadow = true; mesh.count = 0; for (let i = 0; i < max; i++) mesh.setMatrixAt(i, R.identity()); scene.add(mesh); return { mesh, worn: 0 }
  })()
  // What people wear. Hair comes twice, like the bodies: every strand for the menu, a quarter of the triangles for the game.
  const parts = {}; for (const [name, p] of [...Object.entries(index.parts), ['code', index.parts.tag]]) if (p.bone && !name.endsWith('_far') && name !== 'wear_skirt') {
    const near = name === 'code' ? barcode(geometry(p)) : geometry(p), far = index.parts[name + '_far'] && geometry(index.parts[name + '_far'])
    const pool = new Pool(scene, near, 'worn', /^(eyes|eyeThreads|mouth|eyelids|seams|lights|antennas|note|own_|gun_)/.test(name) ? 8 : max, !/^(face|button|thread|mouth|lids|eyes|eyeThreads|eyelids|seams|lights|noteInk|own_marks|tag|code|hat_stripe|hat_tape|hat_gems)/.test(name))
    if (far) far.setAttribute('aMat', pool.mat); parts[name] = { bone: p.bone, pool, near, far }
  }

  const W = Object.fromEntries(names.map((n) => [n, new T.Matrix4()])), A = Object.fromEntries(names.map((n) => [n, [0, 0, 0]])), B = new T.Matrix4(), LOOSE = new T.Matrix4(), MOVE = new T.Matrix4(), hip = new T.Vector3()
  /** Turns something that hangs from a bone around the point (0, y, z) of the body: rx tips it, ry spins it. */
  const swing = (bone, high, z, rx, ry = 0, up = 0, y = high - joint[bone].y) => MOVE.makeRotationFromEuler(E.set(rx, ry, 0, 'YXZ')).setPosition(0, y + up - (y * Math.cos(rx) - z * Math.sin(rx)), z - (y * Math.sin(rx) + z * Math.cos(rx)))
  /** move: an extra local matrix, for the things that swing, spin or bounce on their own. press: hair under a hat (1) or inside a crown (2), see PRESS in matter.js. */
  const put = (name, color, layer = /^(hat_(cap|beanie|pom|cuff|spinner|bucket|bow)|wear_)/.test(name) ? yarn(STUFF[name]) : STUFF[name] || 'plain', k = 1, move = null, press = 0) => { const p = parts[name]; if (p) p.pool.put(move ? LOOSE.multiplyMatrices(W[p.bone], move) : W[p.bone], color, [LAYER[layer], tight(layer) * k, 0, press]) }
  const dye = (kind, i, color, layer) => { const c = tone(color), at = (kind.count * width + colors + i) * 4, data = kind.data; data[at] = c.r; data[at + 1] = c.g; data[at + 2] = c.b; data[at + 3] = LAYER[layer] + Math.min(0.98, tight(layer) / 10) }

  // Eyelids: seconds since the last blink → how far down they are. Quick to close, slower to open.
  const blink = (time, every, seed) => { const s = ((time / every + seed) % 1) * every; return s < 0.09 ? s / 0.09 : s < 0.15 ? 1 : s < 0.34 ? 1 - (s - 0.15) / 0.19 : 0 }
  /** The lid grows down from the top edge of the eye (y = high), a bit fuller than the button it has to cover. */
  const lidded = (high, k, wide, deep) => { const y = high - joint.head.y, h = wide * (0.10 + 0.90 * k), z = 0.216; return MOVE.makeScale(wide, h, deep * (0.72 + 0.28 * k)).setPosition(0, y - y * h + (wide - 1) * 0.08 * k, z - z * deep * (0.72 + 0.28 * k)) }

  /** One pose, joint by joint. Angles are radians: x swings forward (negative) or back, z opens to the side. */
  function bend(o, time) {
    const { stride = 0, speed = 0, air = 0, vy = 0, tumble = 0, lie = 0, cheer = 0, nod = 0, turn = 0, reach = 0, stoop = 0, hang = 0, seed = 0, fear = 0, teeter = 0, watch = 0, calm = false, jx = 0, jz = 0, yaw = 0 } = o
    const run = Math.min(1, speed / 3) * (1 - air) * (1 - lie), idle = (1 - run) * (1 - air) * (1 - lie), breath = Math.sin(time * 2.2 + seed * 1.7), sway = Math.sin(time * 1.1 + seed * 2.3)
    const cy = Math.cos(yaw), sn = Math.sin(yaw), jf = jx * sn + jz * cy, js = jx * cy - jz * sn, shy = calm ? 0 : idle * (1 - cheer), shake = shy * Math.sin(time * 43 + seed * 5), panic = !calm && Math.sin(seed * 7.7 + 1) > 0.1 ? run : 0, rnd = (k) => Math.sin(seed * 12.9 + k * 78.2), wild = tumble ? 1 : 0
    let low = 9
    for (const side of [1, -1]) {
      const t = side > 0 ? 'R' : 'L', ph = stride + (side > 0 ? 0 : Math.PI), s = Math.sin(ph), c = Math.cos(ph), leg = A['leg' + t], shin = A['shin' + t], foot = A['foot' + t], arm = A['arm' + t], fore = A['fore' + t], up = side > 0 ? 1 : 0
      const f = Math.sin(time * 19 + seed * 3 + side * 1.3), g = Math.sin(time * 16 + seed + side * 2.1)
      leg[0] = run * -(0.98 * s + 0.24) + air * (vy > 0 ? (up ? -1.25 : 0.25) : up ? -0.55 : -0.15) + wild * g * 0.8 + lie * rnd(side) * 0.25 - idle * 0.02 - shy * 0.20
      shin[0] = run * (0.22 + 1.55 * Math.max(0, Math.cos(ph + 0.35)) ** 1.3) + air * (vy > 0 ? (up ? 1.5 : 0.75) : 0.45) + wild * (0.8 + 0.5 * f) + lie * (0.25 + 0.25 * rnd(side + 4)) + idle * 0.04 + shy * 0.30
      // Kicking while somebody carries you, and crouching to pick somebody up.
      const kick = hang * Math.sin(time * 11 + side * 1.6 + seed); leg[0] += hang * 0.10 - kick * 0.35 - stoop * 1.30; shin[0] += hang * 0.75 + kick * 0.40 + stoop * 2.10; leg[2] += hang * (side > 0 ? 0.12 : 0.40)   // both legs hang on the far side of the arms
      foot[0] = -stoop * 0.80 + run * (0.6 * Math.max(0, -s) - 0.32 * Math.max(0, s)) + air * 0.45 + wild * 0.4 - idle * 0.02
      leg[2] = side * (0.02 + idle * 0.05 + air * 0.10 + wild * 0.35 - shy * 0.07 + shake * 0.012 + lie * (0.26 + 0.12 * rnd(side + 2)))
      const flap = vy > 0 ? 1.35 : 1.55 + 0.3 * Math.sin(time * 24 + side)
      arm[0] = run * (1.12 * s - 0.10) + idle * (0.05 + 0.05 * breath) - (up ? reach * 1.35 : reach * 0.25) + wild * f * 1.1 - shy * 0.55 + shake * 0.03 - panic * 1.05 * s
      arm[1] = 0
      arm[2] = side * (OPEN - 0.36 * (1 - air) * (1 - lie) + run * 0.28 + air * flap + cheer * (2.12 + 0.24 * Math.sin(time * 13 + seed + side)) + wild * (1.6 + 0.6 * g) + lie * (0.55 + 0.45 * rnd(side + 7)) + idle * 0.03 * breath + panic * (1.65 + 0.35 * Math.sin(time * 17 + side * 1.4 + seed)) + shy * 0.10)
      fore[0] = -shy * 1.35 - panic * -1.0 + run * -(1.42 - 0.22 * s) - idle * 0.22 - air * 0.35 - cheer * 0.25 - reach * 0.2 - lie * 0.2;
      // Not everybody is scared in the same way: some bite their nails, some stand ready to run.
      const way = seed % 3, busy = shy * (1 - teeter) * (1 - hang); A.shy = way === 0 ? busy : 0; A.bite = way === 1 ? busy : 0
      if (way === 2) { arm[0] += shy * 0.25; fore[0] += shy * 0.55; arm[2] += side * shy * 0.32 }
      // On the edge: both arms draw circles, one behind the other.
      arm[0] += teeter * Math.sin(time * 15 + side * 0.9) * 1.1; arm[2] += side * teeter * (1.10 + 0.5 * Math.cos(time * 15 + side * 0.9)); fore[0] += teeter * shy * 1.1
      arm[2] += side * hang * (0.25 + 0.35 * Math.sin(time * 9 + side + seed)); fore[0] -= hang * 0.5
      low = Math.min(low, 0.60 - (0.225 * Math.cos(leg[0]) + 0.245 * Math.cos(leg[0] + shin[0]) + 0.13))
    }
    const s = Math.sin(stride), hop = run * 0.10 * Math.max(0, Math.cos(stride * 2 + 0.5)), still = 1 - air - lie
    // The hips drop until a foot reaches the ground, so nobody skates.
    hip.set(run * 0.025 * Math.sin(stride) + idle * 0.007 * sway, still > 0 ? -low * still + hop : 0, 0)
    // Whoever stands still has both feet nailed to the floor: only what is above them breathes, shivers or turns (pivot).
    A.root = idle * (tumble ? 0 : 1) * (1 - stoop) * (1 - hang) * Math.min(1, Math.max(0, 1 - speed)); hip.y -= 0.006 * A.root; A.tuck = 0.022 * shy
    A.hips[0] = run * 0.10; A.hips[1] = (o.pivot || 0) - run * 0.24 * s; A.hips[2] = run * 0.07 * Math.cos(stride) + idle * 0.010 * sway
    A.chest[0] = run * 0.24 + jf * 0.55 + idle * (0.03 + 0.02 * breath) + reach * 0.18 + air * (vy > 0 ? 0.12 : -0.12); A.chest[1] = run * 0.52 * s; A.chest[0] += shy * 0.12 + stoop * 1.15 + teeter * 0.16 * Math.sin(time * 7.5); A.chest[2] = shake * 0.018 - js * 0.55 - run * 0.09 * Math.cos(stride) - idle * 0.018 * sway
    A.head[0] = -stoop * 0.45 - run * 0.20 + nod + jf * 0.35 + air * (vy > 0 ? -0.15 : 0.25) + wild * 0.3 * Math.sin(time * 15) - idle * 0.03; A.head[1] = turn - run * 0.24 * s + lie * rnd(9) * 0.7 + shy * (1 - watch) * 0.55 * Math.tanh(5 * Math.sin(time * 1.5 + seed * 5)) * (0.6 + 0.4 * Math.sin(time * 0.6 + seed)) + shake * 0.02 + (idle - shy) * 0.16 * Math.sin(time * 0.7 + seed * 5); A.head[2] = -js * 0.4 + idle * 0.03 * Math.sin(time * 0.9 + seed)
  }

  // Reaching for a point: the upper arm and the forearm fold so the hand lands on it. Used by the scientists, who never stop writing.
  const up3 = new T.Vector3(), aim3 = new T.Vector3(), pole = new T.Vector3(), rest = new T.Vector3(), q1 = new T.Quaternion(), q2 = new T.Quaternion(), grip = {}
  function hold(t, x, y, z, bent = null, out = 0.75) {   // bent: where the elbow is; out: how much it sticks out to the side
    const s = joint['arm' + t], side = Math.sign(s.x), a = gap['fore' + t].length(), b = a
    aim3.set(x, y, z).sub(s); const d = Math.min(aim3.length(), (a + b) * 0.995); aim3.normalize()
    const k = Math.acos(clamp((a * a + d * d - b * b) / (2 * a * d), -1, 1)); pole.set(side * out, -1, -0.35); pole.addScaledVector(aim3, -pole.dot(aim3)).normalize()
    if (bent) up3.copy(bent).sub(s).normalize(); else up3.copy(aim3).multiplyScalar(Math.cos(k)).addScaledVector(pole, Math.sin(k))
    rest.copy(gap['fore' + t]).normalize(); q1.setFromUnitVectors(rest, up3)
    aim3.multiplyScalar(d).addScaledVector(up3, -a).normalize().applyQuaternion(q2.copy(q1).invert()); q2.setFromUnitVectors(rest, aim3)
    ;(grip['arm' + t] ??= new T.Quaternion()).copy(q1); (grip['fore' + t] ??= new T.Quaternion()).copy(q2)
  }

  // The same for a leg, from wherever the hips are now to a foot on the floor; the knee points forward and the sole stays flat.
  const step = {}, qh = new T.Quaternion(), from = new T.Vector3()
  function plant(t, x, y, z, toes = Math.min(0.7, y * 4)) {
    const leg = gap['leg' + t], thigh = gap['shin' + t], calf = gap['foot' + t], a = thigh.length(), b = calf.length(), side = Math.sign(leg.x)
    qh.setFromEuler(E.set(A.hips[0], A.hips[1], A.hips[2], 'YXZ')); from.copy(leg).applyQuaternion(qh).add(joint.hips).add(hip)
    aim3.set(x, joint.footR.y + y, z + joint.footR.z).sub(from); qh.invert(); aim3.applyQuaternion(qh)
    const d = clamp(aim3.length(), Math.abs(a - b) + 0.02, (a + b) * 0.998); aim3.normalize(); const k = Math.acos(clamp((a * a + d * d - b * b) / (2 * a * d), -1, 1))
    pole.set(side * 0.40, 0, 1).applyQuaternion(qh); pole.addScaledVector(aim3, -pole.dot(aim3)).normalize()
    up3.copy(aim3).multiplyScalar(Math.cos(k)).addScaledVector(pole, Math.sin(k)); rest.copy(thigh).normalize(); q1.setFromUnitVectors(rest, up3)
    aim3.multiplyScalar(d).addScaledVector(up3, -a).normalize().applyQuaternion(q2.copy(q1).invert()); rest.copy(calf).normalize(); q2.setFromUnitVectors(rest, aim3)
    ;(step['leg' + t] ??= new T.Quaternion()).copy(q1); (step['shin' + t] ??= new T.Quaternion()).copy(q2)
    ;(step['foot' + t] ??= new T.Quaternion()).copy(qh).invert().multiply(q1).multiply(q2).invert().multiply(q2.setFromEuler(E.set(toes, side * 0.25, 0)))
  }

  // Whoever dances has a body, hair and gear that the arms must go around. Each block rides on a bone; the sizes of what they wear come from the models. Hair that hangs below the ears is soft: it only stops the hands.
  const solid = (bone, [x0, y0, z0], [x1, y1, z1], round, skip) => ({ ...block((x1 - x0) / 2, (y1 - y0) / 2, (z1 - z0) / 2, round, skip), bone, at: new T.Matrix4().makeTranslation(joint[bone].x - (x0 + x1) / 2, joint[bone].y - (y0 + y1) / 2, joint[bone].z - (z0 + z1) / 2) })
  const FLESH = [solid('chest', [-0.258, 0.56, -0.18], [0.258, 1.03, 0.20], 0.13, true), solid('hips', [-0.25, 0.53, -0.16], [0.25, 0.68, 0.19], 0.07, true), solid('head', [-0.30, 1.035, -0.23], [0.30, 1.50, 0.24], 0.17), ...[['R', 1], ['L', -1]].flatMap(([t, k]) => [solid('leg' + t, [k * 0.125 - 0.108, 0.33, -0.13], [k * 0.125 + 0.108, 0.60, 0.135], 0.10, true), solid('foot' + t, [k * 0.126 - 0.095, 0, -0.115], [k * 0.126 + 0.095, 0.22, 0.177], 0.06, true)])]
  const GEAR = {}; for (const [name, p] of Object.entries(index.parts)) if (/^hair_.*_far$|^hat_(cap|beanie|cone|crown|spinner|bucket|box|bow)$|^wear_(pack|scarf|cape|float)$/.test(name)) { const g = parts[name.replace('_far', '')].near; g.computeBoundingBox(); const { min, max } = g.boundingBox, j = joint[p.bone], lo = min.clone().add(j).toArray(), hi = max.clone().add(j).toArray(); if (/^hair/.test(name) && lo[1] < 1.10) { GEAR[name.replace('_far', '') + '_low'] = { ...solid(p.bone, lo, [hi[0], 1.16, hi[2]], 0.06, true), soft: true }; lo[1] = 1.13 } GEAR[name.replace('_far', '')] = solid(p.bone, lo, hi, Math.min(...hi.map((v, i) => v - lo[i])) * (/hair/.test(name) ? 0.30 : 0.25), !/^hair/.test(name)) }
  const reach = reacher(joint, gap.foreR.length()), BENT = new T.Matrix4()
  /** Puts both arms where the dance wants them, as far as the rest of the body lets them. */
  function embrace(m, look) {
    const list = [...FLESH]; for (const k of ['hair', 'hat', 'wear']) { const g = GEAR[k + '_' + look[k]], low = GEAR[k + '_' + look[k] + '_low']; if (g) list.push(g); if (low) list.push(low) }
    for (const b of list) b.to.copy(b.at).multiply(BENT.copy(W[b.bone]).invert()).multiply(W.chest).multiply(BENT.makeTranslation(-joint.chest.x, -joint.chest.y, -joint.chest.z))
    const st = reach.move(m.arms.now ??= reach.fresh(), m, list, m.dt); for (const t of ['R', 'L']) hold(t, st[t].p.x, st[t].p.y, st[t].p.z, st[t].e)
  }

  // The pistol they all carry: nose down in a leather holster on the hip, tail and yarn out, where a hand can grab it.
  // The notebook always lives somewhere: in front of the scientist or hanging from a strap on the left hip. A page has its own axes: x across, y to the top, z out of the paper.
  const at3 = (x, y, z, p, bone) => new T.Matrix4().makeBasis(new T.Vector3(...x), new T.Vector3(...y), new T.Vector3(...z)).setPosition(p[0] - joint[bone].x, p[1] - joint[bone].y, p[2] - joint[bone].z)
  const PAGE = at3([-0.9988, 0.0227, 0.0445], [0.05, 0.453, 0.8901], [0, 0.8912, -0.4536], [-0.03, 0.865, 0.395], 'chest'), UNPAGE = PAGE.clone().invert(), HUNG = [-0.338, 0.590, 0.020], SIDE = at3([0, 0, -1], [0.092, 0.9958, 0], [0.9958, -0.092, 0], HUNG, 'hips')
  const PEN = new T.Matrix4().compose(new T.Vector3(-0.6447, 0.7953, 0.0170).sub(joint.foreL), new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), new T.Vector3(-0.1323, 0.2355, 0.1057).normalize()), ONE), UNPEN = PEN.clone().invert(), CLIP = new T.Matrix4().makeTranslation(-0.176, 0.02, -0.006)
  const leaf = new T.Matrix4(), goal = new T.Matrix4(), pA = new T.Vector3(), pB = new T.Vector3(), qA = new T.Quaternion(), qB = new T.Quaternion(), sA = new T.Vector3(), sB = new T.Vector3()
  /** Somewhere between a and b, with an arc to one side. */
  const between = (out, a, b, k, bulge = 0, side = null) => { a.decompose(pA, qA, sA); b.decompose(pB, qB, sB); pA.lerp(pB, k); if (bulge) pA.addScaledVector(side, Math.sin(Math.PI * k) * bulge); return out.compose(pA, qA.slerp(qB, k), sA.lerp(sB, k)) }
  const outward = new T.Vector3()
  const pocket = new T.Matrix4(), POCKET = new T.Matrix4().compose(new T.Vector3(0.352, 0.600, 0.010).sub(joint.hips), new T.Quaternion().setFromEuler(new T.Euler(Math.PI / 2 - 0.12, 0.38, 0, 'YXZ')), ONE)
  const arms = new T.Vector3()   // where the last carrier's forearms are, in the world
  const hand = new T.Vector3(), WARM = new T.Color(), LIT = new T.Color('#c4ff9e'), handL = new T.Vector3(), nose = new T.Vector3(), top = new T.Vector3(), book = new T.Vector3(), tips = [new T.Vector3(), new T.Vector3()], mind = { book: 0 }   // the same for the last scientist: right hand, nose and top of the head
  /** o: x y z yaw stride speed squash air vy tumble lie cheer nod turn lean reach scale dizzy joy fear note stoop grasp hang seed
      dance: a whole pose from dance.js, sure: how much of it (0..1). scientists only: handL handR ([x, y, z, weight] in front of the body), twist tilt bow rush flick shut book */
  function draw(look, o, time) {
    const kind = look.alien ? aliens : people, { data } = kind; if (kind.count >= kind.room) return
    const { x, y, z, yaw = 0, squash = 0, tumble = 0, lie = 0, lean = 0, scale = 1, dizzy = false, joy = false } = o, sy = 1 + squash * 0.75, sx = 1 / Math.sqrt(sy), mid = tumble ? 0.75 : 0
    bend(look.alien ? { ...o, calm: true } : o, time)
    const ease = (v) => { v = clamp(v, 0, 1); return v * v * (3 - 2 * v) }
    // note: 0 walks with the notebook in one hand, 1 studies you.
    const note = look.alien && o.note !== undefined ? ease(o.note) : 0, carry = look.alien && o.grasp !== undefined ? ease(o.carry ?? 1) : 0, firm = { R: Math.max(look.alien && o.note !== undefined ? 1 : 0, carry), L: Math.max(note, carry) }
    if (look.alien) {   // scribble, scribble, look up, scribble: the hand leaves the paper and the head follows it
      const { rush = 0, twist = 0, tilt = 0, bow = 0 } = o, p = (time * 0.24 + (o.seed || 0) * 0.37) % 1, busy = lerp(ease(p / 0.13) * (1 - ease((p - 0.66) / 0.14)), 1, rush), w = time * 11 + (o.seed || 0), idle = 1 - busy
      // away: 0 the notebook is in front, 1 it hangs from the hip. The left hand clips the pen on, takes it there and lets go.
      const away = 1 - ease(o.note === undefined ? 0 : o.book ?? 1), busyL = o.note === undefined ? 0 : ramp(away, 0, 0.22) * (1 - ramp(away, 0.86, 1))
      const spot = { R: [0.15, 0.80 - idle * 0.025, 0.37], L: [-0.075 - idle * 0.05 + busy * (0.05 * Math.sin(w * 0.23) + 0.012 * Math.sin(w * 2.1)) + rush * 0.035 * Math.sin(time * 31), 0.968 + idle * 0.05 + busy * 0.008 * Math.cos(w * 1.7) + rush * 0.014 * Math.cos(time * 27), 0.385 - idle * 0.03 + busy * 0.02 * Math.sin(w * 0.5)] }
      for (const t of ['R', 'L']) {
        const own = o['hand' + t], k = own ? own[3] : 0, g = spot[t], base = firm[t]
        if (k > 0) for (let i = 0; i < 3; i++) g[i] = base > 0 ? lerp(g[i], own[i], k) : own[i]
        const w = t === 'L' ? busyL : 0; if (w > 0) { const m = ease((away - 0.12) / 0.88), arc = Math.sin(Math.PI * m) * 0.13; [lerp(-0.19, HUNG[0] - 0.045, m) - arc, lerp(0.87, HUNG[1] + 0.10, m), lerp(0.42, HUNG[2] + 0.05, m) + arc].forEach((v, i) => { g[i] = k > 0 || base > 0 ? lerp(g[i], v, w) : v }) }
        if (k > 0 || base > 0 || w > 0) hold(t, g[0], g[1], g[2]); firm[t] = Math.max(base, k, w)
      }
      const free = 1 - Math.max(o.handL?.[3] || 0, 0)
      A.head[0] += note * free * lerp(-0.07, 0.30, busy) - bow * 0.5; A.head[1] = A.head[1] * (1 - busy * 0.75 * note * free) - twist * 0.7; A.head[2] += note * idle * 0.07 * Math.sin((o.seed || 0) * 3 + 1) + tilt; A.chest[0] += note * busy * 0.05 + bow; A.chest[1] += twist; A.chest[2] += tilt * 0.25
    }
    const clasp = look.alien || dizzy || o.reach || o.stoop ? 0 : o.clasp ?? A.shy
    if (clasp > 0) {   // wringing their hands: one holds the other in front of the chest and they never keep still
      const k = ease(clasp), w = Math.sin(time * 3.1 + (o.seed || 0)), q = Math.sin(time * 41) * 0.004; hold('R', 0.092 + 0.012 * w, 0.785 + 0.018 * w + q, 0.345, null, 2.5); hold('L', -0.088 + 0.012 * w, 0.835 - 0.016 * w + q, 0.350, null, 2.5); firm.R = firm.L = k
    } else if (A.bite > 0 && !look.alien && !dizzy && !o.reach && !o.stoop && !o.dance) {   // biting their nails, fists at the mouth
      const k = ease(A.bite), w = Math.sin(time * 2.3 + (o.seed || 0)), q = Math.sin(time * 38) * 0.006; hold('R', 0.095, 1.035 + 0.012 * w + q, 0.375, null, 2.5); hold('L', -0.095, 1.030 - 0.012 * w - q, 0.375, null, 2.5); firm.R = firm.L = k
    }
    const root = o.dance ? 0 : A.root; if (root > 0.01) { plant('R', 0.136 - A.tuck * 0.5, 0, A.tuck); plant('L', -0.136 + A.tuck * 0.5, 0, A.tuck) }
    if (o.dance) {   // the winner: see dance.js
      const m = o.dance, k = o.sure ?? 1, mix = (a, b) => b.map((v, i) => lerp(a[i], v, k)); hip.lerp(P.set(...m.hip), k); A.hips = mix(A.hips, m.hr); A.chest = mix(A.chest, m.chest); A.head = mix(A.head, m.head); if (!m.arms) { hold('R', ...m.R); hold('L', ...m.L) } firm.R = firm.L = k; // while it fades in or out the feet slide between both stances and never through the floor
      const foot = (t, f, side) => { const r = [side * (0.136 - A.tuck * 0.5), 0, A.tuck]; plant(t, lerp(r[0], f[0], k), lerp(r[1], f[1], k), lerp(r[2], f[2], k), f[3] === undefined ? undefined : f[3] * k) }; foot('R', m.fR, 1); foot('L', m.fL, -1)
    }
    // Both arms go under whoever is being carried.
    if (carry > 0) for (const [t, side] of [['R', 1], ['L', -1]]) hold(t, side * lerp(0.30, 0.17, o.grasp), lerp(0.62, 0.80, o.grasp), lerp(0.10, 0.45, o.grasp))
    // People who tumble spin around their belly; people who lie rest on their back.
    B.compose(P.set(x, y + (lie * 0.19 + mid) * scale, z), Q.setFromEuler(E.set(-lie * 1.52 + tumble * 0.9 + lean, yaw, tumble * 0.5, 'YXZ')), S.set(sx * scale, sy * scale, sx * scale))
    const place = (n) => {
      const up = PARENT[n], a = A[n]; P.copy(gap[n]); if (!up) { P.add(hip); P.y -= mid }
      if (elbow[n]) Q.setFromAxisAngle(elbow[n], -a[0]); else Q.setFromEuler(E.set(a[0], a[1], a[2], 'YXZ'))
      const k = firm[n[n.length - 1]]; if (k > 0 && grip[n]) Q.slerp(grip[n], k); if (step[n]) { if (o.dance) Q.copy(step[n]); else if (root > 0.01) Q.slerp(step[n], root) }
      R.compose(P, Q, ONE); W[n].multiplyMatrices(up ? W[up] : B, R)
    }
    if (o.dance?.arms) { for (const n of names) if (!limb[n]) place(n); embrace(o.dance, look); for (const n of names) if (limb[n]) place(n) } else names.forEach(place)
    if (carry > 0) arms.set(0, 0.90 - joint.chest.y, 0.51).applyMatrix4(W.chest)
    names.forEach((n, i) => { const e = W[n].elements, j = joint[n]; for (let r = 0; r < 3; r++) { const at = (kind.count * width + i * 3 + r) * 4; data[at] = e[r]; data[at + 1] = e[r + 4]; data[at + 2] = e[r + 8]; data[at + 3] = e[r + 12] - e[r] * j.x - e[r + 4] * j.y - e[r + 8] * j.z } })
    if (look.alien) {
      dye(kind, 0, look.skin, yarn('croc')); dye(kind, 1, '#f1efe8', yarn('cotton')); dye(kind, 2, look.suit, yarn('leather')); dye(kind, 3, '#3a3543', yarn('leather')); dye(kind, 4, '#d9b13b', 'horn'); dye(kind, 5, look.suit, yarn('cotton')); kind.count++
      // Each one has something of their own: a tailor's tape, the storm of hair of an old professor, a thimble for a hat.
      if (look.own === 'tape') { put('own_tape', '#e9bf3c', yarn('cotton')); put('own_marks', '#2a2320', 'plain'); put('own_curl', '#6b4a9c', yarn('hair'), 1.25) } else if (look.own === 'tufts') put('own_tufts', '#b3aca0', yarn('hair'), 1.25); else if (look.own === 'thimble') { put('own_thimble', '#d6cfbd', 'sheet', 0.35); put('own_braids', '#2f8a94', yarn('hair'), 1.25) }
      const lid = ease(Math.max(+o.shut || 0, blink(time, 4.7, (o.seed || 0) * 0.29))), shut = lid > 0.97; if (!shut) { put('eyes', '#1b171e', 'horn'); put('eyeThreads', '#b9e88a', 'cotton') } put('mouth', '#10240f', yarn('cotton'), 1.4)
      // Thinking hard: the antennas lean towards the thing, quiver, and light up from the inside.
      const size = o.note === undefined ? 0 : o.book ?? 1, float = (mind.book = size * ease((o.handR?.[3] || 0) * 1.3)), think = Math.max(o.mind || 0, float), bent = 0.06 * Math.sin(time * 2.6 + (o.seed || 0)) * (1 - think) + (o.flick || 0) + think * (0.34 + 0.035 * Math.sin(time * 37) + 0.05 * Math.sin(time * 5.3))
      put('antennas', think > 0.01 ? WARM.copy(tone(look.skin)).lerp(LIT, think * 0.55) : look.skin, yarn('croc'), 1, swing('head', 1.5, 0, bent, 0))
      pocket.multiplyMatrices(W.hips, POCKET); hand.copy(gap.foreR).multiplyScalar(1.28).applyMatrix4(W.foreR); handL.copy(gap.foreL).multiplyScalar(1.28).applyMatrix4(W.foreL); nose.set(0, 1.20 - joint.head.y, 0.34).applyMatrix4(W.head); top.set(0, 1.62 - joint.head.y, 0).applyMatrix4(W.head); tips.forEach((p, i) => p.set(i ? -0.192 : 0.192, 1.5 + 0.245 * Math.cos(bent) - joint.head.y, 0.245 * Math.sin(bent)).applyMatrix4(W.head))
      if (lid > 0.02) put('eyelids', look.skin, yarn('croc'), 1, lidded(1.412, lid, 1.03, 1.22)); if (lid > 0.9) put('seams', '#1d3a1c', yarn('cotton'), 1.6, lidded(1.412, lid, 1.03, 1.22))
      // With both hands busy they hold it up with their mind: it sinks a little when let go, then hangs in the air, never quite still.
      const up = float, drop = up * (1 - up) * 0.30
      MOVE.makeRotationFromEuler(E.set(up * (0.16 + 0.05 * Math.sin(time * 2.3)), up * 0.09 * Math.sin(time * 1.3), up * (0.07 * Math.sin(time * 1.9) + 0.008 * Math.sin(time * 41)))).setPosition(0, up * (0.05 + 0.022 * Math.sin(time * 2.1)) - drop, up * 0.15); book.set(0, 0.86 - joint.chest.y + up * 0.10, 0.36 + up * 0.16).applyMatrix4(W.chest)
      const k = 1 - ease(size), m = ease((k - 0.12) / 0.88), nib = ease(k / 0.24); outward.set(-0.75, 0, 0.66).transformDirection(W.hips)
      leaf.multiplyMatrices(W.chest, MOVE).multiply(PAGE); if (m > 0) between(leaf, leaf, goal.multiplyMatrices(W.hips, SIDE), m, 0.13 * scale, outward)
      goal.multiplyMatrices(leaf, UNPAGE); prop('noteCover', goal, look.suit, 'leather'); prop('notePaper', goal, '#f4f0e4', 'card'); prop('noteInk', goal, '#2a3350', 'plain'); put('note_strap', '#7d4a28', 'leather', 1.4); put('note_stud', '#d9a441', 'horn')
      goal.multiplyMatrices(leaf, CLIP); LOOSE.multiplyMatrices(W.foreL, PEN); if (nib > 0) between(LOOSE, LOOSE, goal, nib); prop('notePen', LOOSE.multiply(UNPEN), '#e0b02a', 'wood'); return
    }
    // Under a skirt the shorts take its colour, and so do the stripes of the shirt.
    dye(kind, 0, look.skin, yarn('skin')); dye(kind, 1, look.shirt, yarn('cotton')); dye(kind, 2, look.wear === 'skirt' ? look.wearColor : look.pants, yarn('denim')); dye(kind, 3, look.feet, yarn('leather')); dye(kind, 4, WHITE, yarn('knit')); dye(kind, 5, '#c79f6b', 'leather'); if (look.wear === 'skirt') { dye(kind, 6, look.wearColor, yarn('knit')); skirt.worn++ } else kind.data[(kind.count * width + colors + 6) * 4 + 3] = -1; kind.count++
    const face = dizzy ? 'faceDizzy' : joy ? 'faceJoy' : o.fear > 0.5 ? 'faceScream' : 'face', c = tone(look.skin), dark = c.r * 0.3 + c.g * 0.59 + c.b * 0.11 < 0.13; put(face, dark ? '#e9dcc0' : DARK, yarn('cotton'), 1.4)
    if (!dizzy) {
      // Two buttons that do not match, sewn straight onto the wool: a big one and a smaller one from another coat. On dark wool they are made of bone, so they still read as eyes from far away.
      const lid = face === 'face' ? ease(blink(time, 3.3, (o.seed || 0) * 0.37)) : 0
      if (lid > 0.02) put('lids', look.skin, yarn('skin'), 1, lidded(1.382, lid, 1.10, 1.35))
      if (lid <= 0.97) { put('button', dark ? '#e9dcc0' : '#2b2327', 'horn'); put('buttonOdd', dark ? '#c9a25c' : '#6b3226', 'horn'); put('thread', dark ? '#8f2f33' : '#f3e9d2', 'cotton'); put('threadOdd', dark ? '#3a2a22' : '#f2bd2c', 'cotton') }
    }
    if (!look.wear || !/pack|cape/.test(look.wear)) { put('tag', '#efe9da', 'card'); put('code', DARK) }
    // Loose things: hats hop when their owner drops, capes stream behind, the propeller spins with the wind.
    const air = o.air || 0, pace = Math.min(1, (o.speed || 0) / 4), hop = clamp(air * -(o.vy || 0) * 0.009, 0, 0.075) + Math.max(0, squash) * 0.12
    const hat = look.hat && look.hat !== 'none' ? look.hat : null, hair = look.hair && look.hair !== 'none' ? look.hair : null
    if (hair) put('hair_' + hair, look.hairColor, yarn('hair'), WOOL ? 1.25 : 1, null, hat === 'crown' ? 2 : hat === 'cone' || hat === 'box' ? 3 : hat && hat !== 'bow' ? 1 : 0)   // everybody keeps their own hair: the hat only flattens what it touches
    if (hat) {
      put('hat_' + hat, hat === 'box' ? '#c79a5e' : look.hatColor, undefined, 1, hat === 'bow' ? MOVE.makeTranslation(...(BOW[hair || 'none'] || [0, 0, 0])) : swing('head', 1.45, 0, -hop * 1.6, 0, hop))
      if (hat === 'beanie') put('hat_cuff', WHITE, undefined, 1, MOVE)
      if (hat === 'beanie') put('hat_pom', WHITE, undefined, 1, swing('head', 1.62, 0, -hop * 3 + pace * 0.10 * Math.sin(2 * (o.stride || 0)), 0, hop))
      if (hat === 'cone') put('hat_stripe', '#f3efe6', 'plain', 1, MOVE)
      if (hat === 'crown') put('hat_gems', '#c9283a', 'plain', 1, MOVE)
      if (hat === 'box') put('hat_tape', look.hatColor, 'plain', 1, MOVE)   // cardboard stays cardboard: its colour goes on the tape
      if (hat === 'spinner') put('hat_blades', '#f0c53a', 'plain', 1, swing('head', 1.7, 0, 0, time * 0.9 + (o.stride || 0) * 0.5, hop))   // slow on purpose: two equal blades that turn fast look as if they stuttered
    }
    if (look.wear && look.wear !== 'none' && look.wear !== 'skirt') put('wear_' + look.wear, look.wearColor, undefined, 1, look.wear === 'cape' ? swing('chest', 1.03, -0.14, pace * 0.75 * (1 - air) + air * 0.9 + 0.05 * Math.sin(time * 9 + (o.seed || 0)) * (0.4 + pace), 0) : look.wear === 'pack' ? swing('chest', 1.0, -0.17, 0.05 * pace * Math.abs(Math.sin(o.stride || 0)) + hop * 1.2) : null)
  }
  /** Something nobody wears: a modelled piece, wherever you want it. */
  const prop = (name, matrix, color, layer, k = 1) => parts[name]?.pool.put(matrix, color, [LAYER[layer], tight(layer) * k, 0, 0])
  /** close: only the menu needs every triangle. */
  const flush = (close = false) => { skirt.mesh.count = people.count; skirt.mesh.visible = skirt.worn > 0; skirt.worn = 0; for (const k of [people, aliens]) { k.mesh.geometry = close ? k.near : k.far; k.mesh.count = k.count; k.mesh.visible = k.count > 0; k.sheet.needsUpdate = true; k.count = 0 } for (const k in parts) { const p = parts[k]; if (p.far) p.pool.mesh.geometry = close ? p.near : p.far; p.pool.flush() } }
  return { draw, prop, flush, arms, pocket, hand, handL, nose, top, book, tips, mind }
}
