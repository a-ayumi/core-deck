import type { CoreId, CoreSpec, GearPosition, ShiftGate } from './types.ts'

export const CORE_ORDER: readonly CoreId[] = ['ignis', 'aether', 'vulcan']

export const CORES: Record<CoreId, CoreSpec> = {
  ignis: {
    id: 'ignis',
    code: 'CORE-01',
    label: 'IGNIS',
    taste: 'industrial',
    primaryColor: 0xff6b2b,
    primaryHex: '#ff6b2b',
    accentColor: 0xffcf5c,
    accentHex: '#ffcf5c',
    bpm: 108,
    heatMod: 1.15,
    outputMod: 1.12,
    targetFreq: 0.34,
    standbyNotes: [110, 146.83, 164.81, 130.81],
  },
  aether: {
    id: 'aether',
    code: 'CORE-02',
    label: 'AETHER',
    taste: 'optical',
    primaryColor: 0x22e5ff,
    primaryHex: '#22e5ff',
    accentColor: 0x89fffd,
    accentHex: '#89fffd',
    bpm: 128,
    heatMod: 0.9,
    outputMod: 1.0,
    targetFreq: 0.62,
    standbyNotes: [196, 246.94, 293.66, 329.63],
  },
  vulcan: {
    id: 'vulcan',
    code: 'CORE-03',
    label: 'VULCAN',
    taste: 'military',
    primaryColor: 0x44f57a,
    primaryHex: '#44f57a',
    accentColor: 0xc2ff61,
    accentHex: '#c2ff61',
    bpm: 118,
    heatMod: 1.0,
    outputMod: 1.06,
    targetFreq: 0.78,
    standbyNotes: [130.81, 130.81, 155.56, 174.61],
  },
}

export const TOGGLE_LABELS = ['BATT', 'HYDR', 'AVION', 'WEAP'] as const

export const SHIFT_ORDER: readonly ShiftGate[] = ['REV', 'N', 'DRV', 'OVR']

export const GEAR_ORDER: readonly GearPosition[] = ['R', 'N', '1', '2', '3', '4', '5']

export const GEAR_POSITIONS: Record<
  GearPosition,
  { x: number; y: number; ratio: number; label: string }
> = {
  '1': { x: -1, y: 1, ratio: 0.45, label: '1ST' },
  '2': { x: -1, y: -1, ratio: 0.64, label: '2ND' },
  '3': { x: 0, y: 1, ratio: 0.82, label: '3RD' },
  '4': { x: 0, y: -1, ratio: 1.0, label: '4TH' },
  '5': { x: 1, y: 1, ratio: 1.28, label: '5TH' },
  R: { x: 1, y: -1, ratio: 0.52, label: 'REV' },
  N: { x: 0, y: 0, ratio: 0.18, label: 'NEUT' },
}

export const REVOLVER_CHAMBERS = 6
export const SWORD_SURGE_DURATION = 1.6
export const SWORD_CLAMP_SPEED = 5.5
export const HATCH_SPEED = 0.40
export const AUTH_PASSCODE = '0428'
export const RETINA_SCAN_SPEED = 1.45

export const THROTTLE_DETENTS: readonly number[] = [0, 0.33, 0.67, 1.0]

export const MAX_GLASS_CRACKS = 3
export const OVERDRIVE_DURATION = 14.0
export const OVERHEAT_THRESHOLD = 100.0
export const DIAL_LOCK_TOLERANCE = 0.075
export const DEFAULT_TARGET_FREQ = 0.56
export const PRESSURE_TARGET_MIN = 0.52
export const PRESSURE_TARGET_MAX = 0.78
export const CRANK_CHARGE_PER_RAD = 6.2
export const CRANK_READY_THRESHOLD = 50
export const CRANK_FRICTION = 3.2
export const CRANK_DECAY_ACTIVE = 1.6
export const VENT_COOL_RATE = 46.0
export const VENT_DURATION = 1.4
export const VISOR_SPEED = 2.6
export const VISOR_LOCK_RATE = 0.62
export const LOCK_LEVER_SPEED = 4.2
export const OVERDRIVE_HEAT_RATE = 10.2
export const PASSIVE_COOL_RATE = 7.5
export const OVERLOAD_COOL_RATE = 1.5

export const CAM_YAW_MIN = -1.28
export const CAM_YAW_MAX = 1.28
export const CAM_PITCH_MIN = -0.88
export const CAM_PITCH_MAX = 0.92
export const CAM_ELEV_MIN = -2.4
export const CAM_ELEV_MAX = 2.4
export const CAM_ZOOM_MIN = 0.68
export const CAM_ZOOM_MAX = 1.95
export const CAM_DEFAULT_ZOOM_PORTRAIT = 1.16
export const CAM_DEFAULT_ZOOM_WIDE = 1.06

export const REVOLVER_MAX_SPIN = 64.0
export const REVOLVER_FRICTION_OPEN = 0.36
export const REVOLVER_FRICTION_CLOSED = 0.62
export const REVOLVER_TAP_IMPULSE = 26.0

