import {
  CORES,
  CRANK_CHARGE_PER_RAD,
  CRANK_DECAY_ACTIVE,
  CRANK_FRICTION,
  CRANK_READY_THRESHOLD,
  DEFAULT_TARGET_FREQ,
  DIAL_LOCK_TOLERANCE,
  LOCK_LEVER_SPEED,
  MAX_GLASS_CRACKS,
  OVERDRIVE_DURATION,
  OVERDRIVE_HEAT_RATE,
  OVERHEAT_THRESHOLD,
  OVERLOAD_COOL_RATE,
  PASSIVE_COOL_RATE,
  PRESSURE_TARGET_MAX,
  PRESSURE_TARGET_MIN,
  SHIFT_ORDER,
  THROTTLE_DETENTS,
  VENT_COOL_RATE,
  VENT_DURATION,
  VISOR_LOCK_RATE,
  VISOR_SPEED,
} from './constants.ts'
import type {
  CockpitEvent,
  CockpitEventListener,
  CockpitState,
  CoreId,
  QualityMode,
  ShiftGate,
} from './types.ts'

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v))
}

function wrap01(v: number): number {
  const m = v % 1
  return m < 0 ? m + 1 : m
}

function nearestDetent(v: number): number {
  let best = THROTTLE_DETENTS[0]
  let bestDist = Math.abs(v - best)
  for (const d of THROTTLE_DETENTS) {
    const dist = Math.abs(v - d)
    if (dist < bestDist) {
      best = d
      bestDist = dist
    }
  }
  return best
}

export class CockpitEngine {
  private state: CockpitState
  private listeners = new Set<CockpitEventListener>()
  private crankTickAccum = 0
  private lastDetentL = 0
  private lastDetentR = 0
  private ventTimer = 0
  private buttonPressTimer = 0

  constructor() {
    this.state = {
      powerState: 'DARK',
      toggles: [false, false, false, false],
      safetyCoverOpen: false,
      ignitionToggle: false,
      coreSlot: {
        insertedCoreId: null,
        locked: false,
        lockProgress: 0,
        standbyBeat: 0,
      },
      throttleL: 0,
      throttleR: 0,
      shiftGate: 'N',
      crank: {
        angle: 0,
        velocity: 0,
        charge: 0,
      },
      dial: {
        angle: 0.12 * Math.PI * 2,
        freq: 0.12,
        targetFreq: DEFAULT_TARGET_FREQ,
        locked: false,
      },
      pressure: {
        value: 0.22,
        targetMin: PRESSURE_TARGET_MIN,
        targetMax: PRESSURE_TARGET_MAX,
        inZone: false,
      },
      vent: {
        pull: 0,
        venting: false,
        steamBurst: 0,
      },
      smashGlass: {
        cracks: 0,
        maxCracks: MAX_GLASS_CRACKS,
        shattered: false,
        buttonPressed: false,
        overdriveTimer: 0,
      },
      visor: {
        deployed: 0,
        targetDeployed: false,
        zoom: 1.0,
        focus: 0.3,
        lockProgress: 0,
        targetLocked: false,
      },
      maintenance: {
        cableConnected: true,
        fuseBlown: false,
        fusePulled: false,
      },
      heat: 0,
      powerOutput: 0,
      syncRate: 0,
      rpm: 0,
      warningCode: null,
      guideHint: '',
      uptime: 0,
      quality: 'high',
      muted: false,
    }
    this.recomputeStatus()
  }

  onEvent(listener: CockpitEventListener): () => void {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  private emit(event: CockpitEvent): void {
    for (const fn of this.listeners) {
      fn(event, this.state)
    }
  }

  getState(): Readonly<CockpitState> {
    return this.state
  }

  setQuality(quality: QualityMode): void {
    this.state.quality = quality
  }

  setMuted(muted: boolean): void {
    this.state.muted = muted
  }

  setToggle(index: number, value: boolean): void {
    if (index < 0 || index > 3) return
    if (this.state.toggles[index] === value) return
    this.state.toggles[index] = value
    this.emit({ type: 'TOGGLE', index, value })

    if (index === 0 && !value && this.state.powerState !== 'DARK') {
      this.state.ignitionToggle = false
      this.state.smashGlass.overdriveTimer = 0
    }
    this.recomputeStatus()
  }

  flipToggle(index: number): boolean {
    if (index < 0 || index > 3) return false
    const next = !this.state.toggles[index]
    this.setToggle(index, next)
    return next
  }

  insertCore(coreId: CoreId): boolean {
    const slot = this.state.coreSlot
    if (slot.insertedCoreId === coreId) return false
    if (slot.locked && slot.insertedCoreId) {
      // Auto-unlock previous core only when explicitly swapping via tray
      slot.locked = false
      this.emit({ type: 'CORE_LOCK', locked: false, coreId: slot.insertedCoreId })
    }
    if (slot.insertedCoreId) {
      const prev = slot.insertedCoreId
      slot.insertedCoreId = null
      this.emit({ type: 'CORE_REMOVE', coreId: prev })
    }
    slot.insertedCoreId = coreId
    slot.locked = false
    slot.standbyBeat = 0
    this.state.dial.targetFreq = CORES[coreId].targetFreq
    this.state.dial.locked =
      Math.abs(this.state.dial.freq - this.state.dial.targetFreq) <= DIAL_LOCK_TOLERANCE
    this.emit({ type: 'CORE_INSERT', coreId })
    this.recomputeStatus()
    return true
  }

  ejectCore(): boolean {
    const slot = this.state.coreSlot
    if (!slot.insertedCoreId) return false
    if (slot.locked) {
      slot.locked = false
      this.emit({ type: 'CORE_LOCK', locked: false, coreId: slot.insertedCoreId })
    }
    const prev = slot.insertedCoreId
    slot.insertedCoreId = null
    this.state.ignitionToggle = false
    this.state.smashGlass.overdriveTimer = 0
    this.emit({ type: 'CORE_REMOVE', coreId: prev })
    this.recomputeStatus()
    return true
  }

  setCoreLocked(locked: boolean): boolean {
    const slot = this.state.coreSlot
    if (locked && !slot.insertedCoreId) {
      this.state.warningCode = 'NO-CORE'
      this.emit({ type: 'IGNITION_DENIED', reason: 'NO-CORE' })
      this.recomputeStatus()
      return false
    }
    if (slot.locked === locked) return false
    slot.locked = locked
    slot.standbyBeat = 0
    if (!locked && (this.state.powerState === 'ACTIVE' || this.state.powerState === 'OVERDRIVE')) {
      this.state.ignitionToggle = false
      this.state.smashGlass.overdriveTimer = 0
    }
    this.emit({ type: 'CORE_LOCK', locked, coreId: slot.insertedCoreId })
    this.recomputeStatus()
    return true
  }

  toggleCoreLock(): boolean {
    return this.setCoreLocked(!this.state.coreSlot.locked)
  }

  setSafetyCover(open: boolean): void {
    if (this.state.safetyCoverOpen === open) return
    this.state.safetyCoverOpen = open
    this.emit({ type: 'SAFETY_COVER', open })
    this.recomputeStatus()
  }

  toggleSafetyCover(): boolean {
    const next = !this.state.safetyCoverOpen
    this.setSafetyCover(next)
    return next
  }

  setIgnition(on: boolean): boolean {
    if (!on) {
      if (!this.state.ignitionToggle) return false
      this.state.ignitionToggle = false
      this.state.smashGlass.overdriveTimer = 0
      this.recomputeStatus()
      this.emit({ type: 'IGNITION', powerState: this.state.powerState })
      return true
    }

    if (!this.state.safetyCoverOpen) {
      this.state.warningCode = 'COVER-LOCK'
      this.emit({ type: 'IGNITION_DENIED', reason: 'COVER-LOCK' })
      this.recomputeStatus()
      return false
    }

    if (!this.state.maintenance.cableConnected) {
      this.state.warningCode = 'NO-CABLE'
      this.emit({ type: 'IGNITION_DENIED', reason: 'NO-CABLE' })
      this.recomputeStatus()
      return false
    }

    if (this.state.maintenance.fuseBlown) {
      this.state.warningCode = 'FUSE-BLOWN'
      this.emit({ type: 'IGNITION_DENIED', reason: 'FUSE-BLOWN' })
      this.recomputeStatus()
      return false
    }

    if (!this.state.toggles[0]) {
      this.state.warningCode = 'NO-BATT'
      this.emit({ type: 'IGNITION_DENIED', reason: 'NO-BATT' })
      this.recomputeStatus()
      return false
    }

    if (!this.state.coreSlot.insertedCoreId || !this.state.coreSlot.locked) {
      this.state.warningCode = 'LOCK-CORE'
      this.emit({ type: 'IGNITION_DENIED', reason: 'LOCK-CORE' })
      this.recomputeStatus()
      return false
    }

    if (!this.isAllTogglesOn()) {
      this.state.warningCode = 'AUX-INC'
      this.emit({ type: 'IGNITION_DENIED', reason: 'AUX-INC' })
      this.recomputeStatus()
      return false
    }

    if (!this.isTuningReady()) {
      this.state.warningCode = 'LOW-SYNC'
      this.emit({ type: 'IGNITION_DENIED', reason: 'LOW-SYNC' })
      this.recomputeStatus()
      return false
    }

    this.state.ignitionToggle = true
    this.state.warningCode = null
    this.recomputeStatus()
    this.emit({ type: 'IGNITION', powerState: this.state.powerState })
    return true
  }

  setThrottle(left: number, right: number): void {
    const l = clamp(left, 0, 1)
    const r = clamp(right, 0, 1)
    this.state.throttleL = l
    this.state.throttleR = r

    const detL = nearestDetent(l)
    if (Math.abs(l - detL) < 0.045 && detL !== this.lastDetentL) {
      this.lastDetentL = detL
      this.emit({ type: 'THROTTLE_DETENT', side: 'L', value: detL })
    }
    const detR = nearestDetent(r)
    if (Math.abs(r - detR) < 0.045 && detR !== this.lastDetentR) {
      this.lastDetentR = detR
      this.emit({ type: 'THROTTLE_DETENT', side: 'R', value: detR })
    }
  }

  setShiftGate(gate: ShiftGate): void {
    if (this.state.shiftGate === gate) return
    this.state.shiftGate = gate
    this.emit({ type: 'SHIFT', gate })
    this.recomputeStatus()
  }

  stepShiftGate(dir: 1 | -1 = 1): ShiftGate {
    const idx = SHIFT_ORDER.indexOf(this.state.shiftGate)
    const nextIdx = (idx + dir + SHIFT_ORDER.length) % SHIFT_ORDER.length
    const next = SHIFT_ORDER[nextIdx]
    this.setShiftGate(next)
    return next
  }

  spinCrank(deltaRad: number): void {
    if (Math.abs(deltaRad) < 0.0001) return
    this.state.crank.angle += deltaRad
    this.state.crank.velocity = clamp(deltaRad * 10, -18, 18)
    const gain = Math.abs(deltaRad) * CRANK_CHARGE_PER_RAD
    this.state.crank.charge = clamp(this.state.crank.charge + gain, 0, 100)
    this.crankTickAccum += Math.abs(deltaRad)
    if (this.crankTickAccum >= 0.48) {
      this.crankTickAccum = 0
      this.emit({ type: 'CRANK_TICK', charge: this.state.crank.charge })
    }
    this.recomputeStatus()
  }

  rotateDial(deltaRad: number): void {
    this.state.dial.angle += deltaRad
    this.setDialFreq(wrap01(this.state.dial.freq + deltaRad / (Math.PI * 2)))
  }

  setDialFreq(freq: number): void {
    const f = clamp(freq, 0, 1)
    this.state.dial.freq = f
    this.state.dial.angle = f * Math.PI * 2
    const wasLocked = this.state.dial.locked
    const nowLocked = Math.abs(f - this.state.dial.targetFreq) <= DIAL_LOCK_TOLERANCE
    this.state.dial.locked = nowLocked
    if (wasLocked !== nowLocked) {
      this.emit({ type: 'DIAL_LOCK', locked: nowLocked })
    }
    this.recomputeStatus()
  }

  setPressure(value: number): void {
    const v = clamp(value, 0, 1)
    this.state.pressure.value = v
    this.state.pressure.inZone = v >= this.state.pressure.targetMin && v <= this.state.pressure.targetMax
    this.recomputeStatus()
  }

  hitGlass(): void {
    const sg = this.state.smashGlass
    if (sg.shattered) {
      this.pressOverride()
      return
    }
    sg.cracks = Math.min(sg.maxCracks, sg.cracks + 1)
    if (sg.cracks >= sg.maxCracks) {
      sg.shattered = true
      this.emit({ type: 'GLASS_SHATTER' })
    } else {
      this.emit({ type: 'GLASS_CRACK', cracks: sg.cracks })
    }
    this.recomputeStatus()
  }

  pressOverride(): boolean {
    const sg = this.state.smashGlass
    if (!sg.shattered) {
      this.hitGlass()
      return false
    }
    sg.buttonPressed = true
    this.buttonPressTimer = 0.28

    if (this.state.maintenance.fuseBlown || !this.state.maintenance.cableConnected) {
      this.state.warningCode = this.state.maintenance.fuseBlown ? 'FUSE-BLOWN' : 'NO-CABLE'
      this.emit({ type: 'IGNITION_DENIED', reason: this.state.warningCode })
      this.recomputeStatus()
      return false
    }

    if (!this.state.toggles[0]) {
      this.state.warningCode = 'NO-BATT'
      this.emit({ type: 'IGNITION_DENIED', reason: 'NO-BATT' })
      this.recomputeStatus()
      return false
    }

    if (!this.state.coreSlot.insertedCoreId) {
      this.state.warningCode = 'NO-CORE'
      this.emit({ type: 'IGNITION_DENIED', reason: 'NO-CORE' })
      this.recomputeStatus()
      return false
    }

    // Emergency jumpstart engages full locks and triggers OVERDRIVE!
    if (!this.state.coreSlot.locked) {
      this.state.coreSlot.locked = true
      this.emit({ type: 'CORE_LOCK', locked: true, coreId: this.state.coreSlot.insertedCoreId })
    }
    this.state.safetyCoverOpen = true
    this.state.ignitionToggle = true
    sg.overdriveTimer = OVERDRIVE_DURATION
    this.state.shiftGate = 'OVR'
    this.emit({ type: 'OVERDRIVE', active: true })
    this.recomputeStatus()
    return true
  }

  repairGlass(): void {
    const sg = this.state.smashGlass
    if (!sg.shattered && sg.cracks === 0) return
    sg.cracks = 0
    sg.shattered = false
    sg.buttonPressed = false
    this.emit({ type: 'GLASS_REPAIR' })
    this.recomputeStatus()
  }

  setVisorDeployed(deployed: boolean): void {
    if (this.state.visor.targetDeployed === deployed) return
    this.state.visor.targetDeployed = deployed
    if (!deployed) {
      this.state.visor.targetLocked = false
      this.state.visor.lockProgress = 0
    }
    this.emit({ type: 'VISOR_MOVE', deployed })
    this.recomputeStatus()
  }

  toggleVisor(): boolean {
    const next = !this.state.visor.targetDeployed
    this.setVisorDeployed(next)
    return next
  }

  setVisorZoom(zoom: number): void {
    this.state.visor.zoom = clamp(zoom, 1, 4)
  }

  pullVent(): void {
    this.state.vent.pull = 1
    this.state.vent.venting = true
    this.state.vent.steamBurst = 1
    this.ventTimer = VENT_DURATION
    this.state.heat = Math.max(0, this.state.heat - 24)
    this.emit({ type: 'VENT_PURGE' })
    this.recomputeStatus()
  }

  setVentPull(pull: number): void {
    const p = clamp(pull, 0, 1)
    this.state.vent.pull = p
    if (p > 0.72 && !this.state.vent.venting) {
      this.pullVent()
    }
  }

  toggleCable(): boolean {
    const next = !this.state.maintenance.cableConnected
    this.state.maintenance.cableConnected = next
    if (!next) {
      this.state.ignitionToggle = false
      this.state.smashGlass.overdriveTimer = 0
    }
    this.emit({ type: 'CABLE_TOGGLE', connected: next })
    this.recomputeStatus()
    return next
  }

  triggerFault(): void {
    if (this.state.maintenance.fuseBlown) return
    this.state.maintenance.fuseBlown = true
    this.state.maintenance.fusePulled = false
    this.state.ignitionToggle = false
    this.state.smashGlass.overdriveTimer = 0
    this.emit({ type: 'FUSE_BLOW' })
    this.recomputeStatus()
  }

  interactFuse(): 'blow' | 'pull' | 'replace' {
    const m = this.state.maintenance
    if (!m.fuseBlown && !m.fusePulled) {
      // Allow pilot to pull intact fuse for inspection / manual maintenance
      m.fusePulled = true
      this.state.ignitionToggle = false
      this.state.smashGlass.overdriveTimer = 0
      this.emit({ type: 'FUSE_PULL' })
      this.recomputeStatus()
      return 'pull'
    }
    if (m.fuseBlown && !m.fusePulled) {
      m.fusePulled = true
      this.emit({ type: 'FUSE_PULL' })
      this.recomputeStatus()
      return 'pull'
    }
    m.fuseBlown = false
    m.fusePulled = false
    this.state.heat = Math.min(this.state.heat, 52)
    this.state.warningCode = null
    this.emit({ type: 'FUSE_REPLACE' })
    this.recomputeStatus()
    return 'replace'
  }

  pullFuse(): void {
    const m = this.state.maintenance
    if (!m.fusePulled) {
      m.fusePulled = true
      this.state.ignitionToggle = false
      this.state.smashGlass.overdriveTimer = 0
      this.emit({ type: 'FUSE_PULL' })
      this.recomputeStatus()
    }
  }

  replaceFuse(): void {
    const m = this.state.maintenance
    m.fuseBlown = false
    m.fusePulled = false
    this.state.heat = Math.min(this.state.heat, 45)
    this.state.warningCode = null
    this.emit({ type: 'FUSE_REPLACE' })
    this.recomputeStatus()
  }

  shutdown(repairGlass = false): void {
    this.state.toggles = [false, false, false, false]
    this.state.safetyCoverOpen = false
    this.state.ignitionToggle = false
    this.state.coreSlot.locked = false
    this.state.throttleL = 0
    this.state.throttleR = 0
    this.state.shiftGate = 'N'
    this.state.smashGlass.overdriveTimer = 0
    this.state.smashGlass.buttonPressed = false
    if (repairGlass) {
      this.state.smashGlass.cracks = 0
      this.state.smashGlass.shattered = false
    }
    this.state.visor.targetDeployed = false
    this.state.visor.targetLocked = false
    this.state.visor.lockProgress = 0
    this.state.heat = Math.max(0, this.state.heat - 35)
    this.state.warningCode = null
    this.emit({ type: 'SHUTDOWN' })
    this.recomputeStatus()
  }

  coldStartSequence(coreId: CoreId = 'aether'): void {
    this.state.maintenance.cableConnected = true
    this.state.maintenance.fuseBlown = false
    this.state.maintenance.fusePulled = false
    this.state.heat = 12
    for (let i = 0; i < 4; i++) this.setToggle(i, true)
    this.insertCore(coreId)
    this.setCoreLocked(true)
    this.setDialFreq(CORES[coreId].targetFreq)
    this.setPressure(0.65)
    this.state.crank.charge = Math.max(this.state.crank.charge, 78)
    this.setSafetyCover(true)
    this.setIgnition(true)
    this.setShiftGate('DRV')
    this.setThrottle(0.58, 0.58)
  }

  update(rawDt: number): void {
    const dt = clamp(rawDt, 0, 0.1)
    const s = this.state

    // Core lock lever smooth animation
    const lockTarget = s.coreSlot.locked ? 1 : 0
    s.coreSlot.lockProgress += clamp(lockTarget - s.coreSlot.lockProgress, -LOCK_LEVER_SPEED * dt, LOCK_LEVER_SPEED * dt)

    // Crank inertia
    if (Math.abs(s.crank.velocity) > 0.01) {
      s.crank.angle += s.crank.velocity * dt
      s.crank.velocity *= Math.exp(-CRANK_FRICTION * dt)
    } else {
      s.crank.velocity = 0
    }

    // Vent purge animation
    if (this.ventTimer > 0) {
      this.ventTimer -= dt
      s.heat = Math.max(0, s.heat - VENT_COOL_RATE * dt)
      s.vent.steamBurst = Math.max(0, this.ventTimer / VENT_DURATION)
      s.vent.pull = Math.max(0, Math.min(1, this.ventTimer / 0.6))
      if (this.ventTimer <= 0) {
        s.vent.venting = false
        s.vent.pull = 0
        s.vent.steamBurst = 0
      }
    }

    // Override dome spring return
    if (this.buttonPressTimer > 0) {
      this.buttonPressTimer -= dt
      if (this.buttonPressTimer <= 0) {
        s.smashGlass.buttonPressed = false
      }
    }

    // Standby rhythm beat clock
    const activeCore = s.coreSlot.insertedCoreId ? CORES[s.coreSlot.insertedCoreId] : null
    if (activeCore && s.coreSlot.locked && (s.powerState === 'STANDBY' || s.powerState === 'READY')) {
      s.coreSlot.standbyBeat += dt * (activeCore.bpm / 60)
    } else {
      s.coreSlot.standbyBeat = 0
    }

    // Visor deployment & optical lock-on
    const visorTarget = s.visor.targetDeployed ? 1 : 0
    s.visor.deployed += clamp(visorTarget - s.visor.deployed, -VISOR_SPEED * dt, VISOR_SPEED * dt)
    const distFromTarget = Math.abs(s.dial.freq - s.dial.targetFreq)
    s.visor.focus = clamp(1 - distFromTarget * 3.0, 0.15, 1)
    if (s.visor.deployed > 0.85 && s.powerState !== 'DARK' && s.powerState !== 'FAULT') {
      const rate = VISOR_LOCK_RATE * (0.45 + s.visor.focus * 1.1)
      const wasLocked = s.visor.targetLocked
      s.visor.lockProgress = clamp(s.visor.lockProgress + rate * dt, 0, 1)
      s.visor.targetLocked = s.visor.lockProgress >= 0.999
      if (!wasLocked && s.visor.targetLocked) {
        this.emit({ type: 'VISOR_LOCK', locked: true })
      }
    } else if (s.visor.deployed < 0.7) {
      s.visor.lockProgress = Math.max(0, s.visor.lockProgress - dt * 2.5)
      s.visor.targetLocked = false
    }

    // Overdrive timer
    if (s.smashGlass.overdriveTimer > 0) {
      s.smashGlass.overdriveTimer -= dt
      if (s.smashGlass.overdriveTimer <= 0) {
        s.smashGlass.overdriveTimer = 0
        this.emit({ type: 'OVERDRIVE', active: false })
      }
    }

    // Thermal & RPM simulation
    const avgThrottle = (s.throttleL + s.throttleR) * 0.5
    const coreHeatMod = activeCore ? activeCore.heatMod : 1.0
    const coreOutMod = activeCore ? activeCore.outputMod : 1.0
    const shiftMult =
      s.shiftGate === 'OVR' ? 1.38 : s.shiftGate === 'DRV' ? 1.0 : s.shiftGate === 'REV' ? 0.72 : 0.25

    if (s.powerState === 'ACTIVE' || s.powerState === 'OVERDRIVE') {
      s.uptime += dt
      const isOvr = s.powerState === 'OVERDRIVE'
      const targetRpm = clamp(
        (isOvr ? 96 : 22) + avgThrottle * (isOvr ? 4 : 74) * shiftMult,
        0,
        100,
      )
      s.rpm += (targetRpm - s.rpm) * Math.min(1, dt * 4.5)

      const heatGain = isOvr
        ? OVERDRIVE_HEAT_RATE * coreHeatMod
        : avgThrottle * (s.shiftGate === 'OVR' ? 5.6 : 2.1) * coreHeatMod +
          (s.pressure.value > 0.86 ? 4.5 : 0)
      const cooling = isOvr ? OVERLOAD_COOL_RATE : s.pressure.inZone ? 3.8 : 2.2
      s.heat = clamp(s.heat + (heatGain - cooling) * dt, 0, OVERHEAT_THRESHOLD)

      if (s.crank.charge > 15 && !isOvr) {
        s.crank.charge = Math.max(15, s.crank.charge - CRANK_DECAY_ACTIVE * dt)
      }

      if (s.heat >= OVERHEAT_THRESHOLD) {
        this.triggerFault()
      }

      const targetOutput = isOvr
        ? 150
        : clamp((52 + avgThrottle * 58 * shiftMult) * coreOutMod, 0, 130)
      s.powerOutput += (targetOutput - s.powerOutput) * Math.min(1, dt * 5)
    } else if (s.powerState === 'READY' || s.powerState === 'STANDBY') {
      const targetRpm = s.powerState === 'READY' ? 18 : 8
      s.rpm += (targetRpm - s.rpm) * Math.min(1, dt * 3)
      const targetOutput = s.powerState === 'READY' ? 28 : 12
      s.powerOutput += (targetOutput - s.powerOutput) * Math.min(1, dt * 4)
      s.heat = clamp(s.heat - PASSIVE_COOL_RATE * 0.55 * dt, 0, OVERHEAT_THRESHOLD)
    } else {
      s.rpm += (0 - s.rpm) * Math.min(1, dt * 4)
      s.powerOutput += (0 - s.powerOutput) * Math.min(1, dt * 6)
      s.heat = clamp(s.heat - PASSIVE_COOL_RATE * dt, 0, OVERHEAT_THRESHOLD)
    }

    this.recomputeStatus()
  }

  private isAllTogglesOn(): boolean {
    return this.state.toggles[0] && this.state.toggles[1] && this.state.toggles[2] && this.state.toggles[3]
  }

  private isTuningReady(): boolean {
    return (
      this.state.dial.locked ||
      this.state.crank.charge >= CRANK_READY_THRESHOLD ||
      this.state.pressure.inZone
    )
  }

  private recomputeStatus(): void {
    const s = this.state

    // Sync rate calculation (0..100%)
    let sync = 0
    if (s.coreSlot.insertedCoreId) sync += 18
    if (s.coreSlot.locked) sync += 18
    if (s.dial.locked) sync += 28
    else sync += Math.round(Math.max(0, 1 - Math.abs(s.dial.freq - s.dial.targetFreq) * 2.5) * 18)
    if (s.pressure.inZone) sync += 18
    sync += Math.round((s.crank.charge / 100) * 18)
    s.syncRate = clamp(sync, 0, 100)

    // Power state transitions
    if (s.maintenance.fuseBlown || s.maintenance.fusePulled) {
      s.powerState = 'FAULT'
      s.warningCode = s.maintenance.fusePulled ? 'FUSE-OUT' : 'FUSE-BLOWN'
    } else if (!s.maintenance.cableConnected && s.toggles[0]) {
      s.powerState = 'FAULT'
      s.warningCode = 'NO-CABLE'
    } else if (!s.toggles[0]) {
      s.powerState = 'DARK'
      if (s.warningCode === 'NO-CABLE' || s.warningCode === 'FUSE-BLOWN') {
        s.warningCode = null
      }
    } else if (s.smashGlass.overdriveTimer > 0 && s.coreSlot.insertedCoreId && s.coreSlot.locked) {
      s.powerState = 'OVERDRIVE'
      s.warningCode = 'LIMIT-OFF'
    } else if (
      s.ignitionToggle &&
      s.safetyCoverOpen &&
      s.coreSlot.insertedCoreId &&
      s.coreSlot.locked &&
      this.isAllTogglesOn()
    ) {
      s.powerState = 'ACTIVE'
      if (s.heat > 78) s.warningCode = 'TEMP-HIGH'
      else if (s.pressure.value > 0.86) s.warningCode = 'OVER-PSI'
      else s.warningCode = null
    } else if (s.coreSlot.insertedCoreId && s.coreSlot.locked) {
      if (this.isAllTogglesOn() && this.isTuningReady()) {
        s.powerState = 'READY'
      } else {
        s.powerState = 'STANDBY'
      }
      if (s.warningCode === 'TEMP-HIGH' || s.warningCode === 'LIMIT-OFF') {
        s.warningCode = null
      }
    } else {
      s.powerState = 'AUX'
    }

    // Concise Japanese guide hint for current step
    if (s.powerState === 'FAULT') {
      if (s.maintenance.fusePulled) {
        s.guideHint = '復旧: ヒューズ端子をタップして予備ヒューズを装填'
      } else if (s.maintenance.fuseBlown) {
        s.guideHint = '過負荷溶断！右のヒューズを引抜→交換＋排熱バーを引く'
      } else {
        s.guideHint = '主電源ケーブル抜去！右下の赤いプラグをタップして再接続'
      }
    } else if (s.powerState === 'DARK') {
      s.guideHint = '① 左の「BATT」トグルを上げて主電源を投入'
    } else if (s.powerState === 'AUX') {
      if (!this.isAllTogglesOn()) {
        s.guideHint = '② 4連トグルを横になぞって全投入しよう'
      } else if (!s.coreSlot.insertedCoreId) {
        s.guideHint = '③ 下トレイのコアを選んで中央スロットへ装填'
      } else {
        s.guideHint = '③ コアスロット横のロックレバーを倒して固定！'
      }
    } else if (s.powerState === 'STANDBY') {
      if (!this.isAllTogglesOn()) {
        s.guideHint = '④ 残りのブレーカートグルを全投入しよう'
      } else {
        s.guideHint = '④ ダイヤル波形同期 / 油圧緑ゾーン / クランク充電のどれか完了'
      }
    } else if (s.powerState === 'READY') {
      if (!s.safetyCoverOpen) {
        s.guideHint = '⑤ 赤い安全カバーを開けて IGNITION を投入！'
      } else {
        s.guideHint = '⑤ 露出した IGNITION トグルを上げて機体起動！'
      }
    } else if (s.powerState === 'OVERDRIVE') {
      s.guideHint = '限界突破稼働中！排熱バーで冷却しないとヒューズが飛ぶぞ！'
    } else {
      if (!s.visor.targetDeployed) {
        s.guideHint = '稼働中！スロットル・上部の降下バイザー・ガラス破壊ボタンを操作'
      } else if (!s.smashGlass.shattered) {
        s.guideHint = 'バイザー降下中！右上のガラスケースを3連打で殴り破ろう'
      } else {
        s.guideHint = '稼働中！露出した赤ボタンで限界突破 / 右の排熱バーで冷却'
      }
    }
  }
}
