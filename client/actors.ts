import * as THREE from 'three'
import type { House, PrankKind } from '../shared/house.ts'
import type { HouseInfo, LootKind, SeenLoot, Snap, SnapPlayer, TrapKind } from '../shared/sim.ts'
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
  private shadow = new THREE.Mesh(shadowGeo, shadowMat)
  private phase = 0
  private squash = 1

  constructor(public label: string, color: number) {
    this.body = new THREE.Mesh(burglarBody(COLORS[color % COLORS.length]), lambert)
    this.feet = [-0.17, 0.17].map((x) => { const m = new THREE.Mesh(footGeo, lambert); m.position.x = x; return m })
    this.tag = textSprite(label.split('|')[0], COLORS[color % COLORS.length])
    this.tag.position.y = 1.72
    this.shadow.scale.setScalar(0.46)
    this.group.add(this.body, ...this.feet, this.tag, this.shadow)
  }

  update(p: SnapPlayer, dt: number, eye: THREE.Vector3, tags: boolean, house: House) {
    this.group.position.set(p.x, p.y, p.z)
    this.shadow.position.y = house.groundAt(p, p.y) - p.y + 0.09
    // Burglars can overlap. One standing in your face would fill the screen.
    this.group.visible = this.group.position.distanceTo(eye) > 1.25 || Math.hypot(p.x - eye.x, p.z - eye.z) > 0.62
    this.group.rotation.y += angleTo(this.group.rotation.y, p.yaw) * Math.min(1, dt * 14)
    this.phase += dt * (p.moving === 2 ? 17 : p.moving ? 10 : 0)
    const swing = p.moving ? Math.sin(this.phase) : 0
    this.squash += ((p.crouch ? 0.6 : 1) - this.squash) * Math.min(1, dt * 12)
    // Under a cup only the name shows, and only to friends.
    this.body.visible = this.shadow.visible = !p.cup
    this.feet.forEach((f) => (f.visible = !p.cup))
    const talk = p.talk > 0.15 ? 1 + Math.sin(performance.now() / 45) * 0.05 : 1
    this.body.scale.set(2 - this.squash > 1.2 ? 1.15 : 1, this.squash * talk, 2 - this.squash > 1.2 ? 1.15 : 1)
    this.body.position.y = Math.abs(swing) * 0.07
    this.body.rotation.z = swing * (p.moving === 2 ? 0.13 : 0.07)
    this.body.rotation.x = p.moving === 2 ? 0.16 : 0
    this.feet.forEach((f, i) => { const k = i ? swing : -swing; f.position.z = k * 0.2; f.position.y = Math.max(0, k) * 0.1 })
    this.tag.visible = tags && this.group.position.distanceTo(eye) < 11
    this.tag.position.y = p.cup ? 1.55 : 1.6 * this.squash + 0.15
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

  update(players: SnapPlayer[], look: (id: string) => { name: string; color: number } | undefined, skip: string | null, dt: number, eye: THREE.Vector3, house: House, tags = true) {
    const seen = new Set<string>()
    for (const p of players) {
      const who = look(p.id)
      if (!who || p.id === skip || p.hole || (p.status !== 'free' && p.status !== 'caged')) continue
      seen.add(p.id)
      const label = `${who.name}|${who.color}`
      let b = this.all.get(p.id)
      if (b && b.label !== label) { this.remove(p.id); b = undefined }
      if (!b) { b = new Burglar(label, who.color); this.all.set(p.id, b); this.group.add(b.group) }
      b.update(p, dt, eye, tags, house)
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

const limb = (x: number, y: number, z: number, build: (s: Shapes) => void) => {
  const s = new Shapes()
  build(s)
  const pivot = new THREE.Group()
  pivot.position.set(x, y, z)
  pivot.add(s.mesh(lambert))
  return pivot
}

/** The kid: a giant to burglars, with a striped shirt and a propeller cap. */
export class Kid {
  group = new THREE.Group()
  private legs: THREE.Object3D[]
  private arms: THREE.Object3D[]
  private body: THREE.Mesh
  private head = new THREE.Group()
  private propeller: THREE.Mesh
  private broom: THREE.Mesh
  private phase = 0
  private last = new THREE.Vector2()
  private speed = 0
  /** Set for one frame each time a foot lands. */
  stomp = false

  constructor() {
    const skin = '#f0b48c', shirt = '#3f8fe0', shorts = '#d9573f', hair = '#6b3a1e'
    const torso = [[0.02, 1.55], [0.86, 1.6], [0.9, 2], [0.84, 2.7], [0.68, 3.35], [0.34, 3.6], [0.02, 3.62]].map(([x, y]) => new THREE.Vector2(x, y))
    this.body = new Shapes().add(new THREE.LatheGeometry(new THREE.SplineCurve(torso).getPoints(18), 14).scale(1, 1, 0.8), shirt, (_x, y) => (y < 2.05 ? shorts : Math.floor(y / 0.21) % 2 ? '#fff3d1' : shirt)).mesh(lambert)
    const head = new Shapes()
      .ball(0, 0.95, 0, 1.06, skin, 1, 0.96, 0.96, 12)
      .ball(0, 0.78, 1.02, 0.15, '#e0906c').ball(-1.03, 0.9, 0, 0.23, skin, 0.6, 1.1, 1).ball(1.03, 0.9, 0, 0.23, skin, 0.6, 1.1, 1)
      .ball(-0.36, 1.02, 0.88, 0.2, '#ffffff', 1, 1.2, 0.6).ball(0.36, 1.02, 0.88, 0.2, '#ffffff', 1, 1.2, 0.6)
      .ball(-0.34, 0.99, 1.0, 0.1, INK, 1, 1.2, 0.5).ball(0.34, 0.99, 1.0, 0.1, INK, 1, 1.2, 0.5)
      .ball(-0.62, 0.68, 0.78, 0.15, '#f29b84', 1, 0.7, 0.5).ball(0.62, 0.68, 0.78, 0.15, '#f29b84', 1, 0.7, 0.5)
      .box(-0.28, 0.4, 0.86, 0.28, 0.5, 0.97, '#8c3b34').box(-0.09, 0.42, 0.9, 0.09, 0.52, 0.985, '#ffffff')
      .ball(0, 1.12, -0.16, 1.07, hair, 1.02, 0.95, 0.96, 10)
    for (const x of [-0.7, -0.35, 0, 0.35, 0.7]) head.add(new THREE.ConeGeometry(0.2, 0.42, 4).rotateX(Math.PI).translate(x, 1.32, 0.78 - Math.abs(x) * 0.3), hair)
    head.add(new THREE.SphereGeometry(1.05, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.72, 1).translate(0, 1.48, -0.1), '#f2b632', (x, _y, z) => (Math.floor((Math.atan2(x, z + 0.1) + Math.PI) / (Math.PI / 3)) % 2 ? '#e8503f' : '#f2b632'))
    head.box(-0.62, 1.44, 0.75, 0.62, 1.56, 1.5, '#e8503f').cyl(0, -0.1, 0.05, 0.05, 2.15, 2.5, INK, 6)
    this.head.position.y = 3.5
    this.propeller = new Shapes().box(-0.75, -0.03, -0.12, 0.75, 0.03, 0.12, '#46b368').mesh(lambert)
    this.propeller.position.set(0, 2.5, -0.1)
    this.head.add(head.mesh(lambert), this.propeller)
    this.legs = [-0.42, 0.42].map((x) => limb(x, 1.75, 0, (s) => s.cyl(0, 0, 0.36, 0.4, -0.55, 0.1, shorts).cyl(0, 0, 0.21, 0.24, -1.4, -0.5, skin).ball(0, -1.58, 0.2, 0.36, '#ffffff', 0.85, 0.55, 1.4).ball(0, -1.5, 0.05, 0.27, '#e8503f', 0.95, 0.7, 1.1)))
    this.arms = [-0.82, 0.82].map((x) => limb(x, 3.25, 0, (s) => s.cyl(0, 0, 0.3, 0.32, -0.6, 0.12, shirt).cyl(0, 0, 0.18, 0.2, -1.45, -0.5, skin).ball(0, -1.6, 0.03, 0.27, skin)))
    this.broom = new Shapes().cyl(0, 0, 0.07, 0.07, -1.8, 2.4, '#b98a54', 6).box(-0.5, -2.6, -0.16, 0.5, -1.7, 0.16, '#f2b632').mesh(lambert)
    this.broom.position.set(0.1, -1.6, 0.35)
    this.broom.rotation.x = 1
    this.arms[1].add(this.broom)
    const shadow = new THREE.Mesh(shadowGeo, shadowMat)
    shadow.scale.setScalar(1.15)
    shadow.position.y = 0.1
    this.group.add(this.body, this.head, ...this.legs, ...this.arms, shadow)
  }

  update(k: Snap['kid'], dt: number) {
    const now = performance.now() / 1000
    this.group.position.set(k.x, 0, k.z)
    this.group.rotation.y += angleTo(this.group.rotation.y, k.yaw) * Math.min(1, dt * 10)
    const d = Math.hypot(k.x - this.last.x, k.z - this.last.y)
    this.last.set(k.x, k.z)
    if (d < 3) this.speed += ((dt > 0 ? d / dt : 0) - this.speed) * Math.min(1, dt * 8)
    const walking = this.speed > 0.8
    const before = Math.sin(this.phase)
    if (walking) this.phase += dt * (this.speed > 3.6 ? 10 : 7)
    const swing = walking ? Math.sin(this.phase) : 0
    this.stomp = walking && Math.sign(before) !== Math.sign(Math.sin(this.phase))
    const working = k.act === 'working', chasing = k.act === 'chasing', tired = k.act === 'resting'
    this.legs.forEach((l, i) => (l.rotation.x = (i ? 1 : -1) * swing * 0.75))
    this.arms.forEach((a, i) => {
      const want = chasing ? -1.7 + Math.sin(now * 11 + i) * 0.12 : working ? -0.95 + Math.sin(now * 6) * 0.28 : (i ? -1 : 1) * swing * 0.65
      a.rotation.x += (want - a.rotation.x) * Math.min(1, dt * 10)
      a.rotation.z = (i ? 1 : -1) * (working ? -0.18 : 0.12)
    })
    this.broom.visible = working
    this.body.position.y = this.head.position.y = Math.abs(swing) * 0.1
    this.head.position.y += 3.5 + (tired ? Math.sin(now * 7) * 0.08 - 0.1 : 0)
    this.head.rotation.x = tired ? 0.35 : working ? 0.3 : chasing ? 0.18 : 0.08
    this.head.rotation.y = k.act === 'looking' ? Math.sin(now * 2.6) * 0.7 : 0
    this.propeller.rotation.y += dt * (chasing ? 26 : walking ? 7 : 1.5)
  }
}

export class Cat {
  group = new THREE.Group()
  private rig = new THREE.Group()
  private body: THREE.Mesh
  private head: THREE.Mesh
  private eyes: THREE.Mesh
  private legs: THREE.Object3D[]
  private tail: THREE.Object3D[] = []
  private shadow = new THREE.Mesh(shadowGeo, shadowMat)
  private zs = [0, 1].map(() => textSprite('z', '#bcd0ff'))
  private phase = 0
  private last = new THREE.Vector2()
  private speed = 0
  private down = 1

  constructor() {
    const fur = '#f08a2e', dark = '#c4601a', cream = '#ffe6c2'
    this.body = new Shapes().add(new THREE.SphereGeometry(0.66, 12, 9).scale(1, 0.95, 1.85), fur, (_x, y, z) => (y < -0.2 ? cream : Math.floor((z + 2) / 0.26) % 3 === 0 ? dark : fur)).mesh(lambert)
    this.body.position.y = 1.1
    const head = new Shapes().ball(0, 0, 0, 0.62, fur, 1.08, 0.95, 0.95, 12).ball(0, -0.18, 0.46, 0.27, cream, 1.25, 0.8, 0.9).ball(0, -0.05, 0.71, 0.07, '#d9576b')
    for (const x of [-0.38, 0.38]) head.add(new THREE.ConeGeometry(0.24, 0.5, 4).translate(x, 0.66, 0), fur).add(new THREE.ConeGeometry(0.13, 0.32, 4).translate(x, 0.6, 0.1), '#f2a0a8')
    for (const x of [-1, 1]) for (const y of [-0.12, -0.22]) head.box(Math.min(x * 0.3, x * 0.95), y, 0.55, Math.max(x * 0.3, x * 0.95), y + 0.025, 0.58, '#ffffff')
    for (const x of [-0.16, 0, 0.16]) head.box(x - 0.035, 0.36, 0.3, x + 0.035, 0.62, 0.52, dark)
    this.head = head.mesh(lambert)
    this.eyes = new Shapes().ball(-0.24, 0.12, 0.5, 0.13, '#c8ff5a', 1, 1.15, 0.6).ball(0.24, 0.12, 0.5, 0.13, '#c8ff5a', 1, 1.15, 0.6).ball(-0.24, 0.12, 0.58, 0.06, INK, 0.55, 1.6, 0.6).ball(0.24, 0.12, 0.58, 0.06, INK, 0.55, 1.6, 0.6).mesh(new THREE.MeshBasicMaterial({ vertexColors: true }))
    this.head.add(this.eyes)
    this.legs = [[-0.36, 0.75], [0.36, 0.75], [-0.36, -0.8], [0.36, -0.8]].map(([x, z]) => limb(x, 0.9, z, (s) => s.cyl(0, 0, 0.15, 0.2, -0.8, 0.1, fur).ball(0, -0.8, 0.08, 0.19, cream, 1, 0.6, 1.3)))
    let parent: THREE.Object3D = this.rig
    for (let i = 0; i < 4; i++) {
      const seg = limb(0, i ? 0.5 : 1.3, i ? 0 : -1.1, (s) => s.cyl(0, 0, 0.15 - i * 0.015, 0.14 - i * 0.015, 0, 0.55, i % 2 ? dark : fur))
      parent.add(seg)
      this.tail.push(seg)
      parent = seg
    }
    this.shadow.scale.set(0.85, 1, 1.5)
    this.shadow.position.y = 0.1
    this.rig.add(this.body, this.head, ...this.legs)
    this.group.add(this.rig, this.shadow, ...this.zs)
  }

  update(c: Snap['cat'], full: boolean, dt: number) {
    const now = performance.now() / 1000
    const asleep = c.st === 'asleep'
    this.group.position.set(c.x, 0, c.z)
    this.group.rotation.y += angleTo(this.group.rotation.y, asleep ? 0.8 : c.yaw) * Math.min(1, dt * 10)
    const d = Math.hypot(c.x - this.last.x, c.z - this.last.y)
    this.last.set(c.x, c.z)
    if (d < 3) this.speed += ((dt > 0 ? d / dt : 0) - this.speed) * Math.min(1, dt * 8)
    this.down += ((asleep ? 1 : 0) - this.down) * Math.min(1, dt * 5)
    const k = this.down
    this.phase += dt * Math.min(16, this.speed * 3.4)
    const swing = this.speed > 0.4 ? Math.sin(this.phase) : 0
    const belly = full ? 1.45 : 1
    const breath = 1 + Math.sin(now * (asleep ? 2 : 4)) * 0.03
    this.body.scale.set(belly * breath * (1 + k * 0.12), belly * breath * (1 - k * 0.2), 1 - k * 0.12)
    this.body.position.y = 1.1 - k * 0.42 + Math.abs(swing) * 0.08
    const chew = c.st === 'eating' ? Math.sin(now * 16) * 0.12 : c.st === 'playing' ? -0.45 + Math.sin(now * 9) * 0.1 : 0
    this.head.position.set(k * 0.45, 1.68 - k * 1.05 + Math.abs(swing) * 0.06 + chew, 1.18 - k * 0.15)
    this.head.rotation.set(k * 0.35 + (c.st === 'hunting' ? -0.05 : 0), k * 0.7, k * 0.25)
    this.eyes.visible = !asleep
    this.legs.forEach((l, i) => { l.visible = k < 0.6; l.rotation.x = c.st === 'playing' && this.speed < 0.4 && i < 2 ? -0.9 + Math.sin(now * 11 + i * 3) * 0.7 : (i === 0 || i === 3 ? 1 : -1) * swing * 0.8 })
    this.tail.forEach((t, i) => { t.rotation.x = THREE.MathUtils.lerp(i ? 0.22 : -0.7, i ? -0.1 : -1.5, k); t.rotation.z = Math.sin(now * (c.st === 'hunting' ? 7 : 1.6) + i * 0.8) * 0.16 * (1 - k) + k * 0.55 })
    this.zs.forEach((z, i) => {
      const t = (now * 0.4 + i / 2) % 1
      z.visible = asleep
      z.position.set(0.5 + t * 0.5, 1.4 + t * 1.6, 0.8)
      z.scale.set(0.3 + t * 0.3, 0.4 + t * 0.4, 1)
      z.material.opacity = Math.sin(t * Math.PI)
    })
  }
}

// ---- Things to break, the mess they leave, and traps ----

const puddle = (s: Shapes, color: string, r: number) => {
  for (const [x, z, k] of [[0, 0, 1], [0.7, 0.3, 0.55], [-0.6, 0.45, 0.6], [0.2, -0.7, 0.5]]) s.cyl(x * r, z * r, r * k, r * k, 0.05, 0.09 + k * 0.01, color, 12)
  return s
}
const shards = (s: Shapes, colors: string[], n = 11) => {
  for (let i = 0; i < n; i++) {
    const a = i * 2.4, r = 0.25 + (i % 5) * 0.22
    s.add(new THREE.CylinderGeometry(0.2, 0.24, 0.05, 3).rotateX(((i % 3) - 1) * 0.35).rotateY(a).translate(Math.cos(a) * r, 0.1, Math.sin(a) * r), colors[i % colors.length])
  }
  return s
}
function propShape(kind: PrankKind): THREE.BufferGeometry {
  const s = new Shapes()
  switch (kind) {
    case 'plates': for (let i = 0; i < 6; i++) s.cyl(0, 0, 0.34, 0.6, i * 0.13, i * 0.13 + 0.12, i % 2 ? '#6fa8dc' : '#f4fbfa', 14); break
    case 'tea': s.cyl(0, 0, 0.5, 0.62, 0, 0.09, '#f4fbfa', 14).cyl(0, 0, 0.26, 0.4, 0.09, 0.72, '#f29b84', 12).cyl(0, 0, 0.35, 0.35, 0.68, 0.74, '#c98d5a', 12).add(new THREE.TorusGeometry(0.17, 0.05, 6, 10).translate(0.46, 0.42, 0), '#f29b84'); break
    case 'vase': s.add(new THREE.LatheGeometry([[0.02, 0], [0.32, 0.02], [0.46, 0.5], [0.24, 1.05], [0.34, 1.3]].map(([x, y]) => new THREE.Vector2(x, y)), 12), '#6fa8dc'); for (const [x, z, c] of [[0.2, 0, '#e8503f'], [-0.2, 0.12, '#f2b632'], [0, -0.2, '#ff7ab8']] as const) s.cyl(x, z, 0.03, 0.03, 1.1, 1.9, '#3f9a62', 5).ball(x, 2, z, 0.17, c, 1, 0.7, 1); break
    case 'milk': s.cyl(0, 0, 0.36, 0.36, 0, 1.1, '#f4fbfa', 12).cyl(0, 0, 0.36, 0.16, 1.1, 1.5, '#f4fbfa', 12).cyl(0, 0, 0.2, 0.2, 1.5, 1.68, '#3f8fe0', 12).box(-0.25, 0.35, 0.3, 0.25, 0.8, 0.38, '#3f8fe0'); break
    case 'flour': s.box(-0.5, 0, -0.32, 0.5, 1.3, 0.32, '#e9d9b5').box(-0.5, 1.3, -0.1, 0.5, 1.5, 0.1, '#d6c293').box(-0.32, 0.4, 0.3, 0.32, 0.95, 0.35, '#e8503f'); break
    case 'toys': s.box(-0.75, 0, -0.5, 0.75, 0.75, 0.5, '#3f8fe0').box(-0.65, 0.7, -0.4, 0.65, 0.78, 0.4, '#245a96').ball(-0.35, 0.9, 0, 0.27, '#e8503f').ball(0.3, 0.88, 0.12, 0.24, '#f2b632').box(-0.05, 0.75, -0.32, 0.35, 1.15, 0.02, '#46b368'); break
    case 'laundry': s.cyl(0, 0, 0.55, 0.72, 0, 0.85, '#d8c08a', 12).ball(0, 0.88, 0, 0.6, '#f4fbfa', 1, 0.45, 1).ball(0.25, 1.05, 0.15, 0.32, '#ff7ab8', 1, 0.6, 1).ball(-0.28, 1, -0.1, 0.32, '#6fa8dc', 1, 0.6, 1); break
    case 'books': ['#d9573f', '#f0b45c', '#3f7d68', '#5c6fb0', '#7b4a63'].forEach((c, i) => s.box(-0.5 + (i % 2) * 0.08, i * 0.24, -0.36, 0.5 + (i % 2) * 0.08, i * 0.24 + 0.22, 0.36, c)); break
    case 'ink': s.cyl(0, 0, 0.4, 0.4, 0, 0.5, '#2a2f6b', 10).cyl(0, 0, 0.18, 0.18, 0.5, 0.7, '#14122e', 10).cyl(0.1, 0, 0.03, 0.05, 0.6, 1.5, '#fff3d1', 5); break
    case 'plant': s.cyl(0, 0, 0.45, 0.62, 0, 0.9, '#c96f4a', 10).cyl(0, 0, 0.55, 0.55, 0.85, 0.92, '#5a3a26', 10); for (let i = 0; i < 6; i++) s.add(new THREE.ConeGeometry(0.17, 1.5, 4).translate(0, 0.75, 0).rotateX(0.35).rotateY(i * 1.05).translate(0, 0.85, 0), i % 2 ? '#3f9a62' : '#2f7d50'); break
    case 'paper': s.cyl(0, 0, 0.42, 0.42, 0, 0.85, '#f8f8ff', 14).cyl(0, 0, 0.15, 0.15, 0.84, 0.88, '#b98a54', 10).cyl(0.75, 0.2, 0.36, 0.36, 0, 0.8, '#eef0fb', 14); break
    case 'soap': s.cyl(0, 0, 0.36, 0.3, 0, 1.1, '#ff7ab8', 10).cyl(0, 0, 0.1, 0.1, 1.1, 1.35, '#ffffff', 8).box(-0.08, 1.35, -0.08, 0.35, 1.45, 0.08, '#ffffff'); break
  }
  return s.geometry()
}
function messShape(kind: PrankKind): THREE.BufferGeometry {
  const s = new Shapes()
  switch (kind) {
    case 'plates': shards(s, ['#f4fbfa', '#6fa8dc'], 14); break
    case 'tea': puddle(s, '#c98d5a', 0.95).add(new THREE.CylinderGeometry(0.4, 0.26, 0.6, 10).rotateZ(1.5).translate(0.5, 0.4, 0.2), '#f29b84'); break
    case 'vase': shards(puddle(s, '#9fcbe8', 0.8), ['#6fa8dc'], 9).ball(0.4, 0.2, 0.3, 0.17, '#e8503f').ball(-0.4, 0.2, -0.1, 0.17, '#f2b632'); break
    case 'milk': puddle(s, '#fbfdff', 1.15).add(new THREE.CylinderGeometry(0.34, 0.34, 1.1, 10).rotateZ(1.57).rotateY(0.6).translate(0.6, 0.36, 0.3), '#e3eef2'); break
    case 'flour': puddle(s, '#f6efdd', 1).add(new THREE.ConeGeometry(0.75, 0.5, 10).translate(0, 0.3, 0), '#fffaf0'); break
    case 'toys': ['#e8503f', '#f2b632', '#46b368', '#3f8fe0', '#ff7ab8', '#e8503f'].forEach((c, i) => { const a = i * 1.1, r = 0.5 + (i % 3) * 0.35; if (i % 2) s.ball(Math.cos(a) * r, 0.25, Math.sin(a) * r, 0.25, c); else s.box(Math.cos(a) * r - 0.2, 0, Math.sin(a) * r - 0.2, Math.cos(a) * r + 0.2, 0.4, Math.sin(a) * r + 0.2, c) }); break
    case 'laundry': ['#ff7ab8', '#f4fbfa', '#6fa8dc', '#f2b632'].forEach((c, i) => s.ball(Math.cos(i * 1.6) * 0.7, 0.12, Math.sin(i * 1.6) * 0.7, 0.55, c, 1, 0.25, 0.7)); break
    case 'books': ['#d9573f', '#f0b45c', '#3f7d68', '#5c6fb0'].forEach((c, i) => s.add(new THREE.BoxGeometry(1, 0.2, 0.7).rotateY(i * 0.9).translate(Math.cos(i * 1.7) * 0.6, 0.14 + (i % 2) * 0.12, Math.sin(i * 1.7) * 0.6), c)); break
    case 'ink': puddle(s, '#2a2f6b', 1); break
    case 'plant': puddle(s, '#5a3a26', 0.9).add(new THREE.CylinderGeometry(0.55, 0.42, 0.85, 9).rotateZ(1.5).translate(0.55, 0.5, 0.2), '#c96f4a'); for (let i = 0; i < 4; i++) s.add(new THREE.ConeGeometry(0.16, 1.2, 4).rotateZ(1.5).rotateY(i * 0.7).translate(-0.4, 0.2, (i - 1.5) * 0.25), '#3f9a62'); break
    case 'paper': for (let i = 0; i < 9; i++) s.add(new THREE.BoxGeometry(0.62, 0.03, 0.5).rotateY(i * 0.55).translate(Math.cos(i * 0.8) * (0.3 + i * 0.1), 0.09 + (i % 3) * 0.02, Math.sin(i * 0.8) * (0.3 + i * 0.1)), i % 2 ? '#ffffff' : '#e6e9f7'); break
    case 'soap': puddle(s, '#ffb3d6', 0.95); for (let i = 0; i < 7; i++) s.ball(Math.cos(i * 0.9) * 0.6, 0.22, Math.sin(i * 0.9) * 0.5, 0.12 + (i % 3) * 0.05, '#ffffff'); break
  }
  return s.geometry()
}
function trapShape(kind: TrapKind): THREE.BufferGeometry {
  const s = new Shapes()
  if (kind === 'snap') s.box(-0.36, 0, -0.55, 0.36, 0.1, 0.55, '#c99a5b').box(-0.3, 0.1, 0.32, 0.3, 0.16, 0.4, '#c3cdea').box(-0.3, 0.1, -0.05, -0.24, 0.16, 0.4, '#c3cdea').box(0.24, 0.1, -0.05, 0.3, 0.16, 0.4, '#c3cdea').cyl(0, 0, 0.08, 0.08, 0.1, 0.2, '#8b9aa3', 8).add(new THREE.CylinderGeometry(0.19, 0.19, 0.16, 3).translate(0, 0.2, -0.3), '#ffd23e')
  if (kind === 'honey') puddle(s, '#f2a51f', 0.98).cyl(0.2, -0.1, 0.35, 0.3, 0.08, 0.16, '#ffc83d', 10)
  if (kind === 'box') { const c = '#c99a5b'; s.box(-0.85, 0, -0.85, 0.85, 1.3, -0.78, c).box(-0.85, 0, 0.78, 0.85, 1.3, 0.85, c).box(-0.85, 0, -0.85, -0.78, 1.3, 0.85, c).box(0.78, 0, -0.85, 0.85, 1.3, 0.85, c).box(-0.88, 1.26, -0.88, 0.88, 1.36, 0.88, '#dcb377').box(-0.1, 1.36, -0.88, 0.1, 1.38, 0.88, '#efe3c8') }
  if (kind === 'bell') { for (const [x, z] of [[-0.75, 0], [0.75, 0], [0, 0.75], [0, -0.75]]) s.cyl(x, z, 0.05, 0.05, 0, 0.42, '#d9573f', 6).ball(x, 0.46, z, 0.13, '#ffc83d'); s.add(new THREE.TorusGeometry(0.75, 0.025, 4, 20).rotateX(Math.PI / 2).translate(0, 0.3, 0), '#fff3d1') }
  return s.geometry()
}
const stickGeo = () => new Shapes().cyl(0, 0.75, 0.05, 0.05, 0, 0.95, '#8a5334', 6).add(new THREE.CylinderGeometry(0.2, 0.2, 0.07, 12).rotateX(1.2).translate(0, 0.16, 0), GOLD).geometry()

export class Props {
  group = new THREE.Group()
  private items: { whole: THREE.Mesh; mess: THREE.Mesh; broke: number }[]
  private bits: THREE.InstancedMesh
  private cups: THREE.InstancedMesh
  private flying: { x: number; y: number; z: number; vx: number; vy: number; vz: number; born: number; color: THREE.Color }[] = []
  private traps = new Map<number, THREE.Group>()
  private geo = new Map<TrapKind, THREE.BufferGeometry>()
  private stick: THREE.BufferGeometry | null = null
  private rings: THREE.InstancedMesh
  private marks: THREE.Sprite[] = []
  private pings: { sprite: THREE.Sprite; until: number }[] = []

  constructor(private house: House) {
    this.items = house.pranks.map((p) => {
      const whole = new THREE.Mesh(propShape(p.kind), lambert), mess = new THREE.Mesh(messShape(p.kind), lambert)
      whole.position.set(p.x, p.y, p.z)
      mess.position.set(p.mx, 0, p.mz)
      this.group.add(whole, mess)
      return { whole, mess, broke: 0 }
    })
    this.bits = new THREE.InstancedMesh(new THREE.TetrahedronGeometry(0.16), new THREE.MeshLambertMaterial(), 90)
    this.bits.frustumCulled = false
    const cup = new Shapes().add(new THREE.CylinderGeometry(0.44, 0.62, 1.15, 14, 6).translate(0, 0.6, 0), '#fbfbf5', (_x, y) => (y > 0.45 && y < 0.95 ? '#e8503f' : '#fbfbf5')).add(new THREE.TorusGeometry(0.62, 0.05, 5, 16).rotateX(Math.PI / 2).translate(0, 0.06, 0), '#e9e4d2').box(-0.1, 0.05, 0.54, 0.1, 0.2, 0.66, '#14122e')
    this.cups = new THREE.InstancedMesh(cup.geometry(), lambert, 24)
    this.cups.frustumCulled = false
    this.group.add(this.bits, this.cups)
    this.rings = new THREE.InstancedMesh(new THREE.RingGeometry(0.82, 1, 20).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#ff5a3c', transparent: true, opacity: 0.75, depthWrite: false }), house.pranks.length)
    this.rings.frustumCulled = false
    this.group.add(this.rings)
  }

  /** Shows the kid player where a sound came from. */
  ping(x: number, z: number) {
    const sprite = textSprite('!', '#ff5a3c')
    sprite.position.set(x, 2, z)
    sprite.scale.set(1, 2, 1)
    sprite.material.depthTest = false
    this.group.add(sprite)
    this.pings.push({ sprite, until: performance.now() + 2200 })
  }

  /** Sends pieces flying where something just broke. */
  private burst(kind: PrankKind, x: number, y: number, z: number, now: number, pieces = 22) {
    const color = { plates: '#f4fbfa', tea: '#c98d5a', vase: '#6fa8dc', milk: '#ffffff', flour: '#fffaf0', toys: '#f2b632', laundry: '#ff7ab8', books: '#d9573f', soap: '#ffb3d6', ink: '#2a2f6b', plant: '#5a3a26', paper: '#ffffff' }[kind]
    for (let i = 0; i < pieces; i++) {
      const a = Math.random() * Math.PI * 2, v = 1 + Math.random() * 2.6
      this.flying.push({ x, y: y + 0.15, z, vx: Math.cos(a) * v, vy: 2 + Math.random() * 3.6, vz: Math.sin(a) * v, born: now, color: new THREE.Color(color) })
    }
    if (this.flying.length > 90) this.flying.splice(0, this.flying.length - 90)
  }

  /** All cups look alike. Your own is left out, you are looking out of it. */
  placeCups(cups: Snap['cups'], own: number | null) {
    const o = new THREE.Object3D()
    let n = 0
    for (const c of cups) {
      if (c.id === own || n >= 24) continue
      o.position.set(c.x, c.y, c.z)
      o.rotation.set(0, c.id * 1.7, 0)
      o.updateMatrix()
      this.cups.setMatrixAt(n++, o.matrix)
    }
    this.cups.count = n
    this.cups.instanceMatrix.needsUpdate = true
  }

  dispose() {
    this.group.traverse((o) => { if (o instanceof THREE.Mesh) o.geometry.dispose() })
  }

  update(h: HouseInfo, asKid: boolean) {
    const now = performance.now()
    const o = new THREE.Object3D()
    let n = 0
    this.items.forEach((it, i) => {
      const p = this.house.pranks[i]
      const gone = !!h.pranked[i]
      if (!gone) it.broke = 0
      else if (!it.broke) { it.broke = now; this.burst(p.kind, p.x, p.y, p.z, now, 9) }
      // It topples to the floor first, then bursts.
      const t = gone ? Math.min(1, (now - it.broke) / (p.y > 1 ? 420 : 260)) : 0
      if (gone && t >= 1 && it.whole.visible) this.burst(p.kind, p.mx, 0, p.mz, now)
      it.whole.visible = !gone || t < 1
      it.whole.position.set(THREE.MathUtils.lerp(p.x, p.mx, t), p.y * (1 - t * t) + Math.sin(t * Math.PI) * 0.5, THREE.MathUtils.lerp(p.z, p.mz, t))
      it.whole.rotation.set(t * 2.6, 0, t * 1.4)
      it.mess.visible = gone && t >= 1 && h.chores.some((c) => c.prank === i && !c.done)
      if (!gone && !asKid) {
        o.position.set(p.x, p.y + 0.07, p.z)
        o.scale.setScalar(0.95 + Math.sin(now / 260 + i) * 0.08)
        o.updateMatrix()
        this.rings.setMatrixAt(n++, o.matrix)
      }
    })
    this.rings.count = n
    this.rings.instanceMatrix.needsUpdate = true

    this.flying = this.flying.filter((b) => now - b.born < 1100)
    this.flying.forEach((b, i) => {
      const t = (now - b.born) / 1000
      o.position.set(b.x + b.vx * t, Math.max(0.08, b.y + b.vy * t - 6 * t * t), b.z + b.vz * t)
      o.rotation.set(t * 9 + i, t * 7, i)
      o.scale.setScalar(Math.min(1, (1.1 - t) * 3))
      o.updateMatrix()
      this.bits.setMatrixAt(i, o.matrix)
      this.bits.setColorAt(i, b.color)
    })
    o.rotation.set(0, 0, 0)
    this.bits.count = this.flying.length
    this.bits.instanceMatrix.needsUpdate = true
    if (this.bits.instanceColor) this.bits.instanceColor.needsUpdate = true

    const alive = new Set(h.traps.map((t) => t.id))
    for (const [id, g] of this.traps) if (!alive.has(id)) { this.group.remove(g); this.traps.delete(id) }
    for (const t of h.traps) {
      let g = this.traps.get(t.id)
      if (!g) {
        if (!this.geo.has(t.kind)) this.geo.set(t.kind, trapShape(t.kind))
        g = new THREE.Group()
        g.add(new THREE.Mesh(this.geo.get(t.kind)!, lambert))
        if (t.kind === 'box') g.add(new THREE.Mesh((this.stick ??= stickGeo()), lambert))
        g.position.set(t.x, 0.06, t.z)
        g.rotation.y = t.kind === 'box' ? 0 : t.id * 1.3
        this.traps.set(t.id, g)
        this.group.add(g)
      }
      if (t.kind === 'box') {
        // Propped up on a stick until someone walks in.
        const box = g.children[0]
        box.rotation.x += ((t.who ? 0 : -0.6) - box.rotation.x) * 0.3
        box.position.y = t.who ? 0.05 + Math.abs(Math.sin(now / 90)) * 0.05 : 0.35
        box.position.z = t.who ? 0 : -0.25
        g.children[1].visible = !t.who
      }
    }

    // The kid sees a mark over every job that still needs doing.
    const todo = asKid ? h.chores.filter((c) => !c.done) : []
    while (this.marks.length < todo.length) { const m = textSprite('★', '#ffcf5c'); m.material.depthTest = false; this.marks.push(m); this.group.add(m) }
    this.marks.forEach((m, i) => {
      m.visible = i < todo.length
      if (m.visible) { m.position.set(todo[i].x, 2.2 + Math.sin(now / 300 + i) * 0.15, todo[i].z); m.scale.set(0.95, 1.1, 1) }
    })
    this.pings = this.pings.filter((p) => {
      if (p.until > now) { p.sprite.material.opacity = Math.min(1, (p.until - now) / 700); return true }
      this.group.remove(p.sprite)
      p.sprite.material.map?.dispose()
      p.sprite.material.dispose()
      return false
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
    case 'toy':
      s.ball(0, 0.34, 0, 0.34, '#ff5fa2', 1, 1, 1, 10)
      for (const a of [0, 1.05, 2.1]) s.add(new THREE.TorusGeometry(0.345, 0.03, 5, 16).rotateY(a).rotateX(0.5).translate(0, 0.34, 0), '#ffc2dc')
      s.box(0.2, 0.02, 0.1, 0.95, 0.07, 0.17, '#ff5fa2').box(0.9, 0.02, 0.1, 0.97, 0.07, 0.55, '#ff5fa2')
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
    for (const kind of ['coin', 'ring', 'spoon', 'painting', 'harp', 'toy'] as LootKind[]) {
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
  update(loot: SeenLoot[], played: number | null, spot: (id: string) => { x: number; y: number; z: number; yaw: number; own?: boolean } | null) {
    const n: Record<string, number> = { coin: 0, ring: 0, spoon: 0, painting: 0, harp: 0, toy: 0 }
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
        o.position.set(a.x + Math.sin(a.yaw) * f - Math.cos(a.yaw) * side, a.y + (a.own ? 0.36 : 0.42), a.z + Math.cos(a.yaw) * f + Math.sin(a.yaw) * side)
        o.rotation.set(0, a.yaw, 0)
      } else if (!l.big && l.by.length) continue
      else {
        o.position.set(l.x, l.y + (l.big ? 0.06 : 0.12 + Math.sin(now * 2.2 + l.id) * 0.06), l.z)
        o.rotation.set(0, l.big ? l.id * 1.3 : now * 1.1 + l.id, 0)
        if (l.id === played) { o.position.x += Math.sin(now * 7) * 0.35; o.position.z += Math.cos(now * 5) * 0.3; o.rotation.z = now * 8 }
        const h = new THREE.Object3D()
        h.position.set(l.x, l.y + 0.1, l.z)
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
