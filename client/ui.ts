import { C } from '../shared/constants.ts'
import { LAYOUTS, houseOf } from '../shared/house.ts'
import { TRAPS, names, trapNames, type LootKind, type RoomInfo, type Snap, type TrapKind } from '../shared/sim.ts'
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

const art: Record<LootKind | TrapKind | 'mic' | 'micoff' | 'crouch' | 'jump' | 'next' | 'share', string> = {
  snap: '<path d="M3 7h18v11H3z" fill="#c99a5b"/><path d="M6 10h7v5H6z" fill="none" stroke="#e9eefc" stroke-width="1.8"/><path d="M15 15l3-5 3 5z" fill="#ffd23e"/>',
  honey: '<path d="M6 8h12v10a3 3 0 0 1-3 3H9a3 3 0 0 1-3-3z" fill="#f2a51f"/><path d="M5 4h14v4H5z" fill="#fff3d1"/><path d="M9 8v5a1.5 1.5 0 0 0 3 0V8" fill="#ffd76a"/>',
  box: '<path d="M3 8l15-5 3 9-15 5z" fill="#c99a5b"/><path d="M16 13l1 8" stroke="#fff3d1" stroke-width="2" stroke-linecap="round"/><circle cx="8" cy="20" r="2" fill="#ffc83d"/>',
  bell: '<path d="M12 3a6 6 0 0 1 6 6v5l2 3H4l2-3V9a6 6 0 0 1 6-6z" fill="#ffc83d"/><circle cx="12" cy="19.5" r="2" fill="#f2a51f"/>',
  coin: '<circle cx="12" cy="12" r="9" fill="#ffc83d"/><circle cx="12" cy="12" r="5.5" fill="#f2a51f"/>',
  ring: '<circle cx="12" cy="15" r="6" fill="none" stroke="#ffc83d" stroke-width="3"/><path d="M8 5h8l2 3-6 5-6-5z" fill="#5ff0e0"/>',
  spoon: '<ellipse cx="12" cy="7" rx="4" ry="5.5" fill="#e9eefc"/><path d="M11 12h2l.6 10h-3.2z" fill="#c3cdea"/>',
  painting: '<path d="M2 4h20v16H2z" fill="#ffc83d"/><path d="M5 7h14v10H5z" fill="#7fc4d8"/><path d="M5 14l5-4 4 4 2-2 3 3v2H5z" fill="#3f9a62"/>',
  harp: '<path d="M6 21V4c5 0 5 5 11 3v3L8 21z" fill="none" stroke="#ffc83d" stroke-width="2.6" stroke-linejoin="round"/>',
  toy: '<circle cx="11" cy="11" r="8" fill="#ff5fa2"/><path d="M4 9c5-1 10 1 13 6M7 4c3 3 5 8 4 15M17 17c2 3 4 3 5 2" fill="none" stroke="#ffd3e4" stroke-width="1.8" stroke-linecap="round"/>',
  mic: '<rect x="9" y="3" width="6" height="11" rx="3" fill="currentColor"/><path d="M6 11a6 6 0 0 0 12 0M12 17v4" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>',
  micoff: '<rect x="9" y="3" width="6" height="11" rx="3" fill="currentColor"/><path d="M6 11a6 6 0 0 0 12 0M12 17v4M4 3l16 18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>',
  crouch: '<path d="M12 4v11m-5-5 5 5 5-5M5 20h14" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>',
  next: '<path d="M4 12h14m-6-6 6 6-6 6" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/>',
  jump: '<path d="M12 16V5M7 10l5-5 5 5M5 20h14" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>',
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
        h('div', { class: 'brand' }, h('h1', {}, h('span', {}, 'Bad'), h('span', {}, 'Burglars')), h('p', {}, 'Rob a giant kid before his mom gets home. Then rob your friends.')),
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
      const kid = i.players.find((p) => p.id === i.you)?.status === 'kid'
      if (this.screen !== 'hud' || this.hud.kid !== kid) { this.stopTimers(); this.last.clear(); this.screen = 'hud'; this.hud = this.makeHud(kid); this.root.replaceChildren(this.hud.el, this.toasts, this.notice) }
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
    const pick = <T extends string>(title: string, key: string, now: T, options: [T, string][]) => h('div', { class: 'option' }, h('span', {}, title),
      h('div', { class: 'seg', role: 'group', 'aria-label': title }, ...options.map(([v, text]) => h('button', { class: now === v ? 'on' : '', 'aria-pressed': String(now === v), disabled: !host, onclick: () => this.net.send('setup', { [key]: v }) }, text))))
    const setup = h('div', { class: 'setup' },
      pick('House', 'map', i.mapPick, [['auto', 'Auto'], ...Object.entries(LAYOUTS).map(([id, l]) => [id, l.name] as [any, string])]),
      h('p', {}, `${LAYOUTS[i.map].name}: ${LAYOUTS[i.map].blurb} and a hall, ${LAYOUTS[i.map].chores[0]} chores on night 1.${i.mapPick === 'auto' ? ' Auto grows with the crew.' : ''}`),
      pick('Traps', 'traps', i.trapLevel, [['few', 'Few'], ['normal', 'Normal'], ['many', 'Many']]),
      pick('The kid', 'mode', i.mode, [['computer', 'Computer'], ['turns', 'We take turns']]))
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
          h('h2', {}, host ? 'Tonight' : 'Tonight, picked by the host'), setup,
          h('h2', {}, 'The job'),
          h('ul', {},
            h('li', {}, h('b', {}, 'Fill the sack'), ' by the window before Mom is home. Miss the quota and no burglar gets paid.'),
            h('li', {}, h('b', {}, 'Or fill your pockets.'), ' All yours, but it does not count for the quota.'),
            h('li', {}, h('b', {}, 'Make a mess.'), ' It keeps the kid busy. With no chores left he hunts you.'),
            h('li', {}, h('b', {}, 'Mind the cat.'), ' Smashing and spilling wakes it. Throw a cat toy to distract it. If it eats you, scratch its belly to get out sooner.'),
            h('li', {}, h('b', {}, 'Your secret mission'), ' is on the left of the screen. Do it and get out for extra money. Everyone finds out in the morning.'),
            h('li', {}, h('b', {}, 'Cut the power'), ' at the fuse box in the hall. For 20 seconds the kid sees very little.'),
            h('li', {}, h('b', {}, 'Hide'), ' in mouse holes, under furniture, or under a paper cup if you sit still. Jump over traps.')))),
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
    b.title = relay ? '' : 'Voice relay is not set up. The kid still hears you, friends do not.'
  }

  // ---- Heads-up display ----

  private makeHud(kid: boolean) {
    const use = h('button', { class: 'act', tabindex: -1, 'data-key': 'E or click' })
    const label = h('span', {})
    use.append(h('i', {}), label)
    hold(use, (on) => this.controls.press(on))
    const crouch = h('button', { class: 'round crouch', 'aria-label': 'Crouch', 'data-key': 'C' }, icon('crouch'))
    tap(crouch, () => (this.controls.crouch = !this.controls.crouch))
    const jump = h('button', { class: 'round jump', 'aria-label': 'Jump', 'data-key': 'Space' }, icon('jump'))
    hold(jump, (on) => this.controls.jump(on))
    const pockets = Array.from({ length: kid ? TRAPS.length : C.pockets }, (_, i) => { const b = h('button', { class: 'pocket', 'aria-label': `Pocket ${i + 1}`, 'data-key': String(i + 1) }); tap(b, () => this.controls.pocket(i)); return b })
    const mic = h('button', { class: 'round mic' })
    tap(mic, () => this.voice.toggle())
    const sack = h('b', {}), seen = h('small', {}), time = h('b', {}), night = h('small', {})
    const mission = h('div', { class: 'mission' })
    const fill = h('i', {}), cat = h('span', { class: 'cat' }), boy = h('span', { class: 'boy' }), banner = h('div', { class: 'banner' })
    const el = h('div', { class: `hud ${kid ? 'askid' : ''}` },
      h('div', { class: 'top' },
        h('div', { class: 'stat' }, sack, seen, mission),
        h('div', { class: 'wake' }, h('div', { class: 'bar' }, fill), cat, boy),
        h('div', { class: 'stat right' }, time, night)),
      banner,
      h('div', { class: 'aim' }),
      h('div', { class: 'pockets' }, ...pockets),
      mic, crouch, jump, use)
    return { el, use, label, crouch, jump, pockets, mic, sack, seen, time, night, fill, cat, boy, banner, mission, kid }
  }

  private set(el: HTMLElement, text: string) {
    if (this.last.get(el) === text) return
    this.last.set(el, text)
    el.textContent = text
  }

  /** Called every frame, so it only touches what changed. */
  frame(s: Snap, i: RoomInfo) {
    if (this.screen !== 'hud') return
    const u = this.hud, me = s.me, k = s.kid
    const nameOf = (id: string | null) => (id === i.you ? 'you' : i.players.find((p) => p.id === id)?.name ?? 'someone')
    if (u.kid) {
      this.set(u.sack, k.left ? `${k.left} chore${k.left === 1 ? '' : 's'} left` : 'All done!')
      this.set(u.seen, k.left ? 'follow the stars' : 'now catch burglars')
    } else {
      this.set(u.sack, `$${me.sack} / $${i.quota}`)
      this.set(u.seen, 'in the sack, last you saw')
      u.sack.classList.toggle('done', me.sack >= i.quota)
    }
    this.set(u.time, `${Math.floor(s.time / 60)}:${String(s.time % 60).padStart(2, '0')}`)
    this.set(u.night, `until Mom is home, night ${i.night} of ${i.nights}`)
    u.time.classList.toggle('late', s.time <= C.momWarning)

    const m = me.mission
    this.set(u.mission, m ? `Secret: ${m.text}${m.need > 1 && !m.ok ? ` ${m.done}/${m.need}` : ''}` : '')
    u.mission.classList.toggle('done', !!m?.ok)

    // The cat's bar, and one line about the kid.
    const c = s.cat.st
    const hunted = c === 'hunting' && s.cat.prey === i.you
    const chased = k.act === 'chasing' && k.chase === i.you
    u.el.dataset.cat = c === 'hunting' || c === 'waking' ? 'awake' : c === 'asleep' && s.meter >= C.stirAt ? 'stir' : 'calm'
    u.el.dataset.danger = hunted || chased ? 'me' : ''
    u.fill.style.transform = `scaleX(${c === 'asleep' ? s.meter / 100 : c === 'hunting' || c === 'waking' ? 1 : 0})`
    this.set(u.cat, c === 'asleep' ? (s.meter >= C.stirAt ? 'Cat is stirring. Hush!' : 'Cat asleep') : c === 'waking' ? 'The cat is awake!' : c === 'hunting' ? (s.cat.prey ? `Cat is after ${nameOf(s.cat.prey)}!` : 'Cat is prowling') : c === 'playing' ? 'Cat is playing with a toy' : c === 'eating' ? 'Cat is chewing…' : 'Cat is going back to bed')
    this.set(u.boy, u.kid ? (s.dark ? `Power out, ${s.dark}s. Mend the fuse in the hall!` : '') : k.act === 'mending' ? `Dark for ${s.dark}s. Kid is looking for the fuse` : k.act === 'chasing' ? `Kid is chasing ${nameOf(k.chase)}!` : k.act === 'looking' ? 'Kid heard something' : k.act === 'resting' ? 'Kid is taking a break' : k.act === 'free' ? 'Kid has no chores. He is hunting!' : k.job ? `Kid: ${k.job.toLowerCase()}, ${k.left} left` : `Kid: ${k.left} chore${k.left === 1 ? '' : 's'} left`)
    u.boy.classList.toggle('hot', k.act === 'chasing' || k.act === 'free')

    const t = me.target
    this.set(u.label, t ? t.label : '')
    u.use.classList.toggle('idle', !t)
    u.use.classList.toggle('hold', !!t?.hold)
    u.use.style.setProperty('--p', String(me.hold))
    const inHole = me.hole !== null
    u.use.hidden = me.status === 'escaped' || me.status === 'spectator'
    u.crouch.hidden = me.status !== 'free' || inHole || me.cup !== null
    u.crouch.classList.toggle('on', this.controls.crouch)
    u.jump.hidden = me.status !== 'free' || me.cup !== null
    const jumpKey = inHole ? 'next' : 'jump'
    if (this.last.get(u.jump) !== jumpKey) { this.last.set(u.jump, jumpKey); u.jump.replaceChildren(icon(jumpKey)); u.jump.setAttribute('aria-label', inHole ? 'Next mouse hole' : 'Jump') }
    if (u.kid) this.trapSlots(u.pockets, me.trapCd)
    else this.pocketSlots(u.pockets, me)
    u.pockets[0].parentElement!.hidden = !(u.kid ? me.status === 'kid' : me.status === 'free')
    this.set(u.banner,
      me.status === 'caged' ? `Caged! The lock gives way in ${me.backIn}. Rattling is faster, but he hears it.${me.shakers > 1 ? ` ${me.shakers} of you at once!` : ''}`
      : me.status === 'eaten' ? `Swallowed! Out in ${Math.floor(me.backIn / 60)}:${String(me.backIn % 60).padStart(2, '0')}. Hold to scratch its belly${me.shakers > 1 ? `, ${me.shakers} of you at once!` : me.shakers ? ', it is working!' : '.'}`
      : me.stuck ? `Stuck for ${me.stuck}! A friend can free you.`
      : me.cup !== null ? 'Just a paper cup. Sit still while they look, move when they do not.'
      : inHole ? `Safe in the walls: ${houseOf(i.map).holes[me.hole!].room}. Arrow for the next hole.`
      : me.status === 'escaped' ? (this.watching ? `You got out. Watching ${this.watching}, tap to switch.` : 'You got out.')
      : me.status === 'spectator' ? `You join in next night. ${this.watching ? `Watching ${this.watching}.` : ''}`
      : u.kid && me.tired ? 'Out of breath, walk for a moment' : '')
  }

  private pocketSlots(slots: HTMLElement[], me: Snap['me']) {
    const holding = me.held !== null
    slots.forEach((b, k) => {
      const it = me.pockets[k]
      const inHand = me.home === k
      const key = it ? it.kind + it.value : inHand ? 'hand' : holding ? 'open' : ''
      if (this.last.get(b) === key) return
      this.last.set(b, key)
      b.className = `pocket ${it ? 'full' : ''} ${!it && holding ? 'ready' : ''} ${inHand ? 'hand' : ''}`
      b.replaceChildren(...(it ? [icon(it.kind), h('b', {}, it.value ? `$${it.value}` : 'toy')] : inHand ? [h('small', {}, 'in hand')] : holding ? [h('small', {}, 'Store')] : []))
      b.setAttribute('aria-label', it ? `Pocket ${k + 1}: ${names[it.kind]}${it.value ? ` $${it.value}` : ''}` : `Pocket ${k + 1}, empty`)
    })
  }

  private trapSlots(slots: HTMLElement[], wait: number) {
    slots.forEach((b, k) => {
      const kind = TRAPS[k], key = `${kind}${wait}`
      if (this.last.get(b) === key) return
      this.last.set(b, key)
      b.className = `pocket full ${wait ? 'cooling' : 'ready'}`
      b.replaceChildren(icon(kind), h('small', {}, wait ? `${wait}s` : { snap: 'Snap', honey: 'Honey', box: 'Box', bell: 'Bell' }[kind]))
      b.setAttribute('aria-label', `Set a ${trapNames[kind]}${wait ? `, ready in ${wait} seconds` : ''}`)
    })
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
    const crowned = r.last && (r.success || r.mode === 'turns') && winners.length > 0
    const title = crowned ? `${winners.map((p) => p.name).join(' and ')} ${winners.length > 1 ? 'win' : 'wins'}!` : r.success ? `Night ${i.night} pulled off` : 'The kid saved the house'
    const chores = `Kid did ${r.jobsDone} of ${r.jobs} chores.`
    const sub = r.success ? `$${r.sack} in the sack, $${r.share} each for ${out}.${r.bonus ? ` Mom found ${r.messes} mess${r.messes === 1 ? '' : 'es'}: $${r.bonus} more each.` : ''} ${chores}`
      : out === 0 ? `Nobody got out. $${r.sack} left behind. ${chores}` : `Only $${r.sack} of $${r.quota} in the sack, so no burglar gets paid. ${chores}`
    // Greediest pockets last, for the drama.
    const worth = (p: (typeof r.rows)[number]) => p.pockets.reduce((n, l) => n + l.value, 0)
    const order = [...r.rows].sort((a, b) => worth(a) - worth(b))
    const rows = order.map((p) => h('li', { class: p.status },
      dot(p.color), h('span', { class: 'who' }, p.name),
      h('span', { class: 'stolen' }, ...(p.status === 'away' ? [h('em', {}, 'missed the night')] : p.status === 'caged' ? [h('em', {}, 'still inside when Mom came')] : p.status === 'kid' ? [h('em', {}, 'the kid, paid by Mom')] : p.pockets.length ? p.pockets.map((l) => h('span', { class: 'item' }, icon(l.kind), `$${l.value}`)) : [h('em', {}, 'empty pockets')])),
      h('b', { class: 'earned' }, `+$${p.earned}`), h('b', { class: 'money' }, `$${p.money}`),
      p.mission && h('span', { class: `secret ${p.mission.done ? 'done' : ''}` }, `Secret mission: ${p.mission.text}. ${p.mission.paid ? `Done, +$${p.mission.paid}` : p.mission.done ? 'Done, but not paid' : 'Failed'}`)))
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
