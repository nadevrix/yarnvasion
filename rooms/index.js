// The rooms: a small Cloudflare Worker that introduces players to each other. The game itself never needs it to run alone.
//   GET  /quick        a public room with a free seat, or a new one
//   GET  /create       a new private room
//   GET  /find?code=   does this room exist?
//   POST /board {id}   the online table, and where you are in it
//   WS   /room/CODE    sit down in that room
import { DurableObject } from 'cloudflare:workers'
import { Table } from './table.js'

const LETTERS = 'BCDFGHJKLMNPQRSTVWXZ', FRESH = 45_000
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Content-Type', 'Cache-Control': 'no-store' }
const say = (body, status = 200) => Response.json(body, { status, headers: CORS })
export const isId = (v) => typeof v === 'string' && /^[a-z0-9]{16,40}$/.test(v)

export default {
  async fetch(request, env) {
    if (request.method === 'OPTIONS') return new Response(null, { headers: CORS })
    const url = new URL(request.url), hub = env.HUB.get(env.HUB.idFromName('hub')), [, what, code] = url.pathname.split('/')
    try {
      if (what === 'quick') return say({ code: await hub.quick() })
      if (what === 'create') return say({ code: await hub.create(false) })
      if (what === 'find') return say({ ok: (await hub.find(String(url.searchParams.get('code')).toUpperCase())) !== null })
      if (what === 'board' && request.method === 'POST') { const { id } = await request.json(); return say(await hub.board(isId(id) ? id : '')) }
      if (what === 'room' && request.headers.get('Upgrade') === 'websocket') {
        const pub = await hub.find(code); if (pub === null) return say({ error: 'no room' }, 404)
        return env.ROOM.get(env.ROOM.idFromName(code)).fetch(new Request(`https://room/${code}?pub=${pub}`, request))
      }
    } catch (error) { console.error(what, error); return say({ error: 'try again' }, 500) }
    return say({ error: 'not found' }, 404)
  },
}

/** One for the whole game: which rooms are open and who has won the most. */
export class Hub extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env); this.sql = ctx.storage.sql
    this.sql.exec('CREATE TABLE IF NOT EXISTS rooms (code TEXT PRIMARY KEY, pub INTEGER, n INTEGER, open INTEGER, at INTEGER)')
    this.sql.exec('CREATE TABLE IF NOT EXISTS players (id TEXT PRIMARY KEY, a INTEGER, b INTEGER, shirt TEXT, wins INTEGER, games INTEGER, best REAL, at INTEGER)')
    this.sql.exec('CREATE INDEX IF NOT EXISTS top ON players (wins DESC, best DESC)')
  }
  quick() {
    const [room] = this.sql.exec('SELECT code FROM rooms WHERE pub = 1 AND open = 1 AND n < 12 AND at > ? ORDER BY n DESC, at DESC LIMIT 1', Date.now() - FRESH).toArray()
    return room ? room.code : this.create(true)
  }
  create(pub) {
    this.sql.exec('DELETE FROM rooms WHERE at < ?', Date.now() - 600_000)
    for (;;) {
      const code = Array.from(crypto.getRandomValues(new Uint8Array(4)), (v) => LETTERS[v % LETTERS.length]).join('')
      if (this.sql.exec('SELECT 1 FROM rooms WHERE code = ?', code).toArray().length) continue
      this.sql.exec('INSERT INTO rooms VALUES (?, ?, 0, 1, ?)', code, pub ? 1 : 0, Date.now()); return code
    }
  }
  find(code) { const [room] = this.sql.exec('SELECT pub FROM rooms WHERE code = ? AND at > ?', code, Date.now() - FRESH).toArray(); return room ? room.pub : null }
  note(code, pub, n, open) { this.sql.exec('INSERT INTO rooms VALUES (?, ?, ?, ?, ?) ON CONFLICT (code) DO UPDATE SET n = excluded.n, open = excluded.open, at = excluded.at', code, pub, n, open ? 1 : 0, Date.now()) }
  gone(code) { this.sql.exec('DELETE FROM rooms WHERE code = ?', code) }
  result(list) { for (const p of list) this.sql.exec('INSERT INTO players VALUES (?, ?, ?, ?, ?, 1, ?, ?) ON CONFLICT (id) DO UPDATE SET a = excluded.a, b = excluded.b, shirt = excluded.shirt, wins = wins + excluded.wins, games = games + 1, best = MAX(best, excluded.best), at = excluded.at', p.id, p.name[0], p.name[1], p.shirt, p.win ? 1 : 0, p.time, Date.now()) }
  /** Other people's ids never leave this object: whoever knows an id can play as that person. */
  board(id) {
    const row = (p, rank) => ({ rank, name: [p.a, p.b], shirt: p.shirt, wins: p.wins, best: p.best, me: p.id === id })
    const top = this.sql.exec('SELECT * FROM players ORDER BY wins DESC, best DESC LIMIT 10').toArray().map((p, i) => row(p, i + 1)), [mine] = this.sql.exec('SELECT * FROM players WHERE id = ?', id).toArray()
    if (mine && !top.some((p) => p.me)) top.push(row(mine, 1 + this.sql.exec('SELECT COUNT(*) AS n FROM players WHERE wins > ? OR (wins = ? AND best > ?)', mine.wins, mine.wins, mine.best).one().n))
    return { top }
  }
}

/** One per room. The rules of a room are in table.js; this only plugs them to real sockets, a clock and the hub. */
export class Room extends DurableObject {
  async fetch(request) {
    const url = new URL(request.url), code = url.pathname.slice(1), [mine, theirs] = Object.values(new WebSocketPair()), hub = this.env.HUB.get(this.env.HUB.idFromName('hub'))
    const quietly = (job) => this.ctx.waitUntil(job.catch((error) => console.error('hub', error)))
    this.table ??= new Table({ code, pub: Number(url.searchParams.get('pub')), note: (...a) => quietly(hub.note(code, ...a)), gone: () => { clearInterval(this.beat); this.beat = null; this.table = null; quietly(hub.gone(code)) }, result: (list) => quietly(hub.result(list)) })
    this.beat ??= setInterval(() => this.table?.tick(), 250)
    theirs.accept()
    const seat = this.table.sit({ send: (text) => { try { theirs.send(text) } catch { /* already gone */ } }, close: (why) => { try { theirs.close(4000, why) } catch { /* already gone */ } } })
    theirs.addEventListener('message', (e) => seat.hear(e.data)); theirs.addEventListener('close', () => seat.leave()); theirs.addEventListener('error', () => seat.leave())
    return new Response(null, { status: 101, webSocket: mine })
  }
}
