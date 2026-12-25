import * as THREE from 'three'
import { TOGGLE_LABELS } from '../core/constants.ts'
import type { CockpitState, GearPosition } from '../core/types.ts'
import {
  makeBezelBox,
  makeDetailedIgnition,
  makeDetailedToggle,
  makeJeweledLed,
  makePlate,
} from './parts.ts'
import {
  makeDialScaleTexture,
  makeDoorArmorTexture,
  makeHGatePlateTexture,
  makeLinearScaleTexture,
} from './textures.ts'

function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2
}

export class LeftDoor {
  readonly pivot = new THREE.Group()
  readonly gearGateLocal = new THREE.Group()
  readonly exteriorHitMesh: THREE.Mesh
  readonly innerGroup = new THREE.Group()

  private metalTex: THREE.CanvasTexture
  private hazardTex: THREE.CanvasTexture
  private hitTargets: THREE.Object3D[]

  private lockWheelGroup!: THREE.Group
  private doorEdgeLed!: THREE.MeshStandardMaterial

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

    this.exteriorHitMesh = this.buildDoorSlab()
    this.innerGroup.position.set(1.09, 0, -0.09)
    this.innerGroup.rotation.y = Math.PI
    this.pivot.add(this.innerGroup)

    this.buildSwitchBank()
    this.buildTuningAndCrank()
    this.buildGearbox()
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

  private buildDoorSlab(): THREE.Mesh {
    const armorTex = makeDoorArmorTexture('L')
    const slabMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: armorTex,
      roughness: 0.48,
      metalness: 0.62,
    })
    const edgeMat = new THREE.MeshStandardMaterial({
      color: 0x3b4654,
      map: this.metalTex,
      roughness: 0.42,
      metalness: 0.72,
    })
    const slab = new THREE.Mesh(
      new THREE.BoxGeometry(2.18, 7.8, 0.16),
      [edgeMat, edgeMat, edgeMat, edgeMat, slabMat, edgeMat],
    )
    slab.position.set(1.09, 0, 0)
    this.pivot.add(slab)

    // Heavy armored hinge knuckles along left pivot edge
    const knuckleMat = new THREE.MeshStandardMaterial({ color: 0x677586, roughness: 0.28, metalness: 0.88 })
    for (const hy of [-2.8, 0, 2.8]) {
      const knuckle = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.62, 14), knuckleMat)
      knuckle.position.set(0, hy, 0.06)
      this.pivot.add(knuckle)
    }

    // Center seam LED indicator bar
    this.doorEdgeLed = new THREE.MeshStandardMaterial({
      color: 0x3a2810,
      emissive: 0xffcf5c,
      emissiveIntensity: 1.1,
    })
    const seamLed = new THREE.Mesh(new THREE.BoxGeometry(0.06, 2.4, 0.06), this.doorEdgeLed)
    seamLed.position.set(2.15, 0, 0.1)
    this.pivot.add(seamLed)

    // Heavy 4-spoke steel Hatch Lock Handwheel centered on seam
    this.lockWheelGroup = new THREE.Group()
    this.lockWheelGroup.position.set(2.18, -0.08, 0.22)
    const wheelMat = new THREE.MeshStandardMaterial({ color: 0xe63946, roughness: 0.34, metalness: 0.45 })
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.54, 0.065, 10, 28), wheelMat)
    this.lockWheelGroup.add(rim)
    const hub = new THREE.Mesh(
      new THREE.CylinderGeometry(0.18, 0.2, 0.18, 12),
      new THREE.MeshStandardMaterial({ color: 0xd9b355, roughness: 0.28, metalness: 0.88 }),
    )
    hub.rotation.x = Math.PI / 2
    this.lockWheelGroup.add(hub)
    for (let i = 0; i < 4; i++) {
      const spoke = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 1.02, 8), knuckleMat)
      spoke.rotation.z = (i * Math.PI) / 2 + Math.PI / 4
      this.lockWheelGroup.add(spoke)
    }
    this.pivot.add(this.lockWheelGroup)

    // Exterior clickable area covering left blast door & wheel
    return this.addHitBox(this.pivot, 'hatch-lock', 2.48, 7.6, 0.72, 1.24, 0, 0.2)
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

  update(dt: number, state: Readonly<CockpitState>): void {
    const p = easeInOutCubic(state.hatch.progress)
    // Open outward toward +Z and wrap cleanly around pilot at -150° (-2.62 rad)
    this.pivot.rotation.y = THREE.MathUtils.lerp(0, -2.62, p)
    this.lockWheelGroup.rotation.z = -state.hatch.wheelAngle
    this.doorEdgeLed.emissive.setHex(state.hatch.open ? 0x39f27a : 0xffcf5c)
    this.doorEdgeLed.emissiveIntensity = state.hatch.open ? 0.5 : 1.15 + Math.sin(performance.now() * 0.005) * 0.35

    const isDark = state.powerState === 'DARK'

    // 4-gang toggles
    for (let i = 0; i < 4; i++) {
      const on = state.toggles[i]
      const targetRot = on ? -0.58 : 0.58
      this.togglePivots[i].rotation.x += (targetRot - this.togglePivots[i].rotation.x) * Math.min(1, dt * 16)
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
