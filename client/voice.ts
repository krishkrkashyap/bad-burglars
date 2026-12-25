import type { Room as VoiceRoom } from 'livekit-client'
import { C } from '../shared/constants.ts'
import type { RoomInfo, Snap } from '../shared/sim.ts'
import type { Net } from './net.ts'
import type { Sound } from './sound.ts'

export type MicState = 'off' | 'on' | 'muted' | 'blocked'

/** The microphone: its loudness wakes the giant, and with a relay configured nearby friends hear it. */
export class Voice {
  mic: MicState = 'off'
  /** True while connected to the voice relay. */
  relay = false
  onChange = () => {}
  onProblem = (_: string) => {}
  private track: MediaStreamTrack | null = null
  private meter: AnalyserNode | null = null
  private room: VoiceRoom | null = null
  private joining = false
  private speakers = new Map<string, { gain: GainNode; pan: StereoPannerNode; el: HTMLAudioElement; src: AudioNode }>()
  private sent = 0
  private asking = false

  constructor(private net: Net, private sound: Sound) {
    net.onVoice = (ticket) => this.connect(ticket)
    setInterval(() => this.report(), 200)
  }

  static get possible() { return !!navigator.mediaDevices?.getUserMedia }

  async toggle() {
    if (this.mic === 'on' || this.mic === 'muted') {
      this.mic = this.mic === 'on' ? 'muted' : 'on'
      this.track!.enabled = this.mic === 'on'
      return this.onChange()
    }
    if (this.asking) return
    if (!Voice.possible) { this.mic = 'blocked'; return this.onChange() }
    this.asking = true
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } })
      const track = (this.track = stream.getAudioTracks()[0])
      // A phone call or a withdrawn permission ends the track.
      track.addEventListener('ended', () => { if (this.track === track) { this.stopMic(); this.onChange() } })
      this.sound.unlock()
      const ctx = this.sound.ctx!
      this.meter = ctx.createAnalyser()
      this.meter.fftSize = 1024
      ctx.createMediaStreamSource(stream).connect(this.meter)
      this.mic = 'on'
      if (this.room) await this.publish()
      else this.listen()
    } catch {
      this.mic = 'blocked'
    }
    this.asking = false
    this.onChange()
  }

  /** Joins the voice relay to hear others, with or without a microphone of our own. */
  listen() {
    if (this.room || this.joining || !this.net.info?.voice) return
    this.joining = true
    this.net.send('voice')
    setTimeout(() => { if (!this.room) this.joining = false }, 10_000)
  }

  private stopMic() {
    if (this.track) {
      this.room?.localParticipant.unpublishTrack(this.track).catch(() => {})
      this.track.stop()
    }
    this.track = this.meter = null
    this.mic = 'off'
  }

  leave() {
    this.stopMic()
    this.room?.disconnect()
    this.drop()
  }

  private drop() {
    this.room = null
    this.relay = this.joining = false
    for (const id of [...this.speakers.keys()]) this.silence(id)
    this.onChange()
  }

  private async connect(ticket: { url: string; token: string } | null) {
    if (!ticket || this.room) return
    try {
      const { Room, RoomEvent, Track } = await import('livekit-client')
      const room = (this.room = new Room({ adaptiveStream: false, dynacast: false }))
      room.on(RoomEvent.TrackSubscribed, (track, _pub, who) => { if (track.kind === Track.Kind.Audio) this.hear(who.identity, track.mediaStreamTrack) })
      room.on(RoomEvent.TrackUnsubscribed, (_track, _pub, who) => this.silence(who.identity))
      room.on(RoomEvent.Disconnected, () => { if (this.room === room) this.drop() })
      await room.connect(ticket.url, ticket.token)
      this.relay = true
      await this.publish()
    } catch (e) {
      console.warn('voice relay unavailable', e)
      this.drop()
      this.onProblem('Voice chat is down. The game goes on without it.')
    }
    this.onChange()
  }

  private async publish() {
    if (!this.room || !this.track || this.room.localParticipant.audioTrackPublications.size) return
    const { Track } = await import('livekit-client')
    await this.room.localParticipant.publishTrack(this.track, { source: Track.Source.Microphone, dtx: true, red: false })
  }

  private hear(id: string, track: MediaStreamTrack) {
    this.silence(id)
    this.sound.unlock()
    const ctx = this.sound.ctx
    if (!ctx) return
    const stream = new MediaStream([track])
    // Chrome only feeds remote audio into Web Audio while a media element also plays it.
    const el = new Audio()
    el.srcObject = stream
    el.muted = true
    el.play().catch(() => {})
    const src = ctx.createMediaStreamSource(stream)
    const gain = ctx.createGain(), pan = ctx.createStereoPanner()
    gain.gain.value = 0
    src.connect(gain).connect(pan).connect(ctx.destination)
    this.speakers.set(id, { gain, pan, el, src })
  }

  private silence(id: string) {
    const s = this.speakers.get(id)
    if (!s) return
    s.src.disconnect()
    s.gain.disconnect()
    s.pan.disconnect()
    s.el.srcObject = null
    this.speakers.delete(id)
  }

  /** Nearby is loud, 10 metres is silent. Set here because iOS ignores volume on media elements. */
  mix(snap: Snap, info: RoomInfo, ear: { x: number; z: number; yaw: number }) {
    if (!this.speakers.size) return
    const t = this.sound.ctx!.currentTime
    const out = snap.me.status === 'escaped' || snap.me.status === 'spectator' || snap.me.status === 'eaten'
    for (const [id, s] of this.speakers) {
      const p = snap.players.find((q) => q.id === id)
      let vol = 0, pan = 0
      if (info.phase !== 'night') vol = 1
      else if (p) {
        const theyAreOut = p.status === 'escaped' || p.status === 'spectator' || p.status === 'eaten'
        if (theyAreOut) vol = out ? 1 : 0
        else {
          const dx = p.x - ear.x, dz = p.z - ear.z, d = Math.hypot(dx, dz)
          vol = Math.max(0, 1 - d / C.voiceRange) ** 1.5
          if (d > 0.5) pan = ((-dx * Math.cos(ear.yaw) + dz * Math.sin(ear.yaw)) / d) * 0.7
        }
      }
      s.gain.gain.setTargetAtTime(vol * 1.4, t, 0.08)
      s.pan.pan.setTargetAtTime(pan, t, 0.08)
    }
  }

  private report() {
    if (this.net.status !== 'on') { this.sent = -1; return }
    let level = 0
    if (this.meter && this.mic === 'on') {
      const buf = new Float32Array(this.meter.fftSize)
      this.meter.getFloatTimeDomainData(buf)
      const db = 20 * Math.log10(Math.sqrt(buf.reduce((s, v) => s + v * v, 0) / buf.length) + 1e-6)
      // Whispering lands near 0.15, talking near 0.6, shouting at 1.
      level = Math.round(Math.min(1, Math.max(0, (db + 52) / 40)) * 100) / 100
    }
    if (level === this.sent) return
    this.sent = level
    this.net.send('talk', level)
  }
}
