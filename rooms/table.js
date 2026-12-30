// The rules of one room. No sockets and no Cloudflare in here, so it also runs in plain tests.
// Every phone moves its own toy and says when it fell; the host's phone also moves the bots. The room passes the word, keeps the clock and decides who won.
import { COLORS, SHOES, SKINS, HAIRS, HAIR_COLORS, HATS, WEARS, RIVALS } from '../src/config.js'
import { isName } from '../src/names.js'

export const SEATS = 12, BOT = 100, IDLE = 15 * 60_000   // people are 0..11, bots are 100..110
const has = (list) => (v) => list.includes(v), LOOK = { skin: has(SKINS), shirt: has(COLORS), pants: has(COLORS), feet: has(SHOES), hair: has(HAIRS), hairColor: has(HAIR_COLORS), hat: has(HATS), hatColor: has(COLORS), wear: has(WEARS), wearColor: has(COLORS) }
const dressed = (look) => { const out = {}; for (const k in LOOK) { if (!LOOK[k](look?.[k])) return null; out[k] = look[k] } return out }

export class Table {
  constructor({ code, pub, note, gone, result, now = Date.now, dice = Math.random }) { Object.assign(this, { code, pub, note, gone, result, now, dice, people: new Map(), phase: 'wait', host: null, goAt: 0, startAt: 0, seed: 0, cast: [], bots: [], outs: new Map(), noted: 0, calm: now(), crowded: true }) }
  tell(message, except) { const text = JSON.stringify(message); for (const p of this.people.values()) if (p !== except) p.wire.send(text) }
  get clock() { return Math.max(0, (this.now() - this.startAt) / 1000) }
  get waiting() { return [...this.people.values()].filter((p) => p.ready) }
  /** Somebody alone in a public room plays against bots only to pass the time: real people can walk in and stop it. */
  get warmup() { return this.phase === 'play' && this.pub === 1 && this.cast.length === 1 }
  register() { this.noted = this.now(); this.note(this.pub, this.people.size, (this.phase === 'wait' || this.warmup) && this.people.size < SEATS) }

  sit(wire) {
    let me = null, budget = 60, filled = this.now(), closed = false
    const leave = () => { closed = true; if (me) { const p = me; me = null; this.drop(p) } }, stop = (why) => { wire.close(why); leave() }
    const late = setTimeout(() => { if (!me) stop('hello?') }, 8000)
    const hear = (text) => {
      if (closed) return
      const now = this.now(); budget = Math.min(60, budget + (now - filled) * 0.04); filled = now
      if (--budget < 0) return
      if (typeof text !== 'string' || text.length > 8000) return stop('too long')
      let m; try { m = JSON.parse(text) } catch { return stop('what?') }
      if (!m || typeof m !== 'object') return stop('what?')
      if (!me) {
        clearTimeout(late); const look = dressed(m?.look)
        if (m?.k !== 'hello' || !look || !isName(m.name) || typeof m.id !== 'string' || !/^[a-z0-9]{16,40}$/.test(m.id)) return stop('what?')
        for (const p of this.people.values()) if (p.id === m.id) { p.wire.close('again'); this.drop(p) }   // the same phone, back from a reload
        if (this.people.size >= SEATS) return stop('full')
        const taken = (n) => this.people.has(n), acting = new Set(this.cast.map((c) => c.n)); let n = 0; while (taken(n) || (this.phase === 'play' && acting.has(n) && n < SEATS - 1)) n++
        if (taken(n)) { n = 0; while (taken(n)) n++ }
        me = { n, id: m.id, name: m.name, look, wire, heard: now, moved: 0, tried: 0, ready: true, playing: false }; this.people.set(n, me)
        if (this.host === null) this.host = n
        this.calm = now; wire.send(JSON.stringify({ k: 'hi', n, code: this.code, pub: this.pub, host: this.host, now, goAt: this.goAt, bots: this.crowded, people: [...this.people.values()].map(({ n, name, look }) => ({ n, name, look })), play: this.phase === 'play' && !this.warmup ? this.scene() : null }))
        this.tell({ k: 'in', n, name: me.name, look }, me); if (this.warmup && !this.goAt) this.count(5000); this.register(); return
      }
      me.heard = now
      if (m.k === 'ping') wire.send(JSON.stringify({ k: 'pong', c: Number(m.c) || 0, now }))
      else if (m.k === 's') this.move(me, m, now)
      else if (m.k === 'o') { if (this.phase === 'play' && this.owns(me, m.n)) this.fall(m.n, Math.min(Math.max(Number(m.t) || 0, this.clock - 3), this.clock + 0.3)) }
      else if (m.k === 'rtc') { const to = this.people.get(m.to), d = m.d; if (!this.pub && to && to !== me && (d?.type === 'offer' || d?.type === 'answer') && typeof d.sdp === 'string') to.wire.send(JSON.stringify({ k: 'rtc', n: me.n, d: { type: d.type, sdp: d.sdp } })) }   // friends getting to know each other
      else if (m.k === 'go') { if (me.n === this.host && this.phase === 'wait' && !this.goAt) this.count(3000) }
      else if (m.k === 'bots') { if (me.n === this.host && !this.pub) { this.crowded = !!m.on; this.tell({ k: 'bots', on: this.crowded }) } }
      else if (m.k === 'done') { if (me.playing && this.outs.has(me.n)) { me.done = true; if (!(this.warmup && this.goAt)) this.settle() } }
      else if (m.k === 'back') { me.ready = true; if (this.warmup && !me.playing && !this.goAt) this.count(5000); if (this.phase === 'wait' && !this.people.get(this.host)?.ready) this.appoint(me) }
    }
    return { hear, leave }
  }

  owns(p, n) { return this.phase !== 'play' ? n === p.n : (p.playing && n === p.n) || (n >= BOT && p.n === this.host && this.bots.includes(n)) }
  /** Positions go straight on to everybody else, or only to those the sender cannot reach directly (to), as long as they are numbers and belong to whoever sends them. */
  move(p, m, now) {
    if (!Array.isArray(m.p) || m.p.length > SEATS || typeof m.t !== 'number') return
    const list = m.p.filter((s) => Array.isArray(s) && s.length === 11 && s.every((v) => Number.isFinite(v) && Math.abs(v) < 1000) && this.owns(p, s[0]) && !this.outs.has(s[0]))
    p.moved = now; if (!list.length) return
    if (!Array.isArray(m.to)) return this.tell({ k: 's', t: m.t, p: list }, p)
    const text = JSON.stringify({ k: 's', t: m.t, p: list }); for (const n of new Set(m.to.slice(0, SEATS))) { const other = this.people.get(n); if (other && other !== p) other.wire.send(text) }
  }

  drop(p) {
    if (this.people.get(p.n) !== p) return
    this.people.delete(p.n); this.tell({ k: 'bye', n: p.n })
    if (!this.people.size) { this.gone(); return }
    if (p.n === this.host) this.appoint()
    if (this.phase === 'play' && p.playing) { this.fall(p.n, this.clock); if (this.phase === 'play' && !(this.warmup && this.goAt)) this.settle() }
    if (this.warmup && this.waiting.length < 2 && this.goAt) this.count(0)
    this.register()
  }
  /** Somebody has to press start and move the bots. If a phone goes silent, the next one takes over. */
  appoint(who) {
    const now = this.now(), all = [...this.people.values()], able = this.phase === 'play' ? all.filter((p) => p.playing && now - p.heard < 5000) : all.filter((p) => p.ready)
    const next = who || (able.length ? able : all).sort((a, b) => a.tried - b.tried || a.n - b.n)[0]; if (!next) return
    next.tried = next.moved = now; if (this.host !== next.n) { this.host = next.n; this.tell({ k: 'host', n: next.n }) }
  }

  count(ms) { this.goAt = ms ? this.now() + ms : 0; this.tell({ k: 'count', at: this.goAt }) }
  tick() {
    const now = this.now()
    for (const p of [...this.people.values()]) if (now - p.heard > 25_000) { p.wire.close('quiet'); this.drop(p) }
    if (this.phase === 'wait' && now - this.calm > IDLE) for (const p of [...this.people.values()]) { p.wire.close('quiet'); this.drop(p) }   // a tab somebody forgot
    if (!this.people.size) return
    if (this.phase === 'play') {
      const since = (p) => now - Math.max(p.moved, this.startAt), boss = this.people.get(this.host)
      if (this.bots.some((n) => !this.outs.has(n)) && (!boss || since(boss) > 1500)) this.appoint()
      if (this.goAt && now >= this.goAt && this.warmup) { this.start(); return }
      if (this.lastAt && !(this.warmup && this.goAt)) { if (now > this.lastAt) this.finish(); else this.settle(); if (this.phase !== 'play') return }
      for (const p of [...this.people.values()]) if (this.phase === 'play' && p.playing && !this.outs.has(p.n) && since(p) > 5000) this.fall(p.n, this.clock)
    } else {
      const n = this.waiting.length
      if (!n) { if (this.goAt) this.count(0) }
      else if (this.pub) { if (!this.goAt) this.count(n > 1 ? 10_000 : this.people.size > 1 ? 15_000 : 3000); else if (n > 1 && this.goAt - now > 10_000) this.count(10_000); else if (n === SEATS && this.goAt - now > 3000) this.count(3000) }
      if (this.goAt && now >= this.goAt) this.start()
    }
    if (now - this.noted > 20_000) this.register()
  }

  scene() { return { seed: this.seed, at: this.startAt, cast: this.cast, bots: this.bots, outs: [...this.outs] } }
  start() {
    const crew = this.waiting; this.goAt = 0; this.phase = 'play'; this.lastAt = 0; this.seed = Math.floor(this.dice() * 1e9); this.startAt = this.now() + 1200; this.outs = new Map()
    for (const p of this.people.values()) { p.playing = p.ready; p.done = false }
    this.cast = crew.map(({ n, name, look }) => ({ n, name, look }))
    // Quick match: real people first, and bots, from hopeless to nearly perfect, in whatever seats are left. A private room works the same but nobody else can find it, and its host can send the bots away.
    const free = crew.length > 1 && !this.crowded && !this.pub ? 0 : Math.min(RIVALS.length, SEATS - crew.length); this.bots = Array.from({ length: free }, (_, i) => BOT + (free === 1 ? RIVALS.length - 1 : Math.round((i * (RIVALS.length - 1)) / (free - 1))))
    if (!this.people.get(this.host)?.playing) this.appoint(crew[0])
    this.tell({ k: 'start', ...this.scene() }); this.register()
  }
  fall(n, t) {
    if (this.phase !== 'play' || this.outs.has(n)) return
    this.outs.set(n, t); this.tell({ k: 'o', n, t })
    if (this.warmup && this.goAt) return   // the real match is seconds away, and they are in it
    const people = this.cast.filter((c) => !this.outs.has(c.n)).length, bots = this.bots.filter((b) => !this.outs.has(b)).length
    if (people + bots <= 1) return this.finish()
    if (people === 0 && !this.lastAt) this.lastAt = this.now() + 90_000   // whoever fell keeps watching until one is left, or until all of them want the results
    this.settle()
  }
  /** Nobody is playing any more and everybody who is still here has asked for the results. */
  settle() { if (this.phase === 'play' && this.cast.every((c) => this.outs.has(c.n)) && ![...this.people.values()].some((p) => p.playing && !p.done && this.now() - p.heard < 6000)) this.finish() }
  /** Whoever lasted longest first. Winning counts for the table only when there was another person to beat. */
  finish() {
    const all = [...this.cast.map((c) => c.n), ...this.bots], up = all.filter((n) => !this.outs.has(n)), down = [...this.outs].reverse().sort((a, b) => b[1] - a[1])
    // When nobody is watching the last bots, the room plays them out: the better ones tend to last longer, and there is always one winner.
    let time = this.clock; if (up.length > 1) { const luck = new Map(up.map((n) => [n, (RIVALS[n - BOT]?.[1] ?? 1) + this.dice() * 0.4])); up.sort((a, b) => luck.get(a) - luck.get(b)) }
    const last = up.map((n) => [n, up.length > 1 ? (time += 1.5 + this.dice() * 6) : time]).reverse(), rank = [...last, ...down], real = this.cast.length > 1
    this.phase = 'wait'; this.calm = this.now(); this.tell({ k: 'end', rank })
    this.result(this.cast.flatMap((c) => { const p = this.people.get(c.n), at = rank.findIndex(([n]) => n === c.n); return p?.playing ? [{ id: p.id, name: p.name, shirt: p.look.shirt, time: rank[at][1], win: real && at === 0 }] : [] }))
    for (const p of this.people.values()) { if (p.playing) p.ready = false; p.playing = false }
    if (!this.people.get(this.host)?.ready) this.appoint()
    this.register()
  }
}
