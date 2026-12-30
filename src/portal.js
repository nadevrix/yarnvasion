// How people travel: a scientist shoots at the floor and a flat knitted whirl opens where it hits. Whoever was standing there sinks into it and comes out of another one, up in the sky of the next place.
import * as T from 'three'
import { film, hole, photoUniform, LAYER, tone } from './matter.js'
import { clamp, ramp } from './rng.js'

const ease = (v) => v * v * (3 - 2 * v)
/** Seconds after the shot. It opens, there is a moment to look down, they sink, and the camera goes after them. */
export const SHOT = { open: [0.04, 0.32], drop: 0.24, dive: [0.46, 0.86], end: 0.86 }
/** The colours are those of the place at the other end: orange means lava, blue means ice. One yarn, a light one and a dark one. This is the lab. */
export const HOME = ['#8e4fc4', '#f3e9d2', '#432673']
export const yarns = (b) => { const a = new T.Color(b.fluid[0]); return [a, new T.Color(b.drop).lerp(new T.Color('#fff3d9'), 0.45), a.clone().multiplyScalar(0.38)] }

const WHIRL = {
  vertexShader: 'varying vec2 vP; void main(){ vP=position.xz; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
  fragmentShader: `
    varying vec2 vP; uniform float uT,uR,uHot,uPass; uniform vec3 uA,uB,uC; uniform highp sampler2DArray uPhotos;
    void main(){
      float r=max(length(vP),.002),a=atan(vP.y,vP.x),big=smoothstep(1.6,3.2,uR),many=mix(34.,66.,step(.5,big)),spin=a+uT*1.5;
      // The edge is crocheted: little shells all around, never quite still.
      float shells=many*.5,e=1.+.030*abs(cos(spin*shells*.5))+.022*sin(a*3.+uT*2.6)+.016*sin(a*5.-uT*3.7),d=r/e,px=length(vec2(dFdx(d),dFdy(d)))*1.1;
      // Inside it is knitted, in a spiral of four yarns. The stitches get smaller towards the middle and all of them are being pulled in.
      float deep=many/5.6,u=spin/6.28318*many,m=abs(fract(u)-.5)*2.,v=log(r)*deep+spin/6.28318*4.+uT*4.2+m*.52,row=floor(v),f=fract(v),k4=mod(row,4.),thin=clamp(1.-(px*deep/r)*1.7,0.,1.);
      vec3 yarn=k4<1.?uA:k4<2.?uC:k4<3.?uA*1.12:uB,flat_=uA*.55+uC*.25+uB*.2;
      float strand=sqrt(max(0.,1.-pow(m*2.-1.,2.)*.82)),lay=.62+.38*sin(3.1416*f),ply=.90+.10*sin((f+m*.6)*19.);
      vec2 w=vec2(cos(uT*1.5)*vP.x-sin(uT*1.5)*vP.y,sin(uT*1.5)*vP.x+cos(uT*1.5)*vP.y); vec3 fuzz=texture(uPhotos,vec3(w*uR*1.5,${LAYER.wool}.)).rgb;
      vec3 k=mix(flat_*.8,yarn*strand*lay*ply*1.35,thin)*(.42+dot(fuzz,vec3(.72)));
      // Darker as it goes down, and light at the very end.
      k*=mix(.42,1.12,smoothstep(.10,.80,d)); k+=(mix(uB,vec3(1.),.35)*1.25+uA*.4)*exp(-r*r*34.)+uA*.55*exp(-r*r*7.);
      // The last row, in the light yarn, is a round cord.
      float hem=smoothstep(.885,.905,d),c=clamp((d-.905)/.095,0.,1.)*2.-1.; vec3 cord=uB*sqrt(max(.05,1.-c*c*.85))*(.78+.22*sin(spin*shells*2.+c*2.2))*(.45+dot(fuzz,vec3(.72))); k=mix(k*(1.-.45*smoothstep(.80,.885,d)),cord,hem);
      // A ring runs outwards when somebody goes through.
      float ring=(d-uPass*2.4)*8.; k*=1.+1.1*exp(-ring*ring)*step(.001,uPass)*(1.-smoothstep(.2,.5,uPass));
      k=mix(k,mix(uB,vec3(1.),.5)*1.25,clamp(uHot,0.,1.)); float in_=1.-smoothstep(1.-px,1.+px,d),out_=max(d-1.,0.)*uR,shade=.42*exp(-out_*15.)*step(1.,d+px); vec3 glow=(uA*.8+uB*.2)*exp(-out_*4.5)*.34*smoothstep(1.62,1.2,r);
      gl_FragColor=vec4(k,1.);
      #include <colorspace_fragment>
      gl_FragColor=vec4(gl_FragColor.rgb*in_+glow*(1.-in_),max(in_,shade*(1.-in_)));
    }`,
}
// A ribbon that always faces the camera: a white-hot core, two threads wound around it and the light of it all. No corners anywhere.
const BEAM = {
  vertexShader: `uniform vec3 uFrom,uTo; uniform float uWide; varying vec2 vQ; varying float vL; void main(){ vec3 g=uTo-uFrom,c=mix(uFrom,uTo,position.x+.5); vL=length(g); vec3 s=normalize(cross(g,cameraPosition-c)); vQ=vec2((position.x+.5)*vL,position.y*2.); gl_Position=projectionMatrix*viewMatrix*vec4(c+s*position.y*uWide,1.); }`,
  fragmentShader: `varying vec2 vQ; varying float vL; uniform float uT,uK,uWide; uniform vec3 uA,uB; float line(float v,float w){ return exp(-v*v*w); }
    void main(){ float u=vQ.x/uWide,v=vQ.y,ends=smoothstep(0.,.35,vQ.x/uWide)*smoothstep(0.,.25,(vL-vQ.x)/uWide),g=u*4.2-uT*46.,amp=.52*ends*(.6+.4*uK);
      vec3 k=vec3(1.,.98,.92)*line(v,mix(900.,70.,uK))*1.6+uA*1.5*line(v-amp*sin(g),190.)*(.65+.35*cos(g))+uB*1.2*line(v+amp*sin(g+.5),230.)*(.65-.35*cos(g))+uA*line(v,5.)*.42;
      gl_FragColor=vec4(k*uK*smoothstep(1.,.7,abs(v)),1.);
      #include <colorspace_fragment>
    }`,
}
export function createPortal(scene) {
  const whirl = () => {
    const u = { uT: { value: 0 }, uR: { value: 0 }, uHot: { value: 0 }, uPass: { value: 0 }, uA: { value: new T.Color() }, uB: { value: new T.Color() }, uC: { value: new T.Color() }, uPhotos: photoUniform, uTone: film.tone, uView: film.view }
    const m = new T.Mesh(new T.PlaneGeometry(3.3, 3.3).rotateX(-Math.PI / 2), new T.ShaderMaterial({ ...WHIRL, uniforms: u, side: T.DoubleSide, transparent: true, blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneMinusSrcAlphaFactor, defines: { FILM: 1 } })); m.frustumCulled = false; m.visible = false; scene.add(m)
    return (at, r = 0, colors = HOME, time = 0, { hot = 0, pass = 0, tilt = 0 } = {}) => {
      m.visible = !!at && r > 0.01; if (!m.visible) return
      m.position.set(at.x, at.y + (tilt ? 0 : 0.022), at.z); m.rotation.x = tilt; m.scale.setScalar(r); u.uR.value = r; u.uT.value = time % 200; u.uHot.value = hot; u.uPass.value = pass;[u.uA, u.uB, u.uC].forEach((c, i) => c.value.copy(tone(colors[i])))
    }
  }
  const ground = whirl(), sky = whirl(), b = { uFrom: { value: new T.Vector3() }, uTo: { value: new T.Vector3() }, uWide: { value: 1 }, uT: { value: 0 }, uK: { value: 0 }, uA: { value: new T.Color() }, uB: { value: new T.Color() } }
  const beam = new T.Mesh(new T.PlaneGeometry(1, 1, 24, 1), new T.ShaderMaterial({ ...BEAM, uniforms: b, transparent: true, depthWrite: false, side: T.DoubleSide, blending: T.AdditiveBlending })); beam.frustumCulled = false; beam.visible = false; beam.renderOrder = 4; scene.add(beam)
  // The bubble of glass over the ammunition: hardly there, except where it catches the light. And the light at the end of the barrel.
  const g = { uAt: { value: new T.Vector3() }, uSize: { value: 1 }, uK: { value: 0 }, uA: { value: new T.Color() }, uTip: { value: new T.Vector3() }, uGlow: { value: 1 } }, extra = { uniforms: g, transparent: true, depthWrite: false, blending: T.AdditiveBlending }
  const glass = new T.Mesh(new T.SphereGeometry(1, 28, 18), new T.ShaderMaterial({ ...extra, vertexShader: 'uniform vec3 uAt; uniform float uSize; varying vec3 vN,vE; void main(){ vec3 w=uAt+position*uSize; vN=normal; vE=normalize(cameraPosition-w); gl_Position=projectionMatrix*viewMatrix*vec4(w,1.); }',
    fragmentShader: 'varying vec3 vN,vE; uniform vec3 uA; uniform float uK; void main(){ vec3 n=normalize(vN),e=normalize(vE); float rim=pow(1.-max(dot(n,e),0.),2.6),s=pow(max(dot(n,normalize(e+normalize(vec3(-.6,.75,.45)))),0.),160.),t=pow(max(dot(n,normalize(e+normalize(vec3(.7,.5,.4)))),0.),60.); gl_FragColor=vec4(vec3(.75,.92,1.)*rim*.55+vec3(1.)*s*1.3+vec3(.8,.95,1.)*t*.22+uA*(.10+.35*rim)*uK,1.);\n#include <colorspace_fragment>\n}' }))
  const flare = new T.Mesh(new T.PlaneGeometry(2, 2), new T.ShaderMaterial({ ...extra, vertexShader: 'uniform vec3 uTip; uniform float uGlow; varying vec2 vQ; void main(){ vQ=position.xy; vec4 p=viewMatrix*vec4(uTip,1.); p.xy+=position.xy*uGlow; p.z+=.05; gl_Position=projectionMatrix*p; }',
    fragmentShader: 'varying vec2 vQ; uniform vec3 uA; uniform float uK; void main(){ float d=length(vQ),k=pow(max(0.,1.-d),2.6); gl_FragColor=vec4((uA*k*1.1+vec3(1.)*pow(max(0.,1.-d*2.6),2.))*uK,1.);\n#include <colorspace_fragment>\n}' }))
  for (const m of [glass, flare]) { m.frustumCulled = false; m.visible = false; m.renderOrder = 5; scene.add(m) }
  return {
    /** Glass and glare of the pistol, for this frame only. */
    shine(at, size, end, glow, k, colors) { glass.visible = flare.visible = size > 0.004; g.uAt.value.copy(at); g.uSize.value = size; g.uTip.value.copy(end); g.uGlow.value = glow; g.uK.value = k; g.uA.value.copy(tone(colors[0])) },
    rest() { glass.visible = flare.visible = false },
    /** The one in the floor. at.high: how much of what stands there goes with it (the podium of the cage). */
    ground(at, r, colors, time, more) { ground(at, r, colors, time, more); if (at?.high && r > 0.01) hole.value.set(at.x, at.y + at.high, at.z, r * 0.97); else hole.value.w = 0; if (!at) beam.visible = false },
    sky,
    /** The shot. k: 1 just fired, 0 gone. */
    ray(from, to, k, colors, time, wide = 1) { beam.visible = k > 0.01; if (!beam.visible) return; b.uFrom.value.copy(from); b.uTo.value.copy(to); b.uWide.value = 0.62 * wide; b.uK.value = k; b.uT.value = time % 100; b.uA.value.copy(tone(colors[0])); b.uB.value.copy(tone(colors[1])) },
  }
}

const F = new T.Vector3(), tip = new T.Vector3(), lens = new T.Vector3(), warm = new T.Color(), dyed = new T.Color(), M = new T.Matrix4(), R = new T.Matrix4(), PALM = new T.Matrix4().makeTranslation(0, 0.036, 0.046)
/** The pistol, modelled in art/toys.py, k times its size, held at `from` and pointing at `to`. charge: 0..1 heats the yarn and the bead between the claws. suit: it is knitted in the same yarn as its owner's clothes. Returns where the shot comes out. */
export function gun(crowd, portal, from, to, k, charge, colors, time, suit = '#4a3580') {
  F.set(to.x - from.x, to.y - from.y, to.z - from.z); const yaw = Math.atan2(F.x, F.z), pitch = Math.atan2(-F.y, Math.hypot(F.x, F.z)), hum = charge * 0.005 * k * Math.sin(time * 90)
  M.makeRotationY(yaw).multiply(R.makeRotationX(pitch)).scale(F.setScalar(k)).setPosition(from.x, from.y + hum, from.z).multiply(PALM)
  weapon(crowd, k, charge, colors, suit); tip.set(0, 0.047, 0.215).applyMatrix4(M); lens.set(0, 0.120, 0.012).applyMatrix4(M); portal.shine(lens, 0.049 * k, tip, (0.05 + 0.10 * charge) * k, 0.25 + 0.55 * charge, colors); return tip
}
/** Draws it where M says. load: how much of the yarn already has the colour of the next world. */
function weapon(crowd, k, charge, colors, suit, load = 1) {
  crowd.prop('gun_shell', M, dyed.copy(tone(suit)).lerp(tone('#b9a8ff'), 0.16), 'wool', k > 3 ? 0.6 : 2.2); crowd.prop('gun_metal', M, '#d9a441', 'horn')
  crowd.prop('gun_yarn', M, warm.copy(tone(HOME[0])).lerp(tone(colors[0]), load).lerp(tone(colors[1]), charge * 0.6), 'wool', 1.6); crowd.prop('gun_bead', M, warm.copy(tone(HOME[0])).lerp(tone(colors[0]), load).lerp(tone('#ffffff'), 0.25 + 0.6 * charge), 'horn')
}
const from1 = new T.Vector3(), turn1 = new T.Quaternion(), size1 = new T.Vector3(), from2 = new T.Vector3(), turn2 = new T.Quaternion(), YXZ = new T.Euler(), axis = new T.Vector3()
const holster = (crowd) => { M.copy(crowd.pocket).multiply(PALM); crowd.prop('gun_pouch', M, '#7d4a28', 'leather', 1.4); crowd.prop('gun_stitch', M, '#e2b94a', 'cotton', 1.4) }
/** The same pistol waiting in the holster of the scientist that was drawn last. */
export function holstered(crowd, suit) { holster(crowd); weapon(crowd, 1, 0, HOME, suit) }
/** On its way from the holster (out: 0) to the hand that aims at `to` (out: 1). First it slides straight up, nose down; then it swings to the target. */
export function drawn(crowd, portal, from, to, k, out, charge, colors, time, suit) {
  holster(crowd); crowd.pocket.decompose(from1, turn1, size1); const slide = ease(ramp(out, 0.32, 0.62)), swing = ease(ramp(out, 0.38, 0.95)), size = size1.x + (k - size1.x) * ease(ramp(out, 0.36, 0.85)); from1.addScaledVector(axis.set(0, 0, -1).applyQuaternion(turn1), 0.24 * size1.x * ease(ramp(out, 0, 0.40)))
  F.set(to.x - from.x, to.y - from.y, to.z - from.z); turn2.setFromEuler(YXZ.set(Math.atan2(-F.y, Math.hypot(F.x, F.z)), Math.atan2(F.x, F.z), 0, 'YXZ')); from2.set(from.x, from.y + charge * 0.005 * k * Math.sin(time * 90), from.z)
  M.compose(from1.lerp(from2, slide), turn1.slerp(turn2, swing), size1.setScalar(size)).multiply(PALM); weapon(crowd, size, charge, colors, suit, ramp(out, 0.2, 0.9))
  tip.set(0, 0.047, 0.215).applyMatrix4(M); lens.set(0, 0.120, 0.012).applyMatrix4(M); portal.shine(lens, 0.049 * size, tip, (0.05 + 0.10 * charge) * size * out, (0.25 + 0.55 * charge) * out, colors); return tip
}
/** The big one: the same weapon on the end of two steel pipes that slide out of the wall over the screen. out: 0 folded, 1 aiming. */
export function cannon(P3, crowd, portal, base, to, out, charge, colors, time) {
  const reach = 0.35 + 1.75 * ease(out), low = base.y - 0.55 * ease(out), z = base.z + reach
  P3.place(0, 0, 0); P3.use('sheet', 5); P3.block(0, base.y, base.z, 2.5, 1.35, 0.34, '#55636c'); P3.block(0, base.y, base.z + 0.18, 1.5, 0.85, 0.2, '#c9962f'); P3.use('steel'); for (const i of [-1, 1]) for (const j of [-1, 1]) P3.stud(i * 1.08, base.y + j * 0.5, base.z + 0.2, 0.18, 0.18, 0.12, '#e3e8ea')
  for (const s of [-1, 1]) P3.drum(s * 0.42, (base.y + low) / 2, base.z + reach / 2, 0.17, Math.hypot(reach, base.y - low), 0.17, '#c5ccce', 1, 0, 0, Math.PI / 2 + Math.atan2(base.y - low, reach))
  P3.use('sheet', 8); P3.drum(0, low, z, 0.42, 1.1, 0.42, '#6d7c86', 1, 0, Math.PI / 2)
  return gun(crowd, portal, { x: 0, y: low + 0.25, z: z + 0.25 }, { x: to.x, y: to.y, z: lerpZ(z + 6, to.z, out) }, 5.2, charge, colors, time)
}
const lerpZ = (a, b, k) => a + (b - a) * ease(clamp(k, 0, 1))
/** How wide the hole is s seconds after the shot: it springs open, a little too much, and settles. */
export const opening = (s, r) => { const v = ramp(s, ...SHOT.open), b = v - 1; return s < SHOT.open[0] ? 0 : r * (1 + 2.4 * b * b * b + 1.4 * b * b) }
/** How far down somebody is s seconds after the shot. */
export const fallen = (s, wait = 0) => { const f = Math.max(0, s - SHOT.drop - wait); return 15 * f * f + 1.2 * f }
