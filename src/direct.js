// In a private room friends send their moves straight from phone to phone. The room introduces them, keeps the score, and carries the moves of any pair that cannot reach each other.
const ICE = [{ urls: 'stun:stun.cloudflare.com:3478' }], SILENT = 3500, HERE = '.', DEAF = '!'
export const able = typeof RTCPeerConnection !== 'undefined'

/** signal(n, note): hands a note to person n through the room. hear(n, text): what n said directly. */
export function links(signal, hear) {
  const all = new Map(), now = () => performance.now()
  const hears = (l) => now() - l.heard < SILENT, good = (l) => l.ch.readyState === 'open' && l.pc.connectionState === 'connected' && hears(l) && !l.deaf
  const say = (l, text) => { try { if (l.ch.readyState === 'open' && l.ch.bufferedAmount < 20_000) l.ch.send(text) } catch { /* it has just closed */ } }
  const drop = (n) => { const l = all.get(n); all.delete(n); l?.pc.close() }
  const make = (n) => {
    drop(n)
    const pc = new RTCPeerConnection({ iceServers: ICE }), ch = pc.createDataChannel('moves', { negotiated: true, id: 0, ordered: false, maxRetransmits: 0 }), l = { pc, ch, heard: 0, deaf: false }
    ch.onopen = () => { l.heard = now() }
    ch.onmessage = ({ data }) => { l.heard = now(); if (data === HERE || data === DEAF) l.deaf = data === DEAF; else hear(n, data) }
    all.set(n, l); return l
  }
  /** One note carries everything, ways in included, so meeting somebody costs two messages and not twenty. */
  const note = async (n, l) => {
    await l.pc.setLocalDescription()
    if (l.pc.iceGatheringState !== 'complete') await new Promise((done) => { setTimeout(done, 1500); l.pc.addEventListener('icegatheringstatechange', () => { if (l.pc.iceGatheringState === 'complete') done() }) })
    const { type, sdp } = l.pc.localDescription; if (all.get(n) === l && sdp.length < 6000) signal(n, { type, sdp })
  }
  const safely = (n, job) => job.catch((error) => { console.warn('direct', error.message); drop(n) })
  const beat = setInterval(() => { for (const l of all.values()) say(l, hears(l) ? HERE : DEAF) }, 1000)
  return {
    /** Whoever has just arrived calls the others. */
    call: (n) => safely(n, note(n, make(n))),
    read: (n, { type, sdp }) => safely(n, (async () => {
      if (type === 'offer') { const l = make(n); await l.pc.setRemoteDescription({ type, sdp }); await note(n, l) } else if (type === 'answer') await all.get(n)?.pc.setRemoteDescription({ type, sdp })
    })()),
    drop,
    /** Says it to everybody within reach and tells who they were. */
    send(text) { const reached = []; for (const [n, l] of all) if (good(l)) { say(l, text); reached.push(n) } return reached },
    get near() { return [...all].filter(([, l]) => good(l)).map(([n]) => n) },
    close() { clearInterval(beat); for (const n of [...all.keys()]) drop(n) },
  }
}
