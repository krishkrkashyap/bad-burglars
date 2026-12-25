import { C } from '../shared/constants.ts'
import { names, type LootKind, type RoomInfo, type Snap } from '../shared/sim.ts'
import { COLORS } from './actors.ts'
import type { Controls } from './input.ts'
import { Net, store } from './net.ts'
import type { Sound } from './sound.ts'
import { Voice } from './voice.ts'

type Child = Node | string | null | false | undefined
function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Record<string, any> = {}, ...kids: Child[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag)
  for (const [k, v] of Object.entries(props)) {
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v)
    else if (k === 'class') el.className = v
    else if (k === 'style') el.style.cssText = v
    else if (v !== false && v !== undefined) el.setAttribute(k, v === true ? '' : v)
  }
  // Text always goes in as text nodes, so names can never become markup.
  for (const c of kids) if (c) el.append(c)
  return el
}

const art: Record<LootKind | 'mic' | 'micoff' | 'crouch' | 'stand' | 'share', string> = {
  coin: '<circle cx="12" cy="12" r="9" fill="#ffc83d"/><circle cx="12" cy="12" r="5.5" fill="#f2a51f"/>',
  ring: '<circle cx="12" cy="15" r="6" fill="none" stroke="#ffc83d" stroke-width="3"/><path d="M8 5h8l2 3-6 5-6-5z" fill="#5ff0e0"/>',
  spoon: '<ellipse cx="12" cy="7" rx="4" ry="5.5" fill="#e9eefc"/><path d="M11 12h2l.6 10h-3.2z" fill="#c3cdea"/>',
  painting: '<path d="M2 4h20v16H2z" fill="#ffc83d"/><path d="M5 7h14v10H5z" fill="#7fc4d8"/><path d="M5 14l5-4 4 4 2-2 3 3v2H5z" fill="#3f9a62"/>',
  harp: '<path d="M6 21V4c5 0 5 5 11 3v3L8 21z" fill="none" stroke="#ffc83d" stroke-width="2.6" stroke-linejoin="round"/>',
  mic: '<rect x="9" y="3" width="6" height="11" rx="3" fill="currentColor"/><path d="M6 11a6 6 0 0 0 12 0M12 17v4" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>',
  micoff: '<rect x="9" y="3" width="6" height="11" rx="3" fill="currentColor"/><path d="M6 11a6 6 0 0 0 12 0M12 17v4M4 3l16 18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>',
  crouch: '<path d="M12 4v11m-5-5 5 5 5-5M5 20h14" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>',
  stand: '<path d="M12 16V5M7 10l5-5 5 5M5 20h14" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>',
  share: '<path d="M12 15V4M8 7.5 12 3.5l4 4M5 12v8h14v-8" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>',
}
function icon(k: keyof typeof art): HTMLElement {
  const s = h('span', { class: 'icon', 'aria-hidden': 'true' })
  s.innerHTML = `<svg viewBox="0 0 24 24">${art[k]}</svg>`
  return s
}

const errorText = (e: any): string => {
  const m = String(e?.message ?? '')
  if (/full|locked/i.test(m)) return 'That room is full.'
  if (/not found|invalid/i.test(m) || e?.code === 522) return 'No game with that code. Check it, or start your own heist.'
  if (/Too many|Enter a name/.test(m)) return m
  return 'Could not reach the server. Check your connection and try again.'
}

export class UI {
  screen: 'home' | 'lobby' | 'hud' | 'reveal' = 'home'
  watching = ''
  private root = document.getElementById('ui')!
  private hud!: ReturnType<UI['makeHud']>
  private toasts = h('div', { class: 'toasts', role: 'status' })
  private notice = h('div', { class: 'notice', role: 'status' })
  private shownReveal: unknown = null
  private timers: number[] = []
  private last = new Map<HTMLElement, string>()

  constructor(private net: Net, private controls: Controls, private sound: Sound, private voice: Voice) {
    voice.onProblem = (text) => this.toast(text)
    voice.onChange = () => { if (net.info) this.info(net.info, true) }
  }

  // ---- Home ----

  home(message = '') {
    this.screen = 'home'
    this.stopTimers()
    const invited = new URLSearchParams(location.search).get('room')?.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4) ?? ''
    const error = h('p', { class: 'error', role: 'alert' }, message)
    const name = h('input', { id: 'name', maxlength: 12, autocomplete: 'nickname', autocapitalize: 'words', enterkeyhint: 'done', placeholder: 'Sticky Pete' })
    name.value = store.get('bb-name') ?? ''
    const code = h('input', { id: 'code', class: 'code', maxlength: 4, autocomplete: 'off', autocapitalize: 'characters', spellcheck: 'false', enterkeyhint: 'go', placeholder: 'ABCD', 'aria-label': 'Room code' })
    code.value = invited
    code.addEventListener('input', () => { code.value = code.value.toUpperCase().replace(/[^A-Z]/g, '') })
    const buttons: HTMLButtonElement[] = []
    const go = async (act: (name: string) => Promise<void>) => {
      const n = name.value.trim()
      if (!n) { error.textContent = 'Enter a name first, so friends know who robbed them.'; name.focus(); return }
      store.set('bb-name', n)
      this.sound.unlock()
      goFullscreen()
      error.textContent = ''
      buttons.forEach((b) => (b.disabled = true))
      try { await act(n) } catch (e) { error.textContent = errorText(e) }
      buttons.forEach((b) => (b.disabled = false))
    }
    const join = () => {
      if (code.value.length !== 4) { error.textContent = 'Room codes have 4 letters.'; code.focus(); return }
      go((n) => this.net.join(code.value, n))
    }
    code.addEventListener('keydown', (e) => { if (e.key === 'Enter') join() })
    const create = h('button', { class: `btn ${invited ? 'plain' : 'main'}`, onclick: () => go((n) => this.net.create(n)) }, 'Start a heist')
    const joinBtn = h('button', { class: `btn ${invited ? 'main' : 'plain'}`, onclick: join }, 'Join')
    buttons.push(create, joinBtn)
    this.root.replaceChildren(
      h('main', { class: 'home' },
        h('div', { class: 'brand' }, h('h1', {}, h('span', {}, 'Bad'), h('span', {}, 'Burglars')), h('p', {}, 'Rob a sleeping giant with your friends. Then rob your friends.')),
        h('div', { class: 'card' },
          h('label', { for: 'name' }, 'Your name'), name,
          invited ? null : create,
          h('div', { class: 'joinrow' }, code, joinBtn),
          invited ? create : null,
          error)),
      this.notice)
    if (invited && !name.value) name.focus()
  }

  // ---- Room updates ----

  info(i: RoomInfo, force = false) {
    if (i.phase === 'lobby') return this.lobby(i)
    if (i.phase === 'night') {
      this.shownReveal = null
      if (this.screen !== 'hud') { this.stopTimers(); this.screen = 'hud'; this.hud = this.makeHud(); this.root.replaceChildren(this.hud.el, this.toasts, this.notice) }
      this.micLook(this.hud.mic)
      return
    }
    const key = `${i.night}${i.phase}`
    if (this.shownReveal !== key || force) this.reveal(i, this.shownReveal !== key)
    else this.revealFoot(i)
    this.shownReveal = key
  }

  private lobby(i: RoomInfo) {
    this.screen = 'lobby'
    this.shownReveal = null
    this.stopTimers()
    const host = i.host === i.you
    const here = i.players.filter((p) => p.connected).length
    const need = i.minPlayers - here
    const link = `${location.origin}/?room=${i.code}`
    const share = h('button', { class: 'btn plain', onclick: async () => {
      try {
        if (navigator.share) await navigator.share({ title: 'Bad Burglars', text: `Join my heist. Room code ${i.code}`, url: link })
        else { await navigator.clipboard.writeText(link); this.toast('Link copied') }
      } catch (e: any) { if (e?.name !== 'AbortError') this.toast(`Tell friends the code: ${i.code}`) }
    } }, icon('share'), 'Invite friends')
    const mic = h('button', { class: 'btn plain mic', onclick: () => this.voice.toggle() })
    this.micLook(mic, true)
    this.root.replaceChildren(
      h('main', { class: 'lobby' },
        h('section', { class: 'card crew' },
          h('div', { class: 'coderow' }, h('div', {}, h('small', {}, 'Room code'), h('strong', { class: 'bigcode' }, i.code)), share),
          h('ul', { class: 'players' }, ...i.players.map((p) => h('li', { class: p.connected ? '' : 'away' }, dot(p.color), h('span', {}, p.name), p.id === i.host ? h('em', {}, 'host') : null, p.id === i.you ? h('em', {}, 'you') : null))),
          h('div', { class: 'row' },
            host
              ? h('button', { class: 'btn main', disabled: need > 0, onclick: () => { this.sound.unlock(); goFullscreen(); this.net.send('start') } }, need > 0 ? `Need ${need} more player${need > 1 ? 's' : ''}` : 'Start the heist')
              : h('p', { class: 'wait' }, `Waiting for ${i.players.find((p) => p.id === i.host)?.name ?? 'the host'} to start`),
            mic,
            h('button', { class: 'btn quiet', onclick: () => this.leave() }, 'Leave'))),
        h('section', { class: 'card rules' },
          h('h2', {}, 'The job'),
          h('ul', {},
            h('li', {}, h('b', {}, 'Fill the sack'), ' by the exit window. Miss the quota and everyone gets nothing.'),
            h('li', {}, h('b', {}, 'Or fill your pockets.'), ' That loot is all yours, but it does not count for the quota.'),
            h('li', {}, h('b', {}, 'Stay quiet.'), ' Running, doors, shoves and loud talking wake the giant. Walking is silent.'),
            h('li', {}, h('b', {}, 'Hide'), ' by crouching under low furniture. Free caged friends, if they deserve it.'),
            h('li', {}, h('b', {}, 'Get out'), ' through the window before sunrise. Richest after 3 nights wins.')))),
      this.toasts, this.notice)
  }

  private leave() {
    this.voice.leave()
    this.net.quit()
    history.replaceState(null, '', '/')
    this.home()
  }

  private micLook(b: HTMLElement, long = false) {
    const { mic } = this.voice
    const relay = this.net.info?.voice
    const label = mic === 'on' ? 'Mic on' : mic === 'muted' ? 'Muted' : mic === 'blocked' ? (Voice.possible ? 'Mic blocked' : 'Mic needs HTTPS') : 'Turn mic on'
    b.replaceChildren(icon(mic === 'on' ? 'mic' : 'micoff'), long ? label : '')
    b.setAttribute('aria-label', label)
    b.classList.toggle('live', mic === 'on')
    b.title = relay ? '' : 'Voice relay is not set up. The giant still hears you, friends do not.'
  }

  // ---- Heads-up display ----

  private makeHud() {
    const use = h('button', { class: 'act', tabindex: -1 })
    const label = h('span', {})
    use.append(h('i', {}), label)
    hold(use, (on) => this.controls.press(on))
    const crouch = h('button', { class: 'round crouch', 'aria-label': 'Crouch' }, icon('crouch'))
    tap(crouch, () => (this.controls.crouch = !this.controls.crouch))
    const pockets = Array.from({ length: C.pockets }, (_, i) => { const b = h('button', { class: 'pocket', 'aria-label': `Pocket ${i + 1}` }); tap(b, () => this.controls.pocket(i)); return b })
    const mic = h('button', { class: 'round mic' })
    tap(mic, () => this.voice.toggle())
    const sack = h('b', {}), seen = h('small', {}), time = h('b', {}), night = h('small', {})
    const fill = h('i', {}), state = h('span', {}), banner = h('div', { class: 'banner' })
    const el = h('div', { class: 'hud' },
      h('div', { class: 'top' },
        h('div', { class: 'stat' }, sack, seen),
        h('div', { class: 'wake' }, h('div', { class: 'bar' }, fill), state),
        h('div', { class: 'stat right' }, time, night)),
      banner,
      h('div', { class: 'aim' }),
      h('div', { class: 'pockets' }, ...pockets),
      mic, crouch, use)
    return { el, use, label, crouch, pockets, mic, sack, seen, time, night, fill, state, banner }
  }

  private set(el: HTMLElement, text: string) {
    if (this.last.get(el) === text) return
    this.last.set(el, text)
    el.textContent = text
  }

  /** Called every frame, so it only touches what changed. */
  frame(s: Snap, i: RoomInfo) {
    if (this.screen !== 'hud') return
    const u = this.hud, me = s.me
    this.set(u.sack, `$${me.sack} / $${i.quota}`)
    this.set(u.seen, 'in the sack, last you saw')
    u.sack.classList.toggle('done', me.sack >= i.quota)
    this.set(u.time, `${Math.floor(s.time / 60)}:${String(s.time % 60).padStart(2, '0')}`)
    this.set(u.night, `to sunrise, night ${i.night} of ${C.nights}`)
    u.time.classList.toggle('late', s.time <= 45)
    const g = s.giant.st
    const mood = g === 'awake' ? (s.giant.chasing ? 'chase' : 'awake') : g === 'waking' ? 'awake' : g === 'returning' ? 'calm' : s.meter >= C.stirAt ? 'stir' : 'calm'
    u.el.dataset.mood = mood
    u.fill.style.transform = `scaleX(${g === 'asleep' ? s.meter / 100 : g === 'returning' ? 0.3 : 1})`
    this.set(u.state, g === 'waking' ? 'He is getting up. Hide!' : g === 'awake' ? (s.giant.chasing ? 'He sees someone!' : 'He is awake. Hide!') : g === 'returning' ? 'Going back to bed' : mood === 'stir' ? 'Stirring. Hush!' : 'Asleep')

    const t = me.target
    this.set(u.label, t ? t.label : me.status === 'free' ? '' : '')
    u.use.classList.toggle('idle', !t)
    u.use.classList.toggle('hold', !!t?.hold)
    u.use.style.setProperty('--p', String(me.hold))
    u.use.hidden = me.status === 'escaped' || me.status === 'spectator'
    u.crouch.hidden = me.status !== 'free'
    u.crouch.classList.toggle('on', this.controls.crouch)
    const holding = me.held !== null
    u.pockets.forEach((b, k) => {
      const it = me.pockets[k]
      const key = it ? it.kind + it.value : holding ? 'open' : ''
      if (this.last.get(b) === key) return
      this.last.set(b, key)
      b.className = `pocket ${it ? 'full' : ''} ${!it && holding ? 'ready' : ''}`
      b.replaceChildren(...(it ? [icon(it.kind), h('b', {}, `$${it.value}`)] : holding ? [h('small', {}, 'Hide it')] : []))
      b.setAttribute('aria-label', it ? `Pocket ${k + 1}: ${names[it.kind]} $${it.value}` : `Pocket ${k + 1}, empty`)
    })
    u.pockets[0].parentElement!.hidden = me.status !== 'free'
    this.set(u.banner,
      me.status === 'caged' ? 'Caged! Rattle the bars to call for help, or for revenge.'
      : me.status === 'escaped' ? (this.watching ? `You got out. Watching ${this.watching}, tap to switch.` : 'You got out.')
      : me.status === 'spectator' ? `You join in next night. ${this.watching ? `Watching ${this.watching}.` : ''}` : '')
  }

  toast(text: string, kind = '') {
    const t = h('div', { class: `toast ${kind}` }, text)
    this.toasts.append(t)
    while (this.toasts.childElementCount > 2) this.toasts.firstChild!.remove()
    setTimeout(() => t.remove(), 3200)
  }

  setNotice(text: string) { this.notice.textContent = text; this.notice.classList.toggle('on', !!text) }

  // ---- Morning reveal ----

  private reveal(i: RoomInfo, animate: boolean) {
    this.screen = 'reveal'
    this.stopTimers()
    document.exitPointerLock?.()
    const r = i.reveal!
    const out = r.rows.filter((p) => p.status === 'escaped').length
    const best = Math.max(...r.rows.map((p) => p.money))
    const winners = r.rows.filter((p) => p.money === best && best > 0)
    const title = !r.success ? 'The giant wins' : r.last ? `${winners.map((p) => p.name).join(' and ')} ${winners.length > 1 ? 'win' : 'wins'}!` : `Night ${i.night} pulled off`
    const sub = r.success ? `$${r.sack} in the sack, split ${out} way${out === 1 ? '' : 's'}: $${r.share} each.`
      : out === 0 ? `Nobody got out. $${r.sack} left behind.` : `Only $${r.sack} of $${r.quota} in the sack. Nobody gets paid.`
    // Greediest pockets last, for the drama.
    const worth = (p: (typeof r.rows)[number]) => p.pockets.reduce((n, l) => n + l.value, 0)
    const order = [...r.rows].sort((a, b) => worth(a) - worth(b))
    const rows = order.map((p) => h('li', { class: p.status },
      dot(p.color), h('span', { class: 'who' }, p.name),
      h('span', { class: 'stolen' }, ...(p.status === 'away' ? [h('em', {}, 'missed the night')] : p.status === 'caged' ? [h('em', {}, 'left in the cage')] : p.pockets.length ? p.pockets.map((l) => h('span', { class: 'item' }, icon(l.kind), `$${l.value}`)) : [h('em', {}, 'empty pockets')])),
      h('b', { class: 'earned' }, `+$${p.earned}`), h('b', { class: 'money' }, `$${p.money}`)))
    const foot = h('div', { class: 'row foot' })
    this.root.replaceChildren(
      h('main', { class: `morning ${r.success ? 'good' : 'bad'}` },
        h('div', { class: 'card' }, h('h2', {}, title), h('p', {}, sub),
          h('div', { class: 'cols' }, h('span', {}, 'Hidden in pockets'), h('span', {}, 'Tonight'), h('span', {}, 'Total')),
          h('ul', { class: 'loot' }, ...rows), foot)),
      this.toasts, this.notice)
    this.revealFoot(i)
    if (!animate) return
    this.sound.play(r.success ? 'win' : 'lose', null)
    rows.forEach((el, k) => {
      el.classList.add('wait')
      this.timers.push(window.setTimeout(() => { el.classList.remove('wait'); el.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); this.sound.play(order[k].pockets.length ? 'coin' : 'pocket', null) }, 900 + k * 750))
    })
  }

  private revealFoot(i: RoomInfo) {
    const foot = this.root.querySelector('.foot')
    if (!foot) return
    const host = i.host === i.you
    const next = i.phase === 'reveal' ? 'Next night' : 'Back to the lobby'
    foot.replaceChildren(
      host ? h('button', { class: 'btn main', onclick: () => this.net.send('start') }, next) : h('p', { class: 'wait' }, `Waiting for ${i.players.find((p) => p.id === i.host)?.name ?? 'the host'}`),
      h('button', { class: 'btn quiet', onclick: () => this.leave() }, 'Leave'))
  }

  private stopTimers() { this.timers.forEach(clearTimeout); this.timers = [] }
}

const dot = (color: number) => h('i', { class: 'dot', style: `background:${COLORS[color % COLORS.length]}` })

function tap(el: HTMLElement, fn: () => void) {
  el.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); el.classList.add('down') })
  for (const t of ['pointerleave', 'pointercancel']) el.addEventListener(t, () => el.classList.remove('down'))
  // Runs on release: browsers only allow the microphone prompt from a finished tap.
  el.addEventListener('pointerup', () => { if (el.classList.contains('down')) { el.classList.remove('down'); fn() } })
}
function hold(el: HTMLElement, fn: (on: boolean) => void) {
  el.addEventListener('pointerdown', (e) => { e.preventDefault(); el.setPointerCapture(e.pointerId); el.classList.add('down'); fn(true) })
  for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) el.addEventListener(t, () => { el.classList.remove('down'); fn(false) })
  el.addEventListener('contextmenu', (e) => e.preventDefault())
}

/** Android can go fullscreen and lock to landscape. iPhones cannot, and simply ignore this. */
function goFullscreen() {
  if (!matchMedia('(pointer: coarse)').matches || document.fullscreenElement) return
  document.documentElement.requestFullscreen?.({ navigationUI: 'hide' }).then(() => (screen.orientation as any).lock?.('landscape')).catch(() => {})
}
