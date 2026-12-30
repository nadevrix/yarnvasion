// What everything is made of: real photographed materials wrapped around simple blocks. One sun and one small shadow map light it all.
import * as T from 'three'
import { mergeVertices, mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import NAMES from './materials.json'
import { ROOM_TONE } from './config.js'

export const LAYER = Object.fromEntries(NAMES.map((n, i) => [n, i]))
// How many times each photo repeats per metre.
const TIGHT = { skin: 1.7, cotton: 1.9, denim: 2.4, leather: 2.2, hair: 1.6, croc: 1.7, knit: 2.0, wool: 1.7, rock: 0.42, lava: 0.3, steel: 0.62, ice: 0.34, pizza: 0.1, candy: 0.42, cliff: 0.3, mud: 0.34, wood: 0.36, card: 0.8, water: 0.15, brick: 0.36, tiles: 0.24, sheet: 0.36, snow: 0.4, bark: 0.55, horn: 1.6, plain: 1 }
export const tight = (name) => TIGHT[name] ?? 1
// How each material takes the light: [shine, how tight the shine is, how much sky it mirrors]. Cloth and skin barely shine; metal, ice and sugar do.
const LIGHT = { horn: [0.95, 80, 0.30], skin: [0.05, 12, 0.10], leather: [0.22, 24, 0.12], croc: [0.30, 26, 0.16], hair: [0.12, 16, 0.10], rock: [0.04, 10, 0.03], steel: [0.55, 34, 0.55], sheet: [0.45, 30, 0.42], ice: [0.75, 60, 0.50], snow: [0.10, 12, 0.10], candy: [0.75, 70, 0.28], pizza: [0.16, 18, 0.05], wood: [0.12, 18, 0.07], tiles: [0.35, 46, 0.22], card: [0.02, 8, 0.02], plain: [0.45, 40, 0.18], cotton: [0, 8, 0.05], denim: [0, 8, 0.05], knit: [0, 8, 0.06] }
const light = { value: NAMES.map((n) => new T.Vector3(...(LIGHT[n] || [0.05, 12, 0.04]))) }
// How round the edges of a block come out of each material.
const EDGE = { card: 0.015, wood: 0.05, steel: 0.035, sheet: 0.06, rock: 0.09, cliff: 0.13, ice: 0.12, snow: 0.2, candy: 0.3, tiles: 0.03, cotton: 0.02 }

// scan: a line that sweeps the world when the simulation loads a new test. Behind it everything is real, ahead it is only a grid.
export const scan = { z: { value: 99 }, on: { value: 0 }, tint: { value: new T.Color('#8dffea') }, fog: { value: new T.Color('#ffffff') } }
// Where the floor is missing: x, the height below which nothing is drawn, z, and how wide. See portal.js.
export const hole = { value: new T.Vector4(0, 0, 0, 0) }
const photos = { value: null }

// ---- The look of the film: this is what the scientists see on their old monitor.
// Colours lean towards one tone per world, shadows close, the corners go dark and there is a little grain. It is done inside every material, so it costs no extra pass.
export const film = { tone: { value: new T.Vector4(1, 1, 1, 0) }, view: { value: new T.Vector3(1, 1, 0) } }
// The lab is not part of the simulation: whatever stands inside its walls keeps its own light and colours, and the sweep goes past it.
export const lab = { tone: { value: new T.Vector4(...ROOM_TONE) }, sun: { value: new T.Vector3(1, 1, 1) } }
T.ShaderChunk.colorspace_pars_fragment += `
uniform vec4 uTone; uniform vec3 uView; vec4 tint4; bool outside=false;
vec3 developed(vec3 c){
  if(!outside) tint4=uTone; float l=dot(c,vec3(.30,.59,.11)); c=mix(c,l*tint4.rgb,tint4.a);
  c=clamp(c,0.,1.); c=mix(c,c*c*(3.-2.*c),.47); c*=mix(tint4.rgb,vec3(1.),smoothstep(.0,.55,l))*.5+.5; c=max(vec3(0.),mix(vec3(dot(c,vec3(.30,.59,.11))),c,1.12));
  vec2 q=gl_FragCoord.xy/uView.xy-vec2(.5,.54); q.x*=.92; c*=1.-.46*smoothstep(.10,.44,dot(q,q));
  float n=fract(sin(dot(floor(gl_FragCoord.xy*.7)+uView.z,vec2(12.9898,78.233)))*43758.5453); return c+(n-.5)*.042*(1.-.6*l);
}`
T.ShaderChunk.colorspace_fragment += '\n#ifdef FILM\n gl_FragColor.rgb=developed(gl_FragColor.rgb);\n#endif\n'

/** The photos travel as one tall picture and become one layered texture. */
export async function loadMaterials(url) {
  const img = await createImageBitmap(await (await fetch(url)).blob()), G = 16, cell = img.width, size = cell - 2 * G, n = img.height / cell   // each photo comes with a margin
  const cv = document.createElement('canvas'); cv.width = size; cv.height = size * n
  const g = cv.getContext('2d', { willReadFrequently: true }); for (let i = 0; i < n; i++) g.drawImage(img, G, i * cell + G, size, size, 0, i * size, size, size); img.close()
  const tex = new T.DataArrayTexture(new Uint8Array(g.getImageData(0, 0, size, size * n).data.buffer), size, size, n)
  Object.assign(tex, { colorSpace: T.SRGBColorSpace, wrapS: T.RepeatWrapping, wrapT: T.RepeatWrapping, minFilter: T.LinearMipmapLinearFilter, magFilter: T.LinearFilter, generateMipmaps: true, anisotropy: 4, needsUpdate: true })
  tex.onUpdate = () => { tex.image.data = tex.onUpdate = null }   // once the graphics card has them, 27 MB of copy are of no use. If it ever loses them, main.js asks for them again
  photos.value = tex
  // The few that signs and plates are painted with: only their light and dark, so they can be dyed.
  for (const name of ['wool', 'sheet']) {
    const c = document.createElement('canvas'), d = c.getContext('2d'); c.width = c.height = size / 2; d.drawImage(cv, 0, LAYER[name] * size, size, size, 0, 0, size / 2, size / 2)
    const px = d.getImageData(0, 0, size / 2, size / 2), v = px.data; let sum = 0; for (let i = 0; i < v.length; i += 4) sum += v[i] = v[i] * 0.3 + v[i + 1] * 0.59 + v[i + 2] * 0.11
    const mid = sum / (v.length / 4); for (let i = 0; i < v.length; i += 4) v[i] = v[i + 1] = v[i + 2] = Math.min(255, Math.max(0, 200 + (v[i] - mid) * (name === 'wool' ? 1.9 : 1.5))); d.putImageData(px, 0, 0); swatches[name] = c
  }
  cv.width = 0; return tex
}
const swatches = {}, dyed = new Map()
/** A real material as paint for a canvas, dyed and at any size. */
export function paint(g, name, hex, k = 1) {
  const key = name + hex; let c = dyed.get(key)
  if (!c) { c = document.createElement('canvas'); const d = c.getContext('2d'), s = swatches[name]; c.width = c.height = s.width; d.drawImage(s, 0, 0); d.globalCompositeOperation = 'multiply'; d.fillStyle = hex; d.fillRect(0, 0, c.width, c.height); dyed.set(key, c) }
  const p = g.createPattern(c, 'repeat'); p.setTransform(new DOMMatrix().scale(k)); return p
}
export const photoUniform = photos

const RESIZE = 'float thin=min(aSize.x,min(aSize.y,aSize.z)),rr=min(aSize.w,thin*.495);\nvec3 transformed=position*(aSize.xyz*.5-rr)+normal*rr;'
// People: each vertex follows two bones whose matrices wait in a small float texture, one row per person.
const BONES = `attribute vec4 aBone; uniform highp sampler2D uPose; uniform float uColors;
bool bare(){ return aBone.x>5.5&&texelFetch(uPose,ivec2(int(uColors)+6,gl_InstanceID),0).a<0.; }
mat4 boneOf(float b){ int y=gl_InstanceID,x=int(b+.5)*3; vec4 i=texelFetch(uPose,ivec2(x,y),0),j=texelFetch(uPose,ivec2(x+1,y),0),k=texelFetch(uPose,ivec2(x+2,y),0); return mat4(i.x,j.x,k.x,0.,i.y,j.y,k.y,0.,i.z,j.z,k.z,0.,i.w,j.w,k.w,1.); }
// A skirt (6) hangs from the hips and is carried by both thighs, more and more towards the hem, so no leg ever comes through it.
mat4 poseOf(){ if(aBone.x>5.5) return boneOf(0.)*(1.-aBone.y)+(boneOf(7.)*aBone.w+boneOf(10.)*(1.-aBone.w))*aBone.y; return boneOf(aBone.y)*aBone.w+boneOf(aBone.z)*(1.-aBone.w); }`

// The photo of the pizza only knows how it looks from above. Where a slice is cut you see base, crumb, tomato and cheese, and around it a rim of toasted bread.
const BAKED = `
  if(floor(vMat.x+.5)==${LAYER.pizza}.&&vMat.y<0.){
    vec2 c=vP.xz-.5,o=vec2(cos(vMat.z)*vO.x-sin(vMat.z)*vO.z,sin(vMat.z)*vO.x+cos(vMat.z)*vO.z); float r=length(c),side=1.-smoothstep(.45,.8,abs(normalize(vO).y)),cut=side*(1.-smoothstep(.3,.7,abs(dot(o,c/max(r,.001)))));
    vec2 q=cut>.5?vec2(r*8.4,vP.y*.62):vec2(atan(c.y,c.x)*4.2,atan((vP.y-.5)*.62,(r-.448)*8.4)*.36); vec3 crumb=texture(uPhotos,vec3(q*.95,${LAYER.snow}.)).rgb,spots=texture(uPhotos,vec3(q*.33+.37,${LAYER.rock}.)).rgb;
    float h=vP.y+(crumb.g-.4)*.22+(spots.g-.4)*.05;
    vec3 rim=crumb*mix(vec3(1.75,1.02,.42),vec3(.72,.34,.13),clamp(smoothstep(.36,.20,spots.g)*.75+smoothstep(.34,.02,vP.y)*.8,0.,1.));
    vec3 inside=crumb*mix(vec3(.80,.42,.17),mix(vec3(2.75,2.30,1.62),mix(vec3(1.7,.26,.10),vec3(2.6,1.65,.55),smoothstep(.80,.83,h)),smoothstep(.72,.75,h)),smoothstep(.10,.17,h)); inside=mix(inside,rim,smoothstep(.462,.482,r));
    pic=mix(mix(pic,rim,max(smoothstep(.432,.452,r),side)),inside,step(.5,cut));
  }`

// Hair under something: a closed hat (aMat.w = 1) lays it flat, a crown (2) only gathers it, so it comes out through the top, and what sits on top of the head, a cone or a box (3), cuts it level and leaves the sides alone. Heights are measured from the neck.
const PRESS = `vec3 transformed=position;
        if(aMat.w>2.5){ float e=length(position.xz/vec2(.292,.268)),k=smoothstep(.33,.43,position.y); if(e>1.12) transformed.xz*=mix(1.,1.12/e,k); transformed.y=min(transformed.y,.440); }
        else if(aMat.w>.5){ float crown=step(1.5,aMat.w),k=smoothstep(mix(.366,.375,crown),mix(.402,.420,crown),position.y),e=length(position.xz/mix(vec2(.262,.236),vec2(.234),crown));
          if(e>1.) transformed.xz*=mix(1.,1./e,k); if(crown<.5) transformed.y=min(transformed.y,.438); }`

/** kind: 'box' (resizable block), 'shape' (stretched piece), 'person' (skinned), 'worn' (what people have on), or 'glow' (a resizable block that shines). */
export function matter(kind, pose) {
  const glow = kind === 'glow', sized = glow || kind === 'box', person = kind === 'person', real = person || kind === 'worn'   // people were kidnapped, not simulated: the sweep never touches them
  const m = glow ? new T.MeshBasicMaterial() : new T.MeshLambertMaterial()
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { uScan: scan.z, uOn: scan.on, uTint: scan.tint, uFog: scan.fog, uHole: hole, uPhotos: photos, uLight: light, uTone: film.tone, uView: film.view, uLabTone: lab.tone, uLabSun: lab.sun }, pose || {})
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>
        varying vec3 vAt,vP,vO; varying vec4 vMat; varying float vLow;
        ${sized ? 'attribute vec4 aSize;' : ''} ${person ? `${BONES}\nvarying vec3 vDye;` : 'attribute vec4 aMat;'}`)
      .replace('#include <beginnormal_vertex>', person ? 'mat4 pose=poseOf(); vec3 objectNormal=mat3(pose)*normal;' : '#include <beginnormal_vertex>')
      .replace('#include <begin_vertex>', sized ? RESIZE : person ? 'vec3 transformed=bare()?vec3(0.,-99.,0.):(pose*vec4(position,1.)).xyz;' : kind === 'worn' ? PRESS : '#include <begin_vertex>')
      .replace('#include <project_vertex>', `#include <project_vertex>
        vAt=(modelMatrix*instanceMatrix*vec4(transformed,1.)).xyz; vO=normal;
        ${person ? `
        vec4 dye=texelFetch(uPose,ivec2(int(uColors)+int(aBone.x+.5),gl_InstanceID),0); vDye=dye.rgb;
        float lay=floor(dye.a+.001); vMat=vec4(lay,fract(dye.a+.001)*10.,0.,0.); vP=position; vLow=0.;` : `
        vMat=aMat; float ca=cos(aMat.z),sa=sin(aMat.z);
        vP=aMat.y<0.?vec3(ca*transformed.x-sa*transformed.z,transformed.y,sa*transformed.x+ca*transformed.z)+.5:transformed*vec3(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz),length(instanceMatrix[2].xyz))+vec3(aMat.z,0.,aMat.w);
        vLow=${sized ? 'clamp((aSize.y*.5-transformed.y)/max(aSize.y,.01),0.,1.)' : '0.'};`}`)
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vAt,vP,vO; varying vec4 vMat; varying float vLow; ${person ? 'varying vec3 vDye;' : ''}
        uniform float uScan,uOn; uniform vec4 uHole; uniform vec3 uTint,uFog,uLabSun; uniform vec4 uLabTone; uniform highp sampler2DArray uPhotos; uniform vec3 uLight[${NAMES.length}];
        // The photo is projected from three sides and the side that faces the surface wins.
        vec3 photo(vec3 p,vec3 n,float k){ vec3 w=pow(abs(n),vec3(7.)); w/=w.x+w.y+w.z; return texture(uPhotos,vec3(p.zy,k)).rgb*w.x+texture(uPhotos,vec3(p.xz,k)).rgb*w.y+texture(uPhotos,vec3(p.x,-p.y,k)).rgb*w.z; }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        ${real || glow ? '' : 'if(uHole.w>0.&&vAt.y<uHole.y&&distance(vAt.xz,uHole.xz)<uHole.w) discard;'}
        outside=abs(vAt.x)<4.95&&vAt.y<3.4&&(vAt.z<-10.15?vAt.y>-2.3:vAt.z<-9.6&&vAt.y>.7); if(outside) tint4=uLabTone;
        ${person ? 'diffuseColor.rgb=vDye;' : ''} ${glow ? 'float bump=0.;' : 'vec3 pic=photo(vP*abs(vMat.y),normalize(vO),floor(vMat.x+.5)); ' + (kind === 'shape' ? BAKED : '') + ' float bump=dot(pic,vec3(.33)); diffuseColor.rgb*=pic*2.5;'}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        { // Light and dark in the photo become relief.
          vec3 sx=dFdx(-vViewPosition),sy=dFdy(-vViewPosition),r1=cross(sy,normal),r2=cross(normal,sx); float det=dot(sx,r1);
          vec3 g=sign(det)*(dFdx(bump)*r1+dFdy(bump)*r2)*(floor(vMat.x+.5)==${LAYER.horn}.?.0015:floor(vMat.x+.5)==${LAYER.wool}.?.022:${person ? '.011' : '.026'}); normal=normalize(abs(det)*normal-g);
        }`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        if(outside){ reflectedLight.directDiffuse*=uLabSun; reflectedLight.indirectDiffuse=mix(vec3(.30,.31,.29),vec3(.86,.95,.98),dot(normal,normalize((viewMatrix*vec4(0.,1.,0.,0.)).xyz))*.5+.5)*1.15*RECIPROCAL_PI*diffuseColor.rgb; }`)
      .replace('#include <opaque_fragment>', `
        vec3 mist=outside?vec3(.29,.37,.40):uFog;
        ${glow ? 'outgoingLight*=1.25;' : `outgoingLight*=1.-vLow*.30;
        { vec3 mt=uLight[int(vMat.x+.5)],eye=normalize(vViewPosition),sunny=directionalLights[0].direction; float lit=smoothstep(.0,.45,dot(outgoingLight,vec3(.33))/max(.02,dot(diffuseColor.rgb,vec3(.33))));
          float edge=pow(1.-max(dot(normal,eye),0.),3.); vec3 up=normalize((viewMatrix*vec4(0.,1.,0.,0.)).xyz),mir=reflect(-eye,normal); float h=dot(mir,up);
          vec3 around=mix(mist*.35,mix(mist,vec3(1.),.45),smoothstep(-.25,.65,h));
          outgoingLight=mix(outgoingLight,around*mix(vec3(1.),diffuseColor.rgb*2.,step(.4,mt.z)*.6),mt.z*(.28+.72*edge));
          outgoingLight+=mt.x*pow(max(dot(normal,normalize(eye+sunny)),0.),mt.y)*lit; }
        if(abs(vMat.x-${LAYER.lava}.)<.5) outgoingLight=diffuseColor.rgb*1.5;
        // Loose fibres catch the light around the outline of anything knitted.
        if(floor(vMat.x+.5)==${LAYER.wool}.) outgoingLight+=diffuseColor.rgb*pow(1.-max(dot(normal,normalize(vViewPosition)),0.),2.)*.55;`}
        ${person || glow ? '' : `// A piece the simulation is adding or deleting: it breaks into small cells with bright edges.
        float gone=(vMat.x-floor(vMat.x+.5))/.49;
        if(gone>.004){ vec3 at=vAt*5.2+.017; float n=fract(sin(dot(floor(at),vec3(12.99,78.23,37.72)))*43758.5); if(n<gone) discard;
          vec3 w=abs(fract(at)-.5); outgoingLight=mix(outgoingLight,uTint*1.15,max(smoothstep(.24,.0,n-gone),smoothstep(.40,.48,max(w.x,max(w.y,w.z)))*.75)*smoothstep(.0,.12,gone)); }`}
        if(!outside) outgoingLight=mix(outgoingLight,uFog,smoothstep(-10.,-36.,vAt.z)*.7);
        if(uOn>.5&&!outside&&${real ? 'false' : 'true'}){
          vec3 g=abs(fract(vAt*1.5+vec3(.13,.29,.13))-.5); float l=smoothstep(.44,.48,max(g.x,max(g.y,g.z)));   // not loaded yet
          outgoingLight=vAt.z>uScan?mix(vec3(.02,.05,.07),uTint,l):outgoingLight+uTint*smoothstep(1.1,0.,uScan-vAt.z)*.9;
        }
        #include <opaque_fragment>`)
  }
  m.defines = { ...m.defines, FILM: 1 }
  m.customProgramCacheKey = () => `matter-${kind}`
  return m
}
/** Resized blocks and bent people need the same maths when they are drawn into the shadow. */
export function shadowOf(kind, pose) {
  const m = new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking }), person = kind === 'person'
  m.onBeforeCompile = (s) => { Object.assign(s.uniforms, pose || {}); s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${person ? BONES : kind === 'worn' ? 'attribute vec4 aMat;' : 'attribute vec4 aSize;'}`).replace('#include <begin_vertex>', person ? 'vec3 transformed=bare()?vec3(0.,-99.,0.):(poseOf()*vec4(position,1.)).xyz;' : kind === 'worn' ? PRESS : RESIZE) }
  m.customProgramCacheKey = () => `shadow-${kind}`
  return m
}

// A block with a thin bevel. position holds which corner a point belongs to (-1, 1) and normal its direction there; the shader does the rest.
function boxGeo() {
  const line = [[-1, 1], [-1, 0.66], [-1, 0.33], [-1, 0], [1, 0], [1, 0.33], [1, 0.66], [1, 1]], n = line.length, pos = [], nor = [], idx = []
  for (let axis = 0; axis < 3; axis++) for (const face of [-1, 1]) {
    const u = (axis + 1) % 3, v = (axis + 2) % 3, from = pos.length / 3
    for (const [su, au] of line) for (const [sv, av] of line) {
      const c = [0, 0, 0], d = [0, 0, 0]; c[axis] = face; c[u] = su; c[v] = sv; d[axis] = face; d[u] = su * Math.tan(au * Math.PI / 4); d[v] = sv * Math.tan(av * Math.PI / 4)
      const l = Math.hypot(...d); pos.push(...c); nor.push(...d.map((k) => k / l))
    }
    for (let i = 0; i < n - 1; i++) for (let j = 0; j < n - 1; j++) { const a = from + i * n + j, b = a + n; idx.push(...(face > 0 ? [a, b, a + 1, b, b + 1, a + 1] : [a, a + 1, b, b, a + 1, b + 1])) }
  }
  const g = new T.BufferGeometry(); g.setIndex(idx)
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(nor, 3)); return g
}
const turned = (profile, sides = 36) => new T.LatheGeometry(profile.map(([x, y]) => new T.Vector2(x, y)), sides)
const drumGeo = () => turned([[0, -0.5], [0.46, -0.5], [0.485, -0.49], [0.5, -0.46], [0.5, -0.46], [0.5, 0.46], [0.5, 0.46], [0.485, 0.49], [0.46, 0.5], [0.46, 0.5], [0, 0.5]])
const barrelGeo = () => turned([[0, -0.5], [0.38, -0.5], [0.38, -0.5], [0.40, -0.5], [0.455, -0.28], [0.49, -0.1], [0.5, 0], [0.49, 0.1], [0.455, 0.28], [0.40, 0.5], [0.38, 0.5], [0.38, 0.47], [0, 0.47]], 28).rotateZ(-Math.PI / 2)   // lying along x, so the grain of the photo follows the staves
const coneGeo = () => turned([[0, -0.5], [0.46, -0.5], [0.5, -0.46], [0.07, 0.44], [0.04, 0.49], [0, 0.5]], 28)
const tubeGeo = () => turned([[0.44, -0.5], [0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [0.5, 0.5], [0.44, 0.5], [0.44, 0.5], [0.44, -0.5]], 40)
/** One eighth of a pizza, from angle 0 to 45 degrees, with a raised crust and both cut sides. */
const sliceGeo = () => {
  const line = [[0, 0.40], [0.42, 0.40], [0.44, 0.46], [0.462, 0.5], [0.488, 0.42], [0.5, 0.15], [0.488, -0.3], [0.45, -0.5], [0, -0.5]], round = new T.LatheGeometry(line.map(([x, y]) => new T.Vector2(x, y)).reverse(), 9, Math.PI / 4, Math.PI / 4)
  round.deleteAttribute('uv'); const parts = [round.toNonIndexed()]
  for (const [a, flip] of [[0, 1], [Math.PI / 4, 0]]) {
    const pos = [], nor = [], c = Math.cos(a), d = Math.sin(a), n = flip ? [d, 0, -c] : [-d, 0, c]
    for (let i = 1; i < line.length - 1; i++) for (const [x, y] of flip ? [line[0], line[i], line[i + 1]] : [line[0], line[i + 1], line[i]]) { pos.push(x * c, y, x * d); nor.push(...n) }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(nor, 3)); parts.push(g)
  }
  return mergeGeometries(parts)
}
/** A boulder: a ball pushed in and out by a few waves, so no side is flat or equal. */
const rockGeo = () => {
  const g = new T.IcosahedronGeometry(0.5, 4); g.deleteAttribute('uv'); g.deleteAttribute('normal'); const p = g.attributes.position, v = new T.Vector3()
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); const { x, y, z } = v.clone().multiplyScalar(2), k = 1 + 0.13 * Math.sin(3.1 * x + 1.7 * y) + 0.11 * Math.sin(4.3 * z - 2.2 * x + 1) + 0.07 * Math.sin(7.7 * y + 5.1 * z) + 0.05 * Math.sin(11 * x + 9 * z); v.multiplyScalar(k); v.y = Math.max(v.y, -0.42); p.setXYZ(i, v.x, v.y, v.z) }
  const m = mergeVertices(g, 1e-4); m.computeVertexNormals(); return m
}

/** A ball of yarn: strands wound in bundles that cross each other. */
const skeinGeo = () => {
  const parts = [new T.SphereGeometry(0.43, 12, 8)]
  ;[[0.3, 0, 0.2], [1.45, 0.5, 0.3], [0.5, 1.2, 1.35], [1.1, -0.7, -0.9]].forEach(([x, y, z], i) => {
    const R = 0.438 + i * 0.010
    for (let k = -1.5 - (i ? 0 : 1); k < 2 + (i ? 0 : 1); k++) { const h = k * 0.084, t = new T.TorusGeometry(Math.sqrt(R * R - h * h), 0.046, 4, 18); t.translate(0, 0, h); parts.push(t.applyMatrix4(new T.Matrix4().makeRotationFromEuler(new T.Euler(x, y, z)))) }
  })
  for (const p of parts) p.deleteAttribute('uv'); return mergeGeometries(parts)
}

/** Small things that come by the dozen are made of few faces: a bolt, a coat button and the crossed thread that holds it. */
const coatGeo = () => turned([[0, -0.5], [0.46, -0.5], [0.5, -0.3], [0.5, 0.3], [0.46, 0.5], [0.38, 0.5], [0.33, 0.25], [0, 0.25]], 20)
const crossGeo = () => { const parts = [-1, 1].map((k) => new T.BoxGeometry(1, 0.2, 0.24).applyMatrix4(new T.Matrix4().makeRotationY(k * 0.785))); for (const p of parts) p.deleteAttribute('uv'); return mergeGeometries(parts) }

const SPIN = new T.Quaternion(), P = new T.Vector3(), UP = new T.Vector3(0, 1, 0), STAND = new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 0, 1), Math.PI / 2), LAID = STAND.clone().invert()
const M = new T.Matrix4(), TURN = new T.Matrix4(), Q = new T.Quaternion(), E = new T.Euler(), V = new T.Vector3(), S = new T.Vector3(), C = new T.Color()
const cache = new Map()
export const tone = (hex) => { if (hex?.isColor) return hex; let c = cache.get(hex); if (!c) cache.set(hex, (c = new T.Color(hex))); return c }

export class Pool {
  constructor(scene, geo, kind, max, cast = true) {
    const sized = kind === 'box' || kind === 'glow'
    this.mesh = new T.InstancedMesh(geo, matter(kind), max); this.mesh.frustumCulled = false; this.mesh.count = 0; this.mesh.castShadow = this.mesh.receiveShadow = cast; if ((sized || kind === 'worn') && cast) this.mesh.customDepthMaterial = shadowOf(kind); this.max = max; this.n = 0
    this.mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
    this.mesh.setColorAt(0, C.set(1, 1, 1)); this.mesh.instanceColor.setUsage(T.DynamicDrawUsage)
    this.mat = new T.InstancedBufferAttribute(new Float32Array(max * 4), 4).setUsage(T.DynamicDrawUsage); geo.setAttribute('aMat', this.mat)
    if (sized) { this.size = new T.InstancedBufferAttribute(new Float32Array(max * 4), 4).setUsage(T.DynamicDrawUsage); geo.setAttribute('aSize', this.size) }
    scene.add(this.mesh)
  }
  put(matrix, color, brush, size) { const gone = brush[5] || 0; if (this.n >= this.max || gone >= 1) return; this.mesh.setMatrixAt(this.n, matrix); this.mesh.setColorAt(this.n, tone(color)); this.mat.setXYZW(this.n, brush[0] + gone * 0.49, brush[1], brush[2], brush[3]); if (size) this.size.setXYZW(this.n, size.x, size.y, size.z, brush[4] ?? 0.05); this.n++ }
  /** Only what is used this frame travels to the graphics card. */
  flush() {
    const n = this.n; this.mesh.count = n; this.mesh.visible = n > 0; this.n = 0; if (!n) return
    for (const a of [this.mesh.instanceMatrix, this.mesh.instanceColor, this.mat, this.size]) if (a) { a.clearUpdateRanges(); a.addUpdateRange(0, n * a.itemSize); a.needsUpdate = true }
  }
}

/** Every solid thing on screen is one of a few shapes, refilled each frame. Changing the whole world costs nothing. */
/** The hull of a rowing boat, 1 long: open on top, three overlapping planks on each side, bow and stern a little higher. */
function hullGeo() {
  const pos = [], idx = [], N = 22, side = [[0, 0], [0.34, 0.05], [0.62, 0.17], [0.65, 0.17], [0.80, 0.42], [0.835, 0.42], [0.93, 0.70], [0.965, 0.70], [1, 1], [1.05, 1.05], [0.90, 1.05], [0.86, 0.98], [0.80, 0.68], [0.60, 0.57], [0, 0.55]]
  const loop = [...side.map(([a, b]) => [a, b]), ...side.slice(1, -1).reverse().map(([a, b]) => [-a, b])], n = loop.length
  for (let i = 0; i <= N; i++) {
    const s = -1 + 2 * i / N, e = Math.abs(s), wide = 0.205 * Math.pow(Math.max(0.0004, 1 - Math.pow(e, 2.7)), 0.62) + 0.006, low = -0.13 + 0.10 * Math.pow(e, 3.2), high = 0.10 + 0.085 * e * e * e
    // Towards the ends the wood closes in: the inside gets shorter than the outside.
    loop.forEach(([a, b], j) => { const inner = j >= 11 && j <= n - 11 + 1; pos.push(s * (inner ? 0.465 : 0.5) * (1 + 0.05 * b * e), low + (high - low) * b, a * wide * (inner && e > 0.9 ? 0.4 : 1)) })
  }
  for (let i = 0; i < N; i++) for (let j = 0; j < n; j++) { const a = i * n + j, b = i * n + (j + 1) % n; idx.push(a, a + n, b, b, a + n, b + n) }
  for (const [at, flip] of [[0, 0], [N * n, 1]]) for (let j = 1; j < n - 1; j++) idx.push(at, at + (flip ? j + 1 : j), at + (flip ? j : j + 1))
  return shaped(pos, idx)
}
/** Both sails of the boat, full of wind and with a real back: the big one over the boom and the small one towards the bow. Measured from the mast. */
function sailGeo() {
  const pos = [], idx = [], N = 10, w = N + 1, q = w * w
  for (const [dir, x0, y0, long, tall, deep] of [[-1, -0.04, 0.80, 1.60, 2.35, 0.36], [1, 0.06, 0.60, 1.42, 2.15, 0.27]]) {
    const at = pos.length / 3
    for (const back of [0, 1]) for (let i = 0; i <= N; i++) for (let j = 0; j <= N; j++) { const v = i / N, u = j / N, free = long * (1 - v) * (1 + 0.10 * Math.sin(v * Math.PI)); pos.push(x0 + dir * u * free, y0 + v * tall - (dir > 0 ? 0.10 * u * (1 - v) : 0), deep * Math.sin(Math.min(1, u * 1.15) * Math.PI * 0.86) * Math.sin(Math.PI * (0.10 + 0.86 * v)) * (1 - 0.35 * v) + (back ? -0.014 : 0.014)) }
    for (const back of [0, 1]) for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) { const c = at + back * q + i * w + j; for (const [d, e, f] of [[c, c + 1, c + w], [c + 1, c + w + 1, c + w]]) (dir > 0) !== !!back ? idx.push(d, e, f) : idx.push(d, f, e) }
  }
  return shaped(pos, idx)
}
function shaped(pos, idx) { const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); return g }
/** The rail around the side of the laser platform, drawn at real size: first the plate it is bolted to, with its brackets, then the two rings the carts hold on to. */
const RINGS = [-0.20, -0.52], WALL = 4.10
const ring = (list) => new T.LatheGeometry(list.map(([x, y]) => new T.Vector2(x, y)), 72)
const joined = (parts) => mergeGeometries(parts.map((g) => { g.deleteAttribute('uv'); return g }))
const bedGeo = () => { const parts = [ring([[WALL - 0.02, -0.60], [WALL + 0.03, -0.60], [WALL + 0.03, -0.60], [WALL + 0.03, -0.12], [WALL + 0.03, -0.12], [WALL - 0.02, -0.12]])]; for (let i = 0; i < 48; i++) parts.push(new T.BoxGeometry(0.07, 0.40, 0.11).translate(WALL + 0.045, -0.36, 0).rotateY(i / 48 * Math.PI * 2)); return joined(parts) }
const railGeo = () => joined(RINGS.map((y) => ring([[WALL, y - 0.045], [WALL + 0.10, y - 0.045], [WALL + 0.10, y - 0.045], [WALL + 0.125, y - 0.02], [WALL + 0.125, y + 0.02], [WALL + 0.10, y + 0.045], [WALL + 0.10, y + 0.045], [WALL, y + 0.045]])))

/** The side of a volcano, 1 wide and 1 high: a is the way round, v goes from the foot (0) to the rim (1). Steep on top, spread out below, with gullies the rain has cut. The rim is broken at the front, where the lava comes out. */
const slope = (a, v, out = 0) => {
  const front = Math.exp(-((Math.sin((a - Math.PI / 2) / 2) * 2) ** 2) * 9), bend = a + 0.22 * Math.sin(v * 5 + a), low = 1 - v
  const cut = 0.55 * Math.abs(Math.sin(bend * 3.5 + 0.6)) + 0.30 * Math.abs(Math.sin(bend * 6 + 2 + v * 1.5)) + 0.15 * Math.sin(bend * 11 + v * 9), r = (0.135 + 0.365 * Math.pow(low, 1.55)) * (0.86 + 0.26 * cut * Math.min(1, low * 4 + 0.15)) * (1 + 0.04 * Math.sin(v * 21 + 3 * a)) + out
  return [r * Math.cos(a), -0.5 + v * (0.95 + 0.018 * Math.sin(2 * a + 1) + 0.016 * Math.sin(5 * a) + 0.012 * Math.sin(9 * a + 2) - 0.10 * front * v ** 8) + out * 0.5, r * Math.sin(a)]
}
function peakGeo() {
  const pos = [], idx = [], N = 40, rows = [0, 0.06, 0.14, 0.23, 0.33, 0.43, 0.53, 0.63, 0.73, 0.82, 0.90, 0.96, 1]
  for (const v of rows) for (let i = 0; i < N; i++) pos.push(...slope(i / N * Math.PI * 2, v))
  for (const [k, d] of [[0.84, 0.015], [0.70, 0.15]]) for (let i = 0; i < N; i++) { const [x, y, z] = slope(i / N * Math.PI * 2, 1); pos.push(x * k, y - d, z * k) }
  for (let j = 0; j < rows.length + 1; j++) for (let i = 0; i < N; i++) { const c = j * N + i, d = j * N + (i + 1) % N; idx.push(c, c + N, d, d, c + N, d + N) }
  return shaped(pos, idx)
}
/** What is molten in it: the lake inside the crater and three streams that follow the gullies down, thinner and thinner. */
function flowGeo() {
  const pos = [0, 0.375, 0], idx = [], N = 20
  for (let i = 0; i < N; i++) { const a = i / N * Math.PI * 2; pos.push(0.112 * Math.cos(a), 0.37, 0.112 * Math.sin(a)); idx.push(0, 1 + (i + 1) % N, 1 + i) }
  for (const [a0, turn, from, to, wide] of [[1.57, 0.30, 1.0, 0, 0.056], [1.66, 0.85, 0.80, 0.06, 0.030], [1.46, -0.80, 0.70, 0.0, 0.034]]) {
    const at = pos.length / 3, L = 18, W = 4
    for (let i = 0; i <= L; i++) for (let j = 0; j <= W; j++) { const u = i / L, v = from + (to - from) * u, k = j / W * 2 - 1, r = 0.135 + 0.365 * Math.pow(1 - v, 1.55), w = wide * (0.75 + 0.9 * u + 0.35 * Math.sin(u * 13 + a0 * 9)); pos.push(...slope(a0 + turn * u * (0.6 + 0.4 * u) + 0.07 * Math.sin(u * 9 + a0 * 5) + k * w / r * 0.5, v, 0.010 * (1 - k * k * 1.5))) }
    for (let i = 0; i < L; i++) for (let j = 0; j < W; j++) { const c = at + i * (W + 1) + j, d = c + W + 1; idx.push(c, c + 1, d, d, c + 1, d + 1) }
  }
  return shaped(pos, idx)
}
export class Shapes {
  constructor(scene) {
    this.pools = [
      (this.boxes = new Pool(scene, boxGeo(), 'box', 320)), (this.drums = new Pool(scene, drumGeo(), 'shape', 220)), (this.cones = new Pool(scene, coneGeo(), 'shape', 40)), (this.balls = new Pool(scene, new T.SphereGeometry(0.5, 22, 14), 'shape', 110)),
      (this.barrels = new Pool(scene, barrelGeo(), 'shape', 40)), (this.rocks = new Pool(scene, rockGeo(), 'shape', 180)), (this.hooks = new Pool(scene, new T.TorusGeometry(0.4, 0.1, 12, 20, Math.PI), 'shape', 24)), (this.hoops = new Pool(scene, new T.TorusGeometry(0.44, 0.06, 10, 32), 'shape', 90)),
      (this.tubes = new Pool(scene, tubeGeo(), 'shape', 16)), (this.slices = new Pool(scene, sliceGeo(), 'shape', 8)), (this.skeins = new Pool(scene, skeinGeo(), 'shape', 10)),
      (this.studs = new Pool(scene, new T.SphereGeometry(0.5, 10, 6), 'shape', 90)), (this.coats = new Pool(scene, coatGeo(), 'shape', 16)), (this.crosses = new Pool(scene, crossGeo(), 'shape', 16)),
      (this.hulls = new Pool(scene, hullGeo(), 'shape', 6)), (this.sails = new Pool(scene, sailGeo(), 'shape', 12)),
      (this.beds = new Pool(scene, bedGeo(), 'shape', 1)), (this.rails = new Pool(scene, railGeo(), 'shape', 1)),
      (this.peaks = new Pool(scene, peakGeo(), 'shape', 12)), (this.flows = new Pool(scene, flowGeo(), 'shape', 12, false)),
      (this.beams = new Pool(scene, boxGeo(), 'glow', 90, false)),
    ]
    for (const p of [this.skeins, this.studs, this.coats, this.crosses]) p.mesh.castShadow = false
    this.root = new T.Matrix4(); this.gone = 0; this.brush = [0, 1, 0, 0, 0.05, 0]
  }
  /** Picks the material for what comes next. x and z slide the photo, so neighbouring pieces do not repeat it. */
  use(name, x = 0, z = 0, k = 1) { this.brush = [LAYER[name] ?? 0, tight(name) * k, x, z, EDGE[name] ?? 0.05, this.gone]; return this }
  /** How much of what comes next the simulation has deleted: 0 is solid, 1 is nothing. */
  fade(k) { this.gone = this.brush[5] = Math.min(1, Math.max(0, k)); return this }
  /** One whole photo laid over the next piece. */
  cover(name, turn = 0) { this.brush = [LAYER[name], -1, turn, 0, 0.05, this.gone]; return this }
  /** Moves the origin: what comes next is drawn around (x, y, z), turned by ry and then by rx. */
  place(x, y, z, ry = 0, rx = 0, rz = 0) { this.root.makeRotationY(ry).multiply(M.makeRotationX(rx)); if (rz) this.root.multiply(M.makeRotationZ(rz)); this.root.setPosition(x, y, z) }
  tilt(x, z) { this.root.makeRotationFromEuler(E.set(x, 0, -z)) }
  at(x, y, z, ry, rx, rz, k) { M.compose(V.set(x, y, z), Q.setFromEuler(E.set(rx, ry, rz)), S.setScalar(k)); return M.premultiply(this.root) }
  block(x, y, z, w, h, d, color, k = 1, ry = 0, rx = 0, rz = 0) { this.boxes.put(this.at(x, y, z, ry, rx, rz, k), color, this.brush, V.set(w, h, d)) }
  beam(x, y, z, len, thick, color, ry = 0, rz = 0) { this.beams.put(this.at(x, y, z, ry, 0, rz, 1), color, this.brush, V.set(len, thick, thick)) }
  round(pool, x, y, z, w, h, d, color, k, ry, rx, rz) { M.compose(V.set(x, y, z), Q.setFromEuler(E.set(rx, ry, rz)), S.set(w * k, h * k, d * k)); pool.put(M.premultiply(this.root), color, this.brush) }
  drum(x, y, z, w, h, d, color, k = 1, ry = 0, rz = 0, rx = 0) { this.round(this.drums, x, y, z, w, h, d, color, k, ry, rx, rz) }
  cone(x, y, z, w, h, d, color, k = 1, rz = 0) { this.round(this.cones, x, y, z, w, h, d, color, k, 0, 0, rz) }
  ball(x, y, z, w, h, d, color, k = 1) { this.round(this.balls, x, y, z, w, h, d, color, k, 0, 0, 0) }
  /** roll turns the barrel around its own axis; ry, rx and rz then place it. Its two hoops turn with it. */
  barrel(x, y, z, w, h, color, ry = 0, rx = 0, rz = 0, roll = 0) {
    Q.setFromEuler(E.set(rx, ry, rz)).multiply(SPIN.setFromAxisAngle(UP, roll)).multiply(STAND)
    M.compose(V.set(x, y, z), Q, S.set(h, w, w)); this.barrels.put(M.premultiply(this.root), color, this.brush)
    this.use('steel'); for (const k of [-0.29, 0.29]) { M.compose(P.set(k * h, 0, 0).applyQuaternion(Q).add(V.set(x, y, z)), SPIN.copy(Q).multiply(LAID), S.set(w * 0.965, h * 0.07, w * 0.965)); this.drums.put(M.premultiply(this.root), '#8f999d', this.brush) }
  }
  rock(x, y, z, w, h, d, color, ry = 0, rz = 0) { this.round(this.rocks, x, y, z, w, h, d, color, 1, ry, 0, rz) }
  /** The rail around the laser platform, and a small cart that hangs from it and holds something at height y. It is on the x axis: turn the origin to move it. */
  track(bed, rail) { this.use('sheet', 1); this.round(this.beds, 0, 0, 0, 1, 1, 1, bed, 1, 0, 0, 0); this.use('sheet', 4, 1, 2); this.round(this.rails, 0, 0, 0, 1, 1, 1, rail, 1, 0, 0, 0) }
  cart(y, roll, body, post) {
    const r = WALL + 0.19
    this.use('steel', 3); for (const h of RINGS) for (const z of [-0.18, 0.18]) this.drum(WALL + 0.17, h, z, 0.15, 0.09, 0.15, '#2f363a', 1, 0, 0, roll)
    this.use('sheet', 2); this.block(r + 0.04, -0.36, 0, 0.13, 0.50, 0.56, body); this.use('steel'); for (const z of [-0.20, 0.20]) for (const h of [-0.18, -0.54]) this.ball(r + 0.11, h, z, 0.05, 0.08, 0.08, '#dfe6e8')
    this.use('sheet', 6); this.block(r + 0.04, (y - 0.12) / 2, 0, 0.11, y + 0.24, 0.20, post); if (y > 1) for (const k of [-1, 1]) this.block(r + 0.04, 0.24, k * 0.13, 0.08, 0.80, 0.08, post, 1, 0, -k * 0.30)
  }
  /** A volcano standing on y. hot: the colour of its lava, if it is awake. */
  volcano(x, y, z, w, h, color, ry = 0, hot = null) { this.round(this.peaks, x, y + h / 2, z, w, h, w, color, 1, ry, 0, 0); if (hot) { this.use('lava', x, z, 1.5); this.round(this.flows, x, y + h / 2, z, w, h, w, hot, 1, ry, 0, 0) } }
  /** A little sailing boat, k times its size, all in one piece: whatever the sea does to the hull, the mast and the sail do too. wind: 0..1 fills the sail. */
  boat(x, y, z, k, ry, pitch, roll, wind, hull, cloth, flag, seed = 0) {
    this.place(x, y, z, ry, roll, pitch)
    this.use('wood', seed, 0, 1.2); this.round(this.hulls, 0, 0.10 * k, 0, 3.6 * k, 3.0 * k, 3.6 * k, hull, 1, 0, 0, 0)
    this.use('wood', seed + 1, 1); for (const s of [-0.86, 0.72]) this.block(s * k, 0.20 * k, 0, 0.30 * k, 0.07 * k, 1.16 * k, '#c79a62'); this.block(0.16 * k, 0.17 * k, 0, 0.34 * k, 0.10 * k, 1.24 * k, '#b98652')
    this.use('wood', seed + 2, 2); this.drum(0.16 * k, 1.68 * k, 0, 0.13 * k, 3.4 * k, 0.13 * k, '#8a5a36'); this.drum(-0.66 * k, 0.72 * k, 0, 0.09 * k, 1.75 * k, 0.09 * k, '#9a6a40', 1, 0, Math.PI / 2 - 0.04)
    this.use('cotton', seed, 0, 0.7); this.round(this.sails, 0.16 * k, 0, 0, k, k, (0.75 + 0.45 * wind) * k, cloth, 1, 0, 0, 0)
    this.use('wool', seed, 0, 0.8); this.block(-0.14 * k, 3.22 * k, 0.03 * k * Math.sin(wind * 9), 0.52 * k, 0.24 * k, 0.05 * k, flag, 1, 0.22 * Math.sin(wind * 9)); this.ball(0.16 * k, 3.44 * k, 0, 0.17 * k, 0.17 * k, 0.17 * k, '#f2bd2c')
    this.skein(-0.42 * k, 0.40 * k, 0.05 * k, 0.52 * k, flag, 0.6, 0.4); this.place(0, 0, 0)
  }
  /** The head of a bolt. */
  stud(x, y, z, w, h, d, color) { this.round(this.studs, x, y, z, w, h, d, color, 1, 0, 0, 0) }
  /** A coat button, sewn on, w wide. */
  coat(x, y, z, w, color, seed = 0) { this.use('horn', seed, 0, 1.3); this.round(this.coats, x, y + w * 0.16, z, w, w * 0.32, w, color, 1, 0, 0, 0); this.use('wool'); this.round(this.crosses, x, y + w * 0.27, z, w * 0.62, w * 0.62, w * 0.62, '#fff3d9', 1, 0, 0, 0) }
  /** A ball of yarn d wide. */
  skein(x, y, z, d, color, ry = 0, rz = 0, h = d) { this.use('wool', 0.3, 0, 1.5); this.round(this.skeins, x, y, z, d, h, d, color, 1, ry, 0, rz) }
  petal(x, y, z, w, h, d, color, ry = 0) { this.round(this.balls, x, y, z, w, h, d, color, 1, ry, 0, 0) }
  tube(x, y, z, w, h, color, rz = 0) { this.round(this.tubes, x, y, z, w, h, w, color, 1, 0, 0, rz) }
  /** One of eight slices of a round thing w wide and d deep. The photo turns with it, so together they show it whole. */
  slice(name, i, x, y, z, w, h, d, color) { const a = i * Math.PI / 4; this.cover(name, a); M.makeRotationY(-a).premultiply(TURN.makeScale(w, h, d)).setPosition(x, y, z); this.slices.put(M.premultiply(this.root), color, this.brush) }
  hook(x, y, z, size, color, ry = 0, rz = 0) { this.round(this.hooks, x, y, z, size, size, size, color, 1, ry, 0, rz) }
  hoop(x, y, z, size, color, ry = 0, rx = 0) { this.round(this.hoops, x, y, z, size, size, size, color, 1, ry, rx, 0) }
  flush() { for (const p of this.pools) p.flush(); this.root.identity(); this.gone = 0; this.use('plain') }
}
