import '@fontsource/lilita-one'
import * as THREE from 'three'
import { C } from '../shared/constants.ts'
import { HOUSE, type Doors } from '../shared/house.ts'
import { walk, type Input, type Loot, type Snap, type SnapPlayer } from '../shared/sim.ts'
import { Burglars, Giant, LootPile } from './actors.ts'
import { Controls } from './input.ts'
import { Net } from './net.ts'
import { Sound } from './sound.ts'
import { UI } from './ui.ts'
import { Voice } from './voice.ts'
import { buildLights, buildWorld } from './world.ts'
import './style.css'

const canvas = document.getElementById('view') as HTMLCanvasElement
const renderer = new THREE.WebGLRenderer({ canvas, antialias: devicePixelRatio < 2, powerPreference: 'high-performance' })
const scene = new THREE.Scene()
const camera = new THREE.PerspectiveCamera(72, 1, 0.05, 80)
const world = buildWorld()
const burglars = new Burglars()
const giant = new Giant()
const pile = new LootPile()
buildLights(scene)
scene.add(world.group, burglars.group, giant.group, pile.group)
// A faint lantern on the camera keeps dark corners readable on dim phone screens.
const lantern = new THREE.PointLight('#ffe2b0', 5, 11, 1.1)
lantern.position.set(0, 0.9, 1.4)
camera.add(lantern)
scene.add(camera)

let quality = Math.min(devicePixelRatio, 1.75)
function resize() {
  renderer.setPixelRatio(quality)
  renderer.setSize(innerWidth, innerHeight, false)
  camera.aspect = innerWidth / innerHeight
  camera.updateProjectionMatrix()
}
addEventListener('resize', resize)
resize()

const net = new Net()
const controls = new Controls(document.getElementById('touch')!)
const sound = new Sound()
const voice = new Voice(net, sound)
const ui = new UI(net, controls, sound, voice)

// ---- Own movement, predicted ----

let seq = 0
let pending: Input[] = []
let pos = { x: HOUSE.spawn.x, z: HOUSE.spawn.z }
let prev = { ...pos }
let slip = { x: 0, z: 0 } // leftover correction, faded out so fixes are not seen as jumps
let snap: Snap | null = null
let latestAck = 0

const myLoot = (): Loot | undefined => {
  if (!snap || snap.me.held === null) return
  const l = net.loot.find((o) => o.id === snap!.me.held)
  return l && ({ ...l, at: 'held', value: 0 } as Loot)
}
const doorsNow = (): Doors => ({ open: snap?.doors ?? HOUSE.doors.map(() => false), extra: !!net.info?.extra })

net.onSnap = (s) => {
  const jumped = !snap || snap.phase !== s.phase || snap.me.status !== s.me.status
  snap = s
  latestAck = s.ack
  pending = pending.filter((i) => i.seq > latestAck)
  const before = pos
  let p = { x: s.me.x, z: s.me.z }
  let q = p
  if (s.me.status === 'free') {
    const held = myLoot(), doors = doorsNow()
    for (const i of pending) { q = p; const w = walk({ ...p, crouch: i.crouch }, i, held, doors, C.tick); p = { x: w.x, z: w.z } }
  }
  const dx = before.x - p.x, dz = before.z - p.z
  if (jumped || Math.hypot(dx, dz) > 3) slip = { x: 0, z: 0 }
  else { slip.x += dx; slip.z += dz }
  pos = p
  prev = pending.length ? q : p
}

function localTick() {
  if (!snap || net.status !== 'on') return
  const c = controls.read()
  const yaw = Math.round(controls.yaw * 1000) / 1000
  const f = { x: Math.sin(yaw), z: Math.cos(yaw) }
  let mx = f.x * c.y - f.z * c.x, mz = f.z * c.y + f.x * c.x
  const len = Math.hypot(mx, mz)
  if (len > 1) { mx /= len; mz /= len }
  const input: Input = { seq: ++seq, mx: Math.round(mx * 1000) / 1000, mz: Math.round(mz * 1000) / 1000, yaw, crouch: controls.crouch, use: c.use, pocket: c.pocket }
  if (c.pocket >= 0) sound.play('pocket', null)
  net.input(input)
  prev = pos
  if (snap.me.status !== 'free') return
  pending.push(input)
  if (pending.length > 40) pending.shift()
  const w = walk({ ...pos, crouch: input.crouch }, input, myLoot(), doorsNow(), C.tick)
  pos = { x: w.x, z: w.z }
}

// ---- Everyone else, drawn slightly in the past ----

const lerp = THREE.MathUtils.lerp
const lerpAngle = (a: number, b: number, k: number) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * k

function between(now: number): { players: SnapPlayer[]; giant: Snap['giant'] } | null {
  const list = net.snaps
  if (!list.length) return null
  const t = now / 1000 + net.offset - 0.12
  let i = list.length - 1
  while (i > 0 && list[i - 1].s.t > t) i--
  const b = list[i].s, a = list[Math.max(0, i - 1)].s
  const k = b.t > a.t ? Math.min(1, Math.max(0, (t - a.t) / (b.t - a.t))) : 1
  const mix = <T extends { x: number; z: number; yaw: number }>(p: T | undefined, q: T): T =>
    !p || Math.hypot(p.x - q.x, p.z - q.z) > 3 ? q : { ...q, x: lerp(p.x, q.x, k), z: lerp(p.z, q.z, k), yaw: lerpAngle(p.yaw, q.yaw, k) }
  return { players: b.players.map((q) => mix(a.players.find((p) => p.id === q.id), q)), giant: mix(a.giant, b.giant) }
}

// ---- Events ----

const nameOf = (id?: string) => net.info?.players.find((p) => p.id === id)?.name ?? 'Someone'
function events() {
  const you = net.info?.you
  for (const e of net.fx.splice(0)) {
    if (e.k === 'caught' && e.id === you) { shake = 1.2; navigator.vibrate?.(300) }
    if (e.k === 'shove' && e.id === you) { shake = Math.max(shake, 0.7); navigator.vibrate?.(80) }
    if (e.k === 'spotted' && e.id !== you) continue
    if (e.k === 'spotted') navigator.vibrate?.([60, 60, 60])
    sound.play(e.k, ['grab', 'stash'].includes(e.k) && e.id === you ? null : e)
    if (e.k === 'wake') shake = Math.max(shake, 0.6)
    if (e.k === 'spotted') ui.toast('He sees you. Run!', 'bad')
    if (e.k === 'caught') ui.toast(e.id === you ? 'He got you!' : `${nameOf(e.id)} was caught`, 'bad')
    if (e.k === 'freed') ui.toast(e.id === you ? 'You are free!' : `${nameOf(e.id)} is free again`)
    if (e.k === 'escape') ui.toast(e.id === you ? 'You made it out' : `${nameOf(e.id)} climbed out`)
    if (e.k === 'night') ui.toast(`Night ${net.info?.night ?? ''}: quota $${net.info?.quota ?? ''}`)
  }
}

net.onInfo = (i) => {
  if (i.phase === 'night' && ui.screen !== 'hud') { controls.yaw = Math.PI / 2; controls.pitch = 0; controls.crouch = false; keepAwake() }
  ui.info(i)
  if (voice.mic !== 'off' || i.phase === 'night') voice.listen()
  if (new URLSearchParams(location.search).get('room') !== i.code) history.replaceState(null, '', `/?room=${i.code}`)
}
net.onStatus = (text) => {
  if (net.status === 'off') { voice.leave(); snap = null; pending = []; ui.home(text); ui.setNotice('') } else ui.setNotice(text)
  if (net.status === 'on') { pending = []; seq = 0; snap = null }
}

let wakeLock: any = null
async function keepAwake() {
  try { wakeLock ??= await (navigator as any).wakeLock?.request('screen'); wakeLock?.addEventListener('release', () => (wakeLock = null)) } catch { /* not supported, or battery saver */ }
}
document.addEventListener('visibilitychange', () => { if (!document.hidden && ui.screen === 'hud') keepAwake() })
// A finished tap is what iPhones accept as permission to play sound. Capture, because buttons stop these events.
for (const t of ['pointerdown', 'pointerup', 'touchend', 'click']) addEventListener(t, () => sound.unlock(), { capture: true })

// ---- Frame loop ----

let last = performance.now()
let acc = 0
let shake = 0
let eyeH = 1.12
let watch = 0
let seenTaps = 0
let slowFrames = 0
let fps = 60
const showFps = new URLSearchParams(location.search).has('fps')
const fpsBox = document.createElement('div')
if (showFps) { fpsBox.style.cssText = 'position:fixed;left:50%;top:60px;font:700 13px monospace;color:#7fe39a'; document.body.append(fpsBox) }

function frame(now: number) {
  requestAnimationFrame(frame)
  const dt = Math.min(0.1, (now - last) / 1000)
  last = now
  acc = Math.min(acc + dt, 0.25)
  while (acc >= C.tick) { acc -= C.tick; localTick() }
  events()

  fps += (1 / Math.max(dt, 0.001) - fps) * 0.05
  slowFrames = fps < 38 ? slowFrames + 1 : 0
  if (slowFrames > 90 && quality > 0.8) { quality = Math.max(0.8, quality * 0.8); slowFrames = 0; resize() }
  if (showFps) fpsBox.textContent = `${Math.round(fps)} fps, ${renderer.info.render.calls} calls, ${renderer.info.render.triangles} tris, x${quality.toFixed(2)}`

  const info = net.info
  const fade = Math.exp(-dt * 12)
  slip.x *= fade
  slip.z *= fade
  const k = acc / C.tick
  const me = { x: lerp(prev.x, pos.x, k) + slip.x, z: lerp(prev.z, pos.z, k) + slip.z }

  const seen = between(now)
  if (!snap || !info || !seen || info.phase === 'lobby') {
    if (snap && info) voice.mix(snap, info, { ...pos, yaw: 0 })
    // Slow drift through the living room behind the menus.
    const a = now / 9000
    camera.position.set(10 + Math.cos(a) * 3, 2.6, 11 + Math.sin(a) * 1.6)
    camera.lookAt(30, 3, 7 + Math.sin(a) * 3)
    burglars.update([], () => undefined, null, dt, camera.position)
    pile.update([], () => null)
    giant.update({ ...HOUSE.bedside, yaw: 0, st: 'asleep', chasing: false }, 0, dt)
    renderer.render(scene, camera)
    return
  }

  const free = seen.players.filter((p) => p.status === 'free')
  const outside = snap.me.status === 'escaped' || snap.me.status === 'spectator'
  if (controls.taps !== seenTaps) { seenTaps = controls.taps; if (outside) watch++ }
  const target = outside && free.length ? free[watch % free.length] : null
  ui.watching = target ? nameOf(target.id) : ''

  const view = target ?? { ...me, yaw: controls.yaw, crouch: snap.me.crouch || controls.crouch }
  eyeH += ((view.crouch ? 0.62 : 1.12) - eyeH) * Math.min(1, dt * 12)
  const moving = !target && Math.hypot(pos.x - prev.x, pos.z - prev.z) / C.tick
  const bob = moving && moving > 0.5 ? Math.sin(now / (moving > 3 ? 55 : 95)) * 0.028 : 0
  shake = Math.max(0, shake - dt * 1.8)
  const jolt = shake * shake * 0.12
  camera.position.set(view.x + (Math.random() - 0.5) * jolt, eyeH + bob + (Math.random() - 0.5) * jolt, view.z + (Math.random() - 0.5) * jolt)
  camera.rotation.set(target ? 0 : controls.pitch, view.yaw + Math.PI, 0, 'YXZ')

  const roster = (id: string) => info.players.find((p) => p.id === id)
  burglars.update(seen.players, roster, target?.id ?? (outside ? null : info.you), dt, camera.position)
  pile.update(net.loot, (id) => (id === info.you ? { ...me, yaw: controls.yaw, own: true } : seen.players.find((p) => p.id === id) ?? null))
  giant.update(seen.giant, snap.meter, dt)
  world.doors(snap.doors, dt)
  world.sack.scale.setScalar(0.75 + Math.min(0.6, (snap.me.sack / Math.max(1, info.quota)) * 0.45))

  sound.listen(view.x, view.z, view.yaw)
  if (info.phase === 'night') {
    sound.ambience(seen.giant, snap.giant.st, snap.meter)
    if (giant.stomp) {
      sound.play('step', seen.giant)
      const near = 1 - Math.hypot(seen.giant.x - view.x, seen.giant.z - view.z) / 16
      if (near > 0) shake = Math.max(shake, near * 0.75)
    }
  }
  voice.mix(snap, info, view)
  ui.frame(snap, info)
  renderer.render(scene, camera)
}

const back = Net.recent()
const invite = new URLSearchParams(location.search).get('room')?.toUpperCase()
ui.home()
if (back && (!invite || invite === back.code)) net.join(back.code, back.name).catch(() => {})
requestAnimationFrame(frame)

// Read-only handles for the browser tests.
Object.assign(window, { bb: { net, controls, voice, get snap() { return snap }, get me() { return pos }, get fps() { return fps }, render: renderer.info.render } })
