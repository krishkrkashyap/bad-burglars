// Every sound is synthesised, so there are no audio files to load.

type Pos = { x: number; z: number }

export class Sound {
  ctx: AudioContext | null = null
  private out!: GainNode
  private hiss!: AudioBuffer
  private ear = { x: 0, z: 0, yaw: 0 }
  private nextSnore = 0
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
      case 'wake': if ((n = this.place(null, 0))) { this.tone(n, 'sawtooth', 58, 120, 1.6, 0.8); this.tone(n, 'sawtooth', 87, 178, 1.6, 0.5); this.noise(n, 'lowpass', 200, 900, 1.6, 0.8, 0, 2, 0.5) } break
      case 'sleep': if ((n = this.place(null, 0))) this.tone(n, 'sine', 330, 160, 1.1, 0.25) ; break
      case 'step': if ((n = near(34))) { this.tone(n, 'sine', 85, 32, 0.3, 1.6); this.noise(n, 'lowpass', 260, 50, 0.2, 0.9) } break
      case 'win': if ((n = this.place(null, 0))) [392, 523, 659, 784, 1046].forEach((f, i) => this.tone(n!, 'triangle', f, f, 0.32, 0.35, i * 0.11)) ; break
      case 'lose': if ((n = this.place(null, 0))) [392, 370, 349, 262].forEach((f, i) => this.tone(n!, 'sawtooth', f, f * 0.97, 0.4, 0.2, i * 0.26)) ; break
      case 'coin': if ((n = this.place(null, 0))) this.tone(n, 'triangle', 1100 + Math.random() * 300, 1600, 0.12, 0.25) ; break
      case 'night': if ((n = this.place(null, 0))) [196, 262, 311].forEach((f, i) => this.tone(n!, 'triangle', f, f, 0.7, 0.3, i * 0.28)) ; break
    }
  }

  /** The giant's own state in sound: snoring, or tense silence with a heartbeat. */
  ambience(at: Pos, state: string, meter: number) {
    if (!this.ctx || this.ctx.state !== 'running') return
    const t = this.ctx.currentTime
    if (state === 'asleep' && meter < 70 && t > this.nextSnore) {
      this.nextSnore = t + 3.6
      const n = this.place(at, 60)
      if (n) {
        this.noise(n, 'bandpass', 130, 260, 1.25, 2.6, 0, 5, 0.7)
        this.tone(n, 'sawtooth', 52, 74, 1.15, 0.4)
        this.noise(n, 'bandpass', 900, 380, 1.3, 0.4, 1.7, 2, 0.4)
      }
    }
    const tense = state !== 'asleep' || meter >= 70
    if (tense && t > this.nextBeat) {
      this.nextBeat = t + (state === 'awake' ? 0.55 : 0.9)
      const n = this.place(null, 0)
      if (n) { this.tone(n, 'sine', 62, 40, 0.14, 0.7); this.tone(n, 'sine', 58, 38, 0.14, 0.5, 0.17) }
    }
  }
}
