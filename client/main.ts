import '@fontsource/lilita-one'
import * as THREE from 'three'
import { C } from '../shared/constants.ts'
import { houseOf, type Body, type House } from '../shared/house.ts'
import { moveBurglar, moveGiant, type Input, type Snap, type SnapPlayer } from '../shared/sim.ts'
import { Burglars, Cat, Kid, LootPile, Props } from './actors.ts'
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
const burglars = new Burglars()
const kid = new Kid()
const cat = new Cat()
const pile = new LootPile()
const lamps = buildLights(scene)
scene.add(burglars.group, kid.group, cat.group, pile.group)

/** The house on screen. Rebuilt when the host picks another one. */
let house: House, world: ReturnType<typeof buildWorld>, props: Props
function moveInto(next: House) {
  if (house === next) return
  if (house) { scene.remove(world.group, props.group); world.dispose(); props.dispose() }
  house = next
  world = buildWorld(next)
  props = new Props(next)
  scene.add(world.group, props.group)
}
moveInto(houseOf('cottage'))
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
let pos: Body = { x: 0, z: 0, y: 0, vy: 0 }
let prev = pos
let slip = { x: 0, y: 0, z: 0 } // leftover correction, faded out so fixes are not seen as jumps
let snap: Snap | null = null

const myLoot = () => (snap && snap.me.held !== null ? net.loot.find((o) => o.id === snap!.me.held) : undefined)
/** Only these two walk around on their own. Everyone else sits still or watches. */
const canMove = (s: Snap) => (s.me.status === 'free' && s.me.hole === null) || s.me.status === 'kid'

function predict(from: Body, i: Input, s: Snap): Body {
  if (s.me.status === 'kid') return s.me.mul ? { ...moveGiant(from, i, s.me.tired, house, C.tick), y: 0, vy: 0 } : from
  return moveBurglar(from, s.me.cup !== null ? { ...i, crouch: true, jump: false } : i, myLoot(), s.me.mul, house, s.doors, C.tick)
}

net.onSnap = (s) => {
  if (s.me.mission && snap?.me.mission && s.me.mission.text === snap.me.mission.text && s.me.mission.ok && !snap.me.mission.ok) { ui.toast(`Secret mission done! +$${s.me.mission.reward} if you get out`, 'gold'); sound.play('jobdone', null) }
  const jumped = !snap || snap.phase !== s.phase || snap.me.status !== s.me.status || snap.me.hole !== s.me.hole
  if (s.me.hole !== null && snap?.me.hole !== s.me.hole) { controls.yaw = house.holes[s.me.hole].dz > 0 ? 0 : Math.PI; controls.pitch = 0.1 }
  snap = s
  pending = pending.filter((i) => i.seq > s.ack)
  const before = pos
  let p: Body = { x: s.me.x, z: s.me.z, y: s.me.y, vy: s.me.vy }
  let q = p
  if (canMove(s)) for (const i of pending) { q = p; p = predict(p, i, s) }
  const dx = before.x - p.x, dy = before.y - p.y, dz = before.z - p.z
  if (jumped || Math.hypot(dx, dz) > 3) slip = { x: 0, y: 0, z: 0 }
  else { slip.x += dx; slip.y += dy; slip.z += dz }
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
  const input: Input = { seq: ++seq, mx: Math.round(mx * 1000) / 1000, mz: Math.round(mz * 1000) / 1000, yaw, crouch: controls.crouch, jump: c.jump, use: c.use, pocket: c.pocket }
  if (c.pocket >= 0 && snap.me.status === 'free' && snap.me.cup === null) sound.play('pocket', null)
  net.input(input)
  prev = pos
  if (!canMove(snap)) return
  pending.push(input)
  if (pending.length > 40) pending.shift()
  pos = predict(pos, input, snap)
}

// ---- Everyone else, drawn slightly in the past ----

const lerp = THREE.MathUtils.lerp
const lerpAngle = (a: number, b: number, k: number) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * k

function between(now: number): { players: SnapPlayer[]; kid: Snap['kid']; cat: Snap['cat'] } | null {
  const list = net.snaps
  if (!list.length) return null
  const t = now / 1000 + net.offset - 0.12
  let i = list.length - 1
  while (i > 0 && list[i - 1].s.t > t) i--
  const b = list[i].s, a = list[Math.max(0, i - 1)].s
  const k = b.t > a.t ? Math.min(1, Math.max(0, (t - a.t) / (b.t - a.t))) : 1
  const mix = <T extends { x: number; z: number; yaw: number; y?: number }>(p: T | undefined, q: T): T =>
    !p || Math.hypot(p.x - q.x, p.z - q.z) > 3 ? q : { ...q, x: lerp(p.x, q.x, k), z: lerp(p.z, q.z, k), y: lerp(p.y ?? 0, q.y ?? 0, k), yaw: lerpAngle(p.yaw, q.yaw, k) }
  return { players: b.players.map((q) => mix(a.players.find((p) => p.id === q.id), q)), kid: mix(a.kid, b.kid), cat: mix(a.cat, b.cat) }
}

// ---- Events ----

const nameOf = (id?: string) => net.info?.players.find((p) => p.id === id)?.name ?? 'Someone'
const TOUCH = matchMedia('(pointer: coarse)').matches
const LOUD = ['smash', 'spill', 'tumble', 'crash', 'snap', 'box', 'bell', 'rattle', 'shove']
function events() {
  const you = net.info?.you
  const asKid = snap?.me.status === 'kid'
  for (const e of net.fx.splice(0)) {
    const mine = e.id === you
    if ((e.k === 'caught' || e.k === 'eaten') && mine) { shake = 1.2; navigator.vibrate?.(300) }
    if (e.k === 'shove' && mine) { shake = Math.max(shake, 0.7); navigator.vibrate?.(80) }
    if ((e.k === 'snap' || e.k === 'box') && mine) { shake = 0.9; navigator.vibrate?.(160) }
    if ((e.k === 'spotted' || e.k === 'nope') && !mine) continue
    if (e.k === 'spotted') navigator.vibrate?.([60, 60, 60])
    sound.play(e.k, ['grab', 'stash', 'jump', 'hole'].includes(e.k) && mine ? null : e)
    if (asKid && LOUD.includes(e.k)) props.ping(e.x, e.z)
    const who = nameOf(e.id)
    if (e.k === 'spotted') ui.toast('The kid sees you. Run!', 'bad')
    if (e.k === 'smash' || e.k === 'spill' || e.k === 'tumble') ui.toast(asKid ? 'Something broke! One more chore.' : `${mine ? 'You' : who} made a mess: more work for the kid`)
    if (e.k === 'wake' && mine) ui.toast('The cat is coming for you!', 'bad')
    if (e.k === 'meow' && mine) ui.toast('The cat spotted you!', 'bad')
    if (e.k === 'dark') ui.toast(mine ? 'Lights out! 20 seconds.' : asKid ? 'The power is out! Mend the fuse in the hall.' : 'Someone cut the power!')
    if (e.k === 'light') ui.toast('The lights are back')
    if (e.k === 'nocup' && asKid) ui.toast('Just a cup.')
    if (e.k === 'play') ui.toast(mine ? 'The cat forgot you. Go!' : 'The cat is busy with a toy')
    if (e.k === 'nope' && !asKid) ui.toast(TOUCH ? 'Tap a pocket to store it first' : 'Press 1, 2 or 3 to store it first')
    if (e.k === 'eaten') ui.toast(mine ? 'Gulp.' : `The cat ate ${who}`, 'bad')
    if (e.k === 'back') ui.toast(mine ? 'Coughed up. Back to work!' : `${who} was coughed up`)
    if (e.k === 'snap' || e.k === 'box') ui.toast(mine ? 'It is a trap!' : `${who} walked into a trap`, 'bad')
    if (e.k === 'bell') ui.toast(asKid ? 'A bell rang!' : mine ? 'A bell! The kid is coming.' : 'A bell rang. The kid is coming.', 'bad')
    if (e.k === 'poked' && mine) ui.toast('Poked out of the hole!', 'bad')
    if (e.k === 'caught') ui.toast(mine ? 'He got you!' : asKid ? `You caught ${who}!` : `${who} was caught`, asKid ? '' : 'bad')
    if (e.k === 'freed') ui.toast(mine ? 'You are free!' : `${who} is free again`)
    if (e.k === 'escape') ui.toast(mine ? 'You made it out' : `${who} climbed out`)
    if (e.k === 'alldone') ui.toast(asKid ? 'Chores done. Go get them!' : 'The kid finished his chores. Make a mess, or hide!', asKid ? '' : 'bad')
    if (e.k === 'mom') ui.toast('Mom is parking the car. 30 seconds!', 'bad')
    if (e.k === 'night') ui.toast(asKid ? 'You are the kid tonight. Do your chores, set traps, catch burglars.' : `Night ${net.info?.night ?? ''}: put $${net.info?.quota ?? ''} in the sack`)
  }
}

net.onInfo = (i) => {
  moveInto(houseOf(i.map))
  if (i.phase === 'night' && ui.screen !== 'hud') { const asKid = i.players.find((p) => p.id === i.you)?.status === 'kid'; controls.yaw = asKid ? 0 : house.window.dz > 0 ? 0 : Math.PI; controls.pitch = asKid ? -0.3 : 0; controls.crouch = false; keepAwake() }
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
let gloom = 0 // how dark a power cut has made it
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
  slip.y *= fade
  slip.z *= fade
  const k = acc / C.tick
  const me = { x: lerp(prev.x, pos.x, k) + slip.x, y: lerp(prev.y, pos.y, k) + slip.y, z: lerp(prev.z, pos.z, k) + slip.z }

  const seen = between(now)
  document.body.classList.toggle('hole', snap?.me.hole != null && info?.phase === 'night')
  document.body.classList.toggle('cup', snap?.me.cup != null && info?.phase === 'night')
  document.body.classList.toggle('belly', snap?.me.status === 'eaten' && info?.phase === 'night')
  if (!snap || !info || !seen || info.phase === 'lobby') {
    if (snap && info) voice.mix(snap, info, { ...pos, yaw: 0 })
    // Slow drift behind the menus: the kid at his chores in front of the sleeping cat.
    const a = now / 9000, { basket } = house
    camera.position.set(basket.x - 7.5 + Math.cos(a) * 0.9, 2, basket.z - 2.5 + Math.sin(a) * 0.8)
    camera.lookAt(basket.x, 2, basket.z - 1.4 + Math.sin(a) * 0.6)
    lamps(house, basket.x, basket.z)
    props.placeCups([], null)
    burglars.update([], () => undefined, null, dt, camera.position, house)
    pile.update([], null, () => null)
    props.update({ chores: [], traps: [], pranked: [] }, true)
    kid.update({ x: basket.x - 1.6, z: basket.z - 3.2, yaw: 0.7, act: 'working', chase: null, job: '', work: 0, left: 1 }, dt)
    cat.update({ ...basket, yaw: 0, st: 'asleep', prey: null, toy: null }, false, dt)
    renderer.render(scene, camera)
    return
  }

  const status = snap.me.status
  const asKid = status === 'kid'
  const free = seen.players.filter((p) => p.status === 'free')
  const outside = status === 'escaped' || status === 'spectator'
  if (controls.taps !== seenTaps) { seenTaps = controls.taps; if (outside) watch++ }
  const target = outside && free.length ? free[watch % free.length] : null
  ui.watching = target ? nameOf(target.id) : ''

  const inside = status === 'eaten' ? { x: seen.cat.x, y: 0, z: seen.cat.z, yaw: seen.cat.yaw, crouch: false } : null
  const view = inside ?? target ?? { ...me, yaw: controls.yaw, crouch: snap.me.crouch || controls.crouch }
  const wantEye = asKid ? 4.7 : inside ? 1.9 : snap.me.hole !== null ? 0.6 : view.crouch ? 0.58 : 1.1
  eyeH += (wantEye - eyeH) * Math.min(1, dt * 12)
  const moving = !target && !inside && Math.hypot(pos.x - prev.x, pos.z - prev.z) / C.tick
  const airborne = !asKid && pos.y > house.groundAt(pos, pos.y) + 0.02
  const bob = moving && moving > 0.5 && !airborne ? Math.sin(now / (asKid ? 130 : moving > 3 ? 55 : 95)) * (asKid ? 0.07 : 0.028) : 0
  shake = Math.max(0, shake - dt * 1.8)
  const jolt = shake * shake * 0.12
  const hole = snap.me.hole !== null ? house.holes[snap.me.hole] : null
  camera.position.set(view.x + (Math.random() - 0.5) * jolt, view.y + eyeH + bob + (Math.random() - 0.5) * jolt, view.z + (hole ? hole.dz * 0.12 : 0) + (Math.random() - 0.5) * jolt)
  camera.rotation.set(target || inside ? 0 : controls.pitch, view.yaw + Math.PI, 0, 'YXZ')

  const roster = (id: string) => info.players.find((p) => p.id === id)
  burglars.update(seen.players, roster, target?.id ?? (outside ? null : info.you), dt, camera.position, house, !asKid)
  pile.update(net.loot, seen.cat.toy, (id) => (id === info.you ? { ...me, yaw: controls.yaw, own: true } : seen.players.find((p) => p.id === id) ?? null))
  kid.group.visible = !asKid
  kid.update(seen.kid, dt)
  cat.group.visible = !inside
  cat.update(seen.cat, snap.players.some((p) => p.status === 'eaten'), dt)
  props.update(net.house, asKid)
  // Cups move with whoever is inside, so they are smoothed like everybody else.
  const older = net.snaps.at(-2)?.s.cups
  props.placeCups(snap.cups.map((c) => { const o = older?.find((q) => q.id === c.id); return o ? { ...c, x: (c.x + o.x) / 2, z: (c.z + o.z) / 2 } : c }), snap.me.cup)
  gloom += ((snap.dark > 0 ? 1 : 0) - gloom) * Math.min(1, dt * (snap.dark > 0 ? 9 : 4))
  lamps(house, view.x, view.z, gloom)
  lantern.intensity = 5 + gloom * (asKid ? 16 : 5)
  lantern.distance = asKid ? 15 : 11
  world.doors(snap.doors, dt)
  world.sack.scale.setScalar(0.75 + Math.min(0.6, (snap.me.sack / Math.max(1, info.quota)) * 0.45))

  sound.listen(view.x, view.z, view.yaw)
  if (info.phase === 'night') {
    const hunted = (seen.kid.act === 'chasing' && seen.kid.chase === info.you) || (seen.cat.st === 'hunting' && seen.cat.prey === info.you)
    sound.ambience(seen.kid, seen.cat, hunted && !asKid)
    if (kid.stomp) {
      sound.play('step', seen.kid)
      const near = 1 - Math.hypot(seen.kid.x - view.x, seen.kid.z - view.z) / 12
      if (near > 0 && !asKid) shake = Math.max(shake, near * 0.6)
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
