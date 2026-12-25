import * as THREE from 'three'
import { HOUSE } from '../shared/house.ts'
import type { GiantState, LootKind, SeenLoot, SnapPlayer } from '../shared/sim.ts'
import { Shapes } from './world.ts'

export const COLORS = ['#f0433a', '#2f9bf0', '#38b764', '#ffb52e', '#b65ce0', '#ff7ab8', '#19c3b2', '#ff7a2e', '#9bd13d', '#d9dcef']

const lambert = new THREE.MeshLambertMaterial({ vertexColors: true })
const shadowMat = new THREE.MeshBasicMaterial({ color: '#05061a', transparent: true, opacity: 0.4, depthWrite: false })
const shadowGeo = new THREE.CircleGeometry(1, 16).rotateX(-Math.PI / 2)
const INK = '#17152f', CREAM = '#fff3d1', SKIN = '#f2b48c'

function burglarBody(color: string): THREE.BufferGeometry {
  const s = new Shapes()
  const profile = [[0.02, 0.12], [0.3, 0.14], [0.4, 0.3], [0.41, 0.5], [0.39, 0.62], [0.4, 0.78], [0.36, 0.98], [0.24, 1.13], [0.02, 1.2]].map(([x, y]) => new THREE.Vector2(x, y))
  const smooth = new THREE.SplineCurve(profile).getPoints(22)
  s.add(new THREE.LatheGeometry(smooth, 14), CREAM, (_x, y) => (y > 1.0 ? color : y > 0.68 ? SKIN : Math.floor(y / 0.095) % 2 ? INK : CREAM))
  s.add(new THREE.TorusGeometry(0.34, 0.07, 6, 16).rotateX(Math.PI / 2).translate(0, 1.0, 0), color)
  s.ball(0, 1.24, 0, 0.09, CREAM)
  // Mask and eyes, facing +z.
  s.add(new THREE.CylinderGeometry(0.415, 0.415, 0.19, 14, 1, true, -1.25, 2.5).translate(0, 0.85, 0), INK)
  for (const x of [-0.14, 0.14]) s.ball(x, 0.86, 0.38, 0.085, '#ffffff', 1, 1, 0.5).ball(x * 0.9, 0.86, 0.425, 0.038, INK, 1, 1, 0.5)
  s.ball(0, 0.76, 0.42, 0.055, '#e08a68')
  for (const x of [-0.44, 0.44]) s.ball(x, 0.48, 0.12, 0.1, INK)
  return s.geometry()
}
const footGeo = new Shapes().ball(0, 0.07, 0.05, 0.13, INK, 0.9, 0.6, 1.3).geometry()

function textSprite(text: string, color: string): THREE.Sprite {
  const c = document.createElement('canvas')
  const g = c.getContext('2d')!
  const font = '600 40px "Lilita One", system-ui, sans-serif'
  g.font = font
  c.width = Math.ceil(g.measureText(text).width) + 24
  c.height = 56
  g.font = font
  g.textBaseline = 'middle'
  g.lineJoin = 'round'
  g.lineWidth = 9
  g.strokeStyle = '#14122e'
  g.strokeText(text, 12, 30)
  g.fillStyle = color
  g.fillText(text, 12, 30)
  const map = new THREE.CanvasTexture(c)
  map.colorSpace = THREE.SRGBColorSpace
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map, depthWrite: false, transparent: true }))
  sprite.scale.set((c.width / c.height) * 0.34, 0.34, 1)
  return sprite
}

const angleTo = (from: number, to: number) => Math.atan2(Math.sin(to - from), Math.cos(to - from))

class Burglar {
  group = new THREE.Group()
  private body: THREE.Mesh
  private feet: THREE.Mesh[]
  private tag: THREE.Sprite
  private phase = 0
  private squash = 1

  constructor(public label: string, color: number) {
    this.body = new THREE.Mesh(burglarBody(COLORS[color % COLORS.length]), lambert)
    this.feet = [-0.17, 0.17].map((x) => { const m = new THREE.Mesh(footGeo, lambert); m.position.x = x; return m })
    this.tag = textSprite(label.split('|')[0], COLORS[color % COLORS.length])
    this.tag.position.y = 1.72
    const shadow = new THREE.Mesh(shadowGeo, shadowMat)
    shadow.scale.setScalar(0.46)
    shadow.position.y = 0.09
    this.group.add(this.body, ...this.feet, this.tag, shadow)
  }

  update(p: SnapPlayer, dt: number, eye: THREE.Vector3) {
    this.group.position.set(p.x, 0, p.z)
    // Burglars can overlap. One standing in your face would fill the screen.
    this.group.visible = Math.hypot(p.x - eye.x, p.z - eye.z) > 0.62
    this.group.rotation.y += angleTo(this.group.rotation.y, p.yaw) * Math.min(1, dt * 14)
    this.phase += dt * (p.moving === 2 ? 17 : p.moving ? 10 : 0)
    const swing = p.moving ? Math.sin(this.phase) : 0
    this.squash += ((p.crouch ? 0.6 : 1) - this.squash) * Math.min(1, dt * 12)
    const talk = p.talk > 0.15 ? 1 + Math.sin(performance.now() / 45) * 0.05 : 1
    this.body.scale.set(2 - this.squash > 1.2 ? 1.15 : 1, this.squash * talk, 2 - this.squash > 1.2 ? 1.15 : 1)
    this.body.position.y = Math.abs(swing) * 0.07
    this.body.rotation.z = swing * (p.moving === 2 ? 0.13 : 0.07)
    this.body.rotation.x = p.moving === 2 ? 0.16 : 0
    this.feet.forEach((f, i) => { const k = i ? swing : -swing; f.position.z = k * 0.2; f.position.y = Math.max(0, k) * 0.1 })
    this.tag.visible = this.group.position.distanceTo(eye) < 11
    this.tag.position.y = 1.6 * this.squash + 0.15
  }

  dispose() {
    this.body.geometry.dispose()
    this.tag.material.map?.dispose()
    this.tag.material.dispose()
  }
}

export class Burglars {
  group = new THREE.Group()
  private all = new Map<string, Burglar>()

  update(players: SnapPlayer[], look: (id: string) => { name: string; color: number } | undefined, skip: string | null, dt: number, eye: THREE.Vector3) {
    const seen = new Set<string>()
    for (const p of players) {
      const who = look(p.id)
      if (!who || p.id === skip || p.status === 'escaped' || p.status === 'spectator') continue
      seen.add(p.id)
      const label = `${who.name}|${who.color}`
      let b = this.all.get(p.id)
      if (b && b.label !== label) { this.remove(p.id); b = undefined }
      if (!b) { b = new Burglar(label, who.color); this.all.set(p.id, b); this.group.add(b.group) }
      b.update(p, dt, eye)
    }
    for (const id of [...this.all.keys()]) if (!seen.has(id)) this.remove(id)
  }

  private remove(id: string) {
    const b = this.all.get(id)!
    this.group.remove(b.group)
    b.dispose()
    this.all.delete(id)
  }
}

export class Giant {
  group = new THREE.Group()
  private model = new THREE.Group()
  private legs: THREE.Object3D[]
  private arms: THREE.Object3D[]
  private belly: THREE.Mesh
  private head: THREE.Object3D
  private lids: THREE.Object3D
  private blanket: THREE.Mesh
  private shadow = new THREE.Mesh(shadowGeo, shadowMat)
  private zs: THREE.Sprite[]
  private up = 0
  private phase = 0
  private last = new THREE.Vector2()
  private speed = 0
  /** Set for one frame each time a foot lands. */
  stomp = false

  constructor() {
    const skin = '#e8a27c', gown = '#dfe6f5', stripe = '#8ea3d8'
    const gownShape = [[0.02, 1.1], [1.35, 1.15], [1.3, 2], [1.38, 3], [1.15, 4], [0.8, 4.9], [0.5, 5.15], [0.02, 5.2]].map(([x, y]) => new THREE.Vector2(x, y))
    this.belly = new Shapes().add(new THREE.LatheGeometry(new THREE.SplineCurve(gownShape).getPoints(20), 14).scale(1, 1, 0.85), gown, (x, y, z) => (Math.floor((Math.atan2(x, z) + Math.PI) * 2.23) % 2 ? stripe : null) ?? (y < 1.3 ? '#b9c6ea' : gown)).mesh(lambert)
    const head = new Shapes()
      .ball(0, 5.95, 0, 0.92, skin, 1, 1, 0.95, 12)
      .ball(0, 5.85, 0.95, 0.27, '#d97f62', 1, 0.9, 1.1)
      .ball(-0.92, 5.95, 0, 0.24, skin, 0.6, 1.2, 1).ball(0.92, 5.95, 0, 0.24, skin, 0.6, 1.2, 1)
      .ball(0, 5.35, 0.45, 0.62, '#c9682f', 1.15, 0.9, 0.8)
      .box(-0.55, 6.32, 0.78, -0.14, 6.44, 0.95, '#a04f22').box(0.14, 6.32, 0.78, 0.55, 6.44, 0.95, '#a04f22')
      .ball(-0.32, 6.12, 0.78, 0.17, '#ffffff').ball(0.32, 6.12, 0.78, 0.17, '#ffffff')
      .ball(-0.3, 6.1, 0.92, 0.075, INK).ball(0.3, 6.1, 0.92, 0.075, INK)
    head.add(new THREE.TorusGeometry(0.84, 0.17, 6, 16).rotateX(Math.PI / 2 - 0.15).translate(0, 6.42, -0.05), '#ffffff')
    head.add(new THREE.ConeGeometry(0.8, 1.7, 12).translate(0, 0.85, 0).rotateX(-0.5).translate(0, 6.45, -0.1), '#f0433a').ball(0, 7.88, -0.95, 0.24, '#ffffff')
    this.head = head.mesh(lambert)
    this.lids = new Shapes().ball(-0.32, 6.12, 0.8, 0.2, skin).ball(0.32, 6.12, 0.8, 0.2, skin).mesh(lambert)
    const limb = (build: (s: Shapes) => void, x: number, y: number) => {
      const s = new Shapes()
      build(s)
      const pivot = new THREE.Group()
      pivot.position.set(x, y, 0)
      pivot.add(s.mesh(lambert))
      return pivot
    }
    this.legs = [-0.55, 0.55].map((x) => limb((s) => s.cyl(0, 0, 0.27, 0.34, -1.35, 0.1, skin).ball(0, -1.4, 0.28, 0.42, skin, 0.9, 0.55, 1.45), x, 1.6))
    this.arms = [-1.05, 1.05].map((x) => limb((s) => s.cyl(0, 0, 0.36, 0.42, -1.5, 0.1, gown).cyl(0, 0, 0.25, 0.27, -2.1, -1.4, skin).ball(0, -2.3, 0.05, 0.38, skin), x, 4.5))
    this.model.add(this.belly, this.head, this.lids, ...this.legs, ...this.arms)
    this.model.rotation.order = 'YXZ'

    const bed = HOUSE.covers.find((c) => c.kind === 'bed')!
    this.blanket = new Shapes().ball((bed.x0 + bed.x1) / 2, 2.9, (bed.z0 + bed.z1) / 2 - 1.2, 1, '#5b4bb0', 3, 2.1, 2.9, 12).mesh(lambert)
    this.shadow.scale.setScalar(1.7)
    this.shadow.position.y = 0.1
    this.zs = [0, 1, 2].map(() => textSprite('Z', '#bcd0ff'))
    this.group.add(this.model, this.shadow, this.blanket, ...this.zs)
  }

  update(g: { x: number; z: number; yaw: number; st: GiantState; chasing: boolean }, meter: number, dt: number) {
    const asleep = g.st === 'asleep'
    this.up += ((asleep ? 0 : 1) - this.up) * Math.min(1, dt * (g.st === 'waking' ? 1.8 : 3))
    if (Math.abs(this.up - Math.round(this.up)) < 0.004) this.up = Math.round(this.up)
    const k = this.up
    const now = performance.now() / 1000
    const bed = HOUSE.covers.find((c) => c.kind === 'bed')!
    this.model.position.set(THREE.MathUtils.lerp((bed.x0 + bed.x1) / 2, g.x, k), THREE.MathUtils.lerp(3.5, 0, k), THREE.MathUtils.lerp(bed.z0 + 0.3, g.z, k))
    this.model.rotation.x = (-Math.PI / 2) * (1 - k)
    if (k < 0.5) this.model.rotation.y = Math.PI
    else this.model.rotation.y += angleTo(this.model.rotation.y, g.yaw) * Math.min(1, dt * 9)

    const d = Math.hypot(g.x - this.last.x, g.z - this.last.y)
    this.last.set(g.x, g.z)
    this.speed += ((dt > 0 ? d / dt : 0) - this.speed) * Math.min(1, dt * 8)
    const walking = k > 0.9 && this.speed > 0.8
    const before = Math.sin(this.phase)
    if (walking) this.phase += dt * 6.4
    const swing = walking ? Math.sin(this.phase) : 0
    this.stomp = walking && Math.sign(before) !== Math.sign(Math.sin(this.phase))
    this.legs.forEach((l, i) => (l.rotation.x = (i ? 1 : -1) * swing * 0.6))
    const reach = g.chasing ? -1.35 : 0
    this.arms.forEach((a, i) => { a.rotation.x += ((i ? -1 : 1) * swing * 0.5 + reach - a.rotation.x) * Math.min(1, dt * 8); a.rotation.z = (i ? 1 : -1) * 0.22 })
    const breath = Math.sin(now * (asleep ? 1.75 : 3)) * (asleep ? 0.05 : 0.02)
    this.belly.scale.set(1 + breath, 1, 1 + breath * 2)
    this.head.rotation.z = this.lids.rotation.z = asleep && meter >= 70 ? Math.sin(now * 5) * 0.06 : 0
    this.lids.visible = asleep
    this.blanket.visible = k < 0.3
    this.shadow.visible = k > 0.5
    this.shadow.position.x = this.model.position.x
    this.shadow.position.z = this.model.position.z
    this.zs.forEach((z, i) => {
      const t = (now * 0.35 + i / 3) % 1
      z.visible = asleep && meter < 70
      z.position.set((bed.x0 + bed.x1) / 2 + 0.6 + t * 1.6 + Math.sin(t * 6 + i) * 0.3, 5 + t * 3.4, bed.z1 - 1.6)
      const size = 0.5 + t * 0.9
      z.scale.set(size * 0.7, size, 1)
      z.material.opacity = Math.sin(t * Math.PI)
    })
  }
}

const GOLD = '#ffc83d', GOLD2 = '#f2a51f'
function lootShape(kind: LootKind): THREE.BufferGeometry {
  const s = new Shapes()
  switch (kind) {
    case 'coin':
      s.add(new THREE.CylinderGeometry(0.3, 0.3, 0.08, 14).rotateX(Math.PI / 2).translate(0, 0.32, 0), GOLD).add(new THREE.CylinderGeometry(0.2, 0.2, 0.1, 10).rotateX(Math.PI / 2).translate(0, 0.32, 0), GOLD2)
      break
    case 'ring':
      s.add(new THREE.TorusGeometry(0.24, 0.06, 6, 16).translate(0, 0.3, 0), GOLD).add(new THREE.OctahedronGeometry(0.17).translate(0, 0.64, 0), '#5ff0e0')
      break
    case 'spoon':
      s.ball(0, 0.78, 0, 0.2, '#e9eefc', 1, 1.3, 0.35).cyl(0, 0, 0.05, 0.04, 0.02, 0.6, '#c3cdea', 6)
      break
    case 'painting':
      s.box(-1.1, 0, -0.08, 1.1, 1.7, 0.08, GOLD).box(-0.9, 0.2, -0.1, 0.9, 1.5, 0.1, '#7fc4d8').box(-0.9, 0.2, -0.11, 0.9, 0.62, 0.11, '#3f9a62').ball(0.4, 1.12, 0, 0.22, '#fff3d1', 1, 1, 0.6)
      break
    case 'harp':
      s.cyl(-0.6, 0, 0.12, 0.1, 0, 2, GOLD).box(-0.75, 0, -0.25, 0.75, 0.22, 0.25, GOLD2)
      s.add(new THREE.CylinderGeometry(0.1, 0.12, 1.75, 8).rotateZ(-0.55).translate(0.25, 0.85, 0), GOLD2).add(new THREE.TorusGeometry(0.68, 0.1, 6, 12, Math.PI * 0.8).rotateZ(0.2).translate(0.02, 1.62, 0), GOLD)
      for (let i = 0; i < 5; i++) s.box(-0.42 + i * 0.2, 0.3 + i * 0.22, -0.015, -0.4 + i * 0.2, 1.95, 0.015, '#fff3d1')
      break
  }
  return s.geometry()
}

export class LootPile {
  group = new THREE.Group()
  private meshes = {} as Record<LootKind, THREE.InstancedMesh>
  private halo: THREE.InstancedMesh

  constructor() {
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true, emissive: '#6b4310' })
    for (const kind of ['coin', 'ring', 'spoon', 'painting', 'harp'] as LootKind[]) {
      const m = new THREE.InstancedMesh(lootShape(kind), mat, 128)
      m.frustumCulled = false
      this.meshes[kind] = m
      this.group.add(m)
    }
    this.halo = new THREE.InstancedMesh(new THREE.CircleGeometry(1, 14).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#ffb52e', transparent: true, opacity: 0.22, blending: THREE.AdditiveBlending, depthWrite: false }), 256)
    this.halo.frustumCulled = false
    this.group.add(this.halo)
  }

  /** Held items follow whoever carries them, so they are placed here rather than sent every tick. */
  update(loot: SeenLoot[], spot: (id: string) => { x: number; z: number; yaw: number; own?: boolean } | null) {
    const n: Record<string, number> = { coin: 0, ring: 0, spoon: 0, painting: 0, harp: 0 }
    const now = performance.now() / 1000
    const o = new THREE.Object3D()
    let halos = 0
    for (const l of loot) {
      const m = this.meshes[l.kind]
      if (n[l.kind] >= 128) continue
      const by = l.by.map(spot)
      const [a, b] = by
      if (l.big && a && b) {
        o.position.set((a.x + b.x) / 2, 0.35 + Math.abs(Math.sin(now * 8)) * 0.05, (a.z + b.z) / 2)
        o.rotation.set(0, Math.atan2(-(b.z - a.z), b.x - a.x), 0)
      } else if (!l.big && a) {
        // Your own item sits low and to the right, clear of the middle of the screen.
        const f = a.own ? 0.95 : 0.62, side = a.own ? 0.42 : 0
        o.position.set(a.x + Math.sin(a.yaw) * f - Math.cos(a.yaw) * side, a.own ? 0.36 : 0.42, a.z + Math.cos(a.yaw) * f + Math.sin(a.yaw) * side)
        o.rotation.set(0, a.yaw, 0)
      } else if (!l.big && l.by.length) continue
      else {
        o.position.set(l.x, l.big ? 0.06 : 0.12 + Math.sin(now * 2.2 + l.id) * 0.06, l.z)
        o.rotation.set(0, l.big ? l.id * 1.3 : now * 1.1 + l.id, 0)
        const h = new THREE.Object3D()
        h.position.set(l.x, 0.1, l.z)
        h.scale.setScalar((l.big ? 1.7 : 0.75) + Math.sin(now * 2 + l.id) * 0.06)
        h.updateMatrix()
        this.halo.setMatrixAt(halos++, h.matrix)
      }
      o.scale.setScalar(a?.own && !l.big ? 0.75 : 1)
      o.updateMatrix()
      m.setMatrixAt(n[l.kind]++, o.matrix)
    }
    for (const kind of Object.keys(n) as LootKind[]) { this.meshes[kind].count = n[kind]; this.meshes[kind].instanceMatrix.needsUpdate = true }
    this.halo.count = halos
    this.halo.instanceMatrix.needsUpdate = true
  }
}
