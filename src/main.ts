import { SoundEngine } from './audio/soundEngine.ts'
import { CockpitEngine } from './core/engine.ts'
import type { CockpitEvent, CockpitState, CoreId, QualityMode, ShiftGate } from './core/types.ts'
import { CockpitScene } from './scene/cockpitScene.ts'
import { CockpitInteraction } from './scene/interaction.ts'

const container = document.getElementById('cockpit-canvas')!
const statusPill = document.getElementById('status-pill')!
const guideStrip = document.getElementById('guide-strip')!
const eventToast = document.getElementById('event-toast')!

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

new CockpitInteraction(scene, engine, () => {
  sound.unlock()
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

  if (guideStrip.textContent !== state.guideHint) {
    guideStrip.textContent = state.guideHint
  }
}

window.addEventListener('resize', () => scene.resize())

// Prevent pinch/double-tap zoom on iOS/mobile browsers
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

// Debug & automated verification entrypoint
declare global {
  interface Window {
    __coreDeck: {
      engine: CockpitEngine
      state: () => Readonly<CockpitState>
      step: (dt: number, n?: number) => Readonly<CockpitState>
      coldStartSequence: (coreId?: CoreId) => Readonly<CockpitState>
      setQuality: (q: QualityMode) => void
      setMuted: (m: boolean) => void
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
      hitGlass: () => void
      pressOverride: () => boolean
      repairGlass: () => void
      setVisor: (deployed: boolean) => void
      pullVent: () => void
      pullFuse: () => void
      replaceFuse: () => void
      toggleCable: () => boolean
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
  hitGlass: () => engine.hitGlass(),
  pressOverride: () => engine.pressOverride(),
  repairGlass: () => engine.repairGlass(),
  setVisor: (deployed: boolean) => engine.setVisorDeployed(deployed),
  pullVent: () => engine.pullVent(),
  pullFuse: () => engine.pullFuse(),
  replaceFuse: () => engine.replaceFuse(),
  toggleCable: () => engine.toggleCable(),
  shutdown: (repairGlass = false) => engine.shutdown(repairGlass),
}
