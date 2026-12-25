import { SoundEngine } from './audio/soundEngine.ts'
import { CockpitEngine } from './core/engine.ts'
import type {
  CockpitEvent,
  CockpitState,
  CoreId,
  DeckView,
  GearPosition,
  QualityMode,
  ShiftGate,
} from './core/types.ts'
import { CockpitScene } from './scene/cockpitScene.ts'
import { CockpitInteraction } from './scene/interaction.ts'

const container = document.getElementById('cockpit-canvas')!
const statusPill = document.getElementById('status-pill')!
const guideStrip = document.getElementById('guide-strip')!
const eventToast = document.getElementById('event-toast')!

const btnHatch = document.getElementById('btn-hatch') as HTMLButtonElement
const wingSwitch = document.getElementById('wing-switch')!
const btnWingU = document.getElementById('btn-wing-u') as HTMLButtonElement
const btnWingL = document.getElementById('btn-wing-l') as HTMLButtonElement
const btnWingC = document.getElementById('btn-wing-c') as HTMLButtonElement
const btnWingR = document.getElementById('btn-wing-r') as HTMLButtonElement
const btnWingD = document.getElementById('btn-wing-d') as HTMLButtonElement
const edgeLeft = document.getElementById('edge-left') as HTMLButtonElement
const edgeRight = document.getElementById('edge-right') as HTMLButtonElement

const btnGuide = document.getElementById('btn-guide') as HTMLButtonElement
const btnRepair = document.getElementById('btn-repair') as HTMLButtonElement
const btnShutdown = document.getElementById('btn-shutdown') as HTMLButtonElement
const btnSfx = document.getElementById('btn-sfx') as HTMLButtonElement
const btnQuality = document.getElementById('btn-quality') as HTMLButtonElement

const engine = new CockpitEngine()
const sound = new SoundEngine()
const scene = new CockpitScene(container)

let guideVisible = true
let toastTimer = 0

function showToast(msg: string, duration = 1.6): void {
  eventToast.textContent = msg
  eventToast.classList.remove('hidden')
  toastTimer = duration
}

function eventLabel(ev: CockpitEvent): string | null {
  switch (ev.type) {
    case 'AUTH_PASS_OK':
      return 'PASSCODE ACCEPTED (0428)'
    case 'AUTH_PASS_ERR':
      return 'INVALID PASSCODE // TRY 0428'
    case 'AUTH_RETINA_START':
      return 'SCANNING RETINA...'
    case 'AUTH_RETINA_OK':
      return 'RETINA VERIFIED'
    case 'AUTH_SIGIL_LOCK':
      return 'SIGIL SEAL ENGAGED'
    case 'LIMITER_UNLOCK':
      return 'BAYONET UNLOCKED // PULL OUT!'
    case 'LIMITER_EXTRACT':
      return 'SAFETY LIMITER EXTRACTED (+PWR!)'
    case 'LIMITER_REINSERT':
      return 'SAFETY LIMITER RE-LOCKED'
    case 'PEDAL_PRESS':
      return `RUDDER BOOST (${ev.side})`
    case 'HYPERDRIVE':
      return ev.engaged ? 'HYPERDRIVE ENGAGED // JUMP!' : 'SUBLIGHT CRUISE'
    case 'CANNON_FIRE':
      return `${ev.mode.toUpperCase()} CANNON FIRED!`
    case 'HATCH_OPEN':
      return 'GEARS DISENGAGED // COCKPIT DEPLOYED'
    case 'HATCH_CLOSE':
      return 'ARMORED HATCH SEALED'
    case 'CORE_INSERT':
      return `CORE LOADED: ${ev.coreId.toUpperCase()}`
    case 'CORE_LOCK':
      return ev.locked ? 'CORE LOCKED // STANDBY' : 'CORE UNLOCKED'
    case 'DIAL_LOCK':
      return ev.locked ? 'FREQ SYNCHRONIZED' : null
    case 'IGNITION_DENIED':
      return `DENIED: ${ev.reason}`
    case 'IGNITION':
      return ev.powerState === 'ACTIVE' ? 'SYSTEM ONLINE!' : 'IGNITION OFF'
    case 'GLASS_CRACK':
      return `GLASS CRACK ${ev.cracks}/3`
    case 'GLASS_SHATTER':
      return 'COVER SHATTERED // PRESS DOME!'
    case 'GLASS_REPAIR':
      return 'GLASS & SYSTEMS REPAIRED'
    case 'OVERDRIVE':
      return ev.active ? 'OVERDRIVE ENGAGED!' : 'OVERDRIVE ENDED'
    case 'VISOR_LOCK':
      return 'OPTICS LOCK-ON'
    case 'VENT_PURGE':
      return 'STEAM VENT PURGE'
    case 'FUSE_BLOW':
      return 'WARNING: FUSE BLOWN!'
    case 'FUSE_PULL':
      return 'FUSE EXTRACTED'
    case 'FUSE_REPLACE':
      return 'NEW FUSE INSTALLED'
    case 'CABLE_TOGGLE':
      return ev.connected ? 'POWER CABLE CONNECTED' : 'CABLE DISCONNECTED'
    case 'SHUTDOWN':
      return 'COLD SHUTDOWN'
    case 'GEAR_SHIFT':
      return `GEAR: ${ev.gear}`
    case 'SWORD_LOCK':
      return 'BLADE LOCKED // IGNITION!'
    case 'SWORD_DRAW':
      return 'BLADE DRAWN'
    case 'SWORD_SURGE':
      return 'BLADE SURGE!'
    case 'REVOLVER_OPEN':
      return 'CYLINDER SWUNG OPEN'
    case 'REVOLVER_CLOSE':
      return 'CYLINDER LOCKED SHUT'
    case 'REVOLVER_LOAD':
      return `ROUND LOADED (${ev.loadedCount}/6)`
    case 'REVOLVER_EJECT':
      return `EJECTED ${ev.count} SHELL${ev.count > 1 ? 'S' : ''}`
    case 'REVOLVER_FIRE':
      return `BANG! (${ev.remaining}/6 LEFT)`
    case 'REVOLVER_DRY_FIRE':
      return 'CLICK // EMPTY CHAMBER'
    default:
      return null
  }
}

engine.onEvent((ev, state) => {
  sound.handleEvent(ev, state)
  scene.handleEvent(ev)
  const label = eventLabel(ev)
  if (label) showToast(label)
})

new CockpitInteraction(
  scene,
  engine,
  () => {
    sound.unlock()
  },
  () => {
    syncDeckButtons(engine.getState())
  },
)

function syncDeckButtons(state: Readonly<CockpitState>): void {
  const open = state.hatch.open
  btnHatch.textContent = open ? 'CLOSE' : 'OPEN'
  btnHatch.classList.toggle('hatch-open', open)

  const wide = scene.isWide()
  wingSwitch.classList.toggle('hidden', !open)
  btnWingL.classList.toggle('hidden', wide)
  btnWingR.classList.toggle('hidden', wide)

  const deck = scene.getDeck()
  btnWingU.classList.toggle('active', deck === 'up')
  btnWingL.classList.toggle('active', deck === 'left')
  btnWingC.classList.toggle('active', deck === 'center')
  btnWingR.classList.toggle('active', deck === 'right')
  btnWingD.classList.toggle('active', deck === 'down')

  const showEdges = open && !wide
  if (!showEdges) {
    edgeLeft.classList.add('hidden')
    edgeRight.classList.add('hidden')
    return
  }

  if (deck === 'center' || deck === 'up' || deck === 'down') {
    edgeLeft.textContent = '◂ L'
    edgeLeft.classList.remove('hidden')
    edgeRight.textContent = 'R ▸'
    edgeRight.classList.remove('hidden')
  } else if (deck === 'left') {
    edgeLeft.classList.add('hidden')
    edgeRight.textContent = 'C ▸'
    edgeRight.classList.remove('hidden')
  } else {
    edgeLeft.textContent = '◂ C'
    edgeLeft.classList.remove('hidden')
    edgeRight.classList.add('hidden')
  }
}

function goDeck(deck: DeckView, instant = false): void {
  sound.unlock()
  scene.setDeck(deck, instant)
  syncDeckButtons(engine.getState())
}

btnHatch.addEventListener('click', () => {
  sound.unlock()
  engine.toggleHatch()
  if (!engine.getState().hatch.open) {
    scene.setDeck('center')
  }
  syncDeckButtons(engine.getState())
})

btnWingU.addEventListener('click', () => goDeck('up'))
btnWingL.addEventListener('click', () => goDeck('left'))
btnWingC.addEventListener('click', () => goDeck('center'))
btnWingR.addEventListener('click', () => goDeck('right'))
btnWingD.addEventListener('click', () => goDeck('down'))

edgeLeft.addEventListener('click', () => {
  const d = scene.getDeck()
  goDeck(d === 'right' ? 'center' : 'left')
})
edgeRight.addEventListener('click', () => {
  const d = scene.getDeck()
  goDeck(d === 'left' ? 'center' : 'right')
})

btnGuide.addEventListener('click', () => {
  sound.unlock()
  guideVisible = !guideVisible
  btnGuide.classList.toggle('active', guideVisible)
  guideStrip.classList.toggle('hidden', !guideVisible)
})

btnRepair.addEventListener('click', () => {
  sound.unlock()
  engine.repairGlass()
  if (engine.getState().maintenance.fuseBlown || engine.getState().maintenance.fusePulled) {
    engine.replaceFuse()
  }
  if (!engine.getState().maintenance.cableConnected) {
    engine.toggleCable()
  }
})

btnShutdown.addEventListener('click', () => {
  sound.unlock()
  engine.shutdown(false)
})

btnSfx.addEventListener('click', () => {
  sound.unlock()
  const next = !engine.getState().muted
  engine.setMuted(next)
  sound.setMuted(next)
  btnSfx.textContent = next ? 'MUTE' : 'SFX'
  btnSfx.classList.toggle('muted', next)
})

btnQuality.addEventListener('click', () => {
  sound.unlock()
  const next: QualityMode = engine.getState().quality === 'high' ? 'low' : 'high'
  engine.setQuality(next)
  scene.setQuality(next)
  btnQuality.textContent = next === 'high' ? 'HQ' : 'LQ'
})

function syncHud(state: Readonly<CockpitState>): void {
  const cls = `status-pill state-${state.powerState.toLowerCase()}`
  if (statusPill.className !== cls) statusPill.className = cls
  const pillText =
    state.powerState === 'OVERDRIVE'
      ? `OVR ${Math.round(state.smashGlass.overdriveTimer)}s`
      : state.warningCode && state.powerState === 'FAULT'
        ? state.warningCode
        : state.powerState
  if (statusPill.textContent !== pillText) statusPill.textContent = pillText

  syncDeckButtons(state)

  let hintText = state.guideHint
  if (state.hatch.open) {
    const deck = scene.getDeck()
    if (deck === 'up') {
      hintText = '天井オーバーヘッド: 生命維持・ECM計器・光学バイザー'
    } else if (deck === 'down') {
      hintText = '足元フットウェル: ラダーペダル・複式スロットル・整備ベイ'
    } else if (!scene.isWide()) {
      if (deck === 'left') {
        hintText = '左ドア: トグル・IGN・調律・PSI・充電・Hゲート5MT'
      } else if (deck === 'right') {
        hintText = '右ドア: 剣を差してロック ・ リボルバー開→装填→閉→FIRE'
      }
    }
  }
  if (guideStrip.textContent !== hintText) {
    guideStrip.textContent = hintText
  }
}

window.addEventListener('resize', () => {
  scene.resize()
  syncDeckButtons(engine.getState())
})

document.addEventListener('gesturestart', (e) => e.preventDefault(), { passive: false })
document.addEventListener('dblclick', (e) => e.preventDefault())

let lastTime = performance.now()
function frame(now: number): void {
  const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000))
  lastTime = now

  engine.update(dt)
  const s = engine.getState()
  sound.update(dt, s)
  scene.update(dt, s)
  syncHud(s)

  if (toastTimer > 0) {
    toastTimer -= dt
    if (toastTimer <= 0) {
      eventToast.classList.add('hidden')
    }
  }

  requestAnimationFrame(frame)
}
requestAnimationFrame(frame)

declare global {
  interface Window {
    __coreDeck: {
      engine: CockpitEngine
      state: () => Readonly<CockpitState>
      step: (dt: number, n?: number) => Readonly<CockpitState>
      coldStartSequence: (coreId?: CoreId) => Readonly<CockpitState>
      setQuality: (q: QualityMode) => void
      setMuted: (m: boolean) => void
      setHatchOpen: (open: boolean, instant?: boolean) => void
      toggleHatch: () => boolean
      pressAuthKey: (digit: string) => void
      startRetinaScan: () => void
      insertSigil: () => void
      unlockAllAuth: (instant?: boolean) => void
      resetAuth: () => void
      setDeck: (deck: DeckView, instant?: boolean) => void
      getDeck: () => DeckView
      toggle: (idx: number, val?: boolean) => void
      insertCore: (id: CoreId) => boolean
      lockCore: (locked: boolean) => boolean
      setDialFreq: (v: number) => void
      setPressure: (v: number) => void
      crankSpin: (delta: number) => void
      setSafetyCover: (open: boolean) => void
      setIgnition: (on: boolean) => boolean
      setThrottle: (l: number, r: number) => void
      setShift: (gate: ShiftGate) => void
      setGear: (gear: GearPosition) => void
      insertSword: () => void
      drawSword: () => void
      swordSurge: () => void
      setRevolverOpen: (open: boolean) => void
      loadRevolver: () => boolean
      ejectRevolver: () => number
      spinRevolver: (rad: number) => void
      fireRevolver: () => boolean
      hitGlass: () => void
      pressOverride: () => boolean
      repairGlass: () => void
      setVisor: (deployed: boolean) => void
      pullVent: () => void
      pullFuse: () => void
      replaceFuse: () => void
      toggleCable: () => boolean
      interactLimiter: () => void
      flipOverheadToggle: (idx: number) => void
      pressPedal: (side: 'L' | 'R') => void
      toggleHyperdrive: () => void
      pressAuxButton: (idx: number) => void
      fireCannon: () => void
      shutdown: (repairGlass?: boolean) => void
    }
  }
}

window.__coreDeck = {
  engine,
  state: () => engine.getState(),
  step: (dt: number, n = 1) => {
    for (let i = 0; i < n; i++) {
      engine.update(dt)
    }
    scene.update(dt, engine.getState())
    syncHud(engine.getState())
    return engine.getState()
  },
  coldStartSequence: (coreId: CoreId = 'aether') => {
    engine.coldStartSequence(coreId)
    syncHud(engine.getState())
    return engine.getState()
  },
  setQuality: (q: QualityMode) => {
    engine.setQuality(q)
    scene.setQuality(q)
    btnQuality.textContent = q === 'high' ? 'HQ' : 'LQ'
  },
  setMuted: (m: boolean) => {
    engine.setMuted(m)
    sound.setMuted(m)
    btnSfx.textContent = m ? 'MUTE' : 'SFX'
    btnSfx.classList.toggle('muted', m)
  },
  setHatchOpen: (open: boolean, instant = false) => {
    engine.setHatchOpen(open, instant)
    if (!open) scene.setDeck('center', instant)
    scene.update(0.016, engine.getState())
    syncHud(engine.getState())
  },
  toggleHatch: () => {
    const res = engine.toggleHatch()
    if (!res) scene.setDeck('center')
    syncHud(engine.getState())
    return res
  },
  pressAuthKey: (digit: string) => {
    engine.pressAuthKey(digit)
    scene.update(0.016, engine.getState())
    syncHud(engine.getState())
  },
  startRetinaScan: () => {
    engine.startRetinaScan()
    scene.update(0.016, engine.getState())
    syncHud(engine.getState())
  },
  insertSigil: () => {
    engine.insertSigil()
    scene.update(0.016, engine.getState())
    syncHud(engine.getState())
  },
  unlockAllAuth: (instant = false) => {
    engine.unlockAllAuth(instant)
    scene.update(0.016, engine.getState())
    syncHud(engine.getState())
  },
  resetAuth: () => {
    engine.resetAuth()
    scene.update(0.016, engine.getState())
    syncHud(engine.getState())
  },
  setDeck: (deck: DeckView, instant = true) => {
    scene.setDeck(deck, instant)
    scene.update(0.016, engine.getState())
    syncHud(engine.getState())
  },
  getDeck: () => scene.getDeck(),
  toggle: (idx: number, val?: boolean) => {
    if (val === undefined) engine.flipToggle(idx)
    else engine.setToggle(idx, val)
  },
  insertCore: (id: CoreId) => engine.insertCore(id),
  lockCore: (locked: boolean) => engine.setCoreLocked(locked),
  setDialFreq: (v: number) => engine.setDialFreq(v),
  setPressure: (v: number) => engine.setPressure(v),
  crankSpin: (delta: number) => engine.spinCrank(delta),
  setSafetyCover: (open: boolean) => engine.setSafetyCover(open),
  setIgnition: (on: boolean) => engine.setIgnition(on),
  setThrottle: (l: number, r: number) => engine.setThrottle(l, r),
  setShift: (gate: ShiftGate) => engine.setShiftGate(gate),
  setGear: (gear: GearPosition) => engine.setGear(gear),
  insertSword: () => engine.insertSword(),
  drawSword: () => engine.drawSword(),
  swordSurge: () => engine.triggerSwordSurge(),
  setRevolverOpen: (open: boolean) => engine.setRevolverOpen(open),
  loadRevolver: () => engine.loadRevolverRound(),
  ejectRevolver: () => engine.ejectRevolverShells(),
  spinRevolver: (rad: number) => engine.spinRevolver(rad),
  fireRevolver: () => engine.fireRevolver(),
  hitGlass: () => engine.hitGlass(),
  pressOverride: () => engine.pressOverride(),
  repairGlass: () => engine.repairGlass(),
  setVisor: (deployed: boolean) => engine.setVisorDeployed(deployed),
  pullVent: () => engine.pullVent(),
  pullFuse: () => engine.pullFuse(),
  replaceFuse: () => engine.replaceFuse(),
  toggleCable: () => engine.toggleCable(),
  interactLimiter: () => engine.interactLimiter(),
  flipOverheadToggle: (idx: number) => engine.flipOverheadToggle(idx),
  pressPedal: (side: 'L' | 'R') => engine.pressPedal(side),
  toggleHyperdrive: () => engine.toggleHyperdrive(),
  pressAuxButton: (idx: number) => engine.pressAuxButton(idx),
  fireCannon: () => engine.fireCannon(),
  shutdown: (repairGlass = false) => engine.shutdown(repairGlass),
}
