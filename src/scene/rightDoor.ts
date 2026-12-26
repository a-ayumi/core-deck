import * as THREE from 'three'
import { CORES, REVOLVER_CHAMBERS } from '../core/constants.ts'
import type { CockpitEvent, CockpitState } from '../core/types.ts'
import {
  addScrewRow,
  makeGeometricSigil,
  makeHydraulicPipe,
  makeSpurGear,
  makeStencilDecal,
  makeVentLouver,
  makeWireBundle,
} from './greebles.ts'
import {
  addPanelEdges,
  makeBezelBox,
  makeDetailedToggle,
  makeDetailedTrigger,
  makeJeweledLed,
  makePlate,
} from './parts.ts'
import {
  makeChamferedBox,
  makeSculptedClampClaw,
  makeSculptedHyperBlade,
  makeSculptedRevolverHammer,
  makeSculptedRevolverShroud,
} from './sculpted.ts'
import { DynamicDisplay, makeDoorArmorTexture } from './textures.ts'

interface SpentCasing {
  mesh: THREE.Mesh
  vel: THREE.Vector3
  rotVel: THREE.Vector3
  life: number
}

const CHAMBER_STEP = (Math.PI * 2) / REVOLVER_CHAMBERS

function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2
}

function heavyDoorEase(progress: number): number {
  if (progress <= 0.22) return 0
  return easeInOutCubic(Math.min(1, (progress - 0.22) / 0.78))
}

export class RightDoor {
  readonly pivot = new THREE.Group()
  readonly innerGroup = new THREE.Group()

  private metalTex: THREE.CanvasTexture
  private hazardTex: THREE.CanvasTexture
  private hitTargets: THREE.Object3D[]
  private doorEdgeLed!: THREE.MeshStandardMaterial

  // Exterior gears, retina scanner & geometric sigil
  private gearTop!: THREE.Group
  private gearBot!: THREE.Group
  private gearPinion!: THREE.Group
  private retinaDisplay = new DynamicDisplay(256, 256, false)
  private retinaRingGroup!: THREE.Group
  private retinaLedMat!: THREE.MeshStandardMaterial
  private sigilGroup!: THREE.Group
  private sigilGlowMat!: THREE.MeshStandardMaterial
  private sigilSocketRingMat!: THREE.MeshStandardMaterial
  private sigilLedMat!: THREE.MeshStandardMaterial
  private lastRetinaUpdate = 0

  // Sword pedestal refs
  private swordGroup!: THREE.Group
  private swordBladeCoreMat!: THREE.MeshStandardMaterial
  private swordGuardGlowMat!: THREE.MeshStandardMaterial
  private swordClampL!: THREE.Group
  private swordClampR!: THREE.Group
  private swordPedestalStrips: THREE.MeshStandardMaterial[] = []
  private swordAuraLight!: THREE.PointLight

  // Revolver refs
  private cranePivot!: THREE.Group
  private cylinderSpinGroup!: THREE.Group
  private chamberShellMeshes: THREE.Group[] = []
  private chamberBodyMats: THREE.MeshStandardMaterial[] = []
  private chamberPrimerMats: THREE.MeshStandardMaterial[] = []
  private revolverStatusLeds: THREE.MeshStandardMaterial[] = []
  private swingLedMat!: THREE.MeshStandardMaterial
  private swingLeverPivot!: THREE.Group
  private hammerPivot!: THREE.Group
  private triggerPivot!: THREE.Group
  private muzzleFlashMesh!: THREE.Mesh
  private muzzleFlashLight!: THREE.PointLight
  private spinBlurRingMat!: THREE.MeshBasicMaterial
  private triggerPull = 0

  private casings: SpentCasing[] = []
  private time = 0

  // Star Wars Wrap-Around Right Extension Wing (Weapon arming toggles + Turbo-Laser Cannon trigger)
  private extPivot = new THREE.Group()
  private weaponTogglePivots: THREE.Group[] = []
  private weaponToggleLeds: THREE.MeshStandardMaterial[] = []
  private cannonBtnMesh!: THREE.Mesh
  private cannonBtnMat!: THREE.MeshStandardMaterial
  private cannonBars: THREE.MeshStandardMaterial[] = []

  constructor(
    hitTargets: THREE.Object3D[],
    metalTex: THREE.CanvasTexture,
    hazardTex: THREE.CanvasTexture,
  ) {
    this.hitTargets = hitTargets
    this.metalTex = metalTex
    this.hazardTex = hazardTex

    this.pivot.position.set(2.18, 0, 0.82)
    this.buildDoorSlab()
    this.buildRetinaScanner()
    this.buildSigilSocket()

    this.innerGroup.position.set(-1.09, 0, -0.09)
    this.innerGroup.rotation.y = Math.PI
    this.pivot.add(this.innerGroup)

    this.buildSwordPedestal()
    this.buildRevolverBay()
    this.buildInteriorClutter()
    this.buildRightExtension()
    this.buildCasingsPool()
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

  private makeMetalMat(color = 0x526070, roughness = 0.42, metalness = 0.62): THREE.MeshStandardMaterial {
    return new THREE.MeshStandardMaterial({
      color,
      map: this.metalTex,
      roughness,
      metalness,
    })
  }

  private buildDoorSlab(): void {
    const armorTex = makeDoorArmorTexture('R')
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
    slab.position.set(-1.09, 0, 0)
    addPanelEdges(slab, 0x06090e, 0.85)
    this.pivot.add(slab)

    const knuckleMat = new THREE.MeshStandardMaterial({ color: 0x5c6876, roughness: 0.44, metalness: 0.76 })
    for (const hy of [-2.8, 0, 2.8]) {
      const knuckle = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.64, 14), knuckleMat)
      knuckle.position.set(0, hy, 0.06)
      this.pivot.add(knuckle)
    }

    // Offset interlocking blast-door teeth along center seam (fit tightly between LeftDoor teeth!)
    const toothMat = new THREE.MeshStandardMaterial({ color: 0x434f5d, roughness: 0.54, metalness: 0.68 })
    const hazardMat = new THREE.MeshStandardMaterial({ map: this.hazardTex, roughness: 0.62 })
    for (const ty of [1.05, -1.05]) {
      const tooth = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.74, 0.24), toothMat)
      tooth.position.set(-2.22, ty, 0.06)
      addPanelEdges(tooth, 0x070a0f, 0.8)
      this.pivot.add(tooth)
      const cap = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.66, 0.26), hazardMat)
      cap.position.set(-2.36, ty, 0.07)
      this.pivot.add(cap)
    }

    // Large exposed interlocking spur gears on exterior seam (tooth-to-tooth meshing at x=0!)
    this.gearTop = makeSpurGear(0.52, 12, 0.14, 0x6d7d8f, 0.86)
    this.gearTop.position.set(-1.61, 2.95, 0.18)
    this.pivot.add(this.gearTop)

    this.gearBot = makeSpurGear(0.52, 12, 0.14, 0x9b7e48, 0.86)
    this.gearBot.position.set(-1.61, -2.95, 0.18)
    this.pivot.add(this.gearBot)

    this.gearPinion = makeSpurGear(0.32, 9, 0.14, 0xd9b355, 0.9)
    this.gearPinion.position.set(-0.84, -2.52, 0.18)
    this.pivot.add(this.gearPinion)

    // Exterior hydraulic pipes, screws, and stencils
    this.pivot.add(
      makeHydraulicPipe(
        [
          new THREE.Vector3(-0.22, 3.6, 0.14),
          new THREE.Vector3(-0.22, 1.9, 0.14),
          new THREE.Vector3(-0.42, 1.65, 0.14),
        ],
        0.044,
        0x708294,
      ),
    )
    this.pivot.add(
      makeWireBundle(
        [
          new THREE.Vector3(-0.22, -1.9, 0.13),
          new THREE.Vector3(-0.22, -2.9, 0.13),
          new THREE.Vector3(-1.02, -3.25, 0.13),
        ],
        [0x22e5ff, 0xffd166, 0xe63946],
        0.025,
      ),
    )

    addScrewRow(this.pivot, -1.88, 3.68, -0.24, 3.68, 0.095, 6, 0.028)
    addScrewRow(this.pivot, -1.88, -3.68, -0.24, -3.68, 0.095, 6, 0.028)

    const stencilTop = makeStencilDecal('BIOMETRIC // AUTH 02', 1.44, 0.24, '#38e8ff')
    stencilTop.position.set(-0.86, 3.44, 0.095)
    this.pivot.add(stencilTop)

    const stencilBot = makeStencilDecal('SIGIL SEAL // AUTH 03', 1.48, 0.24, '#ffd166')
    stencilBot.position.set(-0.86, -3.48, 0.095)
    this.pivot.add(stencilBot)

    this.doorEdgeLed = new THREE.MeshStandardMaterial({
      color: 0x3a2810,
      emissive: 0xffcf5c,
      emissiveIntensity: 1.1,
    })
    const seamLed = new THREE.Mesh(new THREE.BoxGeometry(0.06, 2.4, 0.06), this.doorEdgeLed)
    seamLed.position.set(-2.14, 0, 0.12)
    this.pivot.add(seamLed)
  }

  private buildRetinaScanner(): void {
    const unit = new THREE.Group()
    unit.position.set(-1.02, 1.48, 0.11)

    unit.add(makeBezelBox(1.56, 1.76, 0.16, 0x1a222c, 0x566475, this.metalTex, true))

    const hdr = makePlate('02 // RETINA SCAN', 1.18, 0.2, '#38e8ff', '#0f1820')
    hdr.position.set(-0.1, 0.7, 0.1)
    unit.add(hdr)

    const led = makeJeweledLed(0x3a2010, 0xffcf5c, 0.052)
    led.group.position.set(0.6, 0.7, 0.11)
    unit.add(led.group)
    this.retinaLedMat = led.mat

    // Protruding optical cylinder barrel
    const barrel = new THREE.Mesh(
      new THREE.CylinderGeometry(0.56, 0.6, 0.18, 28),
      new THREE.MeshStandardMaterial({ color: 0x26313e, roughness: 0.3, metalness: 0.88 }),
    )
    barrel.rotation.x = Math.PI / 2
    barrel.position.set(0, -0.1, 0.14)
    unit.add(barrel)

    // Rotating machined aperture ring
    this.retinaRingGroup = new THREE.Group()
    this.retinaRingGroup.position.set(0, -0.1, 0.24)
    const brassRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.52, 0.036, 8, 28),
      new THREE.MeshStandardMaterial({ color: 0xd9b355, roughness: 0.26, metalness: 0.9 }),
    )
    this.retinaRingGroup.add(brassRing)
    const tickMat = new THREE.MeshStandardMaterial({ color: 0x38e8ff, emissive: 0x22e5ff, emissiveIntensity: 0.8 })
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2
      const tick = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.1, 0.05), tickMat)
      tick.position.set(Math.cos(a) * 0.52, Math.sin(a) * 0.52, 0.02)
      tick.rotation.z = a + Math.PI / 2
      this.retinaRingGroup.add(tick)
    }
    unit.add(this.retinaRingGroup)

    // Live circular cornea/iris scanner display
    const lens = new THREE.Mesh(
      new THREE.CircleGeometry(0.47, 32),
      new THREE.MeshBasicMaterial({ map: this.retinaDisplay.texture }),
    )
    lens.position.set(0, -0.1, 0.24)
    unit.add(lens)

    this.addHitBox(unit, 'auth-retina', 1.62, 1.82, 0.62, 0, 0, 0.2)
    this.pivot.add(unit)
  }

  private buildSigilSocket(): void {
    const unit = new THREE.Group()
    unit.position.set(-1.02, -0.84, 0.11)

    unit.add(makeBezelBox(1.56, 2.24, 0.16, 0x1e202a, 0x6b5c42, this.metalTex, true))

    const hdr = makePlate('03 // SIGIL SEAL', 1.18, 0.2, '#ffd166', '#1b160d')
    hdr.position.set(-0.1, 0.94, 0.1)
    unit.add(hdr)

    const led = makeJeweledLed(0x3a2810, 0xffcf5c, 0.052)
    led.group.position.set(0.6, 0.94, 0.11)
    unit.add(led.group)
    this.sigilLedMat = led.mat

    // Recessed octagonal socket cavity in upper half
    const cavity = new THREE.Mesh(
      new THREE.CylinderGeometry(0.52, 0.52, 0.12, 8),
      new THREE.MeshStandardMaterial({ color: 0x090c11, roughness: 0.85, metalness: 0.35 }),
    )
    cavity.rotation.x = Math.PI / 2
    cavity.position.set(0, 0.28, 0.06)
    unit.add(cavity)

    this.sigilSocketRingMat = new THREE.MeshStandardMaterial({
      color: 0x4a3b18,
      emissive: 0xffd166,
      emissiveIntensity: 0.9,
    })
    const socketRing = new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.032, 8, 8), this.sigilSocketRingMat)
    socketRing.position.set(0, 0.28, 0.12)
    unit.add(socketRing)

    // Lower brass resting cradle for the unslotted sigil
    const cradle = new THREE.Mesh(
      new THREE.BoxGeometry(0.96, 0.12, 0.16),
      new THREE.MeshStandardMaterial({ color: 0x7c6438, roughness: 0.32, metalness: 0.84 }),
    )
    cradle.position.set(0, -0.96, 0.12)
    unit.add(cradle)

    // Mysterious sacred-geometry 3D Sigil artifact
    const built = makeGeometricSigil(0.42, 0xd9b355, 0x22e5ff)
    this.sigilGroup = built.group
    this.sigilGlowMat = built.glowMat
    this.sigilGroup.position.set(0, -0.58, 0.24)
    unit.add(this.sigilGroup)

    this.addHitBox(unit, 'auth-sigil', 1.62, 2.28, 0.68, 0, 0, 0.22)
    this.pivot.add(unit)
  }

  private buildInteriorClutter(): void {
    this.innerGroup.add(
      makeWireBundle(
        [
          new THREE.Vector3(1.0, 3.65, 0.08),
          new THREE.Vector3(1.0, 0.8, 0.12),
          new THREE.Vector3(1.0, -0.68, 0.12),
          new THREE.Vector3(1.0, -3.65, 0.08),
        ],
        [0x38bdf8, 0xffd166, 0xe63946],
        0.022,
      ),
    )

    this.innerGroup.add(
      makeHydraulicPipe(
        [
          new THREE.Vector3(-1.0, 3.65, 0.09),
          new THREE.Vector3(-1.0, 0.8, 0.11),
          new THREE.Vector3(-1.0, -0.68, 0.11),
          new THREE.Vector3(-1.0, -3.65, 0.09),
        ],
        0.036,
        0x708294,
      ),
    )

    const topVent = makeVentLouver(1.12, 0.2, 3)
    topVent.position.set(0.36, 3.74, 0.05)
    this.innerGroup.add(topVent)

    const topTag = makeStencilDecal('R-WING // ARMS', 0.72, 0.18, '#52ffea')
    topTag.position.set(-0.56, 3.74, 0.07)
    this.innerGroup.add(topTag)

    const midTag = makeStencilDecal('CAUTION: RECOIL // 6-CH', 1.24, 0.14, '#ffd166')
    midTag.position.set(0, -0.64, 0.08)
    this.innerGroup.add(midTag)

    const botVent = makeVentLouver(1.42, 0.14, 3)
    botVent.position.set(0, -3.84, 0.05)
    this.innerGroup.add(botVent)

    addScrewRow(this.innerGroup, -0.92, 3.64, 0.92, 3.64, 0.075, 7, 0.024)
    addScrewRow(this.innerGroup, -0.92, -0.66, 0.92, -0.66, 0.075, 7, 0.022)
    addScrewRow(this.innerGroup, -0.92, -3.78, 0.92, -3.78, 0.075, 7, 0.024)
  }

  private buildSwordPedestal(): void {
    const col = new THREE.Group()
    col.position.set(0, 1.56, 0.02)

    const backPanel = makeBezelBox(2.02, 4.18, 0.12, 0x1e252e, 0x4b5b6c, this.metalTex, true)
    col.add(backPanel)

    const topLbl = makePlate('BLADE DRIVE', 1.48, 0.24, '#52ffea', '#0e191c')
    topLbl.position.set(0, 1.88, 0.195)
    col.add(topLbl)

    // Twin vertical guide rails in upper scabbard slot
    const railMat = new THREE.MeshStandardMaterial({ color: 0x69788a, roughness: 0.3, metalness: 0.86 })
    for (const sx of [-0.54, 0.54]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.72, 0.14), railMat)
      rail.position.set(sx, 0.78, 0.12)
      col.add(rail)
    }

    // Sculpted Tactical Hyper-Blade (ExtrudeGeometry beveled blade with cutouts + LatheGeometry ergonomic grip!)
    const builtSword = makeSculptedHyperBlade()
    this.swordGroup = builtSword.group
    this.swordGroup.position.set(0, 1.32, 0.16)
    this.swordBladeCoreMat = builtSword.bladeCoreMat
    this.swordGuardGlowMat = builtSword.guardGlowMat
    col.add(this.swordGroup)

    // Armored lower altar pedestal housing (sits forward in Z to occlude blade cleanly)
    const ped = makeBezelBox(1.54, 1.92, 0.48, 0x2b3440, 0x566475, this.metalTex, true)
    ped.position.set(0, -1.04, 0.28)
    col.add(ped)

    const collar = new THREE.Mesh(
      new THREE.BoxGeometry(1.42, 0.16, 0.52),
      new THREE.MeshStandardMaterial({ map: this.hazardTex, roughness: 0.58 }),
    )
    collar.position.set(0, -0.06, 0.3)
    col.add(collar)

    const slit = new THREE.Mesh(
      new THREE.BoxGeometry(0.64, 0.08, 0.24),
      new THREE.MeshStandardMaterial({ color: 0x050709, roughness: 0.9 }),
    )
    slit.position.set(0, 0.03, 0.24)
    col.add(slit)

    // 6 horizontal glowing conduit bars
    for (let i = 0; i < 6; i++) {
      const m = new THREE.MeshStandardMaterial({
        color: 0x16262e,
        emissive: 0x38e8ff,
        emissiveIntensity: 0.1,
      })
      this.swordPedestalStrips.push(m)
      const bar = new THREE.Mesh(new THREE.BoxGeometry(1.08, 0.095, 0.05), m)
      bar.position.set(0, -1.68 + i * 0.24, 0.54)
      col.add(bar)
    }

    const pedLbl = makePlate('IGNITE LOCK', 1.18, 0.2, '#42ff88', '#0e1914')
    pedLbl.position.set(0, -1.86, 0.545)
    col.add(pedLbl)

    // Sculpted curved hydraulic talon locking claws (replaces blocky boxes!)
    this.swordClampL = makeSculptedClampClaw(-1)
    this.swordClampL.position.set(-0.62, 0.02, 0.38)
    col.add(this.swordClampL)

    this.swordClampR = makeSculptedClampClaw(1)
    this.swordClampR.position.set(0.62, 0.02, 0.38)
    col.add(this.swordClampR)

    this.swordAuraLight = new THREE.PointLight(0x22e5ff, 0, 5.5, 1.5)
    this.swordAuraLight.position.set(0, 0.2, 1.2)
    col.add(this.swordAuraLight)

    this.addHitBox(col, 'sword', 1.88, 3.9, 0.96, 0, 0.1, 0.34)
    this.innerGroup.add(col)
  }

  private buildRevolverBay(): void {
    const bay = new THREE.Group()
    bay.position.set(0, -2.28, 0.02)

    const backPlate = makeBezelBox(2.02, 3.04, 0.12, 0x242a34, 0x526070, this.metalTex, true)
    bay.add(backPlate)

    const title = makePlate('REVOLVER 6', 1.12, 0.2, '#ffd166', '#1a150e')
    title.position.set(-0.36, 1.32, 0.09)
    bay.add(title)

    // 6 jeweled chamber status LEDs
    for (let i = 0; i < REVOLVER_CHAMBERS; i++) {
      const led = makeJeweledLed(0x25282c, 0xffd166, 0.046)
      led.group.position.set(0.28 + i * 0.12, 1.32, 0.1)
      bay.add(led.group)
      this.revolverStatusLeds.push(led.mat)
    }

    // Recessed cylinder bay + sculpted polygonal barrel shroud + curved-spur hammer
    const housing = new THREE.Mesh(
      new THREE.BoxGeometry(1.76, 1.66, 0.22),
      new THREE.MeshStandardMaterial({ color: 0x10141a, roughness: 0.78, metalness: 0.42 }),
    )
    housing.position.set(0, 0.32, 0.04)
    bay.add(housing)

    const shroud = makeSculptedRevolverShroud(this.metalTex)
    shroud.position.set(0, 1.02, 0.32)
    bay.add(shroud)

    const muzzle = new THREE.Mesh(
      new THREE.CylinderGeometry(0.12, 0.12, 0.08, 16),
      new THREE.MeshStandardMaterial({ color: 0x050608, roughness: 0.9 }),
    )
    muzzle.rotation.x = Math.PI / 2
    muzzle.position.set(0, 1.02, 0.65)
    bay.add(muzzle)

    this.hammerPivot = new THREE.Group()
    this.hammerPivot.position.set(0, 0.9, 0.2)
    const hammer = makeSculptedRevolverHammer()
    hammer.position.set(0, 0.02, 0.04)
    this.hammerPivot.add(hammer)
    bay.add(this.hammerPivot)

    this.muzzleFlashMesh = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.42, 1),
      new THREE.MeshBasicMaterial({ color: 0xffb703, transparent: true, opacity: 0.88 }),
    )
    this.muzzleFlashMesh.position.set(0, 1.04, 0.88)
    this.muzzleFlashMesh.visible = false
    bay.add(this.muzzleFlashMesh)

    this.muzzleFlashLight = new THREE.PointLight(0xff8c2b, 0, 9, 1.4)
    this.muzzleFlashLight.position.set(0, 1.06, 1.25)
    bay.add(this.muzzleFlashLight)

    // Swinging crane pivot + fluted 6-chamber drum
    this.cranePivot = new THREE.Group()
    this.cranePivot.position.set(-0.62, 0.28, 0.22)

    const craneArm = new THREE.Mesh(
      new THREE.BoxGeometry(0.66, 0.14, 0.14),
      this.makeMetalMat(0x707d8c, 0.28, 0.88),
    )
    craneArm.position.set(0.32, -0.58, 0.14)
    this.cranePivot.add(craneArm)

    this.cylinderSpinGroup = new THREE.Group()
    this.cylinderSpinGroup.position.set(0.62, 0, 0.18)

    const drumMat = new THREE.MeshStandardMaterial({ color: 0x627080, roughness: 0.24, metalness: 0.9 })
    const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.62, 0.44, 24), drumMat)
    drum.rotation.x = Math.PI / 2
    this.cylinderSpinGroup.add(drum)

    // Outer scalloped flutes between chambers
    const fluteMat = new THREE.MeshStandardMaterial({ color: 0x2a333f, roughness: 0.45, metalness: 0.72 })
    for (let i = 0; i < REVOLVER_CHAMBERS; i++) {
      const a = Math.PI / 2 + i * CHAMBER_STEP + CHAMBER_STEP * 0.5
      const flute = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.08, 0.46), fluteMat)
      flute.position.set(Math.cos(a) * 0.59, Math.sin(a) * 0.59, 0.0)
      flute.rotation.z = a + Math.PI / 2
      this.cylinderSpinGroup.add(flute)
    }

    const pin = new THREE.Mesh(
      new THREE.CylinderGeometry(0.085, 0.085, 0.56, 12),
      new THREE.MeshStandardMaterial({ color: 0xe2ebf5, roughness: 0.18, metalness: 0.95 }),
    )
    pin.rotation.x = Math.PI / 2
    pin.position.z = 0.04
    this.cylinderSpinGroup.add(pin)

    for (let i = 0; i < REVOLVER_CHAMBERS; i++) {
      const a = Math.PI / 2 + i * CHAMBER_STEP
      const cx = Math.cos(a) * 0.37
      const cy = Math.sin(a) * 0.37

      const bore = new THREE.Mesh(
        new THREE.CylinderGeometry(0.125, 0.125, 0.46, 14),
        new THREE.MeshStandardMaterial({ color: 0x090c10, roughness: 0.88 }),
      )
      bore.rotation.x = Math.PI / 2
      bore.position.set(cx, cy, 0.01)
      this.cylinderSpinGroup.add(bore)

      const shellGroup = new THREE.Group()
      shellGroup.position.set(cx, cy, 0.23)

      const bodyMat = new THREE.MeshStandardMaterial({ color: 0xe3b34c, roughness: 0.22, metalness: 0.88 })
      this.chamberBodyMats.push(bodyMat)
      const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.115, 0.115, 0.075, 16), bodyMat)
      rim.rotation.x = Math.PI / 2
      shellGroup.add(rim)

      const primerMat = new THREE.MeshStandardMaterial({
        color: 0xffe066,
        emissive: 0xffb703,
        emissiveIntensity: 1.1,
      })
      this.chamberPrimerMats.push(primerMat)
      const primer = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.052, 0.09, 10), primerMat)
      primer.rotation.x = Math.PI / 2
      shellGroup.add(primer)

      this.chamberShellMeshes.push(shellGroup)
      this.cylinderSpinGroup.add(shellGroup)
    }

    this.spinBlurRingMat = new THREE.MeshBasicMaterial({
      color: 0xdcebf5,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
    const spinBlurRing = new THREE.Mesh(new THREE.RingGeometry(0.18, 0.62, 32), this.spinBlurRingMat)
    spinBlurRing.position.z = 0.255
    this.cylinderSpinGroup.add(spinBlurRing)

    this.addHitBox(this.cylinderSpinGroup, 'revolver-cylinder', 1.46, 1.46, 0.78, 0, 0, 0.14)
    this.cranePivot.add(this.cylinderSpinGroup)
    bay.add(this.cranePivot)

    // Bottom horizontal row of 3 crafted sub-controls: OPEN/LCK | LOAD/EJ | FIRE
    // 1. OPEN / LOCK thumb latch
    const swPanel = new THREE.Group()
    swPanel.position.set(-0.62, -1.04, 0.12)
    swPanel.add(makeBezelBox(0.58, 0.72, 0.14, 0x2e3744, 0x566475, this.metalTex, false))
    const swLed = makeJeweledLed(0x1d3024, 0x39f27a, 0.044)
    swLed.group.position.set(0, 0.22, 0.095)
    swPanel.add(swLed.group)
    this.swingLedMat = swLed.mat
    this.swingLeverPivot = new THREE.Group()
    this.swingLeverPivot.position.set(0, 0.02, 0.1)
    const latch = new THREE.Mesh(
      new THREE.BoxGeometry(0.32, 0.12, 0.16),
      new THREE.MeshStandardMaterial({ color: 0xcbd4df, roughness: 0.24, metalness: 0.9 }),
    )
    this.swingLeverPivot.add(latch)
    swPanel.add(this.swingLeverPivot)
    const swLbl = makePlate('OPEN', 0.5, 0.16, '#ffcf5c', '#18140d')
    swLbl.position.set(0, -0.24, 0.088)
    swPanel.add(swLbl)
    this.addHitBox(swPanel, 'revolver-swing', 0.68, 0.84, 0.62, 0, 0, 0.2)
    bay.add(swPanel)

    // 2. LOAD / EJECT brass rack
    const ammoPanel = new THREE.Group()
    ammoPanel.position.set(0, -1.04, 0.12)
    ammoPanel.add(makeBezelBox(0.6, 0.72, 0.14, 0x2c2820, 0x6b5c42, this.metalTex, false))
    const brassMat = new THREE.MeshStandardMaterial({ color: 0xe3b34c, roughness: 0.22, metalness: 0.9 })
    const tipMat = new THREE.MeshStandardMaterial({ color: 0xcd7f32, roughness: 0.28, metalness: 0.82 })
    for (let i = 0; i < 3; i++) {
      const rx = -0.15 + i * 0.15
      const casing = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.22, 10), brassMat)
      casing.position.set(rx, 0.05, 0.12)
      ammoPanel.add(casing)
      const cone = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.085, 10), tipMat)
      cone.position.set(rx, 0.2, 0.12)
      ammoPanel.add(cone)
    }
    const ammoLbl = makePlate('LOAD/EJ', 0.52, 0.16, '#ffd166', '#1c160c')
    ammoLbl.position.set(0, -0.24, 0.088)
    ammoPanel.add(ammoLbl)
    this.addHitBox(ammoPanel, 'revolver-ammo', 0.7, 0.84, 0.62, 0, 0, 0.2)
    bay.add(ammoPanel)

    // 3. Sculpted curved steel FIRE trigger inside trigger guard
    const firePanel = new THREE.Group()
    firePanel.position.set(0.62, -1.04, 0.12)
    firePanel.add(makeBezelBox(0.58, 0.72, 0.14, 0x331c1e, 0x7a3d42, this.metalTex, false))
    const trig = makeDetailedTrigger()
    trig.group.position.set(0, 0.06, 0.08)
    this.triggerPivot = trig.pivot
    firePanel.add(trig.group)
    const fireLbl = makePlate('FIRE', 0.5, 0.16, '#ff4d4d', '#1d1012')
    fireLbl.position.set(0, -0.24, 0.088)
    firePanel.add(fireLbl)
    this.addHitBox(firePanel, 'revolver-fire', 0.7, 0.86, 0.72, 0, 0, 0.24)
    bay.add(firePanel)

    this.innerGroup.add(bay)
  }

  private buildCasingsPool(): void {
    const geo = new THREE.CylinderGeometry(0.065, 0.065, 0.24, 10)
    const mat = new THREE.MeshStandardMaterial({ color: 0xe6b64c, roughness: 0.22, metalness: 0.9 })
    for (let i = 0; i < 12; i++) {
      const mesh = new THREE.Mesh(geo, mat)
      mesh.visible = false
      this.innerGroup.add(mesh)
      this.casings.push({
        mesh,
        vel: new THREE.Vector3(),
        rotVel: new THREE.Vector3(),
        life: 0,
      })
    }
  }

  private spawnEjectedCasings(count: number): void {
    let n = 0
    for (const c of this.casings) {
      if (c.life > 0) continue
      c.mesh.visible = true
      c.mesh.position.set(-0.5 + Math.random() * 0.4, -2.0 + Math.random() * 0.3, 0.68)
      c.vel.set(-1.4 - Math.random() * 2.2, 1.8 + Math.random() * 2.5, 2.2 + Math.random() * 2.0)
      c.rotVel.set(
        (Math.random() - 0.5) * 18,
        (Math.random() - 0.5) * 18,
        (Math.random() - 0.5) * 18,
      )
      c.life = 1.4 + Math.random() * 0.5
      n++
      if (n >= count) break
    }
  }

  private buildRightExtension(): void {
    // Angled wrap-around Star Wars starboard side console attached to outer edge of RightDoor!
    this.extPivot.position.set(1.1, 0, 0.02)

    const panel = new THREE.Group()
    panel.position.set(0.88, 0, 0)

    const backSlab = makeBezelBox(1.72, 7.56, 0.16, 0x202731, 0x4e5c6d, this.metalTex, true)
    panel.add(backSlab)

    // Upper Bay: 3-Gang Heavy Weapons Arming Toggles (LASER / ION / TORP)
    const armBay = new THREE.Group()
    armBay.position.set(0, 2.26, 0.1)
    armBay.add(makeBezelBox(1.52, 2.48, 0.12, 0x1d2029, 0x5c4b52, this.metalTex, true))
    const armHdr = makePlate('WEAPONS ARM', 1.24, 0.2, '#ff6b54', '#1d1212')
    armHdr.position.set(0, 1.04, 0.08)
    armBay.add(armHdr)

    const wLabels = ['LASER', 'ION', 'TORP']
    wLabels.forEach((lbl, idx) => {
      const sw = makeDetailedToggle(lbl, this.metalTex)
      sw.group.position.set(-0.44 + idx * 0.44, 0.18, 0.06)
      sw.group.scale.set(0.95, 0.95, 0.95)
      this.weaponTogglePivots.push(sw.pivot)
      this.weaponToggleLeds.push(sw.ledMat)
      this.addHitBox(sw.group, `weapon-toggle:${idx}`, 0.46, 1.12, 0.68, 0, 0, 0.24)
      armBay.add(sw.group)
    })

    const wNote = makeStencilDecal('LINKED FIRE // QUAD', 1.26, 0.18, '#ffd166')
    wNote.position.set(0, -0.84, 0.08)
    armBay.add(wNote)
    panel.add(armBay)

    // Middle Bay: Twin Turbo-Laser Cannon Fire Console (cannon-fire)
    const canBay = new THREE.Group()
    canBay.position.set(0, -0.26, 0.1)
    canBay.add(makeBezelBox(1.52, 2.26, 0.12, 0x241a1d, 0x7c4648, this.metalTex, true))
    const canHdr = makePlate('TURBOLASER', 1.24, 0.2, '#39f27a', '#101d15')
    canHdr.position.set(0, 0.94, 0.08)
    canBay.add(canHdr)

    // 4 Capacitor charge bars above trigger pad
    for (let i = 0; i < 4; i++) {
      const bm = new THREE.MeshStandardMaterial({
        color: 0x16241c,
        emissive: 0x39f27a,
        emissiveIntensity: 1.2,
      })
      this.cannonBars.push(bm)
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.12, 0.06), bm)
      bar.position.set(-0.45 + i * 0.3, 0.62, 0.08)
      canBay.add(bar)
    }

    // Large chamfered illuminated CANNON FIRE pad
    this.cannonBtnMat = new THREE.MeshStandardMaterial({
      color: 0x9c2020,
      emissive: 0xff3b30,
      emissiveIntensity: 1.1,
      roughness: 0.26,
      metalness: 0.22,
    })
    this.cannonBtnMesh = makeChamferedBox(1.06, 0.72, 0.2, 0.14, this.cannonBtnMat, 0.85)
    this.cannonBtnMesh.position.set(0, -0.06, 0.16)
    canBay.add(this.cannonBtnMesh)

    const fireTag = makePlate('FIRE CANNON', 0.96, 0.2, '#ffe082', '#240f10')
    fireTag.position.set(0, -0.78, 0.09)
    canBay.add(fireTag)

    this.addHitBox(canBay, 'cannon-fire', 1.48, 1.78, 0.78, 0, -0.08, 0.26)
    panel.add(canBay)

    // Lower Bay: Starboard Flank Louver, Wiring & Stencil
    const loVent = makeVentLouver(1.32, 0.78, 6)
    loVent.position.set(0, -2.18, 0.11)
    panel.add(loVent)
    const flankTag = makeStencilDecal('STBD FLANK // WEAPONS BUS', 1.46, 0.2, '#39f27a')
    flankTag.position.set(0, -3.12, 0.11)
    panel.add(flankTag)
    panel.add(
      makeWireBundle(
        [
          new THREE.Vector3(0.78, 3.4, 0.1),
          new THREE.Vector3(0.78, 0, 0.12),
          new THREE.Vector3(0.78, -3.4, 0.1),
        ],
        [0x39f27a, 0xffd166, 0xe63946],
        0.024,
      ),
    )

    this.extPivot.add(panel)
    this.innerGroup.add(this.extPivot)
  }

  handleEvent(event: CockpitEvent): void {
    switch (event.type) {
      case 'REVOLVER_FIRE':
        this.triggerPull = 1.0
        break
      case 'REVOLVER_DRY_FIRE':
        this.triggerPull = 0.85
        break
      case 'REVOLVER_EJECT':
        this.spawnEjectedCasings(event.count)
        break
    }
  }

  update(dt: number, state: Readonly<CockpitState>): void {
    this.time += dt
    const t = this.time

    const p = heavyDoorEase(state.hatch.progress)
    // Open into an ergonomic 2-segment wrap-around cockpit wall (+127° main + -26° inward side flank)
    this.pivot.rotation.y = THREE.MathUtils.lerp(0, 2.22, p)
    this.extPivot.visible = state.hatch.progress > 0.34
    this.extPivot.rotation.y = THREE.MathUtils.lerp(-1.4, -0.46, p)

    // Animate 3-gang weapon toggles & Turbo-Laser Cannon pad
    const isDarkWeap = state.powerState === 'DARK'
    for (let i = 0; i < 3; i++) {
      const on = state.weaponToggles[i]
      const targetRot = on ? -0.58 : 0.58
      this.weaponTogglePivots[i].rotation.x +=
        (targetRot - this.weaponTogglePivots[i].rotation.x) * Math.min(1, dt * 9.5)
      this.weaponToggleLeds[i].emissive.setHex(i === 2 ? 0xff444f : i === 1 ? 0x38e8ff : 0x39f27a)
      this.weaponToggleLeds[i].emissiveIntensity = isDarkWeap ? 0.06 : on ? 1.9 : 0.12
    }
    const modeCol = state.weaponToggles[2] ? 0xff444f : state.weaponToggles[1] ? 0x38e8ff : 0x39f27a
    this.cannonBtnMesh.position.z = 0.16 - state.cannonPulse * 0.08
    this.cannonBtnMat.emissive.setHex(state.cannonPulse > 0.2 ? 0xfff0aa : modeCol)
    this.cannonBtnMat.emissiveIntensity = isDarkWeap ? 0.12 : 0.9 + state.cannonPulse * 2.2
    this.cannonBars.forEach((m, i) => {
      m.emissive.setHex(modeCol)
      m.emissiveIntensity = isDarkWeap ? 0.05 : state.cannonPulse > 0.15 ? 2.4 : 0.9 + Math.sin(t * 6 - i) * 0.3
    })

    // Interlocking exterior gears counter-rotate against LeftDoor gears (half-tooth phase offset!)
    this.gearTop.rotation.z = -state.hatch.gearAngle + Math.PI / 12
    this.gearBot.rotation.z = state.hatch.gearAngle + Math.PI / 12
    this.gearPinion.rotation.z = -state.hatch.gearAngle * 1.333

    this.doorEdgeLed.emissive.setHex(state.auth.allUnlocked || state.hatch.open ? 0x39f27a : 0xffcf5c)
    this.doorEdgeLed.emissiveIntensity = state.hatch.open ? 0.5 : 1.15 + Math.sin(t * 5) * 0.35

    // Exterior Retina Scanner lens & rotating aperture
    const auth = state.auth
    if (state.hatch.progress < 0.7 && t - this.lastRetinaUpdate > 0.05) {
      this.lastRetinaUpdate = t
      this.retinaDisplay.updateRetinaDisplay(state, t)
    }
    this.retinaRingGroup.rotation.z += dt * (auth.retinaScanning ? 2.8 : auth.retinaOk ? 0.25 : 0.45)
    this.retinaLedMat.emissive.setHex(
      auth.retinaOk ? 0x39f27a : auth.retinaScanning ? 0x22e5ff : 0xffcf5c,
    )
    this.retinaLedMat.emissiveIntensity = auth.retinaOk
      ? 2.0
      : auth.retinaScanning
        ? 1.6 + Math.sin(t * 18) * 0.6
        : 0.9 + Math.sin(t * 5) * 0.3

    // Exterior Geometric Sigil docking & socket glow
    const sp = easeInOutCubic(auth.sigilProgress)
    this.sigilGroup.position.set(
      0,
      THREE.MathUtils.lerp(-0.58, 0.28, sp),
      THREE.MathUtils.lerp(0.24, 0.11, sp) + Math.sin(sp * Math.PI) * 0.14,
    )
    this.sigilGroup.rotation.z = auth.sigilInserted ? auth.sigilAngle : Math.sin(t * 1.6) * 0.25
    this.sigilGlowMat.emissive.setHex(auth.sigilProgress >= 0.99 ? 0x39f27a : 0x22e5ff)
    this.sigilGlowMat.emissiveIntensity = auth.sigilProgress >= 0.99 ? 2.2 : 1.0 + Math.sin(t * 4) * 0.35
    this.sigilSocketRingMat.emissive.setHex(auth.sigilProgress >= 0.99 ? 0x39f27a : 0xffd166)
    this.sigilSocketRingMat.emissiveIntensity = auth.sigilProgress >= 0.99 ? 2.0 : 0.8 + Math.sin(t * 5) * 0.3
    this.sigilLedMat.emissive.setHex(auth.sigilInserted ? 0x39f27a : 0xffcf5c)
    this.sigilLedMat.emissiveIntensity = auth.sigilInserted ? 2.0 : 0.9 + Math.sin(t * 5) * 0.3

    const isDark = state.powerState === 'DARK'
    const core = state.coreSlot.insertedCoreId ? CORES[state.coreSlot.insertedCoreId] : null
    const coreColor = core ? core.primaryColor : 0x22e5ff

    // Sword pedestal
    const sw = state.sword
    this.swordGroup.position.y = THREE.MathUtils.lerp(1.32, -0.02, sw.depth)
    const surgeFrac = Math.min(1, sw.surgeTimer / 1.6)
    const bladeCol = surgeFrac > 0 ? 0x9afff7 : sw.locked ? 0x42ff88 : coreColor
    this.swordBladeCoreMat.color.setHex(bladeCol)
    this.swordBladeCoreMat.emissive.setHex(bladeCol)
    this.swordBladeCoreMat.emissiveIntensity = surgeFrac > 0 ? 2.6 + Math.sin(t * 28) * 0.6 : sw.locked ? 1.8 : 0.75
    this.swordGuardGlowMat.emissive.setHex(bladeCol)
    this.swordGuardGlowMat.emissiveIntensity = surgeFrac > 0 ? 2.5 : sw.locked ? 1.7 : 0.55

    this.swordClampL.rotation.z = THREE.MathUtils.lerp(0.55, -0.32, sw.clampProgress)
    this.swordClampR.rotation.z = THREE.MathUtils.lerp(-0.55, 0.32, sw.clampProgress)

    this.swordPedestalStrips.forEach((m, i) => {
      m.emissive.setHex(bladeCol)
      const lit = sw.locked || sw.depth > (i + 1) / 7
      const wave = sw.locked ? 0.75 + 0.25 * Math.sin(t * 8 - i * 0.7) : 1
      m.emissiveIntensity = isDark && !sw.locked ? 0.04 : lit ? (1.2 + surgeFrac * 1.4) * wave : 0.08
    })
    this.swordAuraLight.color.setHex(bladeCol)
    this.swordAuraLight.intensity = surgeFrac > 0 ? 2.6 : sw.locked ? 1.2 : 0.15

    // Revolver
    const rev = state.revolver
    this.cranePivot.rotation.y = -rev.openProgress * 0.92
    this.cranePivot.position.x = -0.62 - rev.openProgress * 0.28
    this.cranePivot.position.z = 0.22 + rev.openProgress * 0.34
    this.cylinderSpinGroup.rotation.z = rev.cylinderAngle
    const blurFrac = Math.max(0, Math.min(1, (Math.abs(rev.spinVelocity) - 10) / 36))
    this.spinBlurRingMat.opacity = blurFrac * 0.42

    for (let i = 0; i < REVOLVER_CHAMBERS; i++) {
      const ch = rev.chambers[i]
      const shell = this.chamberShellMeshes[i]
      const bodyMat = this.chamberBodyMats[i]
      const primerMat = this.chamberPrimerMats[i]
      const led = this.revolverStatusLeds[i]

      if (ch === 'empty') {
        shell.visible = false
        led.emissive.setHex(0x3a4a58)
        led.emissiveIntensity = 0.08
      } else if (ch === 'loaded') {
        shell.visible = true
        bodyMat.color.setHex(0xe5b84d)
        primerMat.color.setHex(0xffe066)
        primerMat.emissive.setHex(0xffb703)
        primerMat.emissiveIntensity = 1.1
        led.emissive.setHex(i === rev.activeIndex ? 0x42ff88 : 0xffd166)
        led.emissiveIntensity = isDark ? 0.35 : 1.7
      } else {
        shell.visible = true
        bodyMat.color.setHex(0x6e4a32)
        primerMat.color.setHex(0x322620)
        primerMat.emissive.setHex(0x110c0a)
        primerMat.emissiveIntensity = 0
        led.emissive.setHex(0xff4a42)
        led.emissiveIntensity = isDark ? 0.15 : 0.75
      }
    }

    this.swingLedMat.emissive.setHex(rev.open ? 0xffcf5c : 0x39f27a)
    this.swingLedMat.emissiveIntensity = rev.open ? 1.5 + Math.sin(t * 10) * 0.5 : 1.1
    this.swingLeverPivot.rotation.z = THREE.MathUtils.lerp(0, -0.58, rev.openProgress)

    this.hammerPivot.rotation.x = -rev.hammerCock * 0.85
    this.triggerPull = Math.max(0, this.triggerPull - dt * 6.5)
    this.triggerPivot.rotation.x = this.triggerPull * 0.52

    const flash = rev.muzzleFlash
    this.muzzleFlashMesh.visible = flash > 0.05
    if (flash > 0.05) {
      const s = 0.6 + flash * 1.15
      this.muzzleFlashMesh.scale.set(s, s, s * 1.35)
      this.muzzleFlashMesh.rotation.z = t * 24
    }
    this.muzzleFlashLight.intensity = flash * 4.2

    // Flying spent brass casings
    for (const c of this.casings) {
      if (c.life <= 0) continue
      c.life -= dt
      c.vel.y -= 9.5 * dt
      c.mesh.position.addScaledVector(c.vel, dt)
      c.mesh.rotation.x += c.rotVel.x * dt
      c.mesh.rotation.y += c.rotVel.y * dt
      c.mesh.rotation.z += c.rotVel.z * dt
      if (c.life <= 0) c.mesh.visible = false
    }
  }
}
