// The phone's side of a room: the socket, the shared clock and other people's toys. Without internet this file simply does nothing.
import { TOY } from './config.js'
import { clamp } from './rng.js'
import { keep } from './text.js'
import { anyName, isName } from './names.js'
import { able, links } from './direct.js'

const HOME = import.meta.env.DEV ? `http://${location.hostname}:8790` : import.meta.env.VITE_ROOMS || ''
const LAG = import.meta.env.DEV ? Number(new URLSearchParams(location.search).get('lag')) || 0 : 0   // to feel a bad connection while testing
export const available = !!HOME
const id = (() => { let v = keep.get('id', ''); if (!/^[a-z0-9]{16,40}$/.test(v)) { v = Array.from(crypto.getRandomValues(new Uint8Array(20)), (n) => (n % 36).toString(36)).join(''); keep.set('id', v) } return v })()
export const who = { get name() { let v = keep.get('name', null); if (!isName(v)) keep.set('name', (v = anyName())); return v }, roll() { keep.set('name', anyName()); return this.name } }

async function ask(path, body) {
  const stop = new AbortController(), timer = setTimeout(() => stop.abort(), 7000)
  try { const r = await fetch(HOME + path, { signal: stop.signal, ...(body && { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }) }); if (!r.ok) throw new Error(`rooms ${r.status}`); return await r.json() } finally { clearTimeout(timer) }
}
export const board = () => ask('/board', { id })
export const findRoom = async (code) => (await ask(`/find?code=${encodeURIComponent(code)}`)).ok
export const newRoom = async () => (await ask('/create')).code
export const anyRoom = async () => (await ask('/quick')).code

/** Sit down in a room. on: hi, in, bye, host, count, start, s, o, end and lost, each with the message. */
export function sit(code, look, on) {
  const ws = new WebSocket(`${HOME.replace('http', 'ws')}/room/${code}`), room = { code, n: -1, host: -1, pub: 0, goAt: 0, bots: false, people: new Map(), open: true }
  let skew = 0, best = Infinity, left = false, greeted = false, line = null
  const send = (m) => { const go = () => { if (ws.readyState === 1) ws.send(JSON.stringify(m)) }; LAG ? setTimeout(go, LAG) : go() }
  const ping = () => send({ k: 'ping', c: Math.round(performance.now()) }), beat = setInterval(ping, 2500)
  const lost = (why) => { if (!room.open) return; room.open = false; line?.close(); clearInterval(beat); clearTimeout(slow); if (!left) on.lost?.(why) }
  const slow = setTimeout(() => { if (!greeted) { lost('slow'); ws.close() } }, 9000)
  ws.onopen = () => { ws.send(JSON.stringify({ k: 'hello', id, name: who.name, look })); for (let i = 0; i < 4; i++) setTimeout(ping, i * 250) }
  ws.onclose = (e) => lost(e.reason); ws.onerror = () => lost('error')
  /** Straight from a friend: the same checks the room does. Nobody moves what is not theirs. */
  const straight = (n, text) => {
    let m; try { m = JSON.parse(text) } catch { return }
    if (!room.open || !Number.isFinite(m?.t) || !Array.isArray(m.p)) return
    m.p = m.p.slice(0, 12).filter((s) => Array.isArray(s) && s.length === 11 && s.every((v) => Number.isFinite(v) && Math.abs(v) < 1000) && (s[0] === n || (s[0] >= 100 && n === room.host)))
    if (m.p.length) on.s?.(m)
  }
  const hear = (m) => {
    if (!room.open) return
    if (m.k === 'rtc') { line?.read(m.n, m.d); return }
    if (m.k === 'pong') { const trip = performance.now() - m.c; best += 4; if (trip < best) { best = trip; skew = m.now + trip / 2 - Date.now() } return }   // the quickest answer tells the time best
    if (m.k === 'hi') { greeted = true; clearTimeout(slow); skew = m.now - Date.now(); Object.assign(room, { n: m.n, host: m.host, pub: m.pub, goAt: m.goAt, bots: m.bots }); for (const p of m.people) room.people.set(p.n, p); if (!m.pub && able) { line = links((to, d) => send({ k: 'rtc', to, d }), straight); for (const p of m.people) if (p.n !== m.n) line.call(p.n) } }
    else if (m.k === 'in') room.people.set(m.n, m); else if (m.k === 'bye') { room.people.delete(m.n); line?.drop(m.n) } else if (m.k === 'host') room.host = m.n; else if (m.k === 'count') room.goAt = m.at; else if (m.k === 'bots') room.bots = m.on; else if (m.k === 'start') room.goAt = 0
    on[m.k]?.(m)
  }
  ws.onmessage = (e) => { const m = JSON.parse(e.data); LAG ? setTimeout(hear, LAG, m) : hear(m) }
  const r2 = (v) => Math.round(v * 100) / 100, flags = (o) => (o.ground ? 1 : 0) + (o.falling ? 2 : 0)
  let sent = 0, last = '', told = 0
  return Object.assign(room, {
    now: () => Date.now() + skew, back: () => send({ k: 'back' }), go: () => send({ k: 'go' }), done: () => send({ k: 'done' }), fill: (on) => send({ k: 'bots', on }), fell: (n, t) => send({ k: 'o', n, t: r2(t) }),
    near: () => line?.near || [],
    leave() { left = true; room.open = false; line?.close(); clearInterval(beat); clearTimeout(slow); ws.close() },
    /** Ten times a second, or at once when something sudden happens. Standing still costs almost nothing. */
    share(toys, t, sudden) {
      const now = performance.now(), wait = now - sent; if (wait < (sudden ? 45 : 100)) return
      const p = toys.filter((o) => !o.remote && !o.out).map((o) => [o.id, r2(o.x), r2(o.y), r2(o.z), r2(o.vx), r2(o.vy), r2(o.vz), r2(o.wx), r2(o.wz), flags(o), r2(o.stun)]), key = JSON.stringify(p)
      if (!p.length || (key === last && wait < 900)) return
      sent = now; last = key; const m = { k: 's', t: r2(t), p }, near = line ? line.send(JSON.stringify(m)) : []
      if (!near.length) { send(m); return }
      // Friends already have it. The room carries it to the others, and hears from us once a second so that it knows we are still here.
      const to = [...room.people.keys()].filter((n) => n !== room.n && !near.includes(n)); if (to.length || now - told > 900) { told = now; send({ ...m, to }) }
    },
  })
}

/** News about somebody else's toy, already a little old: work out where they are by now and glide there. */
export function place(toy, [, x, y, z, vx, vy, vz, wx, wz, flag, stun], age) {
  const a = clamp(age, 0, 0.3), ground = !!(flag & 1), at = [x + vx * a, ground ? y : y + vy * a - (TOY.gravity * a * a) / 2, z + vz * a]
  Object.assign(toy, { vx, vz, vy: ground ? 0 : vy - TOY.gravity * a, wx, wz, ground, falling: !!(flag & 2), stun: Math.max(0, stun - a) })
  const fix = [at[0] - toy.x, at[1] - toy.y, at[2] - toy.z], far = Math.hypot(...fix) > 2.6 || !toy.seen; toy.seen = true
  if (far) { [toy.x, toy.y, toy.z] = at; toy.fix = null } else toy.fix = fix
}
