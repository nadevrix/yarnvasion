// Screens.
import jump from './pieces/jump.webp'
import hoop from './pieces/hoop.webp'
import { COLORS, SKINS, HAIRS, HAIR_COLORS, HATS, WEARS, SHOES } from './config.js'
import { t, language, setLanguage, keep } from './text.js'
import { sfx, mute, heart } from './audio.js'
import { available, who } from './online.js'
import { nickname } from './names.js'
import logo from './pieces/logo.webp'
import stamp from './pieces/stamp.webp'

const LINES = 6   // names on each page of the results

const $ = (s, r = document) => r.querySelector(s)
// The two round controls only show up once the match starts; asking for them now means they are never missing.
for (const src of [jump, hoop]) new Image().src = src

export function createUi(root, on) {
  let quiet = keep.get('mute', false); mute(quiet)
  root.innerHTML = `
    <div id="load"></div>
    <section id="hud"><div class="chip" id="alive"></div><div class="chip" id="round"></div></section>
    <div id="card"><b></b><span></span></div>
    <div id="stick"><i></i></div><button id="jump"></button>
    <section id="menu"></section><section id="online"></section><section id="lobby"></section><section id="end"></section><div id="tags"></div>
    <button id="sound" aria-label="Sound"></button>`
  const el = { load: $('#load'), hud: $('#hud'), alive: $('#alive'), round: $('#round'), card: $('#card'), stick: $('#stick'), jump: $('#jump'), menu: $('#menu'), end: $('#end'), sound: $('#sound'), online: $('#online'), lobby: $('#lobby'), tags: $('#tags') }
  const sound = () => { el.sound.classList.toggle('off', quiet); el.sound.innerHTML = '<svg viewBox="0 0 24 24"><path d="M3 9v6h4l6 5V4L7 9z"/><path class="w" d="M16 8c2 2 2 6 0 8M18.500 5.500c3.500 3.500 3.500 9.500 0 13"/><path class="x" d="M16 9l6 6M22 9l-6 6"/></svg>' }
  el.sound.onclick = () => { quiet = !quiet; mute(quiet); keep.set('mute', quiet); sound() }; sound()
  const show = (name) => { root.dataset.screen = name }

  function menu(look, best) {
    // One rule for everything: arrows change the shape, the ball of yarn changes the colour. What has no shapes to choose from only has a ball.
    const shapes = { hair: HAIRS, hat: HATS, wear: WEARS }, paint = (key) => (shapes[key] ? key + 'Color' : key), ball = (key) => `<button class="tint" style="--c:${look[paint(key)]}" aria-label="${t(key)}: ${t('color')}"></button>`
    const pick = (key) => `<div class="pick" data-key="${key}"><em>${t(key)}</em>${shapes[key] ? `<button data-d="-1" aria-label="${t(key)} -">‹</button>${ball(key)}<button data-d="1" aria-label="${t(key)} +">›</button>` : ball(key)}</div>`
    el.menu.innerHTML = `<header><h1><img src="${logo}" alt="Yarnvasion" width="1128" height="322"></h1><p>${t('tag')}</p></header>
      <button id="lang">${language() === 'en' ? 'ES' : 'EN'}</button>
      <div class="wardrobe"><div class="picks types">${['hair', 'hat', 'wear'].map(pick).join('')}</div><div class="picks">${['skin', 'shirt', 'pants', 'feet'].map(pick).join('')}</div></div>
      <div class="go"><button class="big a" data-mode="rivals"><b>${t('rivals')}</b><span>${t('rivalsSub')}</span></button><button class="big b" data-mode="endless"><b>${t('endless')}</b><span>${best ? `${t('best')} ${best.toFixed(1)} s` : t('endlessSub')}</span></button>${available ? `<button class="big c" id="net"><b>${t('online')}</b><span>${t('onlineSub')}</span></button>` : ''}</div>
      <p class="how">${t('how')}</p>`
    el.jump.textContent = t('jump')
    $('#lang', el.menu).onclick = () => { setLanguage(language() === 'en' ? 'es' : 'en'); sfx.click(); menu(look, best) }
    if (available) $('#net', el.menu).onclick = on.online
    el.menu.querySelectorAll('[data-mode]').forEach((b) => { b.onclick = () => on.start(b.dataset.mode) })
    el.menu.querySelectorAll('.pick').forEach((p) => {
      const key = p.dataset.key, list = shapes[key], inks = { hair: HAIR_COLORS, skin: SKINS, feet: SHOES }[key] || COLORS, tint = $('.tint', p), ink = paint(key)
      const turn = (from, now, by) => from[(from.indexOf(now) + by + from.length) % from.length], show = () => { tint.style.setProperty('--c', look[ink]); on.look(look) }
      p.querySelectorAll('[data-d]').forEach((b) => { b.onclick = () => { look[key] = turn(list, look[key], Number(b.dataset.d)); show() } })
      // Nothing on yet? The first tap on the yarn puts something on, so there is always something to see.
      tint.onclick = () => {
        if (list && look[key] === 'none') look[key] = list.find((v) => v !== 'none'); else look[ink] = turn(inks, look[ink], 1)
        if (key === 'feet') look.shoes = 'mine'; show(); tint.animate?.([{ transform: 'rotate(-75deg) scale(.86)' }, { transform: 'none' }], { duration: 280, easing: 'cubic-bezier(.2,1.5,.4,1)', pseudoElement: '::before' })
      }
    })
    show('menu')
  }

  let last = {}
  function hud(m, solo) {
    const left = Math.max(1, Math.ceil(10 - m.t)), alive = m.alive.length
    if (left !== last.left) { if (left < 10) sfx.tick(left); if (left <= 3) heart() }   // the clock itself hangs in the lab, see world.js
    if (alive !== last.alive || solo !== last.solo) { el.alive.innerHTML = solo ? '' : `<b>${alive}</b> ${t('left')}`; el.alive.style.visibility = solo ? 'hidden' : '' }
    if (m.round !== last.round) el.round.innerHTML = `${t('test')} <b>${m.round + 1}</b>`
    last = { left, alive, solo, round: m.round }
  }
  function card(id) { const [a, b] = t(id); $('b', el.card).textContent = a; $('span', el.card).textContent = b; el.card.classList.remove('go'); void el.card.offsetWidth; el.card.classList.add('go') }
  function stick(s) { el.stick.style.display = s ? 'block' : 'none'; if (!s) return; const r = root.getBoundingClientRect(); el.stick.style.transform = `translate(${s.ox - r.left}px,${s.oy - r.top}px)`; el.stick.firstChild.style.transform = `translate(${s.x - s.ox}px,${s.y - s.oy}px)` }
  /** The online page of the notebook: your nickname, three ways into a room and the table of winners. */
  function online(note = '') {
    const words = () => nickname(who.name)
    el.online.innerHTML = `<div class="sheet"><img class="stamp" src="${stamp}" alt=""><small>XENOYARN LABS</small><h2>${t('online')}</h2>
      <div class="name"><em>${t('name')}</em><b></b><button id="roll" aria-label="${t('roll')}"><svg viewBox="0 0 24 24"><rect x="3" y="3" width="18" height="18" rx="4"/><circle cx="8" cy="8" r="1.900"/><circle cx="16" cy="8" r="1.900"/><circle cx="12" cy="12" r="1.900"/><circle cx="8" cy="16" r="1.900"/><circle cx="16" cy="16" r="1.900"/></svg></button></div>
      <button class="big a wide" id="quick"><b>${t('quick')}</b><span>${t('quickSub')}</span></button>
      <div class="go"><button class="big b" id="create"><b>${t('create')}</b><span>${t('createSub')}</span></button><form class="code"><input maxlength="4" autocapitalize="characters" autocomplete="off" spellcheck="false" aria-label="${t('code')}" placeholder="${t('code')}"><button class="big c"><b>${t('join')}</b></button></form></div>
      <p class="note" role="status"></p><h3>${t('wins')}</h3><ol></ol><button class="plain" id="out">${t('back')}</button></div>`
    const b = $('.name b', el.online), box = $('input', el.online); b.textContent = words(); notice(note)
    $('#roll', el.online).onclick = () => { who.roll(); b.textContent = words(); sfx.click() }
    $('#quick', el.online).onclick = on.quick; $('#create', el.online).onclick = on.create; $('#out', el.online).onclick = on.home
    box.oninput = () => { box.value = box.value.toUpperCase().replace(/[^A-Z]/g, '') }
    $('form', el.online).onsubmit = (e) => { e.preventDefault(); box.blur(); if (box.value.length === 4) on.join(box.value); else box.focus() }
    show('online')
  }
  function notice(text, busy = false) { const p = $('.note', el.online); if (!p) return; p.textContent = text; el.online.classList.toggle('busy', busy) }
  function winners(list) {
    const ol = $('ol', el.online); if (!ol) return; ol.replaceChildren()
    if (!list.length) { const li = document.createElement('li'); li.className = 'none'; li.textContent = t('first'); ol.append(li) }
    for (const r of list) ol.append(line(r.rank, r.shirt, nickname(r.name), `${t('win1', r.wins)} · ${r.best.toFixed(1)} s`, r.me))
  }
  function line(rank, color, name, value, me) { const li = document.createElement('li'), n = document.createElement('i'), d = document.createElement('u'), b = document.createElement('b'), s = document.createElement('span'); li.className = me ? 'me' : ''; n.textContent = rank; d.style.setProperty('--c', color); b.textContent = name; s.textContent = value; li.append(n, d, b, s); return li }

  /** Waiting room: the code, how many are in, and what everybody is waiting for. */
  function lobby(room) {
    el.lobby.innerHTML = `<div class="top"><div class="chip code"><span>${t('room')}</span> <b></b></div><div class="chip"><b></b> ${t('people')}</div></div><p class="how"></p><div class="acts"><button class="big a" id="begin"><b>${t('begin')}</b></button><button class="plain" id="bots"></button><button class="plain" id="quit">${t('leave')}</button></div>`
    $('#bots', el.lobby).onclick = () => { sfx.click(); room.fill(!room.bots) }; $('.code b', el.lobby).textContent = room.code; $('#begin', el.lobby).onclick = () => { sfx.click(); room.go() }; $('#quit', el.lobby).onclick = on.home; waiting.last = ''; show('lobby')
  }
  function waiting(room) {
    const left = room.goAt ? Math.max(0, Math.ceil((room.goAt - room.now()) / 1000)) : -1, boss = room.host === room.n && !room.pub && left < 0, many = room.people.size > 1, key = [left, boss, room.people.size, room.bots].join(); if (key === waiting.last) return
    if (left >= 0 && left <= 3 && !(waiting.last || '').startsWith(left + ',')) sfx.tick(left)
    waiting.last = key; $('.top .chip:last-child b', el.lobby).textContent = `${room.people.size}/12`; $('.how', el.lobby).textContent = left >= 0 ? `${t('soon', left)}. ${t(!many ? 'fill' : room.bots || room.pub ? 'mixed' : 'real')}` : boss ? t('friends') : room.pub ? t('wait') : t('host'); $('#begin', el.lobby).style.display = boss ? '' : 'none'; $('#bots', el.lobby).style.display = boss && many ? '' : 'none'; $('#bots', el.lobby).textContent = t('bots', room.bots)
  }
  /** While the others go on without you. results: there is nobody left to wait for, so whoever is watching can skip to the end. */
  function watch(text, results = false) { el.lobby.innerHTML = `<p class="how"></p><div class="go${results ? '' : ' one'}">${results ? `<button class="big a" id="skip"><b>${t('results')}</b></button>` : ''}<button class="big b" id="quit"><b>${t('leave')}</b></button></div>`; $('.how', el.lobby).textContent = text; $('#quit', el.lobby).onclick = on.home; if (results) $('#skip', el.lobby).onclick = (e) => { e.currentTarget.disabled = true; on.results() }; show('watch') }
  /** Names over other people's heads, in fractions of the screen. */
  const signs = new Map()
  function tags(list) {
    for (const [id, d] of signs) if (!list.some((v) => v.id === id)) { d.remove(); signs.delete(id) }
    if (!list.length) return
    // Whoever is in front keeps the name right over the head; the ones behind move theirs up until nothing overlaps.
    const w = el.tags.clientWidth, h = el.tags.clientHeight, put = []
    for (const v of [...list].sort((a, b) => b.y - a.y)) {
      let d = signs.get(v.id); if (!d) { d = document.createElement('span'); d.textContent = v.name; el.tags.append(d); signs.set(v.id, d); d.half = d.offsetWidth / 2 + 4; d.high = d.offsetHeight + 4; d.up = 0 }
      const x = Math.min(w - d.half, Math.max(d.half, v.x * w)), y = v.y * h; let top = y, k = 0
      for (; k < 4; k++) { const o = put.find((p) => Math.abs(p.x - x) < p.half + d.half && Math.abs(p.y - top) < d.high); if (!o) break; top = o.y - d.high }
      d.classList.toggle('lost', k > 3); if (k > 3) top = y; else put.push({ x, y: top, half: d.half })   // a pile of people: better no name than a tower of them
      d.up += (y - top - d.up) * 0.22; d.style.transform = `translate(${x.toFixed(1)}px,${(y - d.up).toFixed(1)}px) translate(-50%,-100%)`
    }
  }
  let guest = ''
  /** Somebody walked into the room while the results are still up. */
  function company(name) { guest = name; const b = $('#again', el.end); if (b && root.dataset.screen === 'end') b.innerHTML = `<b>${t('toRoom')}</b><span></span>`, (b.lastChild.textContent = t('here', name)), b.classList.add('call') }
  function end({ title, sub, rows, head, record, again }) {
    el.end.innerHTML = `<div class="sheet"><img class="stamp" src="${stamp}" alt=""><small>XENOYARN LABS</small><h2>${title}</h2><p>${sub}${record ? ` <mark>${t('record')}</mark>` : ''}</p><h3>${head}</h3><ol></ol>${rows.length > LINES ? `<button class="turn" aria-label="${t('turn')}"></button>` : ''}<div class="go"><button class="big a" id="again"><b>${again || t('again')}</b></button><button class="big b" id="home"><b>${t('menu')}</b></button></div></div>`
    const sheet = $('.sheet', el.end), pages = Math.ceil(rows.length / LINES); let page = Math.max(0, Math.floor(rows.findIndex((r) => r?.me) / LINES))   // it opens where you are
    const tenth = (r) => r?.time.toFixed(1), close = (r) => rows.some((o) => o && o !== r && tenth(o) === tenth(r))   // two people in the same tenth: show who really lasted longer
    const write = (on) => { const ol = $('ol', on); ol.replaceChildren(); on.classList.toggle('last', page === pages - 1); rows.forEach((r, i) => { if (Math.floor(i / LINES) !== page) return; if (!r) { const li = document.createElement('li'); li.className = 'none'; li.innerHTML = `<i>${i + 1}</i><u></u><b></b><span>– –</span>`; ol.append(li); return } ol.append(line(r.rank || i + 1, r.color, r.name, `${r.time.toFixed(close(r) ? 2 : 1)} s`, r.me)) }) }
    write(sheet); if (pages > 1) $('.turn', sheet).onclick = () => { sfx.page(); page = (page + 1) % pages; flip(sheet, write, page > 0) }
    $('#again', el.end).onclick = on.again; $('#home', el.end).onclick = on.home
    show('end'); setTimeout(() => { if (root.dataset.screen === 'end') sfx.stamp() }, 620); if (guest && again) company(guest); guest = ''
  }
  /** Turns the page over the rings: the old one goes up and away, or the first one comes back down. */
  async function flip(sheet, write, away) {
    if (sheet.parentNode.querySelector('.leaf')) return write(sheet)
    const leaf = sheet.cloneNode(true); leaf.classList.add('leaf'); leaf.inert = true; write(away ? sheet : leaf); sheet.after(leaf)
    const up = { transform: 'perspective(90em) rotateX(94deg)', filter: 'brightness(.62)' }, down = { transform: 'perspective(90em) rotateX(0deg)', filter: 'brightness(1)' }
    await leaf.animate(away ? [down, up] : [up, down], { duration: matchMedia('(prefers-reduced-motion:reduce)').matches ? 1 : 420, easing: away ? 'cubic-bezier(.5,.05,.8,.6)' : 'cubic-bezier(.2,.5,.4,1)', fill: 'both' }).finished.catch(() => {})
    if (!away) write(sheet); leaf.remove()
  }
  return { el, show, menu, hud, card, stick, end, company, online, notice, winners, lobby, waiting, watch, tags }
}
