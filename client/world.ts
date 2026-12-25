import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { HOUSE, type Rect } from '../shared/house.ts'

// The house, built from the shared floor plan and merged into a few meshes.

const WALL_H = 10
const DOOR_H = 7.8
const UNDER = 1.05 // clearance under low furniture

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

const WALLPAPER: Record<string, [string, string]> = {
  exit: ['#6f7f9e', '#5b6a8a'], hall: ['#8a6f9c', '#775e8a'], living: ['#4f8f86', '#417b73'], kitchen: ['#c9a66b', '#b5935a'],
  bedroom: ['#5c6fb0', '#4d5f9c'], study: ['#9c5c5c', '#874d4d'], bath: ['#7fb3bf', '#6ca0ad'],
}

function floors(s: Shapes) {
  for (const r of HOUSE.rooms) {
    if (r.id === 'kitchen' || r.id === 'bath') {
      const size = r.id === 'bath' ? 2 : 3
      for (let x = r.x0; x < r.x1; x += size) for (let z = r.z0; z < r.z1; z += size) {
        const dark = (Math.round((x - r.x0) / size) + Math.round((z - r.z0) / size)) % 2
        s.box(x, -0.2, z, Math.min(x + size, r.x1), 0, Math.min(z + size, r.z1), r.id === 'bath' ? (dark ? '#8fb7c2' : '#d7e6e4') : dark ? '#a45a4a' : '#e4d6b8')
      }
    } else {
      const tones = r.id === 'study' ? ['#6d4a35', '#744f39', '#664430'] : ['#9a6b48', '#a37350', '#916341']
      let i = 0
      for (let z = r.z0; z < r.z1; z += 1.5) s.box(r.x0, -0.2, z, r.x1, 0, Math.min(z + 1.46, r.z1), tones[i++ % 3])
    }
  }
  const rug = (x0: number, z0: number, x1: number, z1: number, a: string, b: string) => {
    s.box(x0, 0, z0, x1, 0.04, z1, a)
    s.box(x0 + 0.5, 0, z0 + 0.5, x1 - 0.5, 0.06, z1 - 0.5, b)
  }
  rug(5, 3.6, 14.5, 11.5, '#d9573f', '#f0b45c')
  rug(20.5, 25, 31, 31, '#e8dcc0', '#7f6cc4')
  rug(3, 16.6, 17, 18.8, '#7a2f3f', '#a8434f')
  rug(26, 16.6, 41, 18.8, '#7a2f3f', '#a8434f')
  rug(46.5, 4.8, 56.5, 12.4, '#2f5d50', '#3f7d68')
}

function walls(s: Shapes) {
  // Each room gets its own wallpaper as a thin inner skin, with a skirting board.
  for (const w of HOUSE.walls) s.on(w, 0, WALL_H, '#4a4668')
  const e = 0.03
  for (const r of HOUSE.rooms) {
    const [light, dark] = WALLPAPER[r.id]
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
    for (const w of HOUSE.walls) {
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
  for (const d of [...HOUSE.doors, { axis: 'z' as const, x0: 19.88, x1: 20.12, z0: 5, z1: 9 }]) {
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
  s.box(-0.2, WALL_H, -0.2, HOUSE.w + 0.2, WALL_H + 0.2, HOUSE.d + 0.2, '#3b3860')
}

function furniture(s: Shapes) {
  const wood = '#8a5334', darkWood = '#5f3823'
  for (const t of HOUSE.tables) {
    s.box(t.x0 - 1, 5, t.z0 - 1, t.x1 + 1, 5.5, t.z1 + 1, wood)
    s.box(t.x0 - 0.5, 4.4, t.z0 - 0.5, t.x1 + 0.5, 5, t.z1 + 0.5, darkWood)
  }
  for (const q of HOUSE.solids) {
    const w = q.x1 - q.x0, d = q.z1 - q.z0, cx = (q.x0 + q.x1) / 2, cz = (q.z0 + q.z1) / 2
    switch (q.kind) {
      case 'leg':
        s.cyl(cx, cz, 0.3, 0.42, 0.5, q.h, darkWood).cyl(cx, cz, 0.45, 0.4, 0, 0.5, '#3f2417')
        break
      case 'wardrobe':
        s.on(q, 0, q.h, '#7b4a63').box(q.x0 - 0.1, q.h, q.z0 - 0.15, q.x1, q.h + 0.4, q.z1, '#5e364a')
        for (const [a, b] of [[0.04, 0.48], [0.52, 0.96]]) s.box(q.x0 + a * w, 0.6, q.z0 - 0.08, q.x0 + b * w, q.h - 0.4, q.z0, '#94597a')
        s.ball(cx - 0.3, 3.6, q.z0 - 0.2, 0.17, '#ffcf5c').ball(cx + 0.3, 3.6, q.z0 - 0.2, 0.17, '#ffcf5c')
        break
      case 'fridge':
        s.on(q, 0.2, q.h, '#dfe9ea').box(q.x0 + 0.1, 0.4, q.z1, q.x1 - 0.1, 5, q.z1 + 0.12, '#f4fbfa').box(q.x0 + 0.1, 5.2, q.z1, q.x1 - 0.1, q.h - 0.2, q.z1 + 0.12, '#f4fbfa')
        s.box(q.x1 - 0.6, 2.8, q.z1 + 0.12, q.x1 - 0.4, 4.6, q.z1 + 0.35, '#8b9aa3').box(q.x0 + 0.8, 3.4, q.z1 + 0.1, q.x0 + 1.5, 4.2, q.z1 + 0.16, '#f0433a')
        break
      case 'counter': {
        s.on(q, 0.4, q.h - 0.3, '#4f7f8f').box(q.x0, 0, q.z0, q.x1, 0.4, q.z1 - 0.3, '#2b2a45').box(q.x0 - 0.1, q.h - 0.3, q.z0, q.x1 + 0.1, q.h, q.z1 + 0.2, '#efe3c8')
        const n = Math.round(w / 2.4)
        for (let i = 0; i < n; i++) {
          const x = q.x0 + ((i + 0.5) / n) * w
          s.box(x - 1, 0.7, q.z1, x + 1, q.h - 0.6, q.z1 + 0.08, '#6299a9').ball(x + 0.7, 2.6, q.z1 + 0.16, 0.12, '#ffcf5c')
        }
        s.cyl(q.x0 + 2, cz, 0.6, 0.75, q.h, q.h + 1, '#c0392b').cyl(q.x0 + 5, cz, 0.45, 0.5, q.h, q.h + 1.3, '#e8dcc0').cyl(q.x1 - 1.8, cz, 0.7, 0.7, q.h, q.h + 0.7, '#8b9aa3')
        break
      }
      case 'shelf': {
        s.on(q, 0, q.h, '#4d2f20').box(q.x0 + 0.15, 0.3, q.z1 - 0.05, q.x1 - 0.15, q.h - 0.2, q.z1 + 0.01, '#33201a')
        const books = ['#d9573f', '#f0b45c', '#3f7d68', '#5c6fb0', '#efe3c8', '#7b4a63']
        let k = 0
        for (let y = 0.4; y < q.h - 1.5; y += 1.9) {
          s.box(q.x0, y - 0.15, q.z0, q.x1, y, q.z1 + 0.12, wood)
          for (let x = q.x0 + 0.3; x < q.x1 - 0.5; x += 0.42) { k++; if (k % 7) s.box(x, y, q.z1 - 0.1, x + 0.36, y + 1 + ((k * 37) % 5) * 0.1, q.z1 + 0.08, books[(k * 5) % 6]) }
        }
        break
      }
      case 'clock':
        s.on(q, 0, 0.8, darkWood).on(q, 0.8, q.h - 1.8, wood, 0.2).on(q, q.h - 1.8, q.h, darkWood)
        s.add(new THREE.CylinderGeometry(0.62, 0.62, 0.1, 14).rotateZ(Math.PI / 2).translate(q.x1 + 0.03, q.h - 0.95, cz), '#fff3d1')
        s.box(q.x1 + 0.08, q.h - 0.98, cz - 0.03, q.x1 + 0.12, q.h - 0.5, cz + 0.03, '#14122e').box(q.x1 + 0.08, q.h - 0.98, cz, q.x1 + 0.12, q.h - 0.92, cz + 0.36, '#14122e')
        break
      case 'plant':
        s.cyl(cx, cz, Math.min(w, d) * 0.34, Math.min(w, d) * 0.5, 0, 1.3, '#c96f4a')
        for (let i = 0; i < 7; i++) {
          const a = i * 0.9
          s.add(new THREE.ConeGeometry(0.28, q.h - 1, 4).translate(0, (q.h - 1) / 2, 0).rotateX(0.32).rotateY(a).translate(cx, 1.2, cz), i % 2 ? '#3f9a62' : '#2f7d50')
        }
        break
      case 'crate':
        s.on(q, 0, q.h, '#b98a54')
        s.box(q.x0 - 0.05, q.h * 0.42, q.z0 - 0.05, q.x1 + 0.05, q.h * 0.58, q.z1 + 0.05, '#d8c08a')
        break
      case 'tub':
        s.on(q, 0.3, q.h, '#f4fbfa').on(q, q.h - 0.02, q.h + 0.02, '#7fc4d8', 0.5)
        break
    }
  }
  const feet = (q: Rect, c: string) => { for (const x of [q.x0 + 0.3, q.x1 - 0.3]) for (const z of [q.z0 + 0.3, q.z1 - 0.3]) s.cyl(x, z, 0.16, 0.22, 0, UNDER, c, 6) }
  for (const q of HOUSE.covers) {
    const w = q.x1 - q.x0
    feet(q, darkWood)
    switch (q.kind) {
      case 'sofa':
        s.on(q, UNDER, 2.4, '#b8443f').box(q.x0, 2.4, q.z0, q.x0 + 0.9, 4.8, q.z1, '#a33a37')
        for (const z of [q.z0, q.z1 - 0.8]) s.box(q.x0, 2.4, z, q.x1, 3.4, z + 0.8, '#a33a37')
        for (let i = 0; i < 2; i++) s.box(q.x0 + 1, 2.4, q.z0 + 1 + i * 3.05, q.x1 + 0.1, 3, q.z0 + 3.95 + i * 3.05, '#cf5650')
        break
      case 'bed':
        s.on(q, UNDER, 1.9, wood).on(q, 1.9, 2.9, '#efe3c8', 0.15).box(q.x0, UNDER, q.z1 - 0.3, q.x1, 6.2, q.z1 + 0.2, darkWood)
        s.box(q.x0 + 0.9, 2.9, q.z1 - 2.1, q.x1 - 0.9, 3.5, q.z1 - 0.4, '#ffffff')
        break
      case 'bench':
        s.on(q, UNDER, 1.5, wood).on(q, 1.5, q.h, '#e0a13f', 0.08)
        break
      case 'dresser':
      case 'desk':
        s.on(q, UNDER, q.h, wood).box(q.x0 - 0.12, q.h, q.z0 - 0.12, q.x1 + 0.12, q.h + 0.25, q.z1 + 0.12, darkWood)
        for (let y = UNDER + 0.25; y < q.h - 0.8; y += 1.1) {
          const front = q.kind === 'dresser' ? q.x1 : q.x0
          s.box(front - 0.08, y, q.z0 + 0.25, front + 0.08, y + 0.9, q.z1 - 0.25, '#a56a45').ball(front, y + 0.45, (q.z0 + q.z1) / 2, 0.14, '#ffcf5c')
        }
        if (w > 3) s.cyl(q.x1 - 1, q.z0 + 1, 0.5, 0.5, q.h + 0.25, q.h + 0.4, '#3f7d68').cyl(q.x1 - 1, q.z0 + 1, 0.08, 0.08, q.h + 0.4, q.h + 1.6, '#3f7d68').cyl(q.x1 - 1, q.z0 + 1, 0.8, 0.4, q.h + 1.5, q.h + 2.3, '#ffcf5c')
        break
    }
  }
}

function exitAndCage(s: Shapes) {
  const { window: win, cage } = HOUSE
  s.box(0.18, 0.35, win.z - 1.7, 0.4, 0.6, win.z + 1.7, '#f2e6cb').box(0.18, 3.6, win.z - 1.7, 0.4, 3.9, win.z + 1.7, '#f2e6cb')
  for (const z of [win.z - 1.6, win.z, win.z + 1.6]) s.box(0.18, 0.4, z - 0.1, 0.36, 3.8, z + 0.1, '#f2e6cb')
  s.box(0.2, 0, win.z - 1.1, 1, 0.35, win.z + 1.1, '#d9573f')
  const steel = '#93a1b8'
  s.on(cage, 0, 0.12, '#5b6780').on(cage, 3.9, 4.15, '#5b6780')
  for (let x = cage.x0; x <= cage.x1 + 0.01; x += 0.45) for (const z of [cage.z0, cage.z1]) s.cyl(x, z, 0.06, 0.06, 0.1, 4, steel, 5)
  for (let z = cage.z0; z <= cage.z1 + 0.01; z += 0.45) for (const x of [cage.x0, cage.x1]) s.cyl(x, z, 0.06, 0.06, 0.1, 4, steel, 5)
  s.box(40.2, 1.2, cage.z1 + 0.05, 40.9, 1.9, cage.z1 + 0.25, '#ffcf5c')
}

export interface World { group: THREE.Group; doors: (open: boolean[], dt: number) => void; sack: THREE.Object3D }

export function buildWorld(): World {
  const group = new THREE.Group()
  const solid = new THREE.MeshLambertMaterial({ vertexColors: true })
  const s = new Shapes()
  floors(s)
  walls(s)
  furniture(s)
  exitAndCage(s)
  group.add(s.mesh(solid))

  // Things that glow: night sky in the exit window, and moonlight lying on the floors.
  const glow = new Shapes()
  const wz = HOUSE.window.z
  glow.box(0.2, 0.6, wz - 1.6, 0.27, 3.6, wz + 1.6, '#4a6fd0').add(new THREE.CircleGeometry(0.42, 14).rotateY(Math.PI / 2).translate(0.29, 2.9, wz + 0.8), '#fff3d1')
  group.add(glow.mesh(new THREE.MeshBasicMaterial({ vertexColors: true, fog: false })))
  const beams = new Shapes()
  const beam = (x: number, z: number, w: number, d: number) => {
    for (const [i, j] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
      const g = new THREE.PlaneGeometry(w / 2 - 0.15, d / 2 - 0.15).rotateX(-Math.PI / 2)
      g.applyMatrix4(new THREE.Matrix4().makeShear(0, 0, 0, 0, 0.35, 0))
      beams.add(g.translate(x + (i - 0.5) * (w / 2), 0.08, z + (j - 0.5) * (d / 2)), '#6f8fe0')
    }
  }
  beam(3.6, wz, 4, 3.4); beam(9.5, 2.4, 5, 3.2); beam(30, 11.6, 5, 2.6); beam(24.5, 28.5, 4.5, 4); beam(22, 18.2, 4, 2); beam(57, 13, 3.4, 4); beam(51.5, 28, 3, 4)
  const beamMesh = beams.mesh(new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.3, blending: THREE.AdditiveBlending, depthWrite: false }))
  group.add(beamMesh)

  const doorGeo = new Shapes()
    .box(0, 0.05, -0.12, 2.96, DOOR_H - 0.05, 0.12, '#b5683f')
    .box(0.35, 0.8, -0.17, 2.6, 3.3, 0.17, '#c97c4f')
    .box(0.35, 4.1, -0.17, 2.6, 7.2, 0.17, '#c97c4f')
    .ball(2.65, 3.7, 0.25, 0.17, '#ffcf5c').ball(2.65, 3.7, -0.25, 0.17, '#ffcf5c')
    .geometry()
  const pivots = HOUSE.doors.map((d) => {
    const m = new THREE.Mesh(doorGeo, solid)
    m.position.set(d.axis === 'x' ? d.x0 : (d.x0 + d.x1) / 2, 0, d.axis === 'x' ? (d.z0 + d.z1) / 2 : d.z0)
    m.userData.shut = d.axis === 'x' ? 0 : -Math.PI / 2
    m.rotation.y = m.userData.shut + (d.startOpen ? 1.45 : 0)
    group.add(m)
    return m
  })

  const sack = new Shapes()
  const profile = [[0.02, 0], [1.05, 0.05], [1.25, 0.5], [1.1, 1.1], [0.7, 1.55], [0.32, 1.75], [0.5, 2.05], [0.42, 2.1]].map(([x, y]) => new THREE.Vector2(x, y))
  sack.add(new THREE.LatheGeometry(profile, 12), '#b99762').cyl(0, 0, 0.36, 0.36, 1.66, 1.82, '#7a2f3f', 10)
  sack.box(-0.08, 0.4, 1.12, 0.08, 1.25, 1.24, '#5f3823').box(-0.32, 1.02, 1.12, 0.32, 1.14, 1.22, '#5f3823').box(-0.32, 0.76, 1.16, 0.32, 0.88, 1.27, '#5f3823').box(-0.32, 0.5, 1.16, 0.32, 0.62, 1.29, '#5f3823')
  const sackMesh = sack.mesh(solid)
  sackMesh.position.set(HOUSE.sack.x, 0, HOUSE.sack.z)
  sackMesh.rotation.y = Math.PI * 0.75
  group.add(sackMesh)

  return {
    group,
    sack: sackMesh,
    doors(open, dt) {
      pivots.forEach((m, i) => {
        const want = m.userData.shut + (open[i] ? 1.45 : 0)
        m.rotation.y += (want - m.rotation.y) * Math.min(1, dt * 9)
      })
    },
  }
}

export function buildLights(scene: THREE.Scene) {
  scene.background = new THREE.Color('#0d0f2b')
  scene.fog = new THREE.Fog('#11143a', 14, 52)
  scene.add(new THREE.HemisphereLight('#a9b8ff', '#4a3550', 1.5))
  const moon = new THREE.DirectionalLight('#bcd0ff', 1.3)
  moon.position.set(-20, 30, 12)
  scene.add(moon)
  const warm = (x: number, y: number, z: number, power: number, range: number) => {
    const l = new THREE.PointLight('#ffb056', power, range, 1.4)
    l.position.set(x, y, z)
    scene.add(l)
  }
  warm(30, 7, 7, 60, 22)
  warm(9.5, 7, 7, 45, 20)
}
