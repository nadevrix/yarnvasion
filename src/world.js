// Everything around the test: liquid, sky, props per biome, the window the aliens look through, splashes and the test room.
import * as T from 'three'
import { BIOMES, FLUID_Y, ALIENS, ROOM_TONE, ROUND } from './config.js'
import { scan, film, lab as own, tone, photoUniform, LAYER, tight, Pool, paint } from './matter.js'
import { rng, clamp, ramp } from './rng.js'
import { DOOR, LEVER, knob, duty, YARNS } from './shift.js'

const FLUID = {
  vertexShader: `
    varying vec3 vAt; varying vec2 vTilt; uniform float time;
    // Three slow waves; their slope is kept so the light can follow them.
    void main(){
      vAt=(modelMatrix*vec4(position,1.)).xyz; vTilt=vec2(0.);
      vec2 d[3]; d[0]=vec2(.9,.44); d[1]=vec2(-.35,.94); d[2]=vec2(.6,-.8); float f[3]; f[0]=.75; f[1]=1.25; f[2]=2.1; float h[3]; h[0]=.12; h[1]=.075; h[2]=.035;
      for(int i=0;i<3;i++){ float p=dot(vAt.xz,d[i])*f[i]+time*(1.1+float(i)*.45); vAt.y+=sin(p)*h[i]; vTilt+=d[i]*cos(p)*h[i]*f[i]; }
      gl_Position=projectionMatrix*viewMatrix*vec4(vAt,1.);
    }`,
  fragmentShader: `
    varying vec3 vAt; varying vec2 vTilt; uniform vec3 a,b,c,sky,a0,b0,c0,sky0,tint; uniform float time,z,on,thick; uniform vec4 look; uniform vec4 hit[5]; uniform highp sampler2DArray uPhotos;
    // Two layers of cut-out blobs sliding slowly, with a real photo of the liquid inside.
    float blob(vec2 p){return sin(p.x+sin(p.y*.7+time*.5)*1.3)+sin(p.y*1.1+sin(p.x*.8-time*.4)*1.3);}
    void main(){
      // Somebody went in here: real ripples that run outwards, bright and churned in the middle. In lava and mud they are slow and few.
      vec2 slope=vTilt; float churn=0.,mend=0.;
      for(int i=0;i<5;i++){ vec4 h=hit[i]; if(h.w<=0.) continue; vec2 e=vAt.xz-h.xy; float d=length(e); if(d>7.) continue; float q=d-h.z*mix(3.6,1.5,thick);
        slope+=e/max(d,.05)*cos(q*mix(7.5,5.,thick))*smoothstep(.45,.0,q)*smoothstep(mix(-2.6,-1.3,thick),-.1,q)*exp(-h.z*1.5)*.62/(1.+d*.30);
        churn+=smoothstep(.95,.15,d+.22*sin(atan(e.y,e.x)*5.+h.z*3.))*exp(-h.z*mix(2.6,1.5,thick)); mend+=smoothstep(.07,.03,abs(d-(h.w-1.)*.9))*step(1.02,h.w); }
      vec2 p=vAt.xz*.62+slope*.8; bool fresh=on<.5||vAt.z<z;
      vec3 A=fresh?a:a0,B=fresh?b:b0,C=fresh?c:c0,K=fresh?sky:sky0; vec2 L=fresh?look.xy:look.zw;
      float n=blob(p+vec2(time*.25,0.)),m=blob(p*1.7+vec2(4.,time*.3));
      vec3 o=mix(A,C,smoothstep(.40,.80,n)); o=mix(o,B,smoothstep(1.10,1.40,m)*.8);
      vec2 q=vAt.xz*L.y+slope*.10; vec3 t=texture(uPhotos,vec3(q+vec2(time*.012,time*.02),L.x)).rgb*.55+texture(uPhotos,vec3(q.yx*1.37-vec2(time*.017,0.),L.x)).rgb*.45;
      o*=mix(vec3(1.),t*2.5,.85); o=mix(o,mix(C,vec3(1.),.45)*(.55+t*1.5),min(1.,churn)*.8); o*=1.+dot(slope,vec2(-.9,-.6))*1.5; o+=min(1.5,pow(max(0.,dot(slope,vec2(-.75,-.65))*4.2),4.))*.10;
      o=mix(o,K,smoothstep(-6.,-36.,vAt.z)*.92);
      o+=tint*mend*.8; if(on>.5) o+=tint*smoothstep(1.3,0.,abs(vAt.z-z));
      gl_FragColor=vec4(o,1.);
      #include <colorspace_fragment>
    }`, defines: { FILM: 1 },
}
const SKY = {
  vertexShader: 'varying vec2 v; void main(){v=uv;gl_Position=vec4(position.xy,.9999,1.);}',
  fragmentShader: `
    varying vec2 v; uniform vec3 top,low; uniform float cut,time,room; uniform sampler2D clouds;
    void main(){ vec3 o=mix(low,top,smoothstep(cut,1.02,v.y));
      float k=texture2D(clouds,vec2(v.x*.6+time*.004,(v.y-.55)*1.6)).r; o=mix(o,mix(low,vec3(1.),.55),smoothstep(.45,.95,k)*.75*(1.-room)); gl_FragColor=vec4(o,1.);
      #include <colorspace_fragment>
    }`, defines: { FILM: 1 },
}

export function createWorld(scene, clouds) {
  // Warm sun from the upper left, cool sky, and a bounce with the colour of whatever is below.
  const sun = new T.DirectionalLight('#fff0d2', 3.0), air = new T.HemisphereLight('#cfe6ff', '#ff9a6a', 1.15)
  sun.position.set(-9.5, 12.5, 5); sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024); sun.shadow.bias = -0.0012; sun.shadow.normalBias = 0.035; sun.shadow.radius = 3.2
  Object.assign(sun.shadow.camera, { left: -8.5, right: 8.5, top: 9, bottom: -9, near: 2, far: 34 }); scene.add(sun, air)
  const col = () => ({ value: new T.Color() })
  const fu = { a: col(), b: col(), c: col(), sky: col(), a0: col(), b0: col(), c0: col(), sky0: col(), tint: scan.tint, time: { value: 0 }, z: scan.z, on: scan.on, look: { value: new T.Vector4() }, thick: { value: 0 }, hit: { value: Array.from({ length: 5 }, () => new T.Vector4()) }, uPhotos: photoUniform, uTone: film.tone, uView: film.view }
  const fluid = new T.Mesh(new T.PlaneGeometry(110, 56, 110, 72).rotateX(-Math.PI / 2), new T.ShaderMaterial({ ...FLUID, uniforms: fu }))
  fluid.frustumCulled = false; fluid.position.set(0, FLUID_Y, -18); scene.add(fluid)
  const su = { top: col(), low: col(), cut: { value: 0.62 }, time: fu.time, room: { value: 0 }, clouds: { value: clouds }, uTone: film.tone, uView: film.view }
  const sky = new T.Mesh(new T.PlaneGeometry(2, 2), new T.ShaderMaterial({ ...SKY, uniforms: su, depthWrite: false })); sky.frustumCulled = false; sky.renderOrder = -10; scene.add(sky)

  // A soft spot under each person, on top of the real shadow.
  const cv = document.createElement('canvas'); cv.width = cv.height = 64; const g = cv.getContext('2d'), gr = g.createRadialGradient(32, 32, 4, 32, 32, 31)
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.55, 'rgba(255,255,255,.75)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64)
  const flat = (geo, mat, max) => { const m = new T.InstancedMesh(geo, mat, max); m.frustumCulled = false; m.count = 0; m.setColorAt(0, tone('#fff')); scene.add(m); return m }
  const spots = flat(new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new T.MeshBasicMaterial({ map: new T.CanvasTexture(cv), color: '#1b1030', transparent: true, opacity: 0.34, depthWrite: false }), 40)
  const bits = new Pool(scene, new T.SphereGeometry(0.5, 8, 6), 'shape', 220)
  const M = new T.Matrix4(), Q = new T.Quaternion(), P = new T.Vector3(), S = new T.Vector3(), UP = new T.Vector3(0, 1, 0), N = new T.Vector3()

  const PLAIN = [0, 1, 0, 0]
  let biome = null, props = [], drops = [], cubes = [], spotN = 0
  const setColors = (key) => {
    const b = BIOMES[key]; fu.look.value.set(LAYER[b.liquid], tight(b.liquid), fu.look.value.x, fu.look.value.y);[fu.a0, fu.b0, fu.c0, fu.sky0].forEach((u, i) => u.value.copy([fu.a, fu.b, fu.c, fu.sky][i].value))
    fu.a.value.set(b.fluid[0]); fu.b.value.set(b.fluid[1]); fu.c.value.set(b.fluid[2]); fu.sky.value.set(b.sky[1]); su.top.value.set(b.sky[0]); su.low.value.set(b.sky[1]); scan.fog.value.set(b.sky[1]); air.groundColor.set(b.fluid[0]); air.color.set(b.sky[1]).lerp(tone('#dfeaff'), 0.6)
  }
  function setBiome(key, seed = 1) {
    if (!biome) setColors(key)
    setColors(key); biome = key; film.tone.value.set(...BIOMES[key].tone); sun.color.set(BIOMES[key].sun); own.sun.value.set(0.81 / sun.color.r, 0.90 / sun.color.g, 0.80 / sun.color.b); props = scenery(key, rng(seed))
  }
  const heavy = () => BIOMES[biome].liquid !== 'water'
  /** Somebody goes in: a crown of liquid, a jet from the hole that closes, some loose fibres, and later what is left of them. */
  function splash(x, z, yarn) {
    drops.push({ x, z, t: 0, yarn, spin: Math.random() * 6.283, jet: false })
    const slow = heavy() ? 0.72 : 1, wet = BIOMES[biome].liquid, color = BIOMES[biome].drop
    for (let i = 0; i < 16; i++) { const a = (i + Math.random() * 0.6) * 0.3927, v = (1.5 + Math.random() * 0.8) * slow; cube(x + Math.cos(a) * 0.4, FLUID_Y + 0.05, z + Math.sin(a) * 0.4, Math.cos(a) * v, (4.6 + Math.random() * 1.8) * slow, Math.sin(a) * v, color, (0.10 + Math.random() * 0.09) / slow, 1.1, wet) }
    if (yarn) for (let i = 0; i < 8; i++) { const a = Math.random() * 6.283, v = 0.7 + Math.random() * 1.5; cube(x, FLUID_Y + 0.2, z, Math.cos(a) * v, 5 + Math.random() * 3, Math.sin(a) * v, yarn, 0.07, 1.2, 'wool') }
  }
  function cube(x, y, z, vx, vy, vz, color, size, life = 0.8, of = null) { if (cubes.length < 220) cubes.push({ x, y, z, vx, vy, vz, color, size, t: 0, life, of }) }
  const spot = (x, y, z, size, nx = 0, nz = 0) => { if (spotN >= 40) return; Q.setFromUnitVectors(UP, N.set(nx, 1, nz).normalize()); spots.setMatrixAt(spotN++, M.compose(P.set(x, y + 0.015, z), Q, S.set(size, 1, size))) }

  const V = new T.Vector3(), LAST = 3.0
  function effects(dt, P3) {
    fu.thick.value = heavy() ? 1 : 0
    for (const d of drops) {
      d.t += dt
      if (!d.jet && d.t > 0.16) { d.jet = true; const k = heavy() ? 0.62 : 1; for (let i = 0; i < 5; i++) cube(d.x, FLUID_Y, d.z, (Math.random() - 0.5) * 0.7, (4.2 + i * 1.0) * k, (Math.random() - 0.5) * 0.7, BIOMES[biome].drop, (0.24 - i * 0.03) / k, 1.2, BIOMES[biome].liquid) }
      // "Unraveling you since 2026": what comes back up is a ball of yarn with a loose end. It bobs until the simulation collects it.
      if (!P3 || !d.yarn) continue
      const u = d.t - (heavy() ? 0.55 : 0.40), up = u > 0 ? 1 - Math.exp(-5 * u) * (Math.cos(9 * u) + 0.5 * Math.sin(9 * u)) : 0; if (u <= 0) continue
      const y = FLUID_Y - 0.5 + 0.60 * up + 0.05 * Math.sin(d.t * 3.1 + d.spin), roll = 0.22 * Math.sin(d.t * 2.3 + d.spin)
      P3.fade(ramp(d.t, LAST - 0.45, LAST)); P3.use('wool'); P3.place(d.x, y, d.z, d.spin + d.t * 0.5, roll); P3.ball(0, 0, 0, 0.62, 0.62, 0.62, d.yarn)
      const at = (i) => { const a = d.spin + i * 0.42, r = 0.24 + i * 0.085; return [d.x + Math.cos(a) * r, FLUID_Y + 0.13 + 0.035 * Math.sin(d.t * 3 - i * 0.8), d.z + Math.sin(a) * r] }
      for (let i = 0; i < 9; i++) { const p = at(i), q = at(i + 1), dx = q[0] - p[0], dz = q[2] - p[2]; P3.place((p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2, Math.atan2(dx, dz)); P3.drum(0, 0, 0, 0.055, Math.hypot(dx, dz) + 0.035, 0.055, d.yarn, 1, 0, 0, Math.PI / 2) }
      P3.fade(0); P3.place(0, 0, 0)
    }
    drops = drops.filter((d) => d.t < LAST)
    // The newest five are the ones the liquid feels. Weight 1 is a ripple; above 1, the ring of light that closes over the ball.
    fu.hit.value.forEach((h, i) => { const d = drops[drops.length - 1 - i]; if (d) h.set(d.x, d.z, d.t, d.yarn && d.t > LAST - 0.45 ? 1 + ramp(LAST - d.t, 0, 0.45) : 1); else h.w = 0 })
    for (const c of cubes) {
      c.t += dt; c.vy -= 17 * dt; c.x += c.vx * dt; c.y += c.vy * dt; c.z += c.vz * dt; const k = c.size * (1 - ramp(c.t, c.life * 0.6, c.life)); if (c.of && c.vy < 0 && c.y < FLUID_Y - 0.1) c.t = c.life
      // Drops stretch the way they fly; fibres are thin and tumble.
      if (c.of === 'wool') { Q.setFromAxisAngle(V.set(c.vz, 0.3, -c.vx).normalize(), c.t * 9); S.set(k * 0.5, k * 3, k * 0.5) } else if (c.of) { V.set(c.vx, c.vy, c.vz); const v = V.length(); Q.setFromUnitVectors(UP, V.multiplyScalar(1 / Math.max(v, 1e-4))); const l = 1 + Math.min(1.1, v * 0.16); S.set(k / Math.sqrt(l), k * l, k / Math.sqrt(l)) } else { Q.identity(); S.setScalar(k) }
      bits.put(M.compose(P.set(c.x, c.y, c.z), Q, S), c.color, c.of ? [LAYER[c.of], tight(c.of) * (c.of === 'wool' ? 1 : 0.25), 0, 0] : PLAIN)
    }
    cubes = cubes.filter((c) => c.t < c.life); bits.flush(); spots.count = spotN; spotN = 0
    spots.instanceMatrix.needsUpdate = true
  }
  const calm = () => { drops = []; cubes = [] }

  /** A little dust where somebody lands or brakes. */
  const dust = (x, y, z, n, color) => { for (let i = 0; i < n; i++) { const a = (i / n) * 6.283 + Math.random(), v = 0.9 + Math.random() * 1.1; cube(x + Math.cos(a) * 0.2, y + 0.05, z + Math.sin(a) * 0.2, Math.cos(a) * v, 1.0 + Math.random() * 1.2, Math.sin(a) * v, color, 0.05 + Math.random() * 0.07, 0.42) } }

  // ---- The observation room: a lab behind glass that hangs in the sky of every world.
  const print = (cv, w, h, geo) => { const m = new T.MeshBasicMaterial({ map: Object.assign(new T.CanvasTexture(cv), { colorSpace: T.SRGBColorSpace, anisotropy: 4 }), color: '#dcdcdc' }); m.defines = { FILM: 1 }; m.onBeforeCompile = (s) => { Object.assign(s.uniforms, { uTone: own.tone, uView: film.view }) }; const mesh = new T.Mesh(geo || new T.PlaneGeometry(w, h), m); lab.add(mesh); return mesh }
  const paper = (w, h) => { const cv = document.createElement('canvas'); cv.width = w; cv.height = h; return [cv, cv.getContext('2d')] }
  const lab = new T.Group(); lab.visible = false; scene.add(lab)
  const [dialCv, dial] = paper(256, 256), [signCv, sign] = paper(1536, 144), [glassCv, glass] = paper(128, 64)
  const face = print(dialCv, 0, 0, new T.CircleGeometry(0.98, 48)), plate = print(signCv, 7.3, 0.68)
  { const g = glass.createLinearGradient(0, 0, 128, 64); for (const [k, v] of [[0, 0.5], [0.18, 0.12], [0.30, 0.02], [0.42, 0.34], [0.50, 0.34], [0.52, 0.04], [0.60, 0.20], [0.64, 0.02], [1, 0.14]]) g.addColorStop(k, `rgba(225,255,245,${v})`); glass.fillStyle = g; glass.fillRect(0, 0, 128, 64) }
  const pane = new T.Mesh(new T.PlaneGeometry(9.6, 3.4), new T.MeshBasicMaterial({ map: new T.CanvasTexture(glassCv), transparent: true, opacity: 0.30, depthWrite: false })); pane.position.set(0, 0.6, -10.92); lab.add(pane)
  let motto = 'Unraveling you since 2026'
  /** Draws something three times, so it stands out from the plate: its shadow, its lit edge and itself. */
  const raised = (g, ink, draw, d = 3) => { for (const [o, c] of [[d, '#0009'], [-d * 0.6, '#fff6'], [0, ink]]) { g.save(); g.translate(o * 0.6, o); g.fillStyle = g.strokeStyle = c; draw(g); g.restore() } }
  function engrave() {
    const g = sign, plateInk = '#26323a', gold = paint(g, 'sheet', '#f4bd3c', 0.8), cream = paint(g, 'sheet', '#fff4dc', 0.8); g.setTransform(1.5, 0, 0, 1.5, 0, 0); g.lineCap = 'butt'
    g.fillStyle = paint(g, 'sheet', '#46606c', 1.1); g.fillRect(0, 0, 1024, 96); const edge = g.createLinearGradient(0, 0, 0, 96); for (const [k, c] of [[0, '#ffffff38'], [0.12, '#ffffff00'], [0.8, '#00000000'], [1, '#0007']]) edge.addColorStop(k, c); g.fillStyle = edge; g.fillRect(0, 0, 1024, 96)
    raised(g, gold, () => { g.lineWidth = 6; g.beginPath(); g.roundRect(9, 9, 1006, 78, 10); g.stroke() }, 2)
    // The company's face, the same one as on its rubber stamp: antennas, two sewn buttons and a mouth in stitches.
    raised(g, gold, () => { g.lineWidth = 5; for (const s of [-1, 1]) { g.beginPath(); g.moveTo(64 + s * 11, 34); g.lineTo(64 + s * 20, 21); g.stroke(); g.beginPath(); g.arc(64 + s * 20, 20, 5.5, 0, 7); g.fill() } g.beginPath(); g.roundRect(34, 28, 60, 50, 19); g.fill() }, 2.5)
    g.fillStyle = plateInk
    for (const s of [-1, 1]) { const x = 64 + s * 14; g.fillStyle = plateInk; g.beginPath(); g.arc(x, 49, 11, 0, 7); g.fill(); g.strokeStyle = '#f4bd3c'; g.lineWidth = 3; for (const k of [-1, 1]) { g.beginPath(); g.moveTo(x - 5, 49 - 5 * k); g.lineTo(x + 5, 49 + 5 * k); g.stroke() } }
    g.strokeStyle = plateInk; g.lineWidth = 2.5; g.beginPath(); g.moveTo(52, 69); g.lineTo(76, 69); for (const x of [55, 61, 67, 73]) { g.moveTo(x, 65.5); g.lineTo(x, 72.5) } g.stroke()
    g.textBaseline = 'middle'; g.font = '56px Bungee,sans-serif'; raised(g, cream, () => g.fillText('XENOYARN LABS', 112, 51, 480)); g.font = '700 33px Rubik,sans-serif'; g.fillStyle = '#0009'; g.fillText(motto, 613, 52, 384); g.fillStyle = paint(g, 'sheet', '#fff0ae', 0.8); g.fillText(motto, 612, 50, 384); plate.material.map.needsUpdate = true
  }
  engrave(); document.fonts?.load('54px Bungee').then(engrave)
  // On the wall next to each door hangs a knitted sign that says what is behind it. Its frame, the mug and the ball of yarn are solid (see signs). It lights up while the door is open.
  const doors = [-1, 1].map((k) => { const [cv, g] = paper(192, 528), box = print(cv, 0.66, 1.815); box.position.set(k * 2.86, 0.52, -12.97); return { g, box, open: null } }), words = ['COFFEE', 'YARN'], WEAVE = ['#8a4a2a', '#2f7f8c']
  function light(i, open) {
    const d = doors[i]; if (d.open === open) return; d.open = open; const g = d.g
    g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = paint(g, 'wool', open ? '#6fe06a' : WEAVE[i], 0.8); g.fillRect(0, 0, 192, 528)
    // A border of running stitches in thick yarn.
    g.lineCap = 'round'; g.setLineDash([17, 15]); for (const [o, w, c] of [[3, 9, '#0008'], [0, 8, paint(g, 'wool', open ? '#ffffff' : '#ffc94a', 0.45)]]) { g.strokeStyle = c; g.lineWidth = w; g.beginPath(); g.roundRect(19 + o, 19 + o, 154, 490, 16); g.stroke() } g.setLineDash([])
    // Letters cut out of cream wool and sewn on.
    g.translate(100, 338); g.rotate(-Math.PI / 2); g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = '88px Bungee,sans-serif'; g.lineJoin = 'round'; g.strokeStyle = open ? '#0c3a1c' : '#1b0f0a'; g.lineWidth = 13; g.strokeText(words[i], -3, 3, 276); g.fillStyle = paint(g, 'wool', '#fff3d9', 0.6); g.fillText(words[i], 0, 0, 276)
    d.box.material.color.set(open ? '#ffffff' : '#d2d2d2'); d.box.material.map.needsUpdate = true
  }
  /** What is solid about the two signs. */
  function signs(P3, time) {
    for (const i of [0, 1]) {
      const x = doors[i].box.position.x, on = doors[i].open, z = -12.96, wood = on ? '#e8c088' : '#b9824e'
      P3.use('wood', i); for (const k of [-1, 1]) { P3.block(x + k * 0.355, 0.52, z, 0.09, 1.98, 0.14, wood); P3.block(x, 0.52 + k * 0.945, z, 0.80, 0.09, 0.15, wood) }
      P3.use('steel'); for (const k of [-1, 1]) for (const l of [-1, 1]) P3.stud(x + k * 0.355, 0.52 + l * 0.945, z + 0.08, 0.075, 0.075, 0.05, '#e3e8ea')
      if (i) P3.skein(x, 1.09, z + 0.16, 0.50, '#f0503f', 0.5 + (on ? time * 2.5 : 0), 0.3)
      else {
        P3.use('wool', 1, 2); const y = 1.03, f = z + 0.17; P3.drum(x - 0.04, y, f, 0.33, 0.36, 0.30, '#f0503f'); P3.drum(x - 0.04, y - 0.10, f, 0.345, 0.055, 0.315, '#fff3d9'); P3.drum(x - 0.04, y + 0.17, f, 0.35, 0.06, 0.32, '#fff3d9'); P3.drum(x - 0.04, y + 0.19, f, 0.26, 0.05, 0.23, '#4a2817'); P3.hoop(x + 0.15, y, f, 0.23, '#f0503f')
        if (on) for (let n = 0; n < 3; n++) { const u = (time * 0.8 + n / 3) % 1, w = 0.13 * Math.sin(u * 3.14); P3.ball(x - 0.04 + 0.05 * Math.sin(u * 7 + n), y + 0.26 + u * 0.45, f, w, w * 1.3, w, '#f4f8f6') }
      }
    }
  }
  // The screen: everybody's pulse, knitted live. Every dot is a stitch; a new row of light runs across and rubs out the old one.
  const tv = { uT: { value: 0 }, uWild: { value: 0 } }, pulse = (w, h, cols, rows, mid, high, heart) => {
   const m = new T.MeshBasicMaterial(); m.defines = { FILM: 1, COLS: cols.toFixed(1), ROWS: rows.toFixed(1), MID: mid.toFixed(1), HIGH: high.toFixed(1), HEART: heart.toFixed(1) }; m.customProgramCacheKey = () => 'pulse'
   m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { uTone: own.tone, uView: film.view, uPhotos: photoUniform, ...tv })
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vSpot;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvSpot=uv;')
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec2 vSpot; uniform float uT,uWild; uniform highp sampler2DArray uPhotos;
      float hump(float p,float at,float w){ p=(p-at)*w; return exp(-p*p); }
      float beat(float p){ p=fract(p); return .15*hump(p,.18,16.)-.20*hump(p,.29,34.)+hump(p,.36,26.)-.42*hump(p,.44,30.)+.24*hump(p,.68,11.); }
      float pulse(float x){ float at=uT-fract(uT*.36-x)/.36; return beat(at*.95)*(.72+.28*uWild)+uWild*.62*beat(at*2.7+.3)-uWild*.40*beat(at*1.9+.7); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
      { const vec2 N=vec2(COLS,ROWS); vec2 c=vSpot*N; float m=abs(fract(c.x)-.5)*2.,r=c.y-m*.5+.25,col=floor(c.x),row=floor(r),fy=fract(r);
        float x=(col+.5)/N.x,y0=floor(MID+HIGH*pulse(x)+.5),y1=floor(MID+HIGH*pulse(x-1./N.x)+.5),lo=clamp(min(y0,y1+1.),1.,ROWS-2.),hi=clamp(max(y0,y1-1.),1.,ROWS-2.);
        float age=fract(uT*.36-x),off=max(max(lo-row,row-hi),0.),on=step(off,.1),live=smoothstep(1.,.90,age)*step(HEART+5.,col),old=mix(1.,.30,age);
        float red=smoothstep(.60,.80,uWild),grid=max(step(mod(col,6.),.5),step(abs(mod(row,5.)-1.),.1));
        vec3 dark=mix(vec3(.018,.105,.078),vec3(.13,.028,.022),red)*(1.+grid*.9),lit=mix(vec3(.24,1.,.52),vec3(1.,.27,.17),red);
        vec3 k=mix(dark+lit*exp(-off*off*.55)*.16*live*old,lit*old,on*live); k=mix(k,vec3(.92,1.,.95),on*smoothstep(.05,.0,age));
        // A heart next to the line, in time with it.
        float hx=abs(col-HEART),hy=MID+4.-row,wide=hy<.5?2.:hy<2.5?3.:5.5-hy; float inside=step(-.5,hy)*step(hy,5.5)*step(hx,wide+.1)*(hy<.5?step(.5,hx):1.);
        k=mix(k,mix(vec3(1.,.10,.13),vec3(1.,.42,.30),red)*(.38+.95*exp(-4.5*fract(uT*(.95+.95*red)-.36))),inside);
        float strand=.40+.85*sin(3.1416*fy)*(.35+.65*smoothstep(.0,.22,m))*(1.-.35*smoothstep(.80,1.,m)),far=smoothstep(.30,.75,fwidth(c.x)); vec3 fuzz=texture(uPhotos,vec3(vSpot*vec2(4.2,2.2),${LAYER.wool}.)).rgb;
        k*=mix(strand,.88,far)*(.62+dot(fuzz,vec3(1.05)));
        vec2 q=vSpot-.5; k*=1.-.75*smoothstep(.16,.52,dot(q,q)*1.25); float shine=q.x+q.y*.55; k+=vec3(.75,.95,.90)*(.055*smoothstep(-.34,-.30,shine)*smoothstep(-.12,-.16,shine)+.03*smoothstep(-.07,-.05,shine)*smoothstep(-.01,-.03,shine));
        diffuseColor.rgb=k; }`)
   }
   return new T.Mesh(new T.PlaneGeometry(w, h), m)
  }
  const screen = pulse(2.38, 1.24, 34, 17, 7, 9, 5), wall = pulse(5.9, 3.0, 58, 29, 7, 9, 16); lab.add(screen); wall.position.set(0, 2.55, -7.93); wall.visible = false; scene.add(wall)   // on the wall of the lab, and the big one of the test room
  /** The words change with the language, and again once the lettering has loaded. */
  const label = (list, line = motto) => { motto = line; engrave(); list.forEach((w, i) => { words[i] = w; doors[i].open = null }) }
  document.fonts?.load('44px Bungee').then(() => label([...words]))
  let shown = ''
  /** The clock face: ten marks, a red zone at the end and a hand that jumps every second. */
  function dialAt(t) {
    const left = clamp(Math.ceil(ROUND - t), 0, ROUND), beat = t - Math.floor(t), step = Math.floor(t) - 1 + Math.min(1, beat / 0.14) + (beat < 0.3 ? Math.sin(Math.min(1, beat / 0.3) * 6.28) * 0.12 : 0), key = left + '|' + step.toFixed(2)
    if (key === shown) return; shown = key
    const g = dial, hot = left <= 3, ink = hot ? '#fff4ea' : '#1a1d20'; g.setTransform(1, 0, 0, 1, 128, 128)
    const bg = g.createRadialGradient(-26, -40, 10, 0, 0, 132); bg.addColorStop(0, hot ? '#ef3a2c' : '#fbf5e4'); bg.addColorStop(0.75, hot ? '#c8241c' : '#e9dfc4'); bg.addColorStop(1, hot ? '#7d120f' : '#a99c7c'); g.fillStyle = bg; g.fillRect(-128, -128, 256, 256)
    if (!hot) { g.strokeStyle = '#d8322a'; g.lineWidth = 15; g.beginPath(); g.arc(0, 0, 107, -1.571 + 0.7 * 6.283, -1.571 + 6.283); g.stroke() }
    for (let i = 0; i < 50; i++) { const big = i % 5 === 0; g.save(); g.rotate((i / 50) * 6.283); g.fillStyle = ink; g.fillRect(big ? -3.5 : -1.2, -116, big ? 7 : 2.4, big ? 21 : 10); g.restore() }
    g.fillStyle = ink; g.font = `${left > 9 ? 104 : 124}px Bungee,sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(left, 0, 8)
    g.save(); g.rotate(((step + 1) / ROUND) * 6.283); g.fillStyle = hot ? '#ffe08a' : '#d8322a'; g.beginPath(); g.moveTo(-9, -62); g.lineTo(9, -62); g.lineTo(3, -121); g.lineTo(-3, -121); g.fill(); g.restore()
    face.material.map.needsUpdate = true
  }

  /** What the scientist drawn last holds: a knitted mug (tip: 0 upright, 1 upside down), a ball of yarn, or the knitting. */
  function mug(P3, crowd, time, k = 1, tip = 0, steam = 1) {
    const { x, y, z } = crowd.hand, a = tip * 2.7, c = Math.cos(a), d = Math.sin(a), at = (u, v) => [x + (u * c - v * d) * k, y + (u * d + v * c) * k, z + 0.05 * k]
    P3.use('wool', 1, 2); P3.drum(...at(0, 0.10), 0.27 * k, 0.32 * k, 0.27 * k, '#e2473c', 1, 0, a); P3.drum(...at(0, 0.03), 0.285 * k, 0.05 * k, 0.285 * k, '#f3efe6', 1, 0, a); if (!tip) P3.drum(...at(0, 0.255), 0.22 * k, 0.03 * k, 0.22 * k, steam ? '#4a2817' : '#8d2a22', 1, 0, a); P3.hoop(...at(0.16, 0.10), 0.20 * k, '#e2473c')
    if (steam) for (let i = 0; i < 3; i++) { const u = (time * 0.55 + i / 3) % 1, w = 0.075 * k * Math.sin(u * 3.14); P3.ball(x + (0.05 * Math.sin(u * 7 + i) + 0.16 * u) * k, y + (0.32 + u * 0.26) * k, z + 0.05 * k, w, w * 1.3, w, '#f4f8f6') }   // it drifts aside, away from the face of whoever drinks
    if (tip > 0.6) { const u = (time * 1.1) % 1; P3.ball(x, y - 0.16 * k - u * u * 0.8, z + 0.05 * k, 0.07 * k, 0.09 * k, 0.07 * k, '#5a3018') }
  }
  /** Three knitted letters that climb from a sleeping head. */
  function snore(P3, x, y, z, time, k) {
    P3.use('wool'); for (let i = 0; i < 3; i++) { const u = (time * 0.38 + i / 3) % 1, d = (0.20 + u * 0.24) * k * Math.min(1, u * 6, (1 - u) * 5), px = x + 0.30 + u * 0.55 + 0.05 * Math.sin(u * 9), py = y - 0.10 + u * 0.85; if (d < 0.03) continue
      P3.block(px, py + d * 0.5, z, d * 1.05, d * 0.24, 0.09, '#cfe9ff'); P3.block(px, py - d * 0.5, z, d * 1.05, d * 0.24, 0.09, '#cfe9ff'); for (const j of [-0.27, 0, 0.27]) P3.ball(px + j * d, py + j * d, z, d * 0.36, d * 0.36, 0.09, '#cfe9ff') }
  }
  /** Moving things without touching them. No rays: a light that wakes up inside the wool of the antennas, a little of it on the thing they move, and lint that floats up around it. */
  const halo = (() => { const [cv, g] = paper(128, 128), r = g.createRadialGradient(64, 64, 0, 64, 64, 64); for (const [k, v] of [[0, 0.95], [0.12, 0.62], [0.3, 0.24], [0.6, 0.06], [1, 0]]) r.addColorStop(k, `rgba(255,255,255,${v})`); g.fillStyle = r; g.fillRect(0, 0, 128, 128)
    const m = new T.InstancedMesh(new T.PlaneGeometry(1, 1).rotateX(-0.5), new T.MeshBasicMaterial({ map: new T.CanvasTexture(cv), transparent: true, blending: T.AdditiveBlending, depthWrite: false }), 12); m.frustumCulled = false; m.count = 0; m.setColorAt(0, tone('#fff')); lab.add(m); return m })()
  const LIT = new T.Color('#9dff7a'), moved = new T.Vector3(), shade = new T.Color(), pots = [0, 1].map(() => new T.Color()), shades = (hex) => { pots.reverse(); return pots[0].copy(tone(hex)) }
  const shine = (x, y, z, size, power) => { if (halo.count >= 12 || power < 0.01) return; halo.setMatrixAt(halo.count, M.makeScale(size, size, size).setPosition(x, y, z)); halo.setColorAt(halo.count++, shade.copy(LIT).multiplyScalar(power)); halo.instanceMatrix.needsUpdate = halo.instanceColor.needsUpdate = true }
  function telepathy(P3, crowd, to, time, k, lint, desk) {
    if (k < 0.02) return
    const pulse = k * (0.80 + 0.12 * Math.sin(time * 13) + 0.08 * Math.sin(time * 31 + 1))   // like a bulb with a bad contact
    for (const p of crowd.tips) { shine(p.x, p.y, p.z + 0.16, 1.0, 0.75 * pulse); shine(p.x, p.y, p.z + 0.17, 0.34, 0.9 * pulse) }
    shine(to.x, to.y, to.z + 0.3, 1.7, 0.20 * pulse)
    P3.use('wool'); for (let i = 0; i < 9; i++) { const u = (time * (0.32 + 0.05 * (i % 3)) + i * 0.37) % 1, g = i * 2.4 + time * 0.9, r = 0.20 + 0.22 * ((i * 0.618) % 1), d = (0.028 + 0.016 * (i % 3)) * k * Math.min(1, u * 5, (1 - u) * 3); P3.ball(to.x + Math.cos(g) * r, desk + (to.y + 0.55 - desk) * u, to.z + 0.12 + Math.sin(g) * r * 0.6, d, d * 1.5, d, i % 3 ? lint : '#f3efe6') }
  }
  /** A tiny T-shirt on two needles. It waits on the desk, comes when it is called and is sent back, and grows a little every time. */
  function knitting(P3, o, r, l, round, time, z, y0, yarnAt) {
    const own = (h, q) => ({ x: o.x + q * 0.27 + (h.x - o.x - q * 0.27) * o.grab, y: -0.10 + (h.y + 0.10) * o.grab, z: o.z + 0.72 + (h.z - o.z - 0.72) * o.grab }); r = own(r, 1); l = own(l, -1)   // where the hands will be waiting for it
    const k = o.knit, up = o.lift, stand = clamp(up, 0, 1), free = up * (1 - o.grab), mix = (a, b, u) => a + (b - a) * u, jit = (f) => o.shiver * 0.014 * Math.sin(time * f), size = 0.86 + 0.14 * Math.min(1, round / 6), yarn = yarnAt(round), trim = '#f3efe6'
    const x = mix(2.28, (r.x + l.x) / 2, k) + jit(61), y = mix(y0 + 0.40, mix(y0 + 0.62, (r.y + l.y) / 2 - 0.02, k), stand) + (up - stand) * 0.25 + free * (0.22 + 0.022 * Math.sin(time * 2.7)) + jit(47), w = mix(z - 0.36, mix(z - 0.30, (r.z + l.z) / 2 + 0.30, k), stand), roll = o.sway + jit(53) * 3
    moved.set(x, y, w)
    // It hangs from the needles: the top comes up first and the wool follows.
    const lean = mix(-1.36, -0.05, stand) + 0.12 * o.sway, glow = o.mind * 0.07, dyed = (hex) => (glow > 0.01 ? shades(hex).lerp(LIT, glow) : hex)
    P3.place(x, y, w, 0.25 * o.sway, lean, roll); P3.use('wool', 3, 1); const cloth = dyed(yarn), edge = dyed(trim)
    P3.block(0, -0.10 * size, 0, 0.36 * size, 0.40 * size, 0.10, cloth); P3.block(0, -0.12 * size, 0.004, 0.366 * size, 0.07 * size, 0.104, edge); P3.block(0, -0.30 * size, 0, 0.38 * size, 0.05 * size, 0.11, edge)
    for (const q of [-1, 1]) { const hang = q * (0.95 - 0.35 * free + 0.25 * o.sway * q); P3.drum(q * 0.245 * size, 0.005 * size, 0, 0.155 * size, 0.23 * size, 0.10, cloth, 1, 0, hang); P3.drum(q * 0.325 * size, -0.052 * size, 0, 0.170 * size, 0.045 * size, 0.108, edge, 1, 0, hang) }
    P3.hoop(0, 0.105 * size, 0.0, 0.20 * size, edge, 0, 1.2); P3.tilt(0, 0)
    P3.use('wood'); const g = o.grab, cr = Math.cos(roll), sr = Math.sin(roll)
    for (const [h, q] of [[r, 1], [l, -1]]) {
      const ox = q * 0.04, oy = 0.13 * size, hx = x + ox * cr - oy * sr, v = ox * sr + oy * cr, hy = y + v * Math.cos(lean) + 0.03, hz = w + v * Math.sin(lean) + q * 0.03   // threaded through the neck, wherever it leans
      const nx = mix(hx, h.x - q * 0.13, g), ny = mix(hy, h.y + 0.13, g), nz = mix(hz, h.z + 0.20, g), a = mix(1.5 + jit(70) * 4 + roll, q * 0.85, g)
      P3.drum(nx, ny, nz, 0.045, 0.62, 0.045, '#d8ab74', 1, 0, a); P3.ball(nx + Math.sin(a) * 0.31, ny - Math.cos(a) * 0.31, nz, 0.09, 0.09, 0.09, '#c8322a')
    }
    // The thread always joins the ball and the needles. It rests on the desk and trails behind when the shirt goes up.
    if (round >= 2) { P3.use('wool'); const ax = 1.2, ay = y0 + 0.50, az = z - 0.30, n = 9, at = (u) => { const s = Math.sin(u * Math.PI); return [ax + (x - 0.12 - ax) * u, Math.max(y0 + 0.365, ay + (y + 0.04 - ay) * u - s * (0.30 - 0.14 * o.grab) + 0.035 * free * s * Math.sin(time * 4.2 - u * 7)), az + (w - az) * u + 0.05 * s] }; for (let i = 0; i < n; i++) { const p = at(i / n), q = at((i + 1) / n), dx = q[0] - p[0], dy = q[1] - p[1]; P3.drum((p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2, 0.035, Math.hypot(dx, dy) + 0.02, 0.035, yarn, 1, 0, -Math.atan2(dx, dy)) } }
    // Its shadow on the desk lets go of it as it rises.
    if (stand > 0.02 && k < 0.98) { P3.use('plain'); const far = clamp(free, 0, 1), sx = Math.min(x, 3.9); P3.ball(sx, y0 + 0.335, z - 0.42, 0.46 + 0.22 * far, 0.012, 0.20 + 0.1 * far, '#2c363c') }
  }
  /** The controls of the simulation, one set at each end of the desk. They face whoever works there, so from this side you see the back, with its cables. Next to it, the lever (see shift.js). */
  const COATS = ['#ff5a45', '#ffc93a', '#62d873', '#4fb6f0', '#f27fc0', '#ff9a3c'], COATS_OFF = ['#8f2f26', '#95701c', '#2f7a3d', '#27638a', '#8a4069', '#93551f']
  function panel(P3, s, round, t, time, wild, y0, z) {
    P3.place(s * 4.0, y0 + 0.55, z - 0.44, 0, -0.07)
    P3.use('sheet', s * 2.3); P3.block(0, 0, 0, 1.18, 0.36, 0.60, '#50646f'); P3.use('wood', s); for (const k of [-1, 1]) P3.block(k * 0.62, 0.02, 0, 0.09, 0.46, 0.68, '#b4743f')
    P3.use('plain'); for (const k of [-1, 0, 1]) P3.block(k * 0.36, -0.01, 0.30, 0.20, 0.26, 0.03, '#1b2429'); P3.use('wool', 1, 0, 1.4); for (const k of [-1, 0, 1]) P3.hook(k * 0.36, -0.02, 0.31, 0.24, ['#ffc93a', '#ff5a45', '#4fb6f0'][k + 1], -Math.PI / 2, -Math.PI / 2)
    for (let i = 0; i < 6; i++) { const on = Math.sin(time * (2.1 + (i % 3) * 0.5) + i * 2.1 + s) > (wild > 0.7 ? -0.3 : 0.25); P3.coat(s * (-0.44 + (i % 3) * 0.225), 0.18, i > 2 ? 0.14 : -0.12, 0.215, (on ? COATS : COATS_OFF)[(i + (s > 0 ? 3 : 0)) % 6], i * 0.4) }
    const x = s * 0.36
    if (s < 0) {   // how scared they are
      const g = -1.1 + 2.2 * wild + 0.08 * Math.sin(time * 17); P3.use('card'); P3.drum(x, 0.19, 0.01, 0.40, 0.07, 0.40, '#fff3d9'); P3.use('steel'); P3.hoop(x, 0.225, 0.01, 0.44, '#dfe6e8', 0, Math.PI / 2); P3.use('plain'); P3.block(x - 0.07 * Math.sin(g), 0.235, -0.02 + 0.07 * Math.cos(g), 0.028, 0.02, 0.19, '#d8322a', 1, -g); P3.use('steel'); P3.stud(x, 0.235, -0.02, 0.06, 0.04, 0.06, '#5b666b')
    } else for (const [w, g] of [[-0.14, 0.6], [0.15, -0.9]]) { P3.use('leather'); P3.drum(x, 0.225, w, 0.24, 0.13, 0.24, '#38434a'); P3.use('steel'); P3.drum(x, 0.293, w, 0.18, 0.02, 0.18, '#c5ccce'); P3.use('plain'); P3.block(x - 0.055 * Math.sin(g), 0.307, w + 0.055 * Math.cos(g), 0.032, 0.02, 0.11, '#ff5a45', 1, -g) }
    P3.tilt(0, 0)
    const side = s > 0 ? 1 : 0, [kx, ky, kz] = knob(side, round, t), px = s * LEVER.x, a = Math.atan2(kx - px, ky - LEVER.y)
    P3.use('sheet', s + 4); P3.block(px, y0 + 0.38, kz, 0.46, 0.14, 0.34, '#d3a63a'); P3.use('plain'); P3.block(px, y0 + 0.45, kz, 0.34, 0.03, 0.08, '#141b1f')
    P3.use('steel'); P3.drum((px + kx) / 2, (LEVER.y + ky) / 2, kz, 0.06, LEVER.long, 0.06, '#dfe6e8', 1, 0, -a); P3.use('wool', 2); P3.ball(kx, ky, kz, 0.20, 0.20, 0.20, '#ff5a45')
  }
  const REST = { x: 0, y: 0, z: 0 }
  /** mood: fallen 0..1, x of the player, seed, round and t of the match. What the scientists are up to is in shift.js. */
  function hole(P3, crowd, time, mood) {
    const z = -11, y0 = -1.15, h = 3.5, w = 4.86, floor = -1.62, back = -13.2, { round, t } = mood, yarnAt = (n) => YARNS[(n >> 1) % YARNS.length], sheet = (seed) => P3.use('sheet', seed)
    lab.visible = true; halo.count = 0; dialAt(t)   // it is a real place: the simulation comes and goes in front of it
    // Floor, walls with a doorway at each side, and the corridor behind them.
    P3.use('tiles'); P3.block(0, floor - 0.15, z - 1.3, w * 2 + 0.6, 0.3, 2.9, '#8fa3a8'); P3.block(0, floor - 0.15, back - 1.6, w * 2 + 0.6, 0.3, 2.8, '#7d8f95')
    P3.use('tiles', 3); P3.block(0, 0.4, back, 6.8, 4.1, 0.3, '#a9babd'); for (const s of [-1, 1]) { P3.block(s * 5.04, 0.4, back, 0.6, 4.1, 0.3, '#a9babd'); P3.block(s * DOOR, 1.93, back, 1.5, 1.04, 0.3, '#a9babd'); sheet(s); P3.block(s * (w + 0.22), 0.4, z - 1.2, 0.3, 4.1, 2.5, '#74868f') }
    sheet(9); P3.block(0, 0, back - 2.75, 11, 4.6, 0.3, '#46555c'); for (const s of [-1, 1]) P3.block(s * 5.15, 0, back - 1.45, 0.3, 4.6, 2.6, '#46555c')
    for (const side of [0, 1]) {
      const s = side ? 1 : -1, o = duty(side, { round, t, time, seed: mood.seed, fallen: mood.fallen, aim: clamp((mood.x - s * 1.95) * 0.18, -1, 1) }), { open } = o
      // The door: two steel leaves with a slot of glass that slide into the wall, and a yellow frame. The sign next to it tells when it is open.
      sheet(5 + side); for (const l of [-1, 1]) { P3.block(s * DOOR + l * (0.33 + open * 0.68), -0.12, back - 0.16, 0.66, 3.0, 0.12, '#93a3aa'); P3.use('plain'); P3.block(s * DOOR + l * (0.33 + open * 0.68), 0.55, back - 0.09, 0.26, 0.8, 0.05, '#17262b'); sheet(5 + side) }
      for (const l of [-1, 1]) P3.block(s * DOOR + l * 0.74, -0.1, back + 0.14, 0.15, 3.05, 0.16, '#c9962f'); P3.block(s * DOOR, 1.42, back + 0.14, 1.63, 0.16, 0.16, '#c9962f')
      light(side, open > 0.05)
      if (o.away) { if (side) knitting(P3, o, REST, REST, round, time, z, y0, yarnAt); continue }   // the work stays on the desk
      crowd.draw(ALIENS[o.who], { ...o, y: floor, scale: 1.75 }, time)
      if (o.mug) mug(P3, crowd, time, 1, o.tip, o.steam)
      const { hand: r, handL: l } = crowd, mx = (r.x + l.x) / 2, my = (r.y + l.y) / 2, mz = (r.z + l.z) / 2
      if (o.ball > 0.5) P3.skein(mx, my + 0.12, mz + 0.06, 0.62, yarnAt(round), 0.6)
      if (side) knitting(P3, o, r, l, round, time, z, y0, yarnAt)
      if (o.will > Math.max(0.02, o.mind)) { const [kx, ky, kz] = knob(side, round, t); telepathy(P3, crowd, { x: kx, y: ky, z: kz }, time, o.will, '#ff8a75', y0 + 0.50) }
      else if (o.mind > 0.02) telepathy(P3, crowd, moved, time, o.mind, yarnAt(round), y0 + 0.36); else telepathy(P3, crowd, crowd.book, time, crowd.mind.book, '#cfd8d2', y0 + 0.36)
      if (o.sleep > 0.02) snore(P3, crowd.top.x, crowd.top.y, crowd.top.z + 0.3, time, o.sleep)
      if (o.stars > 0) { P3.use('wool'); for (let i = 0; i < 5; i++) { const g = time * 7 + i * 1.257, d = 0.17 * o.stars; P3.cone(crowd.top.x + Math.cos(g) * 0.62, crowd.top.y - 0.12 + 0.07 * Math.sin(g * 2), crowd.top.z + 0.15 + Math.sin(g) * 0.45, d, d * 1.2, d, '#ffd23a', 1, g) } }
    }
    // The ball he brought waits on the desk and gets smaller while he works.
    { const fresh = round >= 2 && round % 2 === 0 && t >= 2.95, last = fresh ? round : round >= 3 ? round - (round % 2 ? 1 : 2) : 0, old = last ? clamp((round - last) * 10 + t - 3, 0, 20) / 20 : 0, d = 0.62 * (1 - 0.55 * old); if (last) { const roll = fresh ? ramp(t, 3.1, 3.9) * (2 - ramp(t, 3.1, 3.9)) : 1; P3.skein(1.95 - 0.75 * roll, y0 + 0.33 + d / 2 + (fresh ? 0.42 * (1 - ramp(t, 2.95, 3.15)) ** 2 : 0), z - 0.40, d, yarnAt(last), 0.6, roll * 2.6) } }
    // The roof, and a strip of light under it.
    sheet(12); P3.block(0, 2.52, z - 1.2, w * 2 + 0.95, 0.2, 2.9, '#66777f'); for (const s of [-1, 0, 1]) { P3.use('steel'); P3.block(s * 3.3, 2.68, z - 1.2, 0.22, 0.16, 2.9, '#7b878c') } P3.beam(0, 2.36, z - 1.0, 5.6, 0.10, '#f4fff4')
    // A screen on the wall follows everybody's pulse.
    tv.uT.value = time % 1000; tv.uWild.value = 0.12 + 0.88 * Math.max(mood.fallen, ramp(t, 6.5, 9.5)); screen.position.set(0, -0.58, back + 0.36); signs(P3, time)
    P3.use('plain'); P3.block(0, -0.58, back + 0.26, 2.5, 1.36, 0.16, '#12191c'); P3.use('sheet', 2); for (const l of [-1, 1]) { P3.block(l * 1.27, -0.58, back + 0.32, 0.17, 1.58, 0.30, '#b98a2e'); P3.block(0, -0.58 + l * 0.70, back + 0.32, 2.71, 0.17, 0.31, '#b98a2e') }
    P3.use('steel'); for (const k of [-1, 1]) for (const l of [-1, 1]) P3.stud(k * 1.27, -0.58 + l * 0.70, back + 0.48, 0.11, 0.11, 0.07, '#e3e8ea')
    // Under the glass: the control desk, with somebody's knitting on it.
    sheet(4); P3.block(0, y0 + 0.02, z - 0.42, w * 2, 0.62, 0.62, '#6d7c86'); P3.skein(-0.93, y0 + 0.53, z - 0.36, 0.46, '#e0554a', 0.4, 0.5); P3.skein(-0.55, y0 + 0.48, z - 0.24, 0.34, '#f0c04a', 1.3, 0.2); P3.use('wood'); for (const r of [-0.5, 0.35]) { P3.drum(-0.93 + r * 0.3, y0 + 0.80, z - 0.36, 0.045, 0.75, 0.045, '#d8ab74', 1, 0, r); P3.ball(-0.93 + r * 0.3 - Math.sin(r) * 0.375, y0 + 0.80 + Math.cos(r) * 0.375, z - 0.36, 0.10, 0.10, 0.10, '#8a5a34') }
    for (const s of [-1, 1]) panel(P3, s, round, t, time, tv.uWild.value, y0, z)
    // The frame, bolted, and the company plate.
    for (const s of [-1, 1]) { sheet(s * 2); P3.block(s * (w + 0.05), y0 + h / 2, z + 0.1, 0.42, h + 0.42, 0.7, '#55636c') }
    sheet(3); P3.block(0, y0 + h, z + 0.1, w * 2 + 0.5, 0.42, 0.72, '#55636c'); sheet(7); P3.block(0, y0 - 0.42, z + 0.12, w * 2 + 0.5, 1.05, 0.76, '#6d7c86', 1, 0, -0.12)
    P3.use('steel'); for (const i of [-1, 1]) P3.stud(i * 4.7, y0 + h, z + 0.48, 0.17, 0.17, 0.12, '#c5ccce'); for (const s of [-1, 1]) for (let i = 0; i < 4; i++) P3.stud(s * (w + 0.05), y0 + 0.3 + i * 0.85, z + 0.47, 0.17, 0.17, 0.12, '#c5ccce')
    plate.position.set(0, y0 - 0.38, z + 0.545); plate.rotation.x = -0.12
    // The clock hangs from the frame, leaning towards whoever is playing.
    const cy = y0 + h - 0.28, cz = z + 0.72, lean = -0.42, left = ROUND - t, alarm = left <= 3 && Math.sin(t * 20) > -0.2
    P3.place(0, cy, cz, 0, lean); sheet(6); P3.drum(0, 0, -0.16, 2.3, 0.5, 2.3, '#4a565d', 1, 0, 0, Math.PI / 2); sheet(11); P3.hoop(0, 0, 0.12, 2.36, '#dfe6e8'); P3.use('steel'); for (let i = 0; i < 8; i++) P3.stud(Math.cos(i * 0.785 + 0.39) * 1.12, Math.sin(i * 0.785 + 0.39) * 1.12, 0.22, 0.15, 0.15, 0.12, '#8d979b')
    sheet(8); for (const s of [-1, 1]) { P3.block(s * 1.32, 0.28, -0.12, 0.5, 0.5, 0.42, '#c9962f'); P3.use(alarm ? 'lava' : 'plain'); P3.ball(s * 1.36, 0.62, -0.10, 0.40, 0.42, 0.40, alarm ? '#ff5038' : '#7d1f1a'); sheet(8) }
    P3.tilt(0, 0); face.position.set(0, cy - Math.sin(lean) * 0.14, cz + Math.cos(lean) * 0.14); face.rotation.x = lean
  }

  /** The room itself, seen only when the simulation is off. */
  function room(P3, time) {
    for (let i = 0; i < 6; i++) for (let j = 0; j < 9; j++) { P3.use('tiles', i * 1.37, j * 0.91); P3.block(-6.25 + i * 2.5, -0.3, -7 + j * 2.5, 2.47, 0.6, 2.47, (i + j) % 2 ? '#c4cfd0' : '#9db0b4') }
    for (let i = 0; i < 6; i++) { P3.use('sheet', i * 1.7); P3.block(-6.25 + i * 2.5, 2.3, -8.7, 2.45, 4.8, 0.5, i % 2 ? '#8fa3ad' : '#7f949f'); P3.block(-6.25 + i * 2.5, 6.1, -8.7, 2.45, 2.6, 0.5, '#66777f') }
    P3.use('sheet', 3); P3.block(0, -0.33, 3, 15.4, 0.5, 23, '#3d484d'); P3.block(0, 3.6, -8.73, 15.4, 7.8, 0.4, '#333d42'); for (const s of [-1, 1]) P3.block(s * 7.66, 2.3, 1, 0.4, 4.8, 19, '#333d42')   // what you see between two panels: the frame they are screwed to, never the void
    for (const s of [-1, 1]) for (let j = 0; j < 7; j++) { P3.use('sheet', j * 2.3, j * 1.1); P3.block(s * 7.6, 2.3, -7 + j * 2.5, 0.5, 4.8, 2.45, j % 2 ? '#8fa3ad' : '#7f949f') }
    tv.uT.value = time % 1000; tv.uWild.value = 0.22
    P3.use('plain'); P3.block(0, 2.55, -8.2, 6.2, 3.2, 0.4, '#12191c'); P3.use('sheet', 2); for (const l of [-1, 1]) { P3.block(l * 3.12, 2.55, -8.05, 0.36, 3.66, 0.60, '#b98a2e'); P3.block(0, 2.55 + l * 1.66, -8.05, 6.60, 0.36, 0.62, '#b98a2e') }
    P3.use('steel'); for (const k of [-1, 1]) for (const l of [-1, 1]) P3.stud(k * 3.12, 2.55 + l * 1.66, -7.73, 0.22, 0.22, 0.14, '#e3e8ea')
    for (const s of [-1, 1]) { P3.use('sheet', s); P3.drum(s * 5.3, 0.95, -7.1, 1.5, 1.9, 1.5, '#a8443a'); P3.use('steel'); for (const h of [0.45, 1.45]) P3.drum(s * 5.3, h, -7.1, 1.56, 0.1, 1.56, '#9aa3a6'); P3.use('card', s); P3.block(s * 3.7, 0.5, -7.4, 1.1, 1.0, 1.0, '#c79a5e', 1, s * 0.3) }
  }
  const showRoom = (on) => { fluid.visible = !on; wall.visible = on; lab.visible = false; su.room.value = on ? 1 : 0; if (on) { su.top.value.set('#4d5b62'); su.low.value.set('#8fa0a6'); scan.fog.value.set('#8fa0a6'); air.groundColor.set('#8d8f8c'); air.color.set('#e2ecf0'); sun.color.set('#e9f4e6'); film.tone.value.set(...ROOM_TONE) } }
  /** Light that comes up from a hole in the floor of the room. */
  const under = (color, k) => air.groundColor.set('#8d8f8c').lerp(tone(color), k)
  const drawProps = (P3, time) => { for (const p of props) p(P3, time) }
  return { setBiome, splash, calm, cube, dust, spot, effects, hole, mug, label, room, showRoom, under, drawProps, tick: (dt) => { fu.time.value += dt; film.view.value.z = Math.floor(fu.time.value * 24) % 97 }, fluid }
}

/** A handful of simple pieces per biome, kept to the back and the sides so they never hide the floor. */
function scenery(key, r) {
  const out = [], b = BIOMES[key], spots = [[-6.2, -7], [6.1, -7.6], [-8.2, -11], [8.3, -11.5], [-10.5, -16], [10.8, -16.5], [-6.6, -1.5], [6.7, -3], [-14, -21], [14, -21], [-6.4, 4], [6.5, 3]]
  spots.forEach(([x0, z0], i) => {
    const x = x0 + r.range(-0.5, 0.5), z = z0 + r.range(-0.6, 0.6), k = i > 9 ? 0.55 : i === 6 || i === 7 ? 0.7 : r.range(0.9, 1.4) * (1 + Math.max(0, -z - 10) * 0.05), y = FLUID_Y, f = r() * 6
    const w = b.rock, a1 = r() * 3, side = Math.sign(x)
    if (key === 'forge') out.push((P) => { P.use('cliff', i, a1, 1.15); P.volcano(x, y - 0.4 * k, z, (i % 3 ? 5.0 : 6.0) * k, (i % 3 ? 2.7 : 3.7) * k, i % 2 ? '#6f6266' : '#5c5054', -side * 0.35 + (a1 - 1.5) * 0.25, i % 3 ? null : '#ffb04a'); P.use('cliff', i + 3, a1, 1.3); P.rock(x + side * 1.7 * k, y + 0.2 * k, z + 1.2 * k, 1.5 * k, 1.1 * k, 1.4 * k, '#5a4e52', a1) })
    if (key === 'lab') out.push((P, t) => { const u = y + 1.1 * k + Math.sin(t * 1.2 + f) * 0.1; P.use(w, i, a1); P.drum(x, u, z, 1.9 * k, 2.8 * k, 1.9 * k, i % 2 ? '#c98a3a' : '#a8443a', 1, 0, side * 0.06); P.use('steel'); for (const h of [-0.75, 0.75]) P.drum(x - side * h * 0.06 * k, u + h * k, z, 1.98 * k, 0.14 * k, 1.98 * k, '#9aa3a6', 1, 0, side * 0.06) })
    if (key === 'polar') out.push((P, t) => { const u = y + Math.sin(t + f) * 0.12; P.use('snow', i, a1); P.rock(x, u + 0.7 * k, z, 3.2 * k, 3.4 * k, 2.8 * k, '#eaf3f8', a1, 0.12); P.use('ice', i); P.rock(x + 1.3 * k, u + 0.1 * k, z + 0.6, 2 * k, 1.4 * k, 1.8 * k, '#c3e1ee', a1 + 1) })
    if (key === 'sweets') out.push((P) => { const lean = side * 0.1, c = '#f4f0ea'; if (i % 3 === 2) { P.use('plain'); P.drum(x, y + 1.4 * k, z, 0.16 * k, 3.6 * k, 0.16 * k, '#efe9df'); P.use(w, i); P.drum(x, y + 3.6 * k, z, 2 * k, 0.42 * k, 2 * k, c, 1, 0, 0, Math.PI / 2); return } P.use(w, i); P.drum(x, y + 1.5 * k, z, 0.5 * k, 4.2 * k, 0.5 * k, c); P.hook(x + side * 1.0 * k, y + 3.58 * k, z, 2.5 * k, c) })
    if (key === 'canyon') out.push((P) => { P.use(w, i, a1); P.rock(x, y + 0.9 * k, z, 3.2 * k, 3.4 * k, 2.8 * k, '#c97a4e', a1); P.use(w, i + 2, a1); P.rock(x + 0.1, y + 2.6 * k, z, 2.5 * k, 1.8 * k, 2.2 * k, '#d98f60', a1 + 1.4); P.use(w, i + 5, a1); P.rock(x + 0.2, y + 3.8 * k, z, 1.8 * k, 1.4 * k, 1.7 * k, '#e6a878', a1 - 0.8) })
    if (key === 'sea') out.push((P, t) => { const u = y + Math.sin(t * 1.4 + f) * 0.2, a = Math.sin(t + f) * 0.14; P.use(w, i); if (i % 3 === 0) P.boat(x, y + (u - y) * 0.5 + 0.17 * k, z, k * 1.08, side * (0.34 + 0.05 * Math.sin(t * 0.4 + f)) + (side > 0 ? Math.PI : 0), a * 0.55, 0.10 * Math.sin(t * 0.83 + f * 2), 0.5 + 0.5 * Math.sin(t * 0.9 + f), ['#b5794a', '#c98d55', '#a8683f', '#b5794a'][i / 3], '#fbf1dc', ['#d8323a', '#2f8a94', '#7a45b8', '#f2bd2c'][i / 3], i); else if (i % 3 === 1) { P.barrel(x, u + 0.3, z, 1.2 * k, 1.6 * k, '#a8743f', a1, 0, 1.4 + a); } else P.block(x, u + 0.35, z, 1.2 * k, 1.2 * k, 1.2 * k, '#b98652', 1, a1, a, a) })
  })
  return out
}
