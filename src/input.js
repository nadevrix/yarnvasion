// One thumb: drag anywhere to run, tap to jump. A second finger or the button also jumps. Keyboard works too.
export function createInput(area, button) {
  const s = { x: 0, z: 0, jump: false, stick: null }, keys = new Set(), REACH = 52
  let id = null, ox = 0, oy = 0, at = 0, moved = false
  area.addEventListener('pointerdown', (e) => { e.preventDefault(); if (id !== null) { s.jump = true; return } id = e.pointerId; ox = e.clientX; oy = e.clientY; at = performance.now(); moved = false; s.stick = { ox, oy, x: ox, y: oy } })
  addEventListener('pointermove', (e) => {
    if (e.pointerId !== id) return
    let dx = e.clientX - ox, dy = e.clientY - oy, d = Math.hypot(dx, dy)
    if (d > 9) moved = true
    if (d > REACH) { ox += dx * (1 - REACH / d); oy += dy * (1 - REACH / d); dx *= REACH / d; dy *= REACH / d; d = REACH }
    const k = d < 7 ? 0 : Math.min(1, d / 34) / d
    s.x = dx * k; s.z = dy * k; s.stick = { ox, oy, x: ox + dx, y: oy + dy }
  })
  const end = (e) => { if (e.pointerId !== id) return; if (!moved && performance.now() - at < 260) s.jump = true; id = null; s.x = s.z = 0; s.stick = null }
  addEventListener('pointerup', end); addEventListener('pointercancel', end)
  button.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); s.jump = true })
  const MAP = { KeyA: 'l', ArrowLeft: 'l', KeyD: 'r', ArrowRight: 'r', KeyW: 'u', ArrowUp: 'u', KeyS: 'd', ArrowDown: 'd' }
  addEventListener('keydown', (e) => { if (e.target.tagName === 'INPUT') return; if (MAP[e.code]) { keys.add(MAP[e.code]); e.preventDefault() } if (e.code === 'Space' && !e.repeat) { s.jump = true; e.preventDefault() } })
  addEventListener('keyup', (e) => keys.delete(MAP[e.code])); addEventListener('blur', () => { keys.clear(); id = null; s.x = s.z = 0; s.stick = null })
  addEventListener('contextmenu', (e) => e.preventDefault())
  s.read = () => { const kx = (keys.has('r') ? 1 : 0) - (keys.has('l') ? 1 : 0), kz = (keys.has('d') ? 1 : 0) - (keys.has('u') ? 1 : 0), jump = s.jump; s.jump = false; return { x: kx || s.x, z: kz || s.z, jump } }
  return s
}
