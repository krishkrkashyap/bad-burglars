import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { UNDER, type Box, type House, type Rect, type RoomKind } from '../shared/house.ts'

// The house, built from the shared floor plan and merged into a few meshes.

const WALL_H = 10
const DOOR_H = 7.8

/** Collects coloured shapes and merges them into one flat-shaded mesh. Paint gets each triangle's middle x and z and top y, so rings stay even. */
export class Shapes {
  private parts: THREE.BufferGeometry[] = []

  add(geo: THREE.BufferGeometry, color: THREE.ColorRepresentation, paint?: (x: number, y: number, z: number) => THREE.ColorRepresentation | null) {
    const g = geo.index ? geo.toNonIndexed() : geo
    g.deleteAttribute('uv')
    g.computeVertexNormals()
    const pos = g.attributes.position
    const colors = new Float32Array(pos.count * 3)
    const base = new THREE.Color(color), c = new THREE.Color()
    for (let i = 0; i < pos.count; i += 3) {
      let own: THREE.ColorRepresentation | null = null
      if (paint) own = paint((pos.getX(i) + pos.getX(i + 1) + pos.getX(i + 2)) / 3, Math.max(pos.getY(i), pos.getY(i + 1), pos.getY(i + 2)) - 0.001, (pos.getZ(i) + pos.getZ(i + 1) + pos.getZ(i + 2)) / 3)
      c.copy(own === null ? base : c.set(own))
      for (let k = 0; k < 3; k++) c.toArray(colors, (i + k) * 3)
    }
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3))
    this.parts.push(g)
    return this
  }
  box(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, color: THREE.ColorRepresentation) {
    return this.add(new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0).translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), color)
  }
  on(q: Rect, y0: number, y1: number, color: THREE.ColorRepresentation, inset = 0) {
    return this.box(q.x0 + inset, y0, q.z0 + inset, q.x1 - inset, y1, q.z1 - inset, color)
  }
  cyl(x: number, z: number, r0: number, r1: number, y0: number, y1: number, color: THREE.ColorRepresentation, sides = 8) {
    return this.add(new THREE.CylinderGeometry(r1, r0, y1 - y0, sides).translate(x, (y0 + y1) / 2, z), color)
  }
  ball(x: number, y: number, z: number, r: number, color: THREE.ColorRepresentation, sx = 1, sy = 1, sz = 1, detail = 8) {
    return this.add(new THREE.SphereGeometry(r, detail, Math.max(4, detail - 2)).scale(sx, sy, sz).translate(x, y, z), color)
  }
  geometry() { return mergeGeometries(this.parts)! }
  mesh(material: THREE.Material) { return new THREE.Mesh(this.geometry(), material) }
}

const WALLPAPER: Record<RoomKind, [string, string]> = {
  exit: ['#6f7f9e', '#5b6a8a'], hall: ['#8a6f9c', '#775e8a'], living: ['#4f8f86', '#417b73'], kitchen: ['#c9a66b', '#b5935a'],
  bedroom: ['#5c6fb0', '#4d5f9c'], study: ['#9c5c5c', '#874d4d'], bath: ['#7fb3bf', '#6ca0ad'], playroom: ['#d9a05b', '#c78c48'], laundry: ['#8f9bb5', '#7d89a4'],
}
const RUGS: Partial<Record<RoomKind, [string, string]>> = { living: ['#d9573f', '#f0b45c'], bedroom: ['#e8dcc0', '#7f6cc4'], study: ['#2f5d50', '#3f7d68'], playroom: ['#3f8fe0', '#8cc4f0'], hall: ['#7a2f3f', '#a8434f'] }

function floors(s: Shapes, h: House) {
  for (const r of h.rooms) {
    const tiles = r.kind === 'kitchen' ? ['#a45a4a', '#e4d6b8', 3] as const : r.kind === 'bath' ? ['#8fb7c2', '#d7e6e4', 2] as const : r.kind === 'laundry' ? ['#7f8aa3', '#c9d0dc', 3] as const : null
    if (tiles) {
      const [dark, light, size] = tiles
      for (let x = r.x0; x < r.x1; x += size) for (let z = r.z0; z < r.z1; z += size) {
        const odd = (Math.round((x - r.x0) / size) + Math.round((z - r.z0) / size)) % 2
        s.box(x, -0.2, z, Math.min(x + size, r.x1), 0, Math.min(z + size, r.z1), odd ? dark : light)
      }
    } else {
      const tones = r.kind === 'study' ? ['#6d4a35', '#744f39', '#664430'] : ['#9a6b48', '#a37350', '#916341']
      let i = 0
      for (let z = r.z0; z < r.z1; z += 1.5) s.box(r.x0, -0.2, z, r.x1, 0, Math.min(z + 1.46, r.z1), tones[i++ % 3])
    }
    const rug = RUGS[r.kind]
    if (!rug) continue
    // In the open middle of a room, or a runner along each stretch of hall.
    const mz = (r.z0 + r.z1) / 2
    const spots = r.kind === 'hall' ? Array.from({ length: Math.round((r.x1 - r.x0) / 22) }, (_, i) => [i * 22 + 3, mz - 0.4, i * 22 + 19, mz + 2]) : [[r.x0 + 5.5, mz - 1.6, r.x0 + 16.5, mz + 3.4]]
    for (const [x0, z0, x1, z1] of spots) s.box(x0, 0, z0, x1, 0.04, z1, rug[0]).box(x0 + 0.5, 0, z0 + 0.5, x1 - 0.5, 0.06, z1 - 0.5, rug[1])
  }
}

function walls(s: Shapes, h: House) {
  // Each room gets its own wallpaper as a thin inner skin, with a skirting board.
  for (const w of h.walls) s.on(w, 0, WALL_H, '#4a4668')
  const e = 0.03
  for (const r of h.rooms) {
    const [light, dark] = WALLPAPER[r.kind]
    const face = (x0: number, z0: number, x1: number, z1: number) => {
      const along = x1 - x0 > z1 - z0
      const len = along ? x1 - x0 : z1 - z0
      const n = Math.max(1, Math.round(len / 1.4))
      for (let i = 0; i < n; i++) {
        const a = (i / n) * len, b = ((i + 1) / n) * len
        if (along) s.box(x0 + a, 0.3, z0, x0 + b, WALL_H, z1, i % 2 ? light : dark)
        else s.box(x0, 0.3, z0 + a, x1, WALL_H, z0 + b, i % 2 ? light : dark)
      }
      s.box(x0 - e, 0, z0 - e, x1 + e, 0.7, z1 + e, '#efe3c8')
    }
    for (const w of h.walls) {
      const horizontal = w.x1 - w.x0 > w.z1 - w.z0
      if (horizontal) {
        const x0 = Math.max(w.x0, r.x0 + 0.2), x1 = Math.min(w.x1, r.x1 - 0.2)
        if (x1 - x0 < 0.05) continue
        if (Math.abs(w.z1 - (r.z0 + 0.2)) < 0.01) face(x0, w.z1, x1, w.z1 + e)
        if (Math.abs(w.z0 - (r.z1 - 0.2)) < 0.01) face(x0, w.z0 - e, x1, w.z0)
      } else {
        const z0 = Math.max(w.z0, r.z0 + 0.2), z1 = Math.min(w.z1, r.z1 - 0.2)
        if (z1 - z0 < 0.05) continue
        if (Math.abs(w.x1 - (r.x0 + 0.2)) < 0.01) face(w.x1, z0, w.x1 + e, z1)
        if (Math.abs(w.x0 - (r.x1 - 0.2)) < 0.01) face(w.x0 - e, z0, w.x0, z1)
      }
    }
  }
  const frame = '#f2e6cb'
  for (const d of [...h.doors, ...h.arches.map((q) => ({ axis: 'z' as const, ...q }))]) {
    if (d.axis === 'x') {
      const z = (d.z0 + d.z1) / 2
      s.box(d.x0, DOOR_H, z - 0.2, d.x1, WALL_H, z + 0.2, '#4a4668')
      s.box(d.x0 - 0.35, 0, z - 0.32, d.x0 + e, DOOR_H + 0.35, z + 0.32, frame).box(d.x1 - e, 0, z - 0.32, d.x1 + 0.35, DOOR_H + 0.35, z + 0.32, frame).box(d.x0, DOOR_H - e, z - 0.32, d.x1, DOOR_H + 0.35, z + 0.32, frame)
    } else {
      const x = (d.x0 + d.x1) / 2
      s.box(x - 0.2, DOOR_H, d.z0, x + 0.2, WALL_H, d.z1, '#4a4668')
      s.box(x - 0.32, 0, d.z0 - 0.35, x + 0.32, DOOR_H + 0.35, d.z0 + e, frame).box(x - 0.32, 0, d.z1 - e, x + 0.32, DOOR_H + 0.35, d.z1 + 0.35, frame).box(x - 0.32, DOOR_H - e, d.z0, x + 0.32, DOOR_H + 0.35, d.z1, frame)
    }
  }
  s.box(-0.2, WALL_H, -0.2, h.w + 0.2, WALL_H + 0.2, h.d + 0.2, '#3b3860')
}

/** Places parts of furniture by distance from its back, so the same piece can face either way. */
function facing(s: Shapes, q: Box) {
  const put = (u0: number, v0: number, u1: number, v1: number) => (q.face > 0 ? { x0: q.x0 + u0, x1: q.x0 + u1, z0: q.z0 + v0, z1: q.z0 + v1 } : { x0: q.x0 + u0, x1: q.x0 + u1, z0: q.z1 - v1, z1: q.z1 - v0 })
  return {
    box(u0: number, v0: number, u1: number, v1: number, y0: number, y1: number, color: string) { s.on(put(u0, v0, u1, v1), y0, y1, color); return this },
    ball(u: number, y: number, v: number, r: number, color: string) { const p = put(u, v, u, v); s.ball(p.x0, y, p.z0, r, color); return this },
  }
}

function furniture(s: Shapes, house: House) {
  const wood = '#8a5334', darkWood = '#5f3823'
  const toy = ['#e8503f', '#3f8fe0', '#f2b632', '#46b368']
  const legs = (q: Rect) => { for (const x of [q.x0 + 0.3, q.x1 - 0.3]) for (const z of [q.z0 + 0.3, q.z1 - 0.3]) s.cyl(x, z, 0.16, 0.22, 0, UNDER, darkWood, 6) }
  let blocks = 0
  for (const q of house.boxes) {
    const w = q.x1 - q.x0, d = q.z1 - q.z0, cx = (q.x0 + q.x1) / 2, cz = (q.z0 + q.z1) / 2, h = q.y1
    const f = facing(s, q)
    if (q.y0 === UNDER) legs(q)
    switch (q.kind) {
      case 'table':
        s.on(q, q.y0, h - 0.12, darkWood, 0.15).on(q, h - 0.12, h, wood).on(q, h, h + 0.02, '#cdb98a', 0.8)
        break
      case 'leg':
        s.cyl(cx, cz, 0.24, 0.3, 0.4, h, darkWood).cyl(cx, cz, 0.34, 0.3, 0, 0.4, '#3f2417')
        break
      case 'block': {
        // Stacked alphabet blocks, one colour per layer.
        const n = Math.max(1, Math.round(h / 1.05))
        for (let i = 0; i < n; i++) {
          const y0 = (i / n) * h, y1 = ((i + 1) / n) * h, c = toy[blocks++ % 4], e = i % 2 ? 0.05 : 0
          s.box(q.x0 + e, y0, q.z0 + e, q.x1 - e, y1, q.z1 - e, c)
          s.box(q.x0 + 0.2, y0 + 0.17, q.z0 + e - 0.02, q.x1 - 0.2, y1 - 0.17, q.z1 - e + 0.02, '#fff3d1').box(q.x0 + e - 0.02, y0 + 0.17, q.z0 + 0.2, q.x1 - e + 0.02, y1 - 0.17, q.z1 - 0.2, '#fff3d1')
          s.box(cx - 0.3, y0 + 0.28, q.z0 + e - 0.04, cx + 0.3, y1 - 0.28, q.z1 - e + 0.04, c).box(q.x0 + e - 0.04, y0 + 0.28, cz - 0.3, q.x1 - e + 0.04, y1 - 0.28, cz + 0.3, c)
        }
        break
      }
      case 'wardrobe':
        s.on(q, 0, h, '#7b4a63')
        f.box(0, 0, w, d + 0.12, h, h + 0.4, '#5e364a').box(0.15, d, w * 0.48, d + 0.08, 0.6, h - 0.4, '#94597a').box(w * 0.52, d, w - 0.15, d + 0.08, 0.6, h - 0.4, '#94597a').ball(w / 2 - 0.3, 3.6, d + 0.2, 0.17, '#ffcf5c').ball(w / 2 + 0.3, 3.6, d + 0.2, 0.17, '#ffcf5c')
        break
      case 'fridge':
        s.on(q, 0.2, h, '#dfe9ea')
        f.box(0.1, d, w - 0.1, d + 0.12, 0.4, 5, '#f4fbfa').box(0.1, d, w - 0.1, d + 0.12, 5.2, h - 0.2, '#f4fbfa').box(w - 0.6, d + 0.12, w - 0.4, d + 0.35, 2.8, 4.6, '#8b9aa3').box(0.8, d + 0.1, 1.5, d + 0.16, 3.4, 4.2, '#f0433a')
        break
      case 'counter': {
        s.on(q, h - 0.3, h, '#efe3c8')
        f.box(0, 0, w, d, 0.4, h - 0.3, '#4f7f8f').box(0, 0, w, d - 0.3, 0, 0.4, '#2b2a45')
        const n = Math.round(w / 2.4)
        for (let i = 0; i < n; i++) { const u = ((i + 0.5) / n) * w; f.box(u - 1, d, u + 1, d + 0.08, 0.7, h - 0.6, '#6299a9').ball(u + 0.7, 2.2, d + 0.16, 0.12, '#ffcf5c') }
        s.cyl(q.x0 + 1.4, cz - 0.2, 0.5, 0.62, h, h + 0.9, '#c0392b')
        break
      }
      case 'washer':
        s.on(q, 0.1, h, '#eef3f6').on(q, h - 0.02, h, '#cfd8df', 0.1)
        f.box(0.2, d, w - 0.2, d + 0.06, h - 0.8, h - 0.25, '#b9c6d3')
        s.add(new THREE.CylinderGeometry(1.05, 1.05, 0.14, 16).rotateX(Math.PI / 2).translate(cx, 1.6, q.face > 0 ? q.z1 + 0.05 : q.z0 - 0.05), '#8b9aa3').add(new THREE.CylinderGeometry(0.8, 0.8, 0.18, 16).rotateX(Math.PI / 2).translate(cx, 1.6, q.face > 0 ? q.z1 + 0.06 : q.z0 - 0.06), '#3f6f9a')
        break
      case 'shelf': {
        s.on(q, 0, h, '#4d2f20')
        f.box(0.15, d - 0.05, w - 0.15, d + 0.01, 0.3, h - 0.2, '#33201a')
        const books = ['#d9573f', '#f0b45c', '#3f7d68', '#5c6fb0', '#efe3c8', '#7b4a63']
        let k = 0
        for (let y = 0.4; y < h - 1.5; y += 1.9) {
          f.box(0, 0, w, d + 0.12, y - 0.15, y, wood)
          for (let u = 0.3; u < w - 0.5; u += 0.42) { k++; if (k % 7) f.box(u, d - 0.1, u + 0.36, d + 0.08, y, y + 1 + ((k * 37) % 5) * 0.1, books[(k * 5) % 6]) }
        }
        break
      }
      case 'clock':
        s.on(q, 0, 0.8, darkWood).on(q, 0.8, h - 1.8, wood, 0.2).on(q, h - 1.8, h, darkWood)
        s.add(new THREE.CylinderGeometry(0.62, 0.62, 0.1, 14).rotateX(Math.PI / 2).translate(cx, h - 0.95, q.z1 + 0.03), '#fff3d1')
        s.box(cx - 0.03, h - 0.98, q.z1 + 0.08, cx + 0.03, h - 0.5, q.z1 + 0.12, '#14122e').box(cx, h - 0.98, q.z1 + 0.08, cx + 0.36, h - 0.92, q.z1 + 0.12, '#14122e')
        break
      case 'crate':
        s.on(q, 0, h, '#b98a54').box(q.x0 - 0.03, h * 0.42, q.z0 - 0.03, q.x1 + 0.03, h * 0.58, q.z1 + 0.03, '#d8c08a')
        break
      case 'tub':
        s.on(q, 0.2, h, '#f4fbfa').on(q, h - 0.02, h + 0.02, '#7fc4d8', 0.5)
        break
      case 'sofa':
        s.on(q, UNDER, 2.2, '#b8443f')
        f.box(0, 0, w, 0.9, 2.2, 4.4, '#a33a37').box(0, 0, 0.8, d, 2.2, h, '#a33a37').box(w - 0.8, 0, w, d, 2.2, h, '#a33a37')
        for (let i = 0; i < 2; i++) f.box(0.85 + (i * (w - 1.7)) / 2, 0.9, 0.8 + ((i + 1) * (w - 1.7)) / 2, d + 0.05, 2.2, h, '#cf5650')
        break
      case 'bed':
        s.on(q, UNDER, 1.9, wood).on(q, 1.9, h, '#efe3c8', 0.12)
        f.box(0, 0, w, 0.3, UNDER, 5.6, darkWood).box(0.05, 2.6, w - 0.05, d + 0.05, 2.2, h + 0.03, '#4f7fd0').box(1.2, 0.5, w - 1.2, 2.1, h, h + 0.35, '#ffffff')
        for (let i = 0; i < 4; i++) f.box(0.9 + i * 1.2, 3.4 + (i % 2) * 1.5, 1.4 + i * 1.2, 3.9 + (i % 2) * 1.5, h + 0.02, h + 0.06, '#ffcf5c')
        break
      case 'bench':
        s.on(q, UNDER, 1.5, wood).on(q, 1.5, h, '#e0a13f', 0.04)
        break
      case 'dresser':
      case 'desk':
        s.on(q, UNDER, h - 0.2, wood).on(q, h - 0.2, h, darkWood, -0.06)
        for (let y = UNDER + 0.2; y < h - 1; y += 1.1) f.box(0.25, d - 0.08, w - 0.25, d + 0.08, y, y + 0.9, '#a56a45').ball(w / 2, y + 0.45, d + 0.1, 0.14, '#ffcf5c')
        if (q.kind === 'desk') { const x = q.x1 - 1; s.cyl(x, cz, 0.5, 0.5, h, h + 0.15, '#3f7d68').cyl(x, cz, 0.08, 0.08, h + 0.15, h + 1.4, '#3f7d68').cyl(x, cz, 0.8, 0.4, h + 1.3, h + 2.1, '#ffcf5c') }
        break
    }
  }
}

/** Mouse holes: a dark arch with a tiny frame and doormat. */
function mouseHoles(s: Shapes, house: House) {
  for (const h of house.holes) {
    const put = (geo: THREE.BufferGeometry, color: string) => s.add(geo.rotateY(h.dz > 0 ? 0 : Math.PI).translate(h.x, 0, h.z), color)
    const arch = (r: number, y: number, depth: number) => {
      const shape = new THREE.Shape()
      shape.moveTo(-r, 0); shape.lineTo(-r, y); shape.absarc(0, y, r, Math.PI, 0, true); shape.lineTo(r, 0)
      return new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: 8 })
    }
    put(arch(0.78, 0.72, 0.1).translate(0, 0, -0.12), '#d8a35a')
    put(arch(0.6, 0.72, 0.1).translate(0, 0, -0.08), '#0d0b1c')
    put(new THREE.BoxGeometry(1.3, 0.05, 0.7).translate(0, 0.05, 0.45), '#a8434f')
  }
}

function exitAndCage(s: Shapes, h: House) {
  const { window: win, cage } = h
  // Built facing south, then turned to whichever wall it sits in.
  const at = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, c: string) => {
    const a = win.z + win.dz * (z0 - 0.4), b = win.z + win.dz * (z1 - 0.4)
    s.box(win.x + x0, y0, Math.min(a, b), win.x + x1, y1, Math.max(a, b), c)
  }
  at(-1.7, 0.35, 0.18, 1.7, 0.6, 0.4, '#f2e6cb'); at(-1.7, 3.6, 0.18, 1.7, 3.9, 0.4, '#f2e6cb')
  for (const x of [-1.6, 0, 1.6]) at(x - 0.1, 0.4, 0.18, x + 0.1, 3.8, 0.36, '#f2e6cb')
  at(-1.1, 0, 0.2, 1.1, 0.35, 1, '#d9573f')
  const steel = '#93a1b8'
  s.on(cage, 0, 0.12, '#5b6780').on(cage, 3.9, 4.15, '#5b6780')
  for (let x = cage.x0; x <= cage.x1 + 0.01; x += 0.45) for (const z of [cage.z0, cage.z1]) s.cyl(x, z, 0.06, 0.06, 0.1, 4, steel, 5)
  for (let z = cage.z0; z <= cage.z1 + 0.01; z += 0.45) for (const x of [cage.x0, cage.x1]) s.cyl(x, z, 0.06, 0.06, 0.1, 4, steel, 5)
  s.box(cage.x1 + 0.05, 1.2, h.cageOut.z - 0.35, cage.x1 + 0.25, 1.9, h.cageOut.z + 0.35, '#ffcf5c')
}

/** The fuse box in the hall: a grey box with a red lever and a warning sign. */
function fuseBox(s: Shapes, { fuse: { x, z } }: House) {
  const w = z + 0.15
  s.box(x - 0.6, 0.55, w - 0.35, x + 0.6, 2.25, w, '#8b9aa3').box(x - 0.5, 0.65, w - 0.4, x + 0.5, 2.15, w - 0.34, '#c3cdd6')
  s.box(x + 0.62, 1.1, w - 0.3, x + 0.74, 1.3, w - 0.1, '#5b6780').box(x + 0.62, 1.2, w - 0.27, x + 0.74, 1.95, w - 0.14, '#e8503f').ball(x + 0.68, 2, w - 0.2, 0.13, '#e8503f')
  s.add(new THREE.CylinderGeometry(0.42, 0.42, 0.04, 3).rotateX(Math.PI / 2).rotateZ(Math.PI).translate(x, 1.32, w - 0.42), '#ffc83d').box(x - 0.05, 1.28, w - 0.47, x + 0.05, 1.55, w - 0.44, '#14122e').box(x - 0.05, 1.15, w - 0.47, x + 0.05, 1.23, w - 0.44, '#14122e')
  s.box(x - 0.08, 2.25, w - 0.2, x + 0.08, WALL_H, w - 0.05, '#5b6780')
}

/** The cat's bed. */
function basket(s: Shapes, { basket: { x, z } }: House) {
  s.add(new THREE.TorusGeometry(1.35, 0.3, 6, 16).rotateX(Math.PI / 2).translate(x, 0.32, z), '#b98a54').cyl(x, z, 1.3, 1.3, 0.05, 0.22, '#d9573f', 16)
}

export interface World { group: THREE.Group; doors: (open: boolean[], dt: number) => void; sack: THREE.Object3D; dispose: () => void }

export function buildWorld(h: House): World {
  const group = new THREE.Group()
  const solid = new THREE.MeshLambertMaterial({ vertexColors: true })
  const s = new Shapes()
  floors(s, h)
  walls(s, h)
  furniture(s, h)
  mouseHoles(s, h)
  exitAndCage(s, h)
  basket(s, h)
  fuseBox(s, h)
  group.add(s.mesh(solid))

  // Things that glow: night sky in the exit window, and moonlight lying on the floors.
  const glow = new Shapes()
  const win = h.window, sky = win.z - win.dz * 0.16
  glow.box(win.x - 1.6, 0.6, sky - 0.03, win.x + 1.6, 3.6, sky + 0.03, '#4a6fd0').add(new THREE.CircleGeometry(0.42, 14).rotateY(win.dz > 0 ? 0 : Math.PI).translate(win.x + 0.8, 2.9, sky + win.dz * 0.05), '#fff3d1')
  group.add(glow.mesh(new THREE.MeshBasicMaterial({ vertexColors: true, fog: false })))
  const beams = new Shapes()
  const beam = (x: number, z: number, w: number, d: number) => {
    for (const [i, j] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
      const g = new THREE.PlaneGeometry(w / 2 - 0.15, d / 2 - 0.15).rotateX(-Math.PI / 2)
      g.applyMatrix4(new THREE.Matrix4().makeShear(0, 0, 0, 0, 0.35, 0))
      beams.add(g.translate(x + (i - 0.5) * (w / 2), 0.08, z + (j - 0.5) * (d / 2)), '#6f8fe0')
    }
  }
  beam(win.x, win.z + win.dz * 3.6, 4, 3.4)
  for (const r of h.rooms) if (r.kind !== 'hall' && r.kind !== 'exit') beam(r.x0 + 16.5, (r.z0 + r.z1) / 2 + 1, 4.5, 3.4)
  const beamMesh = beams.mesh(new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.3, blending: THREE.AdditiveBlending, depthWrite: false }))
  group.add(beamMesh)

  const doorGeo = new Shapes()
    .box(0, 0.05, -0.12, 2.96, DOOR_H - 0.05, 0.12, '#b5683f')
    .box(0.35, 0.8, -0.17, 2.6, 3.3, 0.17, '#c97c4f')
    .box(0.35, 4.1, -0.17, 2.6, 7.2, 0.17, '#c97c4f')
    .ball(2.65, 3.7, 0.25, 0.17, '#ffcf5c').ball(2.65, 3.7, -0.25, 0.17, '#ffcf5c')
    .geometry()
  const pivots = h.doors.map((d) => {
    const m = new THREE.Mesh(doorGeo, solid)
    m.position.set(d.axis === 'x' ? d.x0 : (d.x0 + d.x1) / 2, 0, d.axis === 'x' ? (d.z0 + d.z1) / 2 : d.z0)
    m.userData.shut = d.axis === 'x' ? 0 : -Math.PI / 2
    // Doors open into the rooms, never across the hall.
    m.userData.swing = d.axis === 'x' && d.z0 > h.d / 2 ? -1.45 : 1.45
    m.rotation.y = m.userData.shut + (d.startOpen ? m.userData.swing : 0)
    group.add(m)
    return m
  })

  const sack = new Shapes()
  const profile = [[0.02, 0], [1.05, 0.05], [1.25, 0.5], [1.1, 1.1], [0.7, 1.55], [0.32, 1.75], [0.5, 2.05], [0.42, 2.1]].map(([x, y]) => new THREE.Vector2(x, y))
  sack.add(new THREE.LatheGeometry(profile, 12), '#b99762').cyl(0, 0, 0.36, 0.36, 1.66, 1.82, '#7a2f3f', 10)
  sack.box(-0.08, 0.4, 1.12, 0.08, 1.25, 1.24, '#5f3823').box(-0.32, 1.02, 1.12, 0.32, 1.14, 1.22, '#5f3823').box(-0.32, 0.76, 1.16, 0.32, 0.88, 1.27, '#5f3823').box(-0.32, 0.5, 1.16, 0.32, 0.62, 1.29, '#5f3823')
  const sackMesh = sack.mesh(solid)
  sackMesh.position.set(h.sack.x, 0, h.sack.z)
  sackMesh.rotation.y = win.dz > 0 ? -0.5 : Math.PI + 0.5
  group.add(sackMesh)

  return {
    group,
    sack: sackMesh,
    dispose() { group.traverse((o) => { if (o instanceof THREE.Mesh) { o.geometry.dispose(); (o.material as THREE.Material).dispose() } }) },
    doors(open, dt) {
      pivots.forEach((m, i) => {
        const want = m.userData.shut + (open[i] ? m.userData.swing : 0)
        m.rotation.y += (want - m.rotation.y) * Math.min(1, dt * 9)
      })
    },
  }
}

/** Three warm lamps that follow the player to the nearest rooms, so a big house costs no more than a small one. */
export function buildLights(scene: THREE.Scene): (h: House, x: number, z: number, dark?: number) => void {
  scene.background = new THREE.Color('#0d0f2b')
  const fog = (scene.fog = new THREE.Fog('#11143a', 16, 60))
  const sky = new THREE.HemisphereLight('#c9ccff', '#6a4a50', 1.9)
  scene.add(sky)
  const moon = new THREE.DirectionalLight('#bcd0ff', 1.3)
  moon.position.set(-20, 30, 12)
  scene.add(moon)
  const lamps = [0, 1, 2].map(() => { const l = new THREE.PointLight('#ffb056', 60, 24, 1.4); scene.add(l); return l })
  /** dark goes from 0, lights on, to 1, power cut. */
  return (h, x, z, dark = 0) => {
    sky.intensity = 1.9 - 1.6 * dark
    moon.intensity = 1.3 - 1.05 * dark
    fog.near = 16 - 13 * dark
    fog.far = 60 - 34 * dark
    const spots = h.rooms.flatMap((r) => (r.kind === 'hall' ? [] : [{ x: (r.x0 + r.x1) / 2, z: (r.z0 + r.z1) / 2 }]))
    spots.map((p) => ({ ...p, d: Math.hypot(p.x - x, p.z - z) })).sort((a, b) => a.d - b.d).slice(0, 3).forEach((p, i) => {
      lamps[i].position.set(p.x, 8, p.z)
      lamps[i].intensity = 95 * Math.max(0, 1 - p.d / 42) * (1 - dark)
    })
  }
}
