export type PowerState =
  | 'DARK'
  | 'AUX'
  | 'STANDBY'
  | 'READY'
  | 'ACTIVE'
  | 'OVERDRIVE'
  | 'FAULT'

export type CoreId = 'ignis' | 'aether' | 'vulcan'

export type CoreTaste = 'industrial' | 'optical' | 'military'

export type ShiftGate = 'REV' | 'N' | 'DRV' | 'OVR'

export type GearPosition = 'R' | 'N' | '1' | '2' | '3' | '4' | '5'

export type ChamberState = 'empty' | 'loaded' | 'spent'

export type DeckView = 'left' | 'center' | 'right' | 'up' | 'down' | 'back'

export type QualityMode = 'high' | 'low'

export interface CoreSpec {
  id: CoreId
  code: string
  label: string
  taste: CoreTaste
  primaryColor: number
  primaryHex: string
  accentColor: number
  accentHex: string
  bpm: number
  heatMod: number
  outputMod: number
  targetFreq: number
  standbyNotes: readonly number[]
}

export interface CockpitState {
  powerState: PowerState
  hatch: {
    open: boolean
    progress: number
    wheelAngle: number
    gearAngle: number
  }
  auth: {
    passcodeInput: string
    passcodeOk: boolean
    passcodeErrorTimer: number
    retinaScanning: boolean
    retinaProgress: number
    retinaOk: boolean
    sigilInserted: boolean
    sigilProgress: number
    sigilAngle: number
    allUnlocked: boolean
  }
  toggles: [boolean, boolean, boolean, boolean]
  safetyCoverOpen: boolean
  ignitionToggle: boolean
  coreSlot: {
    insertedCoreId: CoreId | null
    locked: boolean
    lockProgress: number
    standbyBeat: number
  }
  throttleL: number
  throttleR: number
  shiftGate: ShiftGate
  gearbox: {
    gear: GearPosition
    stickX: number
    stickY: number
    clutchPulse: number
    engineRpm: number
  }
  sword: {
    depth: number
    targetDepth: number
    locked: boolean
    clampProgress: number
    surgeTimer: number
  }
  revolver: {
    chambers: [
      ChamberState,
      ChamberState,
      ChamberState,
      ChamberState,
      ChamberState,
      ChamberState,
    ]
    activeIndex: number
    cylinderAngle: number
    spinVelocity: number
    open: boolean
    openProgress: number
    hammerCock: number
    muzzleFlash: number
    shotsFired: number
  }
  crank: {
    angle: number
    velocity: number
    charge: number
  }
  dial: {
    angle: number
    freq: number
    targetFreq: number
    locked: boolean
  }
  pressure: {
    value: number
    targetMin: number
    targetMax: number
    inZone: boolean
  }
  vent: {
    pull: number
    venting: boolean
    steamBurst: number
  }
  smashGlass: {
    cracks: number
    maxCracks: number
    shattered: boolean
    buttonPressed: boolean
    overdriveTimer: number
  }
  visor: {
    deployed: number
    targetDeployed: boolean
    zoom: number
    focus: number
    lockProgress: number
    targetLocked: boolean
  }
  maintenance: {
    cableConnected: boolean
    fuseBlown: boolean
    fusePulled: boolean
  }
  limiter: {
    twist: number
    unlocked: boolean
    pull: number
    extracted: boolean
  }
  overheadToggles: [boolean, boolean, boolean, boolean]
  pedals: {
    left: number
    right: number
  }
  hyperdrive: {
    lever: number
    engaged: boolean
    warpStretch: number
  }
  overheadKnobs: [number, number, number]
  overheadPlugs: [boolean, boolean, boolean]
  patchBay: {
    cables: Array<{ id: number; color: number; from: number; to: number }>
    holding: { cableId: number; end: 'from' | 'to'; originJack: number } | null
  }
  yoke: {
    pitch: number
    roll: number
    firePulseL: number
    firePulseR: number
    shotsFired: number
  }
  rear: {
    shieldBreaker: boolean
    valveAngle: number
    valvePulse: number
  }
  powerDist: [number, number, number]
  weaponToggles: [boolean, boolean, boolean]
  cannonPulse: number
  heat: number
  powerOutput: number
  syncRate: number
  rpm: number
  warningCode: string | null
  guideHint: string
  uptime: number
  quality: QualityMode
  muted: boolean
  hapticsEnabled: boolean
}

export type CockpitEvent =
  | { type: 'TOGGLE'; index: number; value: boolean }
  | { type: 'OVERHEAD_TOGGLE'; index: number; value: boolean }
  | { type: 'LIMITER_TWIST'; twist: number }
  | { type: 'LIMITER_UNLOCK' }
  | { type: 'LIMITER_EXTRACT' }
  | { type: 'LIMITER_REINSERT' }
  | { type: 'PEDAL_PRESS'; side: 'L' | 'R' }
  | { type: 'HYPERDRIVE'; engaged: boolean }
  | { type: 'OVERHEAD_KNOB'; index: number; value: number }
  | { type: 'OVERHEAD_PLUG'; index: number; plugged: boolean }
  | { type: 'PATCH_UNPLUG'; jack: number; cableId: number }
  | { type: 'PATCH_PLUG'; from: number; to: number; cableId: number }
  | { type: 'YOKE_FIRE'; side: 'L' | 'R' }
  | { type: 'YOKE_MOVE'; pitch: number; roll: number }
  | { type: 'REAR_SHIELD'; on: boolean }
  | { type: 'REAR_VALVE'; angle: number; purged: boolean }
  | { type: 'POWER_DIST'; index: number; value: number }
  | { type: 'WEAPON_TOGGLE'; index: number; value: boolean }
  | { type: 'CANNON_FIRE'; mode: 'laser' | 'ion' | 'torp' }
  | { type: 'CORE_INSERT'; coreId: CoreId }
  | { type: 'CORE_REMOVE'; coreId: CoreId }
  | { type: 'CORE_LOCK'; locked: boolean; coreId: CoreId | null }
  | { type: 'DIAL_LOCK'; locked: boolean }
  | { type: 'DIAL_TICK'; value: number }
  | { type: 'PRESSURE_TICK'; value: number }
  | { type: 'CRANK_TICK'; charge: number }
  | { type: 'SAFETY_COVER'; open: boolean }
  | { type: 'IGNITION'; powerState: PowerState }
  | { type: 'IGNITION_DENIED'; reason: string }
  | { type: 'SHIFT'; gate: ShiftGate }
  | { type: 'GEAR_SHIFT'; gear: GearPosition; prev: GearPosition }
  | { type: 'SWORD_LOCK' }
  | { type: 'SWORD_DRAW' }
  | { type: 'SWORD_SURGE' }
  | { type: 'SWORD_SLIDE_TICK'; depth: number }
  | { type: 'REVOLVER_OPEN'; spentEjected: number }
  | { type: 'REVOLVER_CLOSE' }
  | { type: 'REVOLVER_LOAD'; chamber: number; loadedCount: number }
  | { type: 'REVOLVER_EJECT'; count: number }
  | { type: 'REVOLVER_SPIN_TICK'; speed?: number }
  | { type: 'REVOLVER_BRAKE' }
  | { type: 'REVOLVER_FIRE'; chamber: number; remaining: number }
  | { type: 'REVOLVER_DRY_FIRE'; chamber: number }
  | { type: 'THROTTLE_DETENT'; side: 'L' | 'R'; value: number }
  | { type: 'GLASS_CRACK'; cracks: number }
  | { type: 'GLASS_SHATTER' }
  | { type: 'GLASS_REPAIR' }
  | { type: 'OVERDRIVE'; active: boolean }
  | { type: 'VISOR_MOVE'; deployed: boolean }
  | { type: 'VISOR_LOCK'; locked: boolean }
  | { type: 'VENT_PURGE' }
  | { type: 'CABLE_TOGGLE'; connected: boolean }
  | { type: 'FUSE_BLOW' }
  | { type: 'FUSE_PULL' }
  | { type: 'FUSE_REPLACE' }
  | { type: 'HATCH_OPEN' }
  | { type: 'HATCH_CLOSE' }
  | { type: 'AUTH_KEY'; digit: string; input: string }
  | { type: 'AUTH_PASS_OK' }
  | { type: 'AUTH_PASS_ERR' }
  | { type: 'AUTH_RETINA_START' }
  | { type: 'AUTH_RETINA_OK' }
  | { type: 'AUTH_SIGIL_LOCK' }
  | { type: 'SHUTDOWN' }

export type CockpitEventListener = (event: CockpitEvent, state: Readonly<CockpitState>) => void
