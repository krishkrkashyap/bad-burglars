// Every sound is synthesised, so there are no audio files to load.

type Pos = { x: number; z: number }

export class Sound {
  ctx: AudioContext | null = null
  private out!: GainNode
  private hiss!: AudioBuffer
  private ear = { x: 0, z: 0, yaw: 0 }
  private nextPurr = 0
  private nextHum = 0
  private note = 0
  private nextBeat = 0

  /** Must be called from a tap: browsers keep audio locked until then. */
  unlock() {
    // Without audio support the game simply stays silent.
    if (typeof AudioContext === 'undefined') return
    if (!this.ctx) {
      this.ctx = new AudioContext()
      this.out = this.ctx.createGain()
      this.out.gain.value = 0.9
      const limit = this.ctx.createDynamicsCompressor()
      this.out.connect(limit).connect(this.ctx.destination)
      this.hiss = this.ctx.createBuffer(1, this.ctx.sampleRate * 2, this.ctx.sampleRate)
      const d = this.hiss.getChannelData(0)
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1
    }
    if (this.ctx.state !== 'running') this.ctx.resume().catch(() => {})
  }

  listen(x: number, z: number, yaw: number) { this.ear = { x, z, yaw } }

  /** Volume and stereo position for something in the house. */
  private place(at: Pos | null, range: number): AudioNode | null {
    if (!this.ctx) return null
    const g = this.ctx.createGain()
    if (!at) { g.connect(this.out); return g }
    const dx = at.x - this.ear.x, dz = at.z - this.ear.z
    const d = Math.hypot(dx, dz)
    if (d > range) return null
    g.gain.value = (1 - d / range) ** 2
    const pan = this.ctx.createStereoPanner()
    const right = d < 0.5 ? 0 : (-dx * Math.cos(this.ear.yaw) + dz * Math.sin(this.ear.yaw)) / d
    pan.pan.value = right * 0.8
    g.connect(pan).connect(this.out)
    return g
  }

  private tone(to: AudioNode, type: OscillatorType, f0: number, f1: number, len: number, vol: number, delay = 0) {
    const c = this.ctx!, t = c.currentTime + delay
    const o = c.createOscillator(), g = c.createGain()
    o.type = type
    o.frequency.setValueAtTime(f0, t)
    o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + len)
    g.gain.setValueAtTime(0.0001, t)
    g.gain.exponentialRampToValueAtTime(vol, t + Math.min(0.02, len / 4))
    g.gain.exponentialRampToValueAtTime(0.0001, t + len)
    o.connect(g).connect(to)
    o.start(t)
    o.stop(t + len + 0.02)
  }

  private noise(to: AudioNode, type: BiquadFilterType, f0: number, f1: number, len: number, vol: number, delay = 0, q = 1, attack = 0.01) {
    const c = this.ctx!, t = c.currentTime + delay
    const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain()
    s.buffer = this.hiss
    s.loop = true
    f.type = type
    f.Q.value = q
    f.frequency.setValueAtTime(f0, t)
    f.frequency.exponentialRampToValueAtTime(f1, t + len)
    g.gain.setValueAtTime(0.0001, t)
    g.gain.exponentialRampToValueAtTime(vol, t + attack)
    g.gain.exponentialRampToValueAtTime(0.0001, t + len)
    s.connect(f).connect(g).connect(to)
    s.start(t, Math.random())
    s.stop(t + len + 0.02)
  }

  play(k: string, at: Pos | null) {
    if (!this.ctx) return
    const near = (range: number) => this.place(at, range)
    let n: AudioNode | null
    switch (k) {
      case 'grab': if ((n = near(9))) { this.tone(n, 'triangle', 880, 1320, 0.12, 0.35); this.tone(n, 'triangle', 1320, 1760, 0.16, 0.25, 0.07) } break
      case 'lift': if ((n = near(12))) this.tone(n, 'sawtooth', 110, 170, 0.25, 0.2) ; break
      case 'pocket': if ((n = near(9))) this.noise(n, 'bandpass', 900, 2400, 0.14, 0.4) ; break
      case 'stash': if ((n = near(16))) [660, 880, 1175].forEach((f, i) => this.tone(n!, 'triangle', f, f * 1.01, 0.22, 0.3, i * 0.07)) ; break
      case 'drop': if ((n = near(22))) { this.tone(n, 'square', 1900, 1500, 0.09, 0.2); this.tone(n, 'square', 1500, 1200, 0.09, 0.14, 0.11); this.tone(n, 'square', 1700, 1300, 0.07, 0.08, 0.2) } break
      case 'crash': if ((n = near(50))) { this.noise(n, 'lowpass', 2500, 90, 0.9, 1.2); [310, 415, 523, 740].forEach((f, i) => this.tone(n!, 'triangle', f, f * 0.96, 1.4, 0.25, i * 0.03)) } break
      case 'shove': if ((n = near(20))) { this.tone(n, 'sine', 240, 60, 0.2, 0.9); this.tone(n, 'sawtooth', 700, 320, 0.22, 0.16, 0.05) } break
      case 'door': if ((n = near(30))) { this.tone(n, 'sawtooth', 130, 260, 0.45, 0.13); this.noise(n, 'lowpass', 500, 80, 0.22, 0.9, 0.4) } break
      case 'softdoor': if ((n = near(7))) this.tone(n, 'sawtooth', 130, 200, 0.5, 0.05) ; break
      case 'rattle': if ((n = near(40))) for (let i = 0; i < 3; i++) this.tone(n, 'square', 950 + Math.random() * 500, 800, 0.08, 0.16, i * 0.05) ; break
      case 'freed': if ((n = near(30))) [523, 659, 784, 1046].forEach((f, i) => this.tone(n!, 'square', f, f, 0.12, 0.12, i * 0.08)) ; break
      case 'escape': if ((n = near(30))) { this.tone(n, 'sine', 420, 1500, 0.35, 0.35) } break
      case 'spotted': if ((n = this.place(null, 0))) { this.tone(n, 'sawtooth', 220, 440, 0.18, 0.35); this.tone(n, 'sawtooth', 311, 622, 0.5, 0.3, 0.16) } break
      case 'caught': if ((n = this.place(null, 0))) { this.tone(n, 'sine', 500, 70, 0.7, 0.7); this.noise(n, 'lowpass', 900, 60, 0.4, 0.9, 0.1) } break
      case 'wake': if ((n = near(60))) { this.meow(n, 0.9, 1.35); this.noise(n, 'highpass', 3000, 5000, 0.5, 0.35, 0.6) } break
      case 'meow': if ((n = near(40))) this.meow(n, 0.5, 1) ; break
      case 'dark': if ((n = this.place(null, 0))) { this.tone(n, 'sawtooth', 320, 30, 1.1, 0.45); this.noise(n, 'highpass', 5000, 2000, 0.12, 0.6) } break
      case 'light': if ((n = this.place(null, 0))) { this.tone(n, 'sawtooth', 50, 240, 0.5, 0.25); this.tone(n, 'sine', 620, 620, 0.2, 0.2, 0.42) } break
      case 'cup': case 'nocup': if ((n = near(14))) { this.tone(n, 'sine', 330, 190, 0.13, 0.5); this.noise(n, 'bandpass', 700, 400, 0.12, 0.5, 0.03, 2) } break
      case 'toy': case 'squeak': if ((n = near(26))) { this.tone(n, 'square', 900, 1700, 0.09, 0.2); this.tone(n, 'square', 1500, 850, 0.12, 0.18, 0.1) } break
      case 'play': if ((n = near(26))) this.meow(n, 0.35, 1.5) ; break
      case 'scratch': if ((n = near(12))) this.noise(n, 'bandpass', 1800, 2600, 0.12, 0.6, 0, 2) ; break
      case 'eaten': if ((n = this.place(null, 0))) { for (let i = 0; i < 4; i++) this.noise(n, 'bandpass', 700, 250, 0.12, 0.9, i * 0.17, 2); this.tone(n, 'sine', 160, 70, 0.35, 0.8, 0.75) } break
      case 'back': if ((n = near(40))) { this.noise(n, 'bandpass', 300, 900, 0.35, 0.9, 0, 2, 0.2); this.tone(n, 'sine', 300, 700, 0.2, 0.5, 0.35) } break
      case 'sleep': if ((n = near(30))) this.meow(n, 0.7, 0.7) ; break
      case 'smash': if ((n = near(60))) { this.noise(n, 'highpass', 4500, 1800, 0.55, 1.1); [2100, 2700, 3300, 1700].forEach((f, i) => this.tone(n!, 'triangle', f, f * 0.8, 0.3, 0.22, i * 0.05)) } break
      case 'spill': if ((n = near(50))) { this.noise(n, 'bandpass', 900, 350, 0.7, 0.9, 0, 1.5, 0.05); this.tone(n, 'sine', 500, 180, 0.3, 0.3); this.tone(n, 'triangle', 1900, 1500, 0.15, 0.25, 0.1) } break
      case 'tumble': if ((n = near(50))) for (let i = 0; i < 5; i++) this.tone(n, 'sine', 260 - i * 20, 90, 0.14, 0.6, i * 0.09) ; break
      case 'snap': if ((n = near(50))) { this.noise(n, 'highpass', 2500, 900, 0.09, 1.4); this.tone(n, 'square', 900, 160, 0.13, 0.6) } break
      case 'box': if ((n = near(50))) { this.tone(n, 'sine', 170, 55, 0.3, 1.1); this.noise(n, 'lowpass', 900, 150, 0.2, 0.9) } break
      case 'bell': if ((n = near(80))) for (let i = 0; i < 5; i++) this.tone(n, 'sine', 2350, 2300, 0.4, 0.4, i * 0.11) ; break
      case 'settrap': if ((n = near(18))) { this.tone(n, 'square', 320, 420, 0.07, 0.15); this.tone(n, 'square', 420, 300, 0.07, 0.15, 0.12) } break
      case 'nope': if ((n = this.place(null, 0))) this.tone(n, 'square', 180, 120, 0.16, 0.16) ; break
      case 'disarm': if ((n = near(12))) { this.tone(n, 'triangle', 500, 900, 0.09, 0.3); this.tone(n, 'triangle', 900, 1300, 0.09, 0.3, 0.09) } break
      case 'jump': if ((n = near(10))) this.tone(n, 'sine', 260, 560, 0.16, 0.25) ; break
      case 'land': if ((n = near(12))) this.tone(n, 'sine', 170, 70, 0.11, 0.4) ; break
      case 'hole': if ((n = near(9))) this.noise(n, 'bandpass', 500, 1500, 0.25, 0.35, 0, 2) ; break
      case 'poke': case 'poked': if ((n = near(22))) for (let i = 0; i < 3; i++) this.tone(n, 'square', 140, 90, 0.07, 0.3, i * 0.12) ; break
      case 'puff': if ((n = near(24))) for (let i = 0; i < 3; i++) this.noise(n, 'bandpass', 1100, 500, 0.3, 0.5, i * 0.55, 1.5, 0.12) ; break
      case 'jobdone': if ((n = near(30))) [523, 659, 784].forEach((f, i) => this.tone(n!, 'triangle', f, f, 0.14, 0.3, i * 0.09)) ; break
      case 'alldone': if ((n = this.place(null, 0))) [523, 659, 784, 1046, 1318].forEach((f, i) => this.tone(n!, 'square', f, f, 0.15, 0.14, i * 0.1)) ; break
      case 'mom': if ((n = this.place(null, 0))) { this.tone(n, 'square', 415, 412, 0.35, 0.22); this.tone(n, 'square', 523, 520, 0.35, 0.2); this.tone(n, 'square', 415, 412, 0.5, 0.22, 0.5); this.tone(n, 'square', 523, 520, 0.5, 0.2, 0.5) } break
      case 'step': if ((n = near(34))) { this.tone(n, 'sine', 85, 32, 0.3, 1.6); this.noise(n, 'lowpass', 260, 50, 0.2, 0.9) } break
      case 'win': if ((n = this.place(null, 0))) [392, 523, 659, 784, 1046].forEach((f, i) => this.tone(n!, 'triangle', f, f, 0.32, 0.35, i * 0.11)) ; break
      case 'lose': if ((n = this.place(null, 0))) [392, 370, 349, 262].forEach((f, i) => this.tone(n!, 'sawtooth', f, f * 0.97, 0.4, 0.2, i * 0.26)) ; break
      case 'coin': if ((n = this.place(null, 0))) this.tone(n, 'triangle', 1100 + Math.random() * 300, 1600, 0.12, 0.25) ; break
      case 'night': if ((n = this.place(null, 0))) [196, 262, 311].forEach((f, i) => this.tone(n!, 'triangle', f, f, 0.7, 0.3, i * 0.28)) ; break
    }
  }

  private meow(to: AudioNode, len: number, pitch: number) {
    this.tone(to, 'sawtooth', 420 * pitch, 760 * pitch, len * 0.45, 0.3)
    this.tone(to, 'sawtooth', 760 * pitch, 330 * pitch, len * 0.6, 0.3, len * 0.4)
  }

  /** What tells you where they are without looking: the kid hums at work, the cat purrs asleep. */
  ambience(kid: Pos & { act: string }, cat: Pos & { st: string }, danger: boolean) {
    if (!this.ctx || this.ctx.state !== 'running') return
    const t = this.ctx.currentTime
    if ((kid.act === 'working' || kid.act === 'walking') && t > this.nextHum) {
      const tune = [392, 440, 494, 392, 0, 392, 440, 494, 392, 0, 494, 523, 587, 0, 494, 523, 587, 0]
      const f = tune[this.note++ % tune.length]
      this.nextHum = t + 0.34
      const n = f && this.place(kid, 26)
      if (n) { this.tone(n, 'triangle', f, f * 0.99, 0.28, 0.3); this.tone(n, 'sine', f / 2, f / 2, 0.28, 0.25) }
    }
    if (cat.st === 'asleep' && t > this.nextPurr) {
      this.nextPurr = t + 1.5
      const n = this.place(cat, 15)
      if (n) for (let i = 0; i < 9; i++) this.noise(n, 'lowpass', 160, 120, 0.09, 0.9, i * 0.075)
    }
    if (danger && t > this.nextBeat) {
      this.nextBeat = t + 0.5
      const n = this.place(null, 0)
      if (n) { this.tone(n, 'sine', 62, 40, 0.14, 0.7); this.tone(n, 'sine', 58, 38, 0.14, 0.5, 0.17) }
    }
  }
}
