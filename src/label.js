// The label on everybody's back: a real barcode (Code 128) with the address of the game in it. A little joke for whoever gets close enough to read it.
import * as T from 'three'

// nadevrix.itch.io/yarnvasion: how wide each bar and each gap is, starting with a bar.
const RUNS = '2112142411121211241412211122144112121212411421124212111222311421121241121411221224111222311421121341111132222121411211241212412411124112121211241142121421121341112411122214112331112'

/** tag: the geometry of the paper, facing -z. The bars follow its folds. wide and high: how much of it they cover. */
export function barcode(tag, wide = 0.196, high = 0.104, lift = 0.0016) {
  const p = tag.attributes.position, t = tag.index, mid = new T.Box3().setFromBufferAttribute(p).getCenter(new T.Vector3()), tri = []
  for (let i = 0; i < t.count; i += 3) tri.push([0, 1, 2].map((k) => new T.Vector3().fromBufferAttribute(p, t.getX(i + k))))
  /** How far back the paper is at a point: the outermost triangle that covers it. */
  const depth = (x, y) => {
    let z = Infinity
    for (const [a, b, c] of tri) {
      const d = (b.y - c.y) * (a.x - c.x) + (c.x - b.x) * (a.y - c.y); if (Math.abs(d) < 1e-12) continue
      const u = ((b.y - c.y) * (x - c.x) + (c.x - b.x) * (y - c.y)) / d, v = ((c.y - a.y) * (x - c.x) + (a.x - c.x) * (y - c.y)) / d, w = 1 - u - v
      if (u > -1e-4 && v > -1e-4 && w > -1e-4) z = Math.min(z, u * a.z + v * b.z + w * c.z)
    }
    return z
  }
  // Read from behind, so it starts on the +x side.
  const at = [], index = [], ROWS = 6, step = wide / [...RUNS].reduce((sum, n) => sum + +n, 0); let x = mid.x + wide / 2
  for (const [i, n] of [...RUNS].entries()) {
    const to = x - n * step
    if (i % 2 === 0) for (let r = 0; r <= ROWS; r++) { const y = mid.y + high / 2 - (r / ROWS) * high, k = at.length / 3; for (const s of [x, to]) at.push(s, y, depth(s, y) - lift); if (r < ROWS) index.push(k, k + 2, k + 1, k + 1, k + 2, k + 3) }
    x = to
  }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(new Float32Array(at), 3)); g.setIndex(index); g.computeVertexNormals(); return g
}
