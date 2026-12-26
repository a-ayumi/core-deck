import {
  AUTH_PASSCODE,
  CORES,
  CRANK_CHARGE_PER_RAD,
  CRANK_DECAY_ACTIVE,
  CRANK_FRICTION,
  CRANK_READY_THRESHOLD,
  DEFAULT_TARGET_FREQ,
  DIAL_LOCK_TOLERANCE,
  GEAR_POSITIONS,
  HATCH_SPEED,
  LOCK_LEVER_SPEED,
  MAX_GLASS_CRACKS,
  OVERDRIVE_DURATION,
  OVERDRIVE_HEAT_RATE,
  OVERHEAT_THRESHOLD,
  OVERLOAD_COOL_RATE,
  PASSIVE_COOL_RATE,
  PRESSURE_TARGET_MAX,
  PRESSURE_TARGET_MIN,
  RETINA_SCAN_SPEED,
  REVOLVER_CHAMBERS,
  REVOLVER_FRICTION_CLOSED,
  REVOLVER_FRICTION_OPEN,
  REVOLVER_MAX_SPIN,
  REVOLVER_TAP_IMPULSE,
  SHIFT_ORDER,
  SWORD_CLAMP_SPEED,
  SWORD_SURGE_DURATION,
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
  GearPosition,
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

const CHAMBER_STEP = (Math.PI * 2) / REVOLVER_CHAMBERS

export class CockpitEngine {
  private state: CockpitState
  private listeners = new Set<CockpitEventListener>()
  private crankTickAccum = 0
  private lastDetentL = 0
  private lastDetentR = 0
  private ventTimer = 0
  private buttonPressTimer = 0
  private gearDragging = false
  private swordDragging = false
  private lastCylinderTickStep = 0
  private lastDialTickStep = 0
  private lastPressureTickStep = 0
  private lastPowerDistStep: [number, number, number] = [7, 6, 5]
  private lastSwordSlideStep = 0
  private yokeDragging = false
  private lastYokeStep = 0

  constructor() {
    this.state = {
      powerState: 'DARK',
      hatch: {
        open: false,
        progress: 0,
        wheelAngle: 0,
        gearAngle: 0,
      },
      auth: {
        passcodeInput: '',
        passcodeOk: false,
        passcodeErrorTimer: 0,
        retinaScanning: false,
        retinaProgress: 0,
        retinaOk: false,
        sigilInserted: false,
        sigilProgress: 0,
        sigilAngle: 0.65,
        allUnlocked: false,
      },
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
      gearbox: {
        gear: 'N',
        stickX: 0,
        stickY: 0,
        clutchPulse: 0,
        engineRpm: 0,
      },
      sword: {
        depth: 0,
        targetDepth: 0,
        locked: false,
        clampProgress: 0,
        surgeTimer: 0,
      },
      revolver: {
        chambers: ['loaded', 'loaded', 'empty', 'empty', 'empty', 'empty'],
        activeIndex: 0,
        cylinderAngle: 0,
        spinVelocity: 0,
        open: false,
        openProgress: 0,
        hammerCock: 0,
        muzzleFlash: 0,
        shotsFired: 0,
      },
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
      limiter: {
        twist: 0,
        unlocked: false,
        pull: 0,
        extracted: false,
      },
      overheadToggles: [true, true, false, false],
      pedals: {
        left: 0,
        right: 0,
      },
      hyperdrive: {
        lever: 0,
        engaged: false,
        warpStretch: 0,
      },
      overheadKnobs: [0.65, 0.35, 0.5],
      overheadPlugs: [true, true, true],
      patchBay: {
        cables: [
          { id: 0, color: 0xe63946, from: 0, to: 3 },
          { id: 1, color: 0xffcf5c, from: 1, to: 4 },
          { id: 2, color: 0x22e5ff, from: 2, to: 5 },
        ],
        holding: null,
      },
      yoke: {
        pitch: 0,
        roll: 0,
        firePulseL: 0,
        firePulseR: 0,
        shotsFired: 0,
      },
      rear: {
        shieldBreaker: false,
        valveAngle: 0,
        valvePulse: 0,
      },
      powerDist: [0.7, 0.6, 0.5],
      weaponToggles: [true, false, false],
      cannonPulse: 0,
      heat: 0,
      powerOutput: 0,
      syncRate: 0,
      rpm: 0,
      warningCode: null,
      guideHint: '',
      uptime: 0,
      quality: 'high',
      muted: false,
      hapticsEnabled: true,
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

  setHapticsEnabled(enabled: boolean): void {
    this.state.hapticsEnabled = enabled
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
    const targetGear: GearPosition =
      gate === 'REV' ? 'R' : gate === 'N' ? 'N' : gate === 'OVR' ? '5' : '3'
    if (this.state.gearbox.gear !== targetGear) {
      const prev = this.state.gearbox.gear
      this.state.gearbox.gear = targetGear
      this.state.gearbox.clutchPulse = 1
      this.emit({ type: 'GEAR_SHIFT', gear: targetGear, prev })
    }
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

  setGear(gear: GearPosition): void {
    this.gearDragging = false
    const prev = this.state.gearbox.gear
    if (prev !== gear) {
      this.state.gearbox.gear = gear
      this.state.gearbox.clutchPulse = 1
      this.emit({ type: 'GEAR_SHIFT', gear, prev })
    }
    const syncedGate: ShiftGate =
      gear === 'R' ? 'REV' : gear === 'N' ? 'N' : gear === '5' ? 'OVR' : 'DRV'
    if (this.state.shiftGate !== syncedGate) {
      this.state.shiftGate = syncedGate
      this.emit({ type: 'SHIFT', gate: syncedGate })
    }
    this.recomputeStatus()
  }

  dragGearStick(normX: number, normY: number): void {
    this.gearDragging = true
    const nx = clamp(normX, -1, 1)
    const ny = clamp(normY, -1, 1)
    const gb = this.state.gearbox
    // Constrain to real H-gate channels: horizontal crossover near Y=0, vertical lanes at X=-1/0/1
    if (Math.abs(ny) < 0.28) {
      gb.stickX = nx
      gb.stickY = clamp(ny, -0.22, 0.22)
    } else {
      const col = nx < -0.36 ? -1 : nx > 0.36 ? 1 : 0
      gb.stickX = col
      gb.stickY = ny
      if (Math.abs(ny) > 0.62) {
        let g: GearPosition = 'N'
        if (col === -1) g = ny > 0 ? '1' : '2'
        else if (col === 0) g = ny > 0 ? '3' : '4'
        else g = ny > 0 ? '5' : 'R'
        if (gb.gear !== g) {
          const prev = gb.gear
          gb.gear = g
          gb.clutchPulse = 1
          this.emit({ type: 'GEAR_SHIFT', gear: g, prev })
          const syncedGate: ShiftGate =
            g === 'R' ? 'REV' : g === '5' ? 'OVR' : 'DRV'
          if (this.state.shiftGate !== syncedGate) {
            this.state.shiftGate = syncedGate
            this.emit({ type: 'SHIFT', gate: syncedGate })
          }
          this.recomputeStatus()
        }
      }
    }
  }

  releaseGearStick(): void {
    this.gearDragging = false
    const gb = this.state.gearbox
    if (Math.abs(gb.stickY) < 0.45 && gb.gear !== 'N') {
      this.setGear('N')
    }
  }

  setSwordDrag(depth01: number): void {
    this.swordDragging = true
    const d = clamp(depth01, 0, 1)
    this.state.sword.depth = d
    this.state.sword.targetDepth = d
    const step = Math.floor(d / 0.14)
    if (step !== this.lastSwordSlideStep) {
      this.lastSwordSlideStep = step
      this.emit({ type: 'SWORD_SLIDE_TICK', depth: d })
    }
  }

  releaseSwordDrag(): void {
    this.swordDragging = false
    if (this.state.sword.depth >= 0.62) {
      this.insertSword()
    } else {
      this.drawSword()
    }
  }

  insertSword(): void {
    this.swordDragging = false
    const sw = this.state.sword
    sw.targetDepth = 1
    if (!sw.locked) {
      sw.locked = true
      sw.surgeTimer = SWORD_SURGE_DURATION
      this.state.heat = clamp(this.state.heat + 6, 0, OVERHEAT_THRESHOLD)
      this.emit({ type: 'SWORD_LOCK' })
      this.emit({ type: 'SWORD_SURGE' })
      this.recomputeStatus()
    } else {
      this.triggerSwordSurge()
    }
  }

  drawSword(): void {
    this.swordDragging = false
    const sw = this.state.sword
    sw.targetDepth = 0
    if (sw.locked) {
      sw.locked = false
      sw.surgeTimer = 0
      this.emit({ type: 'SWORD_DRAW' })
      this.recomputeStatus()
    }
  }

  triggerSwordSurge(): void {
    const sw = this.state.sword
    if (!sw.locked) return
    sw.surgeTimer = SWORD_SURGE_DURATION
    this.state.heat = clamp(this.state.heat + 5, 0, OVERHEAT_THRESHOLD)
    this.emit({ type: 'SWORD_SURGE' })
    this.recomputeStatus()
  }

  setRevolverOpen(open: boolean): void {
    const rev = this.state.revolver
    if (rev.open === open) return
    rev.open = open
    if (!open) {
      // Snap cylinder to nearest chamber on closing
      const snapped =
        ((-Math.round(rev.cylinderAngle / CHAMBER_STEP) % REVOLVER_CHAMBERS) + REVOLVER_CHAMBERS) %
        REVOLVER_CHAMBERS
      rev.activeIndex = snapped
      rev.spinVelocity = 0
      this.emit({ type: 'REVOLVER_CLOSE' })
    } else {
      this.emit({ type: 'REVOLVER_OPEN', spentEjected: 0 })
    }
    this.recomputeStatus()
  }

  toggleRevolverOpen(): boolean {
    const next = !this.state.revolver.open
    this.setRevolverOpen(next)
    return next
  }

  loadRevolverRound(): boolean {
    const rev = this.state.revolver
    if (!rev.open) {
      this.setRevolverOpen(true)
    }
    // Look for first empty chamber starting from activeIndex
    let target = -1
    for (let i = 0; i < REVOLVER_CHAMBERS; i++) {
      const idx = (rev.activeIndex + i) % REVOLVER_CHAMBERS
      if (rev.chambers[idx] === 'empty') {
        target = idx
        break
      }
    }
    if (target === -1) {
      // If any spent shells exist, eject them first for smooth 1-tap reload feel
      const spentCount = rev.chambers.filter((c) => c === 'spent').length
      if (spentCount > 0) {
        this.ejectRevolverShells()
        return false
      }
      return false
    }
    rev.chambers[target] = 'loaded'
    rev.activeIndex = (target + 1) % REVOLVER_CHAMBERS
    const loadedCount = rev.chambers.filter((c) => c === 'loaded').length
    this.emit({ type: 'REVOLVER_LOAD', chamber: target, loadedCount })
    this.recomputeStatus()
    return true
  }

  ejectRevolverShells(): number {
    const rev = this.state.revolver
    if (!rev.open) {
      this.setRevolverOpen(true)
    }
    let count = 0
    for (let i = 0; i < REVOLVER_CHAMBERS; i++) {
      if (rev.chambers[i] === 'spent') {
        rev.chambers[i] = 'empty'
        count++
      }
    }
    if (count > 0) {
      this.emit({ type: 'REVOLVER_EJECT', count })
    }
    this.recomputeStatus()
    return count
  }

  spinRevolver(deltaRad: number, impulseVel?: number): void {
    const rev = this.state.revolver
    rev.cylinderAngle += deltaRad
    const addedVel = impulseVel !== undefined ? impulseVel : deltaRad * 26
    if (Math.abs(addedVel) > 0.01) {
      if (Math.sign(addedVel) === Math.sign(rev.spinVelocity) && Math.abs(rev.spinVelocity) > 2) {
        rev.spinVelocity = clamp(rev.spinVelocity + addedVel * 0.65, -REVOLVER_MAX_SPIN, REVOLVER_MAX_SPIN)
      } else {
        let target = clamp(addedVel, -REVOLVER_MAX_SPIN, REVOLVER_MAX_SPIN)
        if (Math.abs(addedVel) > 8 && Math.abs(target) < 18) {
          target = Math.sign(target) * Math.max(18, REVOLVER_TAP_IMPULSE * 0.7)
        }
        rev.spinVelocity = target
      }
    }
    const step = Math.floor(rev.cylinderAngle / CHAMBER_STEP)
    if (step !== this.lastCylinderTickStep) {
      this.lastCylinderTickStep = step
      rev.activeIndex = ((-step % REVOLVER_CHAMBERS) + REVOLVER_CHAMBERS) % REVOLVER_CHAMBERS
      this.emit({ type: 'REVOLVER_SPIN_TICK', speed: Math.abs(rev.spinVelocity) })
    }
  }

  brakeRevolver(): void {
    const rev = this.state.revolver
    rev.spinVelocity = 0
    const snapped =
      ((-Math.round(rev.cylinderAngle / CHAMBER_STEP) % REVOLVER_CHAMBERS) + REVOLVER_CHAMBERS) %
      REVOLVER_CHAMBERS
    rev.activeIndex = snapped
    this.emit({ type: 'REVOLVER_BRAKE' })
    this.recomputeStatus()
  }

  fireRevolver(): boolean {
    const rev = this.state.revolver
    if (rev.open) {
      this.state.warningCode = 'CYL-OPEN'
      this.emit({ type: 'IGNITION_DENIED', reason: 'CYL-OPEN' })
      this.recomputeStatus()
      return false
    }
    rev.hammerCock = 1.0
    const chamberIdx = rev.activeIndex
    const current = rev.chambers[chamberIdx]
    rev.activeIndex = (rev.activeIndex + 1) % REVOLVER_CHAMBERS

    if (current === 'loaded') {
      rev.chambers[chamberIdx] = 'spent'
      rev.muzzleFlash = 1.0
      rev.shotsFired += 1
      this.state.heat = clamp(this.state.heat + 7, 0, OVERHEAT_THRESHOLD)
      const remaining = rev.chambers.filter((c) => c === 'loaded').length
      this.emit({ type: 'REVOLVER_FIRE', chamber: chamberIdx, remaining })
      this.recomputeStatus()
      return true
    }

    this.emit({ type: 'REVOLVER_DRY_FIRE', chamber: chamberIdx })
    this.recomputeStatus()
    return false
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
    const step = Math.floor(f * 24)
    if (step !== this.lastDialTickStep) {
      this.lastDialTickStep = step
      this.emit({ type: 'DIAL_TICK', value: f })
    }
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
    const step = Math.floor(v * 12)
    if (step !== this.lastPressureTickStep) {
      this.lastPressureTickStep = step
      this.emit({ type: 'PRESSURE_TICK', value: v })
    }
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
    this.state.gearbox.gear = 'N'
    this.state.gearbox.clutchPulse = 0
    this.state.gearbox.engineRpm = 0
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

  private checkAllUnlocked(): void {
    const a = this.state.auth
    const done = a.passcodeOk && a.retinaOk && a.sigilInserted
    a.allUnlocked = done
    if (done && !this.state.hatch.open) {
      this.setHatchOpen(true)
    }
  }

  pressAuthKey(digit: string): void {
    const a = this.state.auth
    if (a.passcodeOk) return
    if (digit === 'C') {
      a.passcodeInput = ''
      a.passcodeErrorTimer = 0
      this.emit({ type: 'AUTH_KEY', digit, input: '' })
      this.recomputeStatus()
      return
    }
    if (digit === 'OK') {
      // Quick-fill next expected digit if user taps OK/AUTO
      const nextIdx = a.passcodeInput.length
      if (nextIdx < AUTH_PASSCODE.length) {
        this.pressAuthKey(AUTH_PASSCODE[nextIdx])
      }
      return
    }
    if (a.passcodeInput.length >= AUTH_PASSCODE.length) {
      a.passcodeInput = ''
    }
    a.passcodeInput += digit
    this.emit({ type: 'AUTH_KEY', digit, input: a.passcodeInput })
    if (a.passcodeInput.length === AUTH_PASSCODE.length) {
      if (a.passcodeInput === AUTH_PASSCODE) {
        a.passcodeOk = true
        a.passcodeErrorTimer = 0
        this.emit({ type: 'AUTH_PASS_OK' })
        this.checkAllUnlocked()
      } else {
        a.passcodeErrorTimer = 0.75
        a.passcodeInput = ''
        this.emit({ type: 'AUTH_PASS_ERR' })
      }
    }
    this.recomputeStatus()
  }

  startRetinaScan(): void {
    const a = this.state.auth
    if (a.retinaOk || a.retinaScanning) return
    a.retinaScanning = true
    a.retinaProgress = Math.max(a.retinaProgress, 0.05)
    this.emit({ type: 'AUTH_RETINA_START' })
    this.recomputeStatus()
  }

  insertSigil(): void {
    const a = this.state.auth
    if (a.sigilInserted) return
    a.sigilInserted = true
    this.emit({ type: 'AUTH_SIGIL_LOCK' })
    this.checkAllUnlocked()
    this.recomputeStatus()
  }

  unlockAllAuth(instant = false): void {
    const a = this.state.auth
    a.passcodeInput = AUTH_PASSCODE
    a.passcodeOk = true
    a.passcodeErrorTimer = 0
    a.retinaScanning = false
    a.retinaProgress = 1
    a.retinaOk = true
    a.sigilInserted = true
    a.sigilProgress = 1
    a.sigilAngle = 0
    a.allUnlocked = true
    this.setHatchOpen(true, instant)
  }

  resetAuth(): void {
    const a = this.state.auth
    a.passcodeInput = ''
    a.passcodeOk = false
    a.passcodeErrorTimer = 0
    a.retinaScanning = false
    a.retinaProgress = 0
    a.retinaOk = false
    a.sigilInserted = false
    a.sigilProgress = 0
    a.sigilAngle = 0.65
    a.allUnlocked = false
    this.setHatchOpen(false)
  }

  setHatchOpen(open: boolean, instant = false): void {
    const changed = this.state.hatch.open !== open
    if (open) {
      const a = this.state.auth
      a.passcodeInput = AUTH_PASSCODE
      a.passcodeOk = true
      a.retinaScanning = false
      a.retinaProgress = 1
      a.retinaOk = true
      a.sigilInserted = true
      a.sigilProgress = 1
      a.sigilAngle = 0
      a.allUnlocked = true
    }
    this.state.hatch.open = open
    if (instant) {
      this.state.hatch.progress = open ? 1 : 0
      this.state.hatch.wheelAngle = open ? Math.PI * 1.5 : 0
      this.state.hatch.gearAngle = open ? Math.PI * 2.5 : 0
    }
    if (changed) {
      this.emit({ type: open ? 'HATCH_OPEN' : 'HATCH_CLOSE' })
    }
    this.recomputeStatus()
  }

  toggleHatch(): boolean {
    const next = !this.state.hatch.open
    if (!next) {
      this.resetAuth()
      return false
    }
    this.setHatchOpen(true)
    return true
  }

  coldStartSequence(coreId: CoreId = 'aether'): void {
    this.setHatchOpen(true, true)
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

    // 3-step auth animations (passcode error decay, retina scan sweep, geometric sigil lock)
    const a = s.auth
    if (a.passcodeErrorTimer > 0) {
      a.passcodeErrorTimer = Math.max(0, a.passcodeErrorTimer - dt)
    }
    if (a.retinaScanning && !a.retinaOk) {
      a.retinaProgress = clamp(a.retinaProgress + RETINA_SCAN_SPEED * dt, 0, 1)
      if (a.retinaProgress >= 1) {
        a.retinaScanning = false
        a.retinaOk = true
        this.emit({ type: 'AUTH_RETINA_OK' })
        this.checkAllUnlocked()
      }
    }
    const sigilTarget = a.sigilInserted ? 1 : 0
    a.sigilProgress += clamp(sigilTarget - a.sigilProgress, -4.5 * dt, 4.5 * dt)
    const sigilAngleTarget = a.sigilInserted ? 0 : 0.65
    a.sigilAngle += (sigilAngleTarget - a.sigilAngle) * Math.min(1, dt * 8)

    // Interlocking blast door smooth animation, lock wheel & meshing gears
    const hatchTarget = s.hatch.open ? 1 : 0
    const prevProg = s.hatch.progress
    s.hatch.progress += clamp(hatchTarget - s.hatch.progress, -HATCH_SPEED * dt, HATCH_SPEED * dt)
    const deltaProg = s.hatch.progress - prevProg
    if (Math.abs(deltaProg) > 0.0001) {
      s.hatch.gearAngle += deltaProg * Math.PI * 3.5
    }
    const wheelTarget = s.hatch.open ? Math.PI * 1.5 : 0
    s.hatch.wheelAngle += (wheelTarget - s.hatch.wheelAngle) * Math.min(1, dt * 6.5)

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

    // Gearbox H-gate L-path animation & engine RPM
    const gb = s.gearbox
    if (!this.gearDragging) {
      const target = GEAR_POSITIONS[gb.gear]
      const moveSpeed = 12.0 * dt
      if (Math.abs(gb.stickX - target.x) > 0.04) {
        // Pull into neutral crossbar first before sliding horizontally
        if (Math.abs(gb.stickY) > 0.06) {
          gb.stickY += clamp(-gb.stickY, -moveSpeed, moveSpeed)
        } else {
          gb.stickY = 0
          gb.stickX += clamp(target.x - gb.stickX, -moveSpeed, moveSpeed)
        }
      } else {
        gb.stickX = target.x
        gb.stickY += clamp(target.y - gb.stickY, -moveSpeed, moveSpeed)
      }
    }
    gb.clutchPulse = Math.max(0, gb.clutchPulse - dt * 2.8)
    const gearRatio = GEAR_POSITIONS[gb.gear].ratio
    const avgThrottleForRpm = (s.throttleL + s.throttleR) * 0.5
    let targetEngineRpm = 0
    if (s.powerState === 'ACTIVE' || s.powerState === 'OVERDRIVE') {
      const raw =
        s.powerState === 'OVERDRIVE'
          ? 8400 + Math.sin(this.state.uptime * 22) * 260
          : 1200 + avgThrottleForRpm * (5200 + gearRatio * 2400) + gearRatio * 900
      targetEngineRpm = clamp(raw * (1 - gb.clutchPulse * 0.28), 800, 9000)
    } else if (s.powerState === 'READY' || s.powerState === 'STANDBY') {
      targetEngineRpm = 900 + avgThrottleForRpm * 1600
    }
    gb.engineRpm += (targetEngineRpm - gb.engineRpm) * Math.min(1, dt * 6.5)

    // Ignition sword depth, locking clamps & blade surge decay
    const sw = s.sword
    if (!this.swordDragging) {
      sw.depth += clamp(sw.targetDepth - sw.depth, -7.5 * dt, 7.5 * dt)
    }
    const clampTarget = sw.locked ? 1 : 0
    sw.clampProgress += clamp(
      clampTarget - sw.clampProgress,
      -SWORD_CLAMP_SPEED * dt,
      SWORD_CLAMP_SPEED * dt,
    )
    if (sw.surgeTimer > 0) {
      sw.surgeTimer = Math.max(0, sw.surgeTimer - dt)
    }

    // Revolver swing-out, fidget-spinner cylinder inertia (open & closed!), hammer & muzzle flash decay
    const rev = s.revolver
    const openTarget = rev.open ? 1 : 0
    rev.openProgress += clamp(openTarget - rev.openProgress, -6.8 * dt, 6.8 * dt)
    if (Math.abs(rev.spinVelocity) > 0.14) {
      rev.cylinderAngle += rev.spinVelocity * dt
      const baseDrag = rev.open ? REVOLVER_FRICTION_OPEN : REVOLVER_FRICTION_CLOSED
      const drag = Math.abs(rev.spinVelocity) < 2.8 ? baseDrag + 0.85 : baseDrag
      rev.spinVelocity *= Math.exp(-drag * dt)
      const step = Math.floor(rev.cylinderAngle / CHAMBER_STEP)
      if (step !== this.lastCylinderTickStep) {
        this.lastCylinderTickStep = step
        rev.activeIndex = ((-step % REVOLVER_CHAMBERS) + REVOLVER_CHAMBERS) % REVOLVER_CHAMBERS
        this.emit({ type: 'REVOLVER_SPIN_TICK', speed: Math.abs(rev.spinVelocity) })
      }
    } else {
      rev.spinVelocity = 0
      if (!rev.open) {
        const targetAngle = -rev.activeIndex * CHAMBER_STEP
        let diff = targetAngle - rev.cylinderAngle
        while (diff > Math.PI) diff -= Math.PI * 2
        while (diff < -Math.PI) diff += Math.PI * 2
        rev.cylinderAngle += diff * Math.min(1, dt * 15)
      }
    }
    rev.hammerCock = Math.max(0, rev.hammerCock - dt * 5.2)
    rev.muzzleFlash = Math.max(0, rev.muzzleFlash - dt * 7.5)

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

      const swordBonus = sw.locked ? 22 : 0
      const limiterBonus = s.limiter.extracted ? 18 : 0
      const targetOutput = isOvr
        ? 150
        : clamp((52 + avgThrottle * 58 * shiftMult) * coreOutMod + swordBonus + limiterBonus, 0, 150)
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

    // Weighted hydraulic spring-back on footwell rudder pedals, flight yoke & hyperdrive warp stretch
    s.pedals.left = Math.max(0, s.pedals.left - dt * 1.5)
    s.pedals.right = Math.max(0, s.pedals.right - dt * 1.5)
    if (!this.yokeDragging) {
      const yDamp = Math.exp(-5.2 * dt)
      s.yoke.pitch *= yDamp
      s.yoke.roll *= yDamp
      if (Math.abs(s.yoke.pitch) < 0.004) s.yoke.pitch = 0
      if (Math.abs(s.yoke.roll) < 0.004) s.yoke.roll = 0
    }
    s.yoke.firePulseL = Math.max(0, s.yoke.firePulseL - dt * 5.8)
    s.yoke.firePulseR = Math.max(0, s.yoke.firePulseR - dt * 5.8)
    const targetWarp = s.hyperdrive.engaged ? 1 : 0
    s.hyperdrive.warpStretch += (targetWarp - s.hyperdrive.warpStretch) * Math.min(1, dt * 3.2)
    s.cannonPulse = Math.max(0, s.cannonPulse - dt * 5.2)
    s.rear.valvePulse = Math.max(0, s.rear.valvePulse - dt * 1.4)

    this.recomputeStatus()
  }

  flipOverheadToggle(index: number): void {
    if (index < 0 || index > 3) return
    this.state.overheadToggles[index] = !this.state.overheadToggles[index]
    this.emit({ type: 'OVERHEAD_TOGGLE', index, value: this.state.overheadToggles[index] })
  }

  twistLimiter(delta: number): void {
    const lim = this.state.limiter
    if (lim.pull > 0.15) return
    const prevStep = Math.floor(lim.twist * 4)
    const wasUnlocked = lim.unlocked
    lim.twist = clamp(lim.twist + delta, 0, 1)
    lim.unlocked = lim.twist >= 0.92
    const nextStep = Math.floor(lim.twist * 4)
    if (!wasUnlocked && lim.unlocked) {
      lim.twist = 1
      this.emit({ type: 'LIMITER_UNLOCK' })
    } else if (nextStep !== prevStep) {
      this.emit({ type: 'LIMITER_TWIST', twist: lim.twist })
    }
  }

  pullLimiter(value: number): void {
    const lim = this.state.limiter
    if (!lim.unlocked) return
    const wasExtracted = lim.extracted
    lim.pull = clamp(value, 0, 1)
    if (!wasExtracted && lim.pull >= 0.9) {
      lim.pull = 1
      lim.extracted = true
      this.emit({ type: 'LIMITER_EXTRACT' })
    } else if (wasExtracted && lim.pull <= 0.12) {
      lim.pull = 0
      lim.extracted = false
      lim.twist = 0
      lim.unlocked = false
      this.emit({ type: 'LIMITER_REINSERT' })
    }
  }

  interactLimiter(): void {
    const lim = this.state.limiter
    if (!lim.unlocked) {
      lim.twist = 1
      lim.unlocked = true
      this.emit({ type: 'LIMITER_UNLOCK' })
    } else if (!lim.extracted) {
      lim.pull = 1
      lim.extracted = true
      this.emit({ type: 'LIMITER_EXTRACT' })
    } else {
      lim.pull = 0
      lim.extracted = false
      lim.twist = 0
      lim.unlocked = false
      this.emit({ type: 'LIMITER_REINSERT' })
    }
  }

  pressPedal(side: 'L' | 'R'): void {
    if (side === 'L') this.state.pedals.left = 1
    else this.state.pedals.right = 1
    this.emit({ type: 'PEDAL_PRESS', side })
  }

  setHyperdriveLever(v: number): void {
    const hd = this.state.hyperdrive
    const prevEngaged = hd.engaged
    hd.lever = clamp(v, 0, 1)
    hd.engaged = hd.lever >= 0.72
    if (hd.engaged !== prevEngaged) {
      this.emit({ type: 'HYPERDRIVE', engaged: hd.engaged })
    }
  }

  toggleHyperdrive(): void {
    const next = !this.state.hyperdrive.engaged
    this.state.hyperdrive.lever = next ? 1 : 0
    this.state.hyperdrive.engaged = next
    this.emit({ type: 'HYPERDRIVE', engaged: next })
  }

  rotateOverheadKnob(index: number, delta: number): void {
    if (index < 0 || index > 2) return
    const prevStep = Math.floor(this.state.overheadKnobs[index] * 8)
    this.state.overheadKnobs[index] = wrap01(this.state.overheadKnobs[index] + delta)
    const nextStep = Math.floor(this.state.overheadKnobs[index] * 8)
    if (nextStep !== prevStep) {
      this.emit({ type: 'OVERHEAD_KNOB', index, value: this.state.overheadKnobs[index] })
    }
  }

  toggleOverheadPlug(index: number): void {
    if (index < 0 || index > 2) return
    this.state.overheadPlugs[index] = !this.state.overheadPlugs[index]
    this.emit({ type: 'OVERHEAD_PLUG', index, plugged: this.state.overheadPlugs[index] })
  }

  private findCableAtJack(jackIdx: number): { cableIdx: number; end: 'from' | 'to' } | null {
    const cables = this.state.patchBay.cables
    for (let i = 0; i < cables.length; i++) {
      if (cables[i].from === jackIdx) return { cableIdx: i, end: 'from' }
      if (cables[i].to === jackIdx) return { cableIdx: i, end: 'to' }
    }
    return null
  }

  interactPatchJack(jackIdx: number): void {
    if (jackIdx < 0 || jackIdx >= 6) return
    const pb = this.state.patchBay

    if (!pb.holding) {
      const found = this.findCableAtJack(jackIdx)
      if (!found) return
      const cable = pb.cables[found.cableIdx]
      pb.holding = { cableId: cable.id, end: found.end, originJack: jackIdx }
      this.emit({ type: 'PATCH_UNPLUG', jack: jackIdx, cableId: cable.id })
      return
    }

    const hold = pb.holding
    const heldCable = pb.cables.find((c) => c.id === hold.cableId)
    if (!heldCable) {
      pb.holding = null
      return
    }
    const otherEnd: 'from' | 'to' = hold.end === 'from' ? 'to' : 'from'
    if (jackIdx === hold.originJack || jackIdx === heldCable[otherEnd]) {
      pb.holding = null
      this.emit({ type: 'PATCH_PLUG', from: heldCable.from, to: heldCable.to, cableId: heldCable.id })
      return
    }

    const occupant = this.findCableAtJack(jackIdx)
    if (occupant) {
      const otherCable = pb.cables[occupant.cableIdx]
      otherCable[occupant.end] = hold.originJack
    }
    heldCable[hold.end] = jackIdx
    pb.holding = null
    this.emit({ type: 'PATCH_PLUG', from: heldCable.from, to: heldCable.to, cableId: heldCable.id })
  }

  connectPatchJacks(fromJack: number, toJack: number): void {
    if (fromJack < 0 || fromJack >= 6 || toJack < 0 || toJack >= 6 || fromJack === toJack) return
    this.state.patchBay.holding = null
    const found = this.findCableAtJack(fromJack)
    if (!found) return
    const heldCable = this.state.patchBay.cables[found.cableIdx]
    const otherEnd: 'from' | 'to' = found.end === 'from' ? 'to' : 'from'
    if (toJack === heldCable[otherEnd]) return

    const occupant = this.findCableAtJack(toJack)
    if (occupant) {
      const otherCable = this.state.patchBay.cables[occupant.cableIdx]
      otherCable[occupant.end] = fromJack
    }
    heldCable[found.end] = toJack
    this.emit({ type: 'PATCH_PLUG', from: heldCable.from, to: heldCable.to, cableId: heldCable.id })
  }

  setYokeDrag(pitch: number, roll: number): void {
    this.yokeDragging = true
    this.state.yoke.pitch = clamp(pitch, -1, 1)
    this.state.yoke.roll = clamp(roll, -1, 1)
    const step = Math.round(this.state.yoke.pitch * 3) * 10 + Math.round(this.state.yoke.roll * 3)
    if (step !== this.lastYokeStep) {
      this.lastYokeStep = step
      this.emit({ type: 'YOKE_MOVE', pitch: this.state.yoke.pitch, roll: this.state.yoke.roll })
    }
  }

  releaseYokeDrag(): void {
    this.yokeDragging = false
  }

  fireYoke(side: 'L' | 'R'): void {
    if (side === 'L') this.state.yoke.firePulseL = 1.0
    else this.state.yoke.firePulseR = 1.0
    this.state.yoke.shotsFired += 1
    this.state.heat = clamp(this.state.heat + 3, 0, OVERHEAT_THRESHOLD)
    this.emit({ type: 'YOKE_FIRE', side })
    this.recomputeStatus()
  }

  setPowerDist(index: number, value: number): void {
    if (index < 0 || index > 2) return
    const clamped = clamp(value, 0, 1)
    this.state.powerDist[index] = clamped
    const nextStep = Math.floor(clamped * 10)
    if (nextStep !== this.lastPowerDistStep[index]) {
      this.lastPowerDistStep[index] = nextStep
      this.emit({ type: 'POWER_DIST', index, value: clamped })
    }
  }

  flipWeaponToggle(index: number): void {
    if (index < 0 || index > 2) return
    this.state.weaponToggles[index] = !this.state.weaponToggles[index]
    this.emit({ type: 'WEAPON_TOGGLE', index, value: this.state.weaponToggles[index] })
  }

  fireCannon(): void {
    const wt = this.state.weaponToggles
    const mode: 'laser' | 'ion' | 'torp' = wt[2] ? 'torp' : wt[1] ? 'ion' : 'laser'
    this.state.cannonPulse = 1.0
    this.emit({ type: 'CANNON_FIRE', mode })
  }

  toggleRearShield(): void {
    this.state.rear.shieldBreaker = !this.state.rear.shieldBreaker
    this.emit({ type: 'REAR_SHIELD', on: this.state.rear.shieldBreaker })
    this.recomputeStatus()
  }

  turnRearValve(delta = Math.PI * 0.75): void {
    const prevStep = Math.floor(this.state.rear.valveAngle / 0.7)
    this.state.rear.valveAngle += delta
    const nextStep = Math.floor(this.state.rear.valveAngle / 0.7)
    const purged = Math.abs(delta) >= 0.45 || (nextStep !== prevStep && nextStep % 2 === 0)
    if (purged) {
      this.state.rear.valvePulse = 1.0
      this.state.heat = clamp(this.state.heat - 24, 0, OVERHEAT_THRESHOLD)
    }
    if (purged || nextStep !== prevStep) {
      this.emit({ type: 'REAR_VALVE', angle: this.state.rear.valveAngle, purged })
    }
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
    if (!s.hatch.open) {
      if (!s.auth.passcodeOk) {
        s.guideHint = `封印解除 ① パスコード「${AUTH_PASSCODE}」を入力（現在 ${s.auth.passcodeInput.padEnd(4, '_')}）`
      } else if (!s.auth.retinaOk) {
        s.guideHint = s.auth.retinaScanning
          ? '封印解除 ② 角膜スキャン中…'
          : '封印解除 ② 右上の光学レンズをタップして角膜認証！'
      } else if (!s.auth.sigilInserted) {
        s.guideHint = '封印解除 ③ 幾何学紋章をタップしてはめ込むと扉が展開！'
      } else {
        s.guideHint = '全認証クリア！歯車展開中…'
      }
    } else if (s.powerState === 'FAULT') {
      if (s.maintenance.fusePulled) {
        s.guideHint = '復旧: ヒューズ端子をタップして予備ヒューズを装填'
      } else if (s.maintenance.fuseBlown) {
        s.guideHint = '過負荷溶断！ヒューズを引抜→交換＋排熱バーを引く'
      } else {
        s.guideHint = '主電源ケーブル抜去！赤いプラグをタップして再接続'
      }
    } else if (s.powerState === 'DARK') {
      s.guideHint = '① 左ドア(L)の「BATT」トグルを上げて主電源を投入'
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
