import * as THREE from 'three'
import { TOGGLE_LABELS } from '../core/constants.ts'
import type { CockpitState, GearPosition } from '../core/types.ts'
import {
  addScrewRow,
  makeHydraulicPipe,
  makeSpurGear,
  makeStencilDecal,
  makeVentLouver,
  makeWireBundle,
} from './greebles.ts'
import {
  addPanelEdges,
  makeBezelBox,
  makeDetailedIgnition,
  makeDetailedToggle,
  makeJeweledLed,
  makePlate,
} from './parts.ts'
import { makeSculptedPatchJack } from './sculpted.ts'
import {
  DynamicDisplay,
  makeDialScaleTexture,
  makeDoorArmorTexture,
  makeHGatePlateTexture,
  makeLinearScaleTexture,
} from './textures.ts'

function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2
}

// 2-stage heavy mechanical deploy: 0..0.22 gears unlock & hiss, 0.22..1.0 heavy blast door swings wide
function heavyDoorEase(progress: number): number {
  if (progress <= 0.22) return 0
  return easeInOutCubic(Math.min(1, (progress - 0.22) / 0.78))
}

const KEYPAD_ROWS: string[][] = [
  ['1', '2', '3'],
  ['4', '5', '6'],
  ['7', '8', '9'],
  ['C', '0', 'OK'],
]

export class LeftDoor {
  readonly pivot = new THREE.Group()
  readonly gearGateLocal = new THREE.Group()
  readonly innerGroup = new THREE.Group()

  private metalTex: THREE.CanvasTexture
  private hazardTex: THREE.CanvasTexture
  private hitTargets: THREE.Object3D[]

  // Exterior auth & meshing gears
  private gearTop!: THREE.Group
  private gearBot!: THREE.Group
  private gearPinion!: THREE.Group
  private doorEdgeLed!: THREE.MeshStandardMaterial
  private passcodeDisplay = new DynamicDisplay(256, 128, false)
  private passcodeLedMat!: THREE.MeshStandardMaterial
  private lastPasscodeKey = ''

  // Controls
  private togglePivots: THREE.Group[] = []
  private toggleLeds: THREE.MeshStandardMaterial[] = []
  private safetyCoverPivot!: THREE.Group
  private ignitionPivot!: THREE.Group
  private ignitionLed!: THREE.MeshStandardMaterial

  private dialKnobGroup!: THREE.Group
  private dialLedMat!: THREE.MeshStandardMaterial
  private pressureCarriage!: THREE.Group
  private pressureLedMat!: THREE.MeshStandardMaterial
  private crankHubGroup!: THREE.Group
  private crankLedMats: THREE.MeshStandardMaterial[] = []

  // Gearbox
  private gearStickPivot!: THREE.Group
  private gearBootRings: THREE.Mesh[] = []
  private shiftLights: THREE.MeshStandardMaterial[] = []
  private gearLeds = new Map<GearPosition, THREE.MeshStandardMaterial>()

  // Star Wars Wrap-Around Left Extension Wing (6-socket patch-bay with 3 braided cables + 3 power distribution faders)
  private extPivot = new THREE.Group()
  private patchJacks: Array<{
    ringMat: THREE.MeshStandardMaterial
    plugGroup: THREE.Group
    plugMat: THREE.MeshStandardMaterial
  }> = []
  private patchJackPos: THREE.Vector3[] = []
  private patchCableGroup = new THREE.Group()
  private patchCableMeshes: THREE.Mesh[] = []
  private lastPatchKey = ''
  private powerFaderCarriages: THREE.Group[] = []
  private powerFaderLedMats: THREE.MeshStandardMaterial[] = []

  constructor(
    hitTargets: THREE.Object3D[],
    metalTex: THREE.CanvasTexture,
    hazardTex: THREE.CanvasTexture,
  ) {
    this.hitTargets = hitTargets
    this.metalTex = metalTex
    this.hazardTex = hazardTex

    // Hinged on left edge of center console, protruding forward so it clears all center controls
    this.pivot.position.set(-2.18, 0, 0.82)

    this.buildDoorSlab()
    this.buildPasscodeKeypad()

    this.innerGroup.position.set(1.09, 0, -0.09)
    this.innerGroup.rotation.y = Math.PI
    this.pivot.add(this.innerGroup)

    this.buildSwitchBank()
    this.buildTuningAndCrank()
    this.buildGearbox()
    this.buildInteriorClutter()
    this.buildLeftExtension()
  }

  private addHitBox(
    parent: THREE.Object3D,
    controlId: string,
    w: number,
    h: number,
    d: number,
    x = 0,
    y = 0,
    z = 0,
  ): THREE.Mesh {
    const m = new THREE.Mesh(
      new THREE.BoxGeometry(w, h, d),
      new THREE.MeshBasicMaterial({ visible: false, transparent: true, opacity: 0 }),
    )
    m.position.set(x, y, z)
    m.userData.controlId = controlId
    parent.add(m)
    this.hitTargets.push(m)
    return m
  }

  private buildDoorSlab(): void {
    const armorTex = makeDoorArmorTexture('L')
    const slabMat = new THREE.MeshStandardMaterial({
      color: 0xd8e0e8,
      map: armorTex,
      roughness: 0.76,
      metalness: 0.36,
    })
    const edgeMat = new THREE.MeshStandardMaterial({
      color: 0x353f4b,
      map: this.metalTex,
      roughness: 0.68,
      metalness: 0.52,
    })
    const slab = new THREE.Mesh(
      new THREE.BoxGeometry(2.18, 7.8, 0.2),
      [edgeMat, edgeMat, edgeMat, edgeMat, slabMat, edgeMat],
    )
    slab.position.set(1.09, 0, 0)
    addPanelEdges(slab, 0x06090e, 0.85)
    this.pivot.add(slab)

    // Heavy armored hinge knuckles along left pivot edge
    const knuckleMat = new THREE.MeshStandardMaterial({ color: 0x5c6876, roughness: 0.44, metalness: 0.76 })
    for (const hy of [-2.8, 0, 2.8]) {
      const knuckle = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.64, 14), knuckleMat)
      knuckle.position.set(0, hy, 0.06)
      this.pivot.add(knuckle)
    }

    // Interlocking jagged blast-door teeth along the center seam (mesh with RightDoor offset teeth)
    const toothMat = new THREE.MeshStandardMaterial({ color: 0x434f5d, roughness: 0.54, metalness: 0.68 })
    const hazardMat = new THREE.MeshStandardMaterial({ map: this.hazardTex, roughness: 0.62 })
    for (const ty of [2.1, 0.0, -2.1]) {
      const tooth = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.74, 0.24), toothMat)
      tooth.position.set(2.22, ty, 0.06)
      addPanelEdges(tooth, 0x070a0f, 0.8)
      this.pivot.add(tooth)
      const cap = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.66, 0.26), hazardMat)
      cap.position.set(2.36, ty, 0.07)
      this.pivot.add(cap)
    }

    // Large exposed interlocking spur gears on exterior seam (tooth-to-tooth meshing at x=0!)
    this.gearTop = makeSpurGear(0.52, 12, 0.14, 0x9b7e48, 0.86)
    this.gearTop.position.set(1.61, 2.95, 0.18)
    this.pivot.add(this.gearTop)

    this.gearPinion = makeSpurGear(0.32, 9, 0.14, 0xd9b355, 0.9)
    this.gearPinion.position.set(0.84, 2.52, 0.18)
    this.pivot.add(this.gearPinion)

    this.gearBot = makeSpurGear(0.52, 12, 0.14, 0x6d7d8f, 0.86)
    this.gearBot.position.set(1.61, -2.95, 0.18)
    this.pivot.add(this.gearBot)

    // Exterior hydraulic pipes, louvers, screws, and stencil decals
    this.pivot.add(
      makeHydraulicPipe(
        [
          new THREE.Vector3(0.24, 3.62, 0.14),
          new THREE.Vector3(0.24, 2.3, 0.14),
          new THREE.Vector3(0.52, 2.05, 0.14),
        ],
        0.044,
        0x9c7246,
      ),
    )
    this.pivot.add(
      makeWireBundle(
        [
          new THREE.Vector3(0.24, -1.75, 0.13),
          new THREE.Vector3(0.24, -2.65, 0.13),
          new THREE.Vector3(1.02, -3.25, 0.13),
        ],
        [0xd9483b, 0xffc857, 0x3b82f6],
        0.026,
      ),
    )
    const extLouver = makeVentLouver(1.18, 0.56, 5)
    extLouver.position.set(0.86, -2.35, 0.1)
    this.pivot.add(extLouver)

    addScrewRow(this.pivot, 0.24, 3.68, 1.88, 3.68, 0.095, 6, 0.028)
    addScrewRow(this.pivot, 0.24, -3.68, 1.88, -3.68, 0.095, 6, 0.028)

    const stencilTop = makeStencilDecal('SEALED // AUTH 01', 1.38, 0.24, '#ffd166')
    stencilTop.position.set(0.86, 3.44, 0.095)
    this.pivot.add(stencilTop)

    const stencilBot = makeStencilDecal('CAUTION: GEAR LOCK', 1.48, 0.24, '#ff7b54')
    stencilBot.position.set(0.86, -3.48, 0.095)
    this.pivot.add(stencilBot)

    // Center seam LED indicator bar
    this.doorEdgeLed = new THREE.MeshStandardMaterial({
      color: 0x3a2810,
      emissive: 0xffcf5c,
      emissiveIntensity: 1.1,
    })
    const seamLed = new THREE.Mesh(new THREE.BoxGeometry(0.06, 2.4, 0.06), this.doorEdgeLed)
    seamLed.position.set(2.14, 0, 0.12)
    this.pivot.add(seamLed)
  }

  private makeKeycapMesh(label: string, fg: string, bg: string): THREE.Mesh {
    const c = document.createElement('canvas')
    c.width = 128
    c.height = 128
    const ctx = c.getContext('2d')!
    ctx.fillStyle = bg
    ctx.fillRect(0, 0, 128, 128)
    ctx.strokeStyle = fg
    ctx.lineWidth = 6
    ctx.strokeRect(5, 5, 118, 118)
    ctx.fillStyle = fg
    ctx.font = label.length > 1 ? 'bold 52px ui-monospace, monospace' : 'bold 68px ui-monospace, monospace'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(label, 64, 68)
    const tex = new THREE.CanvasTexture(c)
    tex.colorSpace = THREE.SRGBColorSpace
    return new THREE.Mesh(
      new THREE.PlaneGeometry(0.32, 0.28),
      new THREE.MeshBasicMaterial({ map: tex }),
    )
  }

  private buildPasscodeKeypad(): void {
    const pad = new THREE.Group()
    pad.position.set(1.0, 0.12, 0.11)

    pad.add(makeBezelBox(1.58, 3.12, 0.16, 0x1b212a, 0x566475, this.metalTex, true))

    const hdr = makePlate('01 // PASSCODE', 1.18, 0.2, '#ffd166', '#15120d')
    hdr.position.set(-0.1, 1.38, 0.1)
    pad.add(hdr)

    const led = makeJeweledLed(0x3a2810, 0xffcf5c, 0.052)
    led.group.position.set(0.6, 1.38, 0.11)
    pad.add(led.group)
    this.passcodeLedMat = led.mat

    // Live LCD passcode screen
    const lcdFrame = new THREE.Mesh(
      new THREE.BoxGeometry(1.36, 0.72, 0.08),
      new THREE.MeshStandardMaterial({ color: 0x0e1318, roughness: 0.65, metalness: 0.5 }),
    )
    lcdFrame.position.set(0, 0.88, 0.08)
    pad.add(lcdFrame)

    const lcdScreen = new THREE.Mesh(
      new THREE.PlaneGeometry(1.26, 0.62),
      new THREE.MeshBasicMaterial({ map: this.passcodeDisplay.texture }),
    )
    lcdScreen.position.set(0, 0.88, 0.126)
    pad.add(lcdScreen)

    // Physical 3D beveled keycap grid (4x3) with crisp 128x128 square legends
    const keyBaseMat = new THREE.MeshStandardMaterial({ color: 0x2d3744, roughness: 0.36, metalness: 0.72 })
    const keyOkMat = new THREE.MeshStandardMaterial({ color: 0x244a38, roughness: 0.36, metalness: 0.65 })
    const keyClrMat = new THREE.MeshStandardMaterial({ color: 0x54262a, roughness: 0.36, metalness: 0.65 })

    KEYPAD_ROWS.forEach((row, rIdx) => {
      const ky = 0.26 - rIdx * 0.42
      row.forEach((key, cIdx) => {
        const kx = -0.43 + cIdx * 0.43
        const keyGrp = new THREE.Group()
        keyGrp.position.set(kx, ky, 0.11)

        const mat = key === 'OK' ? keyOkMat : key === 'C' ? keyClrMat : keyBaseMat
        const cap = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.32, 0.1), mat)
        keyGrp.add(cap)

        const fg = key === 'OK' ? '#42ff88' : key === 'C' ? '#ff6b6b' : '#e6f2ff'
        const bg = key === 'OK' ? '#122a1e' : key === 'C' ? '#2c1215' : '#1b222c'
        const lbl = this.makeKeycapMesh(key, fg, bg)
        lbl.position.z = 0.056
        keyGrp.add(lbl)

        this.addHitBox(keyGrp, `auth-key:${key}`, 0.42, 0.39, 0.4, 0, 0, 0.12)
        pad.add(keyGrp)
      })
    })

    const codeHint = makeStencilDecal('ACCESS CODE: 0428', 1.32, 0.19, '#38e8ff')
    codeHint.position.set(0, -1.36, 0.1)
    pad.add(codeHint)

    this.pivot.add(pad)
  }

  private buildInteriorClutter(): void {
    // Dense wiring bundles, hydraulic pipes, cooling louvers, screws & industrial stencils
    this.innerGroup.add(
      makeWireBundle(
        [
          new THREE.Vector3(-1.0, 3.65, 0.08),
          new THREE.Vector3(-1.0, 1.45, 0.12),
          new THREE.Vector3(-1.0, -1.15, 0.12),
          new THREE.Vector3(-1.0, -3.65, 0.08),
        ],
        [0xe63946, 0xffd166, 0x38bdf8],
        0.022,
      ),
    )

    this.innerGroup.add(
      makeHydraulicPipe(
        [
          new THREE.Vector3(1.0, 3.65, 0.09),
          new THREE.Vector3(1.0, 1.45, 0.11),
          new THREE.Vector3(1.0, -1.15, 0.11),
          new THREE.Vector3(1.0, -3.65, 0.09),
        ],
        0.036,
        0x9c7246,
      ),
    )

    const topVent = makeVentLouver(1.16, 0.22, 3)
    topVent.position.set(-0.36, 3.72, 0.05)
    this.innerGroup.add(topVent)

    const topTag = makeStencilDecal('UNIT-04 // L-WING', 0.72, 0.18, '#ffd166')
    topTag.position.set(0.6, 3.72, 0.07)
    this.innerGroup.add(topTag)

    const midTag1 = makeStencilDecal('HIGH VOLTAGE // 400V', 1.05, 0.14, '#ff7b54')
    midTag1.position.set(-0.4, 1.42, 0.08)
    this.innerGroup.add(midTag1)

    const midTag2 = makeStencilDecal('HYDR 3000 PSI', 0.86, 0.14, '#38e8ff')
    midTag2.position.set(0.52, -1.12, 0.08)
    this.innerGroup.add(midTag2)

    const botVent = makeVentLouver(1.48, 0.16, 3)
    botVent.position.set(0, -3.82, 0.05)
    this.innerGroup.add(botVent)

    addScrewRow(this.innerGroup, -0.92, 3.58, 0.92, 3.58, 0.075, 7, 0.024)
    addScrewRow(this.innerGroup, -0.92, 1.38, 0.92, 1.38, 0.075, 7, 0.022)
    addScrewRow(this.innerGroup, -0.92, -1.16, 0.92, -1.16, 0.075, 7, 0.022)
    addScrewRow(this.innerGroup, -0.92, -3.76, 0.92, -3.76, 0.075, 7, 0.024)
  }

  private buildSwitchBank(): void {
    const bank = new THREE.Group()
    bank.position.set(0, 2.52, 0.02)

    const panel = makeBezelBox(2.04, 2.08, 0.12, 0x262e38, 0x4f5d6e, this.metalTex, true)
    bank.add(panel)

    const hdr = makePlate('POWER / BREAKER BAY', 1.66, 0.2, '#ffe082', '#141920')
    hdr.position.set(0, 0.86, 0.078)
    bank.add(hdr)

    // Row 1: 4 detailed aviation guarded toggles
    TOGGLE_LABELS.forEach((lbl, idx) => {
      const sw = makeDetailedToggle(lbl, this.metalTex)
      sw.group.position.set(-0.62 + idx * 0.415, 0.18, 0.06)
      this.togglePivots.push(sw.pivot)
      this.toggleLeds.push(sw.ledMat)
      this.addHitBox(sw.group, `toggle:${idx}`, 0.4, 1.08, 0.62, 0, 0, 0.22)
      bank.add(sw.group)
    })

    // Row 2: Detailed Guarded IGNITION Switch placed right below breakers
    const ign = makeDetailedIgnition(this.metalTex, this.hazardTex)
    ign.group.position.set(0, -0.58, 0.06)
    ign.group.rotation.z = 0
    ign.group.scale.set(1.22, 0.68, 0.9)
    this.safetyCoverPivot = ign.coverPivot
    this.ignitionPivot = ign.togglePivot
    this.ignitionLed = ign.ledMat
    this.addHitBox(ign.group, 'ignition', 0.62, 1.08, 0.72, 0, 0, 0.28)
    bank.add(ign.group)

    this.innerGroup.add(bank)
  }

  private buildTuningAndCrank(): void {
    const mid = new THREE.Group()
    mid.position.set(0, 0.18, 0.02)

    const panel = makeBezelBox(2.04, 2.34, 0.12, 0x242c36, 0x4b5868, this.metalTex, true)
    mid.add(panel)

    const hdr = makePlate('SYNC / HYDR / CRANK', 1.66, 0.2, '#38e8ff', '#0f161d')
    hdr.position.set(0, 0.99, 0.078)
    mid.add(hdr)

    // Left-top: 16-knurl Rotary Tuning Dial with precision radial scale
    const dialBase = new THREE.Group()
    dialBase.position.set(-0.48, 0.34, 0.08)

    const scaleMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(0.92, 0.92),
      new THREE.MeshBasicMaterial({ map: makeDialScaleTexture(), transparent: true }),
    )
    scaleMesh.position.z = 0.01
    dialBase.add(scaleMesh)

    this.dialLedMat = new THREE.MeshStandardMaterial({
      color: 0x1e3844,
      emissive: 0x38e8ff,
      emissiveIntensity: 0.35,
    })
    const dialRing = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.026, 8, 28), this.dialLedMat)
    dialRing.position.z = 0.025
    dialBase.add(dialRing)

    this.dialKnobGroup = new THREE.Group()
    this.dialKnobGroup.position.z = 0.04
    const knobMat = new THREE.MeshStandardMaterial({ color: 0x5c6978, roughness: 0.3, metalness: 0.86 })
    const knobCore = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.27, 0.22, 24), knobMat)
    knobCore.rotation.x = Math.PI / 2
    knobCore.position.z = 0.1
    this.dialKnobGroup.add(knobCore)

    // 16 machined grip knurls around circumference
    const knurlMat = new THREE.MeshStandardMaterial({ color: 0x8d9aa8, roughness: 0.25, metalness: 0.9 })
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2
      const rib = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.028, 0.18), knurlMat)
      rib.position.set(Math.cos(a) * 0.255, Math.sin(a) * 0.255, 0.1)
      rib.rotation.z = a
      this.dialKnobGroup.add(rib)
    }

    const pointer = new THREE.Mesh(
      new THREE.BoxGeometry(0.055, 0.18, 0.06),
      new THREE.MeshStandardMaterial({ color: 0xffe066, emissive: 0xffd166, emissiveIntensity: 0.9 }),
    )
    pointer.position.set(0, 0.11, 0.215)
    this.dialKnobGroup.add(pointer)
    dialBase.add(this.dialKnobGroup)

    const dialLbl = makePlate('TUNE', 0.56, 0.17, '#38e8ff', '#10181f')
    dialLbl.position.set(0, -0.5, 0.02)
    dialBase.add(dialLbl)

    this.addHitBox(dialBase, 'dial', 0.92, 1.08, 0.64, 0, -0.02, 0.2)
    mid.add(dialBase)

    // Right: Graduated Hydraulic PSI Fader
    const pBase = new THREE.Group()
    pBase.position.set(0.56, 0.14, 0.08)

    const scalePlate = new THREE.Mesh(
      new THREE.PlaneGeometry(0.54, 1.18),
      new THREE.MeshBasicMaterial({
        map: makeLinearScaleTexture(['0', '30', '60', '90', '120'], 0.52, 0.78),
      }),
    )
    scalePlate.position.set(0.06, 0, 0.008)
    pBase.add(scalePlate)

    const track = new THREE.Mesh(
      new THREE.BoxGeometry(0.09, 0.96, 0.07),
      new THREE.MeshStandardMaterial({ color: 0x0a0d12, roughness: 0.85 }),
    )
    track.position.set(-0.14, 0, 0.02)
    pBase.add(track)

    this.pressureLedMat = new THREE.MeshStandardMaterial({
      color: 0x26402e,
      emissive: 0x42ff88,
      emissiveIntensity: 0.4,
    })
    this.pressureCarriage = new THREE.Group()
    this.pressureCarriage.position.set(-0.14, -0.1, 0.14)
    const faderBody = new THREE.Mesh(
      new THREE.BoxGeometry(0.32, 0.16, 0.18),
      new THREE.MeshStandardMaterial({ color: 0xb0bcc9, roughness: 0.26, metalness: 0.88 }),
    )
    this.pressureCarriage.add(faderBody)
    const faderStrip = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.04, 0.04), this.pressureLedMat)
    faderStrip.position.z = 0.095
    this.pressureCarriage.add(faderStrip)
    pBase.add(this.pressureCarriage)

    const pLbl = makePlate('HYDR PSI', 0.62, 0.17, '#42ff88', '#111b15')
    pLbl.position.set(0, -0.68, 0.02)
    pBase.add(pLbl)

    this.addHitBox(pBase, 'pressure', 0.74, 1.38, 0.6, 0, -0.02, 0.2)
    mid.add(pBase)

    // Lower-left: Manual Charge Crank with visible brass spur gear & 8 jeweled LEDs
    const crankBase = new THREE.Group()
    crankBase.position.set(-0.48, -0.68, 0.08)

    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 - Math.PI / 2
      const led = makeJeweledLed(0x332d18, 0xffd166, 0.04)
      led.group.position.set(Math.cos(a) * 0.34, Math.sin(a) * 0.34, 0.03)
      crankBase.add(led.group)
      this.crankLedMats.push(led.mat)
    }

    this.crankHubGroup = new THREE.Group()
    this.crankHubGroup.position.set(0, 0, 0.05)

    // Toothed brass spur gear under crank hub
    const brassMat = new THREE.MeshStandardMaterial({ color: 0xd9b355, roughness: 0.28, metalness: 0.86 })
    const gearDisk = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.21, 0.08, 16), brassMat)
    gearDisk.rotation.x = Math.PI / 2
    gearDisk.position.z = 0.02
    this.crankHubGroup.add(gearDisk)
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2
      const tooth = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.075, 0.08), brassMat)
      tooth.position.set(Math.cos(a) * 0.22, Math.sin(a) * 0.22, 0.02)
      tooth.rotation.z = a
      this.crankHubGroup.add(tooth)
    }

    const arm = new THREE.Mesh(
      new THREE.BoxGeometry(0.085, 0.3, 0.07),
      new THREE.MeshStandardMaterial({ color: 0x9aa6b4, roughness: 0.25, metalness: 0.9 }),
    )
    arm.position.set(0, 0.14, 0.09)
    this.crankHubGroup.add(arm)

    const grip = new THREE.Mesh(
      new THREE.CylinderGeometry(0.072, 0.068, 0.26, 14),
      new THREE.MeshStandardMaterial({ color: 0xd96e2b, roughness: 0.38, metalness: 0.25 }),
    )
    grip.rotation.x = Math.PI / 2
    grip.position.set(0, 0.27, 0.21)
    this.crankHubGroup.add(grip)
    crankBase.add(this.crankHubGroup)

    const cLbl = makePlate('CHARGE', 0.62, 0.16, '#ffcf5c', '#18140d')
    cLbl.position.set(0, -0.44, 0.02)
    crankBase.add(cLbl)

    this.addHitBox(crankBase, 'crank', 0.92, 0.92, 0.66, 0, -0.02, 0.22)
    mid.add(crankBase)

    this.innerGroup.add(mid)
  }

  private buildGearbox(): void {
    const bay = new THREE.Group()
    bay.position.set(0, -2.5, 0.02)

    const housing = makeBezelBox(2.04, 2.52, 0.14, 0x282f38, 0x566475, this.metalTex, true)
    bay.add(housing)

    const title = makePlate('H-GATE 5MT', 1.18, 0.2, '#ffcf5c', '#18140d')
    title.position.set(-0.32, 1.06, 0.09)
    bay.add(title)

    // 5-LED jeweled RPM shift-light bar
    const lightColors = [0x39f27a, 0x39f27a, 0xffd166, 0xff8c2b, 0xff3038]
    for (let i = 0; i < 5; i++) {
      const led = makeJeweledLed(0x20262c, lightColors[i], 0.05)
      led.group.position.set(0.36 + i * 0.125, 1.06, 0.1)
      bay.add(led.group)
      this.shiftLights.push(led.mat)
    }

    // Machined billet aluminum H-gate plate
    this.gearGateLocal.position.set(0, -0.08, 0.11)
    const plate = new THREE.Mesh(
      new THREE.BoxGeometry(1.82, 1.88, 0.08),
      new THREE.MeshStandardMaterial({
        map: makeHGatePlateTexture(),
        roughness: 0.32,
        metalness: 0.72,
      }),
    )
    this.gearGateLocal.add(plate)

    const ledPositions: Array<[GearPosition, number, number, number]> = [
      ['1', -0.45, 0.82, 0x39f27a],
      ['3', 0, 0.82, 0x39f27a],
      ['5', 0.45, 0.82, 0xff3b3b],
      ['2', -0.45, -0.82, 0x39f27a],
      ['4', 0, -0.82, 0x39f27a],
      ['R', 0.45, -0.82, 0xff444f],
    ]
    for (const [g, lx, ly, hex] of ledPositions) {
      const m = new THREE.MeshStandardMaterial({
        color: 0x20242a,
        emissive: hex,
        emissiveIntensity: 0.1,
      })
      this.gearLeds.set(g, m)
      const led = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.06, 0.05), m)
      led.position.set(lx, ly, 0.05)
      this.gearGateLocal.add(led)
    }

    // 5-pleat articulated rubber boot
    const bootMat = new THREE.MeshStandardMaterial({ color: 0x1a1e24, roughness: 0.82, metalness: 0.12 })
    for (let i = 0; i < 5; i++) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.18 - i * 0.024, 0.032, 8, 20), bootMat)
      ring.position.set(0, 0, 0.06 + i * 0.05)
      this.gearGateLocal.add(ring)
      this.gearBootRings.push(ring)
    }

    // Weighted chrome shift stalk + contoured sport knob with glowing gear medallion
    this.gearStickPivot = new THREE.Group()
    this.gearStickPivot.position.set(0, 0, 0.06)
    const shaft = new THREE.Mesh(
      new THREE.CylinderGeometry(0.045, 0.056, 0.56, 14),
      new THREE.MeshStandardMaterial({ color: 0xe2ebf5, roughness: 0.16, metalness: 0.95 }),
    )
    shaft.rotation.x = Math.PI / 2
    shaft.position.z = 0.28
    this.gearStickPivot.add(shaft)

    const collar = new THREE.Mesh(
      new THREE.CylinderGeometry(0.088, 0.065, 0.1, 14),
      new THREE.MeshStandardMaterial({ color: 0x9aa6b4, roughness: 0.26, metalness: 0.9 }),
    )
    collar.rotation.x = Math.PI / 2
    collar.position.z = 0.45
    this.gearStickPivot.add(collar)

    const knob = new THREE.Mesh(
      new THREE.SphereGeometry(0.185, 20, 20),
      new THREE.MeshStandardMaterial({ color: 0x20242c, roughness: 0.34, metalness: 0.38 }),
    )
    knob.position.z = 0.59
    this.gearStickPivot.add(knob)

    const cap = new THREE.Mesh(
      new THREE.CylinderGeometry(0.11, 0.125, 0.045, 16),
      new THREE.MeshStandardMaterial({
        color: 0xd9262e,
        emissive: 0xaa141a,
        emissiveIntensity: 0.48,
        roughness: 0.25,
      }),
    )
    cap.rotation.x = Math.PI / 2
    cap.position.z = 0.76
    this.gearStickPivot.add(cap)
    this.gearGateLocal.add(this.gearStickPivot)

    this.addHitBox(this.gearGateLocal, 'gear-stick', 1.96, 1.98, 0.96, 0, 0, 0.44)
    bay.add(this.gearGateLocal)
    this.innerGroup.add(bay)
  }

  private buildLeftExtension(): void {
    // Angled wrap-around Star Wars port side console attached to outer edge of LeftDoor!
    this.extPivot.position.set(-1.1, 0, 0.02)

    const panel = new THREE.Group()
    panel.position.set(-0.88, 0, 0)

    const backSlab = makeBezelBox(1.72, 7.56, 0.16, 0x202731, 0x4e5c6d, this.metalTex, true)
    panel.add(backSlab)

    // Upper Bay: 6-Socket Industrial Patch-Bay Matrix with 3 Interactive Hanging Braided Cables!
    const matBay = new THREE.Group()
    matBay.position.set(0, 2.26, 0.1)
    matBay.add(makeBezelBox(1.52, 2.48, 0.12, 0x1a2029, 0x4b5a6c, this.metalTex, true))
    const matHdr = makePlate('PATCH MATRIX // 400V', 1.32, 0.2, '#ffd166', '#16130d')
    matHdr.position.set(0, 1.04, 0.08)
    matBay.add(matHdr)

    const jackLabels = ['A1', 'A2', 'A3', 'B1', 'B2', 'B3']
    for (let i = 0; i < 6; i++) {
      const col = i < 3 ? 0 : 1
      const row = i % 3
      const bx = col === 0 ? -0.42 : 0.42
      const by = 0.56 - row * 0.56
      const jack = makeSculptedPatchJack(jackLabels[i])
      jack.group.position.set(bx, by, 0.06)
      matBay.add(jack.group)
      this.patchJacks.push({
        ringMat: jack.ringMat,
        plugGroup: jack.plugGroup,
        plugMat: jack.plugMat,
      })
      this.patchJackPos.push(new THREE.Vector3(bx, by, 0.42))
      this.addHitBox(matBay, `patch-jack:${i}`, 0.56, 0.52, 0.58, bx, by, 0.22)
    }

    const patchNote = makeStencilDecal('TAP OR DRAG JACK TO REPATCH', 1.34, 0.14, '#38e8ff')
    patchNote.position.set(0, -1.02, 0.08)
    matBay.add(patchNote)

    // Pre-allocate 3 braided cable meshes (TubeGeometry rebuilt only when endpoints/holding change)
    this.patchCableGroup = new THREE.Group()
    const cableColors = [0xe63946, 0xffcf5c, 0x22e5ff]
    for (let c = 0; c < 3; c++) {
      const dummyCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(-0.42, 0.56 - c * 0.56, 0.42),
        new THREE.Vector3(0, 0.24 - c * 0.56, 0.72),
        new THREE.Vector3(0.42, 0.56 - c * 0.56, 0.42),
      ])
      const mesh = new THREE.Mesh(
        new THREE.TubeGeometry(dummyCurve, 18, 0.036, 8, false),
        new THREE.MeshStandardMaterial({
          color: cableColors[c],
          roughness: 0.72,
          metalness: 0.18,
        }),
      )
      this.patchCableMeshes.push(mesh)
      this.patchCableGroup.add(mesh)
    }
    matBay.add(this.patchCableGroup)
    panel.add(matBay)

    // Middle Bay: 3-Channel Starfighter Energy Distribution Vertical Faders (ENG / WPN / SHD)
    const pwrBay = new THREE.Group()
    pwrBay.position.set(0, -0.26, 0.1)
    pwrBay.add(makeBezelBox(1.52, 2.26, 0.12, 0x1c232d, 0x4b5a6c, this.metalTex, true))
    const pwrHdr = makePlate('POWER DIST', 1.24, 0.2, '#ffd166', '#18140d')
    pwrHdr.position.set(0, 0.94, 0.08)
    pwrBay.add(pwrHdr)

    const pLabels = ['ENG', 'WPN', 'SHD']
    const pCols = [0xffcf5c, 0xff444f, 0x38e8ff]
    pLabels.forEach((lbl, idx) => {
      const fx = -0.44 + idx * 0.44
      const track = new THREE.Mesh(
        new THREE.BoxGeometry(0.09, 1.24, 0.07),
        new THREE.MeshStandardMaterial({ color: 0x090c11, roughness: 0.85 }),
      )
      track.position.set(fx, 0.06, 0.06)
      pwrBay.add(track)

      const ledMat = new THREE.MeshStandardMaterial({
        color: 0x1a2630,
        emissive: pCols[idx],
        emissiveIntensity: 1.4,
      })
      this.powerFaderLedMats.push(ledMat)

      const carriage = new THREE.Group()
      carriage.position.set(fx, 0.06, 0.16)
      const cap = new THREE.Mesh(
        new THREE.BoxGeometry(0.28, 0.16, 0.16),
        new THREE.MeshStandardMaterial({ color: 0x9aa6b4, roughness: 0.32, metalness: 0.86 }),
      )
      addPanelEdges(cap, 0x06090e, 0.78)
      carriage.add(cap)
      const strip = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.045, 0.04), ledMat)
      strip.position.z = 0.085
      carriage.add(strip)
      pwrBay.add(carriage)
      this.powerFaderCarriages.push(carriage)

      const tag = makePlate(lbl, 0.38, 0.17, '#e6f2ff', '#121820')
      tag.position.set(fx, -0.78, 0.08)
      pwrBay.add(tag)

      this.addHitBox(pwrBay, `power-dist:${idx}`, 0.44, 1.56, 0.6, fx, 0.04, 0.22)
    })
    panel.add(pwrBay)

    // Lower Bay: Side Flank Louver, Wiring & Stencil
    const loVent = makeVentLouver(1.32, 0.78, 6)
    loVent.position.set(0, -2.18, 0.11)
    panel.add(loVent)
    const flankTag = makeStencilDecal('PORT FLANK // STARFIGHTER BUS', 1.46, 0.2, '#ffd166')
    flankTag.position.set(0, -3.12, 0.11)
    panel.add(flankTag)
    panel.add(
      makeWireBundle(
        [
          new THREE.Vector3(-0.78, 3.4, 0.1),
          new THREE.Vector3(-0.78, 0, 0.12),
          new THREE.Vector3(-0.78, -3.4, 0.1),
        ],
        [0xe63946, 0xffd166, 0x38bdf8],
        0.024,
      ),
    )

    this.extPivot.add(panel)
    this.innerGroup.add(this.extPivot)
  }

  update(dt: number, state: Readonly<CockpitState>): void {
    const p = heavyDoorEase(state.hatch.progress)
    // Open into an ergonomic 2-segment wrap-around cockpit wall (-127° main + +26° inward side flank)
    this.pivot.rotation.y = THREE.MathUtils.lerp(0, -2.22, p)
    this.extPivot.visible = state.hatch.progress > 0.34
    this.extPivot.rotation.y = THREE.MathUtils.lerp(1.4, 0.46, p)

    // Update 6-socket Patch-Bay jacks & 3 dynamic sagging braided cables (rebuild only on state change!)
    const isDarkAux = state.powerState === 'DARK'
    const pb = state.patchBay
    const holdKey = pb.holding ? `${pb.holding.cableId}:${pb.holding.end}:${pb.holding.originJack}` : 'none'
    const patchKey = `${pb.cables.map((c) => `${c.from}-${c.to}`).join('|')}|${holdKey}`

    // Reset jack states and apply plugged/held visuals
    for (let i = 0; i < this.patchJacks.length; i++) {
      const jk = this.patchJacks[i]
      jk.plugGroup.visible = false
      jk.ringMat.emissive.setHex(pb.holding ? 0xffcf5c : 0x22e5ff)
      jk.ringMat.emissiveIntensity = isDarkAux ? 0.08 : pb.holding ? 1.15 : 0.32
    }
    for (const c of pb.cables) {
      const isHeldFrom = pb.holding?.cableId === c.id && pb.holding.end === 'from'
      const isHeldTo = pb.holding?.cableId === c.id && pb.holding.end === 'to'
      if (!isHeldFrom && this.patchJacks[c.from]) {
        const j = this.patchJacks[c.from]
        j.plugGroup.visible = true
        j.plugGroup.position.z = 0.06
        j.plugMat.color.setHex(c.color)
        j.ringMat.emissive.setHex(c.color)
        j.ringMat.emissiveIntensity = isDarkAux ? 0.1 : 1.15
      } else if (isHeldFrom && this.patchJacks[c.from]) {
        const j = this.patchJacks[c.from]
        j.plugGroup.visible = true
        j.plugGroup.position.z = 0.24
        j.plugMat.color.setHex(c.color)
        j.ringMat.emissive.setHex(0xffffff)
        j.ringMat.emissiveIntensity = 1.8
      }
      if (!isHeldTo && this.patchJacks[c.to]) {
        const j = this.patchJacks[c.to]
        j.plugGroup.visible = true
        j.plugGroup.position.z = 0.06
        j.plugMat.color.setHex(c.color)
        j.ringMat.emissive.setHex(c.color)
        j.ringMat.emissiveIntensity = isDarkAux ? 0.1 : 1.15
      } else if (isHeldTo && this.patchJacks[c.to]) {
        const j = this.patchJacks[c.to]
        j.plugGroup.visible = true
        j.plugGroup.position.z = 0.24
        j.plugMat.color.setHex(c.color)
        j.ringMat.emissive.setHex(0xffffff)
        j.ringMat.emissiveIntensity = 1.8
      }
    }

    if (patchKey !== this.lastPatchKey) {
      this.lastPatchKey = patchKey
      for (let i = 0; i < pb.cables.length; i++) {
        const c = pb.cables[i]
        const mesh = this.patchCableMeshes[i]
        if (!mesh) continue
        const pFrom = this.patchJackPos[c.from].clone()
        const pTo = this.patchJackPos[c.to].clone()
        const isHeldFrom = pb.holding?.cableId === c.id && pb.holding.end === 'from'
        const isHeldTo = pb.holding?.cableId === c.id && pb.holding.end === 'to'
        let curve: THREE.CatmullRomCurve3
        if (isHeldFrom) {
          // Dangle loosely outward & downward within bezel bounds
          const cx = THREE.MathUtils.clamp(pFrom.x * 0.55, -0.5, 0.5)
          curve = new THREE.CatmullRomCurve3([
            pTo,
            new THREE.Vector3(THREE.MathUtils.clamp(pTo.x * 0.72, -0.5, 0.5), pTo.y - 0.12, 0.56),
            new THREE.Vector3(cx, pFrom.y - 0.28, 0.62),
            new THREE.Vector3(THREE.MathUtils.clamp(pFrom.x * 0.42, -0.5, 0.5), pFrom.y - 0.52, 0.58),
          ])
        } else if (isHeldTo) {
          const cx = THREE.MathUtils.clamp(pTo.x * 0.55, -0.5, 0.5)
          curve = new THREE.CatmullRomCurve3([
            pFrom,
            new THREE.Vector3(THREE.MathUtils.clamp(pFrom.x * 0.72, -0.5, 0.5), pFrom.y - 0.12, 0.56),
            new THREE.Vector3(cx, pTo.y - 0.28, 0.62),
            new THREE.Vector3(THREE.MathUtils.clamp(pTo.x * 0.42, -0.5, 0.5), pTo.y - 0.52, 0.58),
          ])
        } else {
          const midX = THREE.MathUtils.clamp((pFrom.x + pTo.x) * 0.5, -0.5, 0.5)
          const dist = Math.hypot(pTo.x - pFrom.x, pTo.y - pFrom.y)
          const sagY = Math.min(pFrom.y, pTo.y) - 0.16 - dist * 0.1
          const bowZ = 0.48 + (c.id % 3) * 0.05
          curve = new THREE.CatmullRomCurve3([
            pFrom,
            new THREE.Vector3(THREE.MathUtils.clamp(pFrom.x * 0.8 + midX * 0.2, -0.5, 0.5), pFrom.y - 0.06, bowZ),
            new THREE.Vector3(midX, sagY, bowZ + 0.06),
            new THREE.Vector3(THREE.MathUtils.clamp(pTo.x * 0.8 + midX * 0.2, -0.5, 0.5), pTo.y - 0.06, bowZ),
            pTo,
          ])
        }
        const oldGeo = mesh.geometry
        mesh.geometry = new THREE.TubeGeometry(curve, 18, 0.036, 8, false)
        oldGeo.dispose()
      }
    }

    for (let i = 0; i < 3; i++) {
      const v = state.powerDist[i]
      this.powerFaderCarriages[i].position.y = -0.48 + v * 1.08
      this.powerFaderLedMats[i].emissiveIntensity = isDarkAux ? 0.06 : 0.7 + v * 1.4
    }

    // Interlocking exterior gears spin during unlock & deployment
    this.gearTop.rotation.z = state.hatch.gearAngle
    this.gearBot.rotation.z = -state.hatch.gearAngle
    this.gearPinion.rotation.z = -state.hatch.gearAngle * 1.333

    this.doorEdgeLed.emissive.setHex(state.auth.allUnlocked || state.hatch.open ? 0x39f27a : 0xffcf5c)
    this.doorEdgeLed.emissiveIntensity = state.hatch.open
      ? 0.5
      : 1.15 + Math.sin(performance.now() * 0.005) * 0.35

    // Exterior Passcode LCD & status LED
    const auth = state.auth
    const key = `${auth.passcodeInput}|${auth.passcodeOk}|${auth.passcodeErrorTimer > 0}`
    if (key !== this.lastPasscodeKey) {
      this.lastPasscodeKey = key
      this.passcodeDisplay.updatePasscodeDisplay(state)
    }
    this.passcodeLedMat.emissive.setHex(
      auth.passcodeOk ? 0x39f27a : auth.passcodeErrorTimer > 0 ? 0xff3b3b : 0xffcf5c,
    )
    this.passcodeLedMat.emissiveIntensity = auth.passcodeOk
      ? 2.0
      : auth.passcodeErrorTimer > 0
        ? 2.4
        : 0.9 + Math.sin(performance.now() * 0.006) * 0.35

    const isDark = state.powerState === 'DARK'

    // 4-gang toggles (weighted mechanical snap)
    for (let i = 0; i < 4; i++) {
      const on = state.toggles[i]
      const targetRot = on ? -0.58 : 0.58
      this.togglePivots[i].rotation.x += (targetRot - this.togglePivots[i].rotation.x) * Math.min(1, dt * 9.5)
      this.toggleLeds[i].emissiveIntensity = on ? 1.9 : 0.08
    }

    // Ignition & safety hood
    const coverTarget = state.safetyCoverOpen ? -1.42 : 0
    this.safetyCoverPivot.rotation.x += (coverTarget - this.safetyCoverPivot.rotation.x) * Math.min(1, dt * 14)
    const ignTarget = state.ignitionToggle ? -0.58 : 0.58
    this.ignitionPivot.rotation.x += (ignTarget - this.ignitionPivot.rotation.x) * Math.min(1, dt * 14)
    this.ignitionLed.emissive.setHex(
      state.powerState === 'READY' ? 0xffd166 : state.ignitionToggle ? 0x39f27a : 0xff4048,
    )
    this.ignitionLed.emissiveIntensity =
      state.powerState === 'READY'
        ? 1.4 + Math.sin(performance.now() * 0.01) * 0.6
        : state.ignitionToggle
          ? 1.9
          : 0.16

    // Dial, PSI fader, and crank
    this.dialKnobGroup.rotation.z = -state.dial.angle
    this.dialLedMat.emissive.setHex(state.dial.locked ? 0x39f27a : 0x38e8ff)
    this.dialLedMat.emissiveIntensity = isDark ? 0.05 : state.dial.locked ? 2.0 : 0.65

    this.pressureCarriage.position.y = -0.42 + state.pressure.value * 0.84
    this.pressureLedMat.emissive.setHex(
      state.pressure.value > 0.85 ? 0xff3b3b : state.pressure.inZone ? 0x39f27a : 0xffcf5c,
    )
    this.pressureLedMat.emissiveIntensity = isDark ? 0.05 : 1.6

    this.crankHubGroup.rotation.z = -state.crank.angle
    const litLeds = Math.round((state.crank.charge / 100) * 8)
    this.crankLedMats.forEach((m, i) => {
      m.emissiveIntensity = isDark ? 0.05 : i < litLeds ? 1.8 : 0.08
    })

    // Gearbox H-gate stick & shift lights
    const gb = state.gearbox
    this.gearStickPivot.position.set(gb.stickX * 0.45, gb.stickY * 0.45, 0.06)
    this.gearStickPivot.rotation.y = gb.stickX * 0.22
    this.gearStickPivot.rotation.x = -gb.stickY * 0.22
    this.gearBootRings.forEach((ring, i) => {
      const f = (i + 1) / 5
      ring.position.set(gb.stickX * 0.45 * f * 0.55, gb.stickY * 0.45 * f * 0.55, 0.06 + i * 0.05)
    })

    const rpmFrac = gb.engineRpm / 9000
    this.shiftLights.forEach((m, i) => {
      const thresh = 0.35 + i * 0.13
      m.emissiveIntensity = isDark ? 0.04 : rpmFrac >= thresh ? 2.0 : 0.08
    })
    for (const [g, m] of this.gearLeds.entries()) {
      m.emissiveIntensity = isDark ? 0.04 : gb.gear === g ? 2.2 : 0.08
    }
  }
}
