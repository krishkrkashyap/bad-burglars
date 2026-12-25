// Touch: left half is a floating joystick, right half looks around.
// Keyboard and mouse exist for development: WASD, Shift to walk, C to crouch, E to act, 1-3 pockets.

const STICK = 56

export class Controls {
  yaw = Math.PI / 2
  pitch = 0
  crouch = false
  /** Taps on the free area, used to switch who you watch. */
  taps = 0
  private stick = { id: -1, x: 0, y: 0, dx: 0, dy: 0 }
  private look = { id: -1, x: 0, y: 0, moved: 0, at: 0 }
  private useDown = false
  private usePulse = false
  private pocketTap = -1
  private keys = new Set<string>()
  private base = document.createElement('div')
  private knob = document.createElement('div')

  constructor(private layer: HTMLElement) {
    this.base.className = 'stick'
    this.knob.className = 'knob'
    this.base.append(this.knob)
    layer.append(this.base)
    layer.addEventListener('pointerdown', (e) => this.down(e))
    layer.addEventListener('pointermove', (e) => this.move(e))
    for (const t of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) layer.addEventListener(t, (e) => this.up(e))
    document.addEventListener('mousemove', (e) => { if (document.pointerLockElement === layer) this.turn(e.movementX * 0.6, e.movementY * 0.6) })
    addEventListener('keydown', (e) => {
      if (e.repeat || (e.target as HTMLElement).tagName === 'INPUT') return
      this.keys.add(e.code)
      if (e.code === 'KeyE') this.press(true)
      if (e.code === 'KeyC') this.crouch = !this.crouch
      if (/^Digit[1-3]$/.test(e.code)) this.pocket(Number(e.code[5]) - 1)
    })
    addEventListener('keyup', (e) => { this.keys.delete(e.code); if (e.code === 'KeyE') this.press(false) })
    addEventListener('blur', () => this.reset())
    document.addEventListener('visibilitychange', () => this.reset())
    // iOS: no pinch zoom, no long-press menu while playing.
    document.addEventListener('gesturestart', (e) => e.preventDefault())
    layer.addEventListener('contextmenu', (e) => e.preventDefault())
    layer.addEventListener('touchstart', (e) => e.preventDefault(), { passive: false })
  }

  press(on: boolean) { if (on) this.usePulse = true; this.useDown = on }
  pocket(i: number) { this.pocketTap = i }
  reset() { this.keys.clear(); this.useDown = false; this.stick.id = this.look.id = -1; this.stick.dx = this.stick.dy = 0; this.draw() }

  /** Reads the state for one tick. Short taps are never lost between ticks. */
  read(): { x: number; y: number; use: boolean; pocket: number } {
    let x = this.stick.dx / STICK, y = -this.stick.dy / STICK
    const k = this.keys
    const kx = Number(k.has('KeyD')) - Number(k.has('KeyA')), ky = Number(k.has('KeyW')) - Number(k.has('KeyS'))
    if (kx || ky) { const s = (k.has('ShiftLeft') ? 0.6 : 1) / Math.hypot(kx, ky); x = kx * s; y = ky * s }
    const out = { x, y, use: this.useDown || this.usePulse, pocket: this.pocketTap }
    this.usePulse = false
    this.pocketTap = -1
    return out
  }

  private down(e: PointerEvent) {
    if (e.pointerType === 'mouse') { this.taps++; this.layer.requestPointerLock?.(); return }
    this.layer.setPointerCapture(e.pointerId)
    if (e.clientX < innerWidth * 0.45 && this.stick.id < 0) {
      this.stick = { id: e.pointerId, x: e.clientX, y: e.clientY, dx: 0, dy: 0 }
      this.draw()
    } else if (this.look.id < 0) this.look = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: 0, at: e.timeStamp }
  }

  private move(e: PointerEvent) {
    if (e.pointerId === this.stick.id) {
      let dx = e.clientX - this.stick.x, dy = e.clientY - this.stick.y
      const d = Math.hypot(dx, dy)
      if (d > STICK) {
        // The base follows a thumb that slides too far, so turning back is instant.
        this.stick.x += dx * (1 - STICK / d)
        this.stick.y += dy * (1 - STICK / d)
        dx *= STICK / d
        dy *= STICK / d
      }
      this.stick.dx = dx
      this.stick.dy = dy
      this.draw()
    } else if (e.pointerId === this.look.id) {
      const dx = e.clientX - this.look.x, dy = e.clientY - this.look.y
      this.look.x = e.clientX
      this.look.y = e.clientY
      this.look.moved += Math.abs(dx) + Math.abs(dy)
      this.turn(dx, dy)
    }
  }

  private up(e: PointerEvent) {
    if (e.pointerId === this.stick.id) { this.stick.id = -1; this.stick.dx = this.stick.dy = 0; this.draw() }
    if (e.pointerId === this.look.id) {
      if (e.type === 'pointerup' && this.look.moved < 12 && e.timeStamp - this.look.at < 300) this.taps++
      this.look.id = -1
    }
  }

  private turn(dx: number, dy: number) {
    const k = 3.4 / Math.max(500, Math.min(innerWidth, 1000))
    this.yaw -= dx * k * 1.25
    this.pitch = Math.max(-1.2, Math.min(1.3, this.pitch - dy * k))
  }

  private draw() {
    const s = this.stick
    this.base.classList.toggle('on', s.id >= 0)
    this.base.style.transform = `translate(${s.x}px, ${s.y}px)`
    this.knob.style.transform = `translate(${s.dx}px, ${s.dy}px)`
  }
}
