import * as THREE from 'three'
import { CORES, GEAR_POSITIONS, REVOLVER_CHAMBERS } from '../core/constants.ts'
import type { CockpitEvent, CockpitState, GearPosition } from '../core/types.ts'
import { DynamicDisplay, makeHGatePlateTexture, makeLabelTexture } from './textures.ts'

interface SpentCasing {
  mesh: THREE.Mesh
  vel: THREE.Vector3
  rotVel: THREE.Vector3
  life: number
}

const CHAMBER_STEP = (Math.PI * 2) / REVOLVER_CHAMBERS

export class ArmsDeck {
  readonly root = new THREE.Group()
  gearHitMesh!: THREE.Mesh
  readonly gearGateLocal = new THREE.Group()

  private hitTargets: THREE.Object3D[]
  private metalTex: THREE.CanvasTexture
  private hazardTex: THREE.CanvasTexture
  private armsHUD = new DynamicDisplay(512, 256, true)

  // Hangar target drone + slash beam
  private targetDronePivot!: THREE.Group
  private targetDroneCoreMat!: THREE.MeshStandardMaterial
  private droneRecoil = 0
  private slashBeamMesh!: THREE.Mesh
  private slashBeamMat!: THREE.MeshBasicMaterial

  // Gearbox refs
  private gearStickPivot!: THREE.Group
  private gearBootRings: THREE.Mesh[] = []
  private shiftLights: THREE.MeshStandardMaterial[] = []
  private gearLeds = new Map<GearPosition, THREE.MeshStandardMaterial>()

  // Sword refs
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
  private triggerPull = 0

  // Spent shell casing pool
  private casings: SpentCasing[] = []
  private lastHudUpdate = 0
  private time = 0

  constructor(
    hitTargets: THREE.Object3D[],
    metalTex: THREE.CanvasTexture,
    hazardTex: THREE.CanvasTexture,
    deckOffsetX: number,
  ) {
    this.hitTargets = hitTargets
    this.metalTex = metalTex
    this.hazardTex = hazardTex
    this.root.position.set(deckOffsetX, 0, 0)

    this.buildFrameAndCanopy()
    this.buildGearbox()
    this.buildSwordPedestal()
    this.buildRevolverBay()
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
    const geo = new THREE.BoxGeometry(w, h, d)
    const mat = new THREE.MeshBasicMaterial({
      visible: false,
      transparent: true,
      opacity: 0,
    })
    const m = new THREE.Mesh(geo, mat)
    m.position.set(x, y, z)
    m.userData.controlId = controlId
    parent.add(m)
    this.hitTargets.push(m)
    return m
  }

  private makeMetalMat(color = 0x526070, roughness = 0.44, metalness = 0.56): THREE.MeshStandardMaterial {
    return new THREE.MeshStandardMaterial({
      color,
      map: this.metalTex,
      roughness,
      metalness,
    })
  }

  private makePlate(text: string, w: number, h: number, accent = '#ffd166', bg = '#1a1e24'): THREE.Mesh {
    const tex = makeLabelTexture(text, accent, bg)
    return new THREE.Mesh(
      new THREE.PlaneGeometry(w, h),
      new THREE.MeshStandardMaterial({ map: tex, roughness: 0.5, metalness: 0.2 }),
    )
  }

  private buildFrameAndCanopy(): void {
    const frameMat = this.makeMetalMat(0x2d333b, 0.56, 0.68)
    const trimMat = this.makeMetalMat(0x47515e, 0.38, 0.82)

    // Lower chassis body matching MAIN deck height
    const chassis = new THREE.Mesh(new THREE.BoxGeometry(4.24, 5.45, 0.9), frameMat)
    chassis.position.set(0, -1.32, -0.45)
    chassis.receiveShadow = true
    this.root.add(chassis)

    // Top, bottom, and left-column bay dividers (leaving right column open vertically for full-height sword!)
    const fullBarsY = [1.42, -3.96]
    for (const dy of fullBarsY) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(4.32, 0.11, 0.28), trimMat)
      bar.position.set(0, dy, 0.12)
      this.root.add(bar)
    }
    const midDivider = new THREE.Mesh(new THREE.BoxGeometry(2.62, 0.11, 0.28), trimMat)
    midDivider.position.set(-0.78, -1.26, 0.12)
    this.root.add(midDivider)

    // Vertical divider separating Gearbox/Revolver from Sword Pedestal
    const vertDiv = new THREE.Mesh(new THREE.BoxGeometry(0.11, 5.38, 0.28), trimMat)
    vertDiv.position.set(0.52, -1.28, 0.12)
    this.root.add(vertDiv)

    // Right outer structural armored pillar
    const pillarR = new THREE.Mesh(new THREE.BoxGeometry(0.32, 8.2, 0.95), trimMat)
    pillarR.position.set(2.14, 0.05, 0.04)
    this.root.add(pillarR)

    // Top overhead canopy arch
    const topArch = new THREE.Mesh(new THREE.BoxGeometry(4.64, 0.5, 1.25), trimMat)
    topArch.position.set(0, 3.92, 0.15)
    this.root.add(topArch)

    // Canopy glass & live tactical HUD
    const canopyGlass = new THREE.Mesh(
      new THREE.PlaneGeometry(4.02, 2.34),
      new THREE.MeshPhysicalMaterial({
        color: 0x99d8ff,
        transparent: true,
        opacity: 0.08,
        roughness: 0.08,
        metalness: 0.1,
      }),
    )
    canopyGlass.position.set(0, 2.6, -0.26)
    this.root.add(canopyGlass)

    const hudMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(3.86, 1.98),
      new THREE.MeshBasicMaterial({
        map: this.armsHUD.texture,
        transparent: true,
        depthWrite: false,
      }),
    )
    hudMesh.position.set(0, 2.62, -0.18)
    this.root.add(hudMesh)

    // Diagonal 3D Energy Slash Beam across right canopy
    this.slashBeamMat = new THREE.MeshBasicMaterial({
      color: 0x7afff5,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    })
    this.slashBeamMesh = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 0.24), this.slashBeamMat)
    this.slashBeamMesh.position.set(0, 2.6, -0.12)
    this.slashBeamMesh.rotation.z = 0.42
    this.root.add(this.slashBeamMesh)

    // Shooting Target Drone visible through right canopy (flashes & kicks back on fire/surge!)
    this.targetDronePivot = new THREE.Group()
    this.targetDronePivot.position.set(0, 3.65, -7.8)
    const arm = new THREE.Mesh(
      new THREE.BoxGeometry(0.14, 1.15, 0.14),
      new THREE.MeshStandardMaterial({ color: 0x45505e, roughness: 0.45, metalness: 0.7 }),
    )
    arm.position.y = -0.58
    this.targetDronePivot.add(arm)

    const plate = new THREE.Mesh(
      new THREE.CylinderGeometry(0.82, 0.82, 0.18, 20),
      new THREE.MeshStandardMaterial({ color: 0x2a333e, roughness: 0.5, metalness: 0.65 }),
    )
    plate.rotation.x = Math.PI / 2
    plate.position.y = -1.05
    this.targetDronePivot.add(plate)

    const outerRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.62, 0.06, 8, 24),
      new THREE.MeshStandardMaterial({ color: 0xffd166, emissive: 0xffa600, emissiveIntensity: 0.6 }),
    )
    outerRing.position.set(0, -1.05, 0.11)
    this.targetDronePivot.add(outerRing)

    this.targetDroneCoreMat = new THREE.MeshStandardMaterial({
      color: 0xff5a36,
      emissive: 0xff3b30,
      emissiveIntensity: 0.9,
    })
    const bullseye = new THREE.Mesh(new THREE.SphereGeometry(0.24, 14, 14), this.targetDroneCoreMat)
    bullseye.position.set(0, -1.05, 0.12)
    this.targetDronePivot.add(bullseye)

    this.root.add(this.targetDronePivot)
  }

  private buildGearbox(): void {
    const bay = new THREE.Group()
    bay.position.set(-0.78, 0.08, 0.06)

    const housing = new THREE.Mesh(
      new THREE.BoxGeometry(2.34, 2.44, 0.24),
      this.makeMetalMat(0x282f38, 0.48, 0.68),
    )
    bay.add(housing)

    const title = this.makePlate('H-GATE 5MT', 1.38, 0.22, '#ffcf5c', '#18140d')
    title.position.set(-0.34, 1.02, 0.13)
    bay.add(title)

    // 5-LED RPM Shift-Light bar (top right)
    const lightColors = [0x39f27a, 0x39f27a, 0xffd166, 0xff8c2b, 0xff3038]
    for (let i = 0; i < 5; i++) {
      const m = new THREE.MeshStandardMaterial({
        color: 0x20262c,
        emissive: lightColors[i],
        emissiveIntensity: 0.08,
      })
      this.shiftLights.push(m)
      const led = new THREE.Mesh(new THREE.SphereGeometry(0.06, 10, 10), m)
      led.position.set(0.46 + i * 0.145, 1.02, 0.14)
      bay.add(led)
    }

    // Billet aluminum H-gate plate
    this.gearGateLocal.position.set(0, -0.06, 0.15)
    const hTex = makeHGatePlateTexture()
    const plate = new THREE.Mesh(
      new THREE.BoxGeometry(1.94, 1.84, 0.08),
      new THREE.MeshStandardMaterial({ map: hTex, roughness: 0.34, metalness: 0.68 }),
    )
    this.gearGateLocal.add(plate)

    // Indicator LEDs next to each gear label
    const ledPositions: Array<[GearPosition, number, number, number]> = [
      ['1', -0.48, 0.8, 0x39f27a],
      ['3', 0, 0.8, 0x39f27a],
      ['5', 0.48, 0.8, 0xff3b3b],
      ['2', -0.48, -0.8, 0x39f27a],
      ['4', 0, -0.8, 0x39f27a],
      ['R', 0.48, -0.8, 0xff444f],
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

    // Corrugated boot collar rings (stretch visually beneath shaft)
    const bootMat = new THREE.MeshStandardMaterial({ color: 0x1a1d22, roughness: 0.82, metalness: 0.1 })
    for (let i = 0; i < 3; i++) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.18 - i * 0.03, 0.04, 8, 18), bootMat)
      ring.position.set(0, 0, 0.06 + i * 0.06)
      this.gearGateLocal.add(ring)
      this.gearBootRings.push(ring)
    }

    // Weighted shift stick + red-capped sport knob
    this.gearStickPivot = new THREE.Group()
    this.gearStickPivot.position.set(0, 0, 0.06)

    const shaft = new THREE.Mesh(
      new THREE.CylinderGeometry(0.048, 0.058, 0.56, 12),
      new THREE.MeshStandardMaterial({ color: 0xdbe5ef, roughness: 0.18, metalness: 0.94 }),
    )
    shaft.rotation.x = Math.PI / 2
    shaft.position.z = 0.28
    this.gearStickPivot.add(shaft)

    const knob = new THREE.Mesh(
      new THREE.SphereGeometry(0.19, 18, 18),
      new THREE.MeshStandardMaterial({ color: 0x22262e, roughness: 0.35, metalness: 0.35 }),
    )
    knob.position.z = 0.58
    this.gearStickPivot.add(knob)

    const knobCap = new THREE.Mesh(
      new THREE.CylinderGeometry(0.11, 0.125, 0.05, 16),
      new THREE.MeshStandardMaterial({
        color: 0xd9262e,
        emissive: 0xaa141a,
        emissiveIntensity: 0.4,
        roughness: 0.28,
        metalness: 0.3,
      }),
    )
    knobCap.rotation.x = Math.PI / 2
    knobCap.position.z = 0.755
    this.gearStickPivot.add(knobCap)

    this.gearGateLocal.add(this.gearStickPivot)

    this.gearHitMesh = this.addHitBox(this.gearGateLocal, 'gear-stick', 2.08, 1.98, 0.96, 0, 0, 0.44)
    bay.add(this.gearGateLocal)
    this.root.add(bay)
  }

  private buildSwordPedestal(): void {
    const col = new THREE.Group()
    col.position.set(1.26, -1.26, 0.06)

    // Back recessed slot bay spanning full height of column
    const backWall = new THREE.Mesh(
      new THREE.BoxGeometry(1.36, 5.14, 0.18),
      this.makeMetalMat(0x1f252d, 0.55, 0.65),
    )
    backWall.position.set(0, 0, -0.02)
    col.add(backWall)

    const topLabel = this.makePlate('BLADE DRIVE', 1.18, 0.22, '#52ffea', '#0e191c')
    topLabel.position.set(0, 2.38, 0.14)
    col.add(topLabel)

    // Vertical guide rails on upper chamber
    const railMat = this.makeMetalMat(0x526070, 0.35, 0.8)
    for (const sx of [-0.46, 0.46]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.08, 2.5, 0.16), railMat)
      rail.position.set(sx, 1.0, 0.14)
      col.add(rail)
    }

    // 3D Ignition Sword (slides straight down INTO the armored pedestal cavity!)
    this.swordGroup = new THREE.Group()
    this.swordGroup.position.set(0, 1.55, 0.18)

    // Double-edged beveled blade (extends downward from crossguard)
    const bladeGeo = new THREE.BoxGeometry(0.32, 2.1, 0.07)
    const bladeSteel = new THREE.Mesh(
      bladeGeo,
      new THREE.MeshStandardMaterial({ color: 0xd4e2ee, roughness: 0.16, metalness: 0.94 }),
    )
    bladeSteel.position.set(0, -1.06, 0)
    this.swordGroup.add(bladeSteel)

    // Tapered blade tip
    const tip = new THREE.Mesh(
      new THREE.ConeGeometry(0.22, 0.48, 4),
      new THREE.MeshStandardMaterial({ color: 0xe6f0fa, roughness: 0.14, metalness: 0.95 }),
    )
    tip.rotation.x = Math.PI
    tip.rotation.y = Math.PI / 4
    tip.scale.set(1.0, 1.0, 0.28)
    tip.position.set(0, -2.32, 0)
    this.swordGroup.add(tip)

    // Glowing plasma fuller core running down blade
    this.swordBladeCoreMat = new THREE.MeshStandardMaterial({
      color: 0x38e8ff,
      emissive: 0x22e5ff,
      emissiveIntensity: 0.9,
      roughness: 0.18,
    })
    const fuller = new THREE.Mesh(new THREE.BoxGeometry(0.085, 1.98, 0.095), this.swordBladeCoreMat)
    fuller.position.set(0, -1.06, 0.01)
    this.swordGroup.add(fuller)

    // Winged mechanical crossguard
    const guard = new THREE.Mesh(
      new THREE.BoxGeometry(0.92, 0.22, 0.26),
      this.makeMetalMat(0x465260, 0.34, 0.85),
    )
    guard.position.set(0, 0.04, 0.06)
    this.swordGroup.add(guard)

    this.swordGuardGlowMat = new THREE.MeshStandardMaterial({
      color: 0x38e8ff,
      emissive: 0x22e5ff,
      emissiveIntensity: 0.8,
    })
    const gGem = new THREE.Mesh(new THREE.OctahedronGeometry(0.11, 0), this.swordGuardGlowMat)
    gGem.position.set(0, 0.04, 0.22)
    this.swordGroup.add(gGem)

    // Ribbed hilt grip & weighted octagonal pommel
    const grip = new THREE.Mesh(
      new THREE.CylinderGeometry(0.075, 0.082, 0.72, 10),
      new THREE.MeshStandardMaterial({ color: 0x262a31, roughness: 0.65, metalness: 0.28 }),
    )
    grip.position.set(0, 0.48, 0.06)
    this.swordGroup.add(grip)

    for (let i = 0; i < 4; i++) {
      const band = new THREE.Mesh(
        new THREE.TorusGeometry(0.086, 0.018, 6, 12),
        new THREE.MeshStandardMaterial({ color: 0xd9b355, roughness: 0.3, metalness: 0.85 }),
      )
      band.rotation.x = Math.PI / 2
      band.position.set(0, 0.28 + i * 0.14, 0.06)
      this.swordGroup.add(band)
    }

    const pommel = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.14, 0),
      new THREE.MeshStandardMaterial({ color: 0xd9b355, roughness: 0.28, metalness: 0.88 }),
    )
    pommel.position.set(0, 0.92, 0.06)
    this.swordGroup.add(pommel)

    col.add(this.swordGroup)

    // Lower armored Pedestal housing (sits forward in Z to cleanly occlude inserted blade!)
    const ped = new THREE.Mesh(
      new THREE.BoxGeometry(1.32, 2.38, 0.56),
      this.makeMetalMat(0x2d3540, 0.45, 0.72),
    )
    ped.position.set(0, -1.36, 0.34)
    col.add(ped)

    // Hazard collar around pedestal mouth
    const collar = new THREE.Mesh(
      new THREE.BoxGeometry(1.22, 0.16, 0.58),
      new THREE.MeshStandardMaterial({ map: this.hazardTex, roughness: 0.5 }),
    )
    collar.position.set(0, -0.14, 0.36)
    col.add(collar)

    // Dark recessed blade entry slit on top of pedestal
    const slit = new THREE.Mesh(
      new THREE.BoxGeometry(0.56, 0.08, 0.26),
      new THREE.MeshStandardMaterial({ color: 0x050709, roughness: 0.9 }),
    )
    slit.position.set(0, -0.05, 0.28)
    col.add(slit)

    // Pedestal conduit power strips (light up from bottom to top when locked!)
    for (let i = 0; i < 6; i++) {
      const m = new THREE.MeshStandardMaterial({
        color: 0x16262e,
        emissive: 0x38e8ff,
        emissiveIntensity: 0.1,
      })
      this.swordPedestalStrips.push(m)
      const strip = new THREE.Mesh(new THREE.BoxGeometry(0.88, 0.11, 0.05), m)
      strip.position.set(0, -2.14 + i * 0.3, 0.635)
      col.add(strip)
    }

    const pedLbl = this.makePlate('IGNITE LOCK', 1.06, 0.2, '#42ff88', '#0e1914')
    pedLbl.position.set(0, -2.38, 0.635)
    col.add(pedLbl)

    // Hinged locking clamps that slam inward over the crossguard
    const clampMat = new THREE.MeshStandardMaterial({ color: 0xc2cbd6, roughness: 0.28, metalness: 0.88 })
    this.swordClampL = new THREE.Group()
    this.swordClampL.position.set(-0.52, -0.06, 0.44)
    const clL = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.44, 0.16), clampMat)
    clL.position.y = 0.22
    this.swordClampL.add(clL)
    col.add(this.swordClampL)

    this.swordClampR = new THREE.Group()
    this.swordClampR.position.set(0.52, -0.06, 0.44)
    const clR = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.44, 0.16), clampMat)
    clR.position.y = 0.22
    this.swordClampR.add(clR)
    col.add(this.swordClampR)

    this.swordAuraLight = new THREE.PointLight(0x22e5ff, 0, 5.5, 1.5)
    this.swordAuraLight.position.set(0, 0.1, 1.2)
    col.add(this.swordAuraLight)

    this.addHitBox(col, 'sword', 1.38, 4.9, 1.0, 0, 0.15, 0.38)
    this.root.add(col)
  }

  private buildRevolverBay(): void {
    const bay = new THREE.Group()
    bay.position.set(-0.78, -2.6, 0.08)

    const backPlate = new THREE.Mesh(
      new THREE.BoxGeometry(2.34, 2.48, 0.22),
      this.makeMetalMat(0x242932, 0.5, 0.72),
    )
    bay.add(backPlate)

    const title = this.makePlate('REVOLVER 6', 1.26, 0.22, '#ffd166', '#1a150e')
    title.position.set(-0.38, 1.04, 0.125)
    bay.add(title)

    // 6-chamber status LED strip across top-right
    for (let i = 0; i < REVOLVER_CHAMBERS; i++) {
      const m = new THREE.MeshStandardMaterial({
        color: 0x25282c,
        emissive: 0xffd166,
        emissiveIntensity: 0.12,
      })
      this.revolverStatusLeds.push(m)
      const led = new THREE.Mesh(new THREE.SphereGeometry(0.052, 8, 8), m)
      led.position.set(0.32 + i * 0.135, 1.04, 0.14)
      bay.add(led)
    }

    // Dark recessed cylinder housing + top steel barrel & animated hammer
    const housing = new THREE.Mesh(
      new THREE.BoxGeometry(1.38, 1.72, 0.24),
      new THREE.MeshStandardMaterial({ color: 0x11151b, roughness: 0.72, metalness: 0.45 }),
    )
    housing.position.set(-0.38, -0.1, 0.04)
    bay.add(housing)

    const topBarrel = new THREE.Mesh(
      new THREE.BoxGeometry(0.34, 0.28, 0.62),
      this.makeMetalMat(0x5d6978, 0.28, 0.88),
    )
    topBarrel.position.set(-0.38, 0.66, 0.3)
    bay.add(topBarrel)

    const muzzleHole = new THREE.Mesh(
      new THREE.CylinderGeometry(0.11, 0.11, 0.08, 14),
      new THREE.MeshStandardMaterial({ color: 0x050608, roughness: 0.9 }),
    )
    muzzleHole.rotation.x = Math.PI / 2
    muzzleHole.position.set(-0.38, 0.66, 0.6)
    bay.add(muzzleHole)

    // Cocking hammer
    this.hammerPivot = new THREE.Group()
    this.hammerPivot.position.set(-0.38, 0.56, 0.18)
    const hammerMesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.12, 0.28, 0.18),
      new THREE.MeshStandardMaterial({ color: 0xc2cbd6, roughness: 0.25, metalness: 0.92 }),
    )
    hammerMesh.position.set(0, 0.14, 0.06)
    this.hammerPivot.add(hammerMesh)
    bay.add(this.hammerPivot)

    // Muzzle flash starburst & point light
    this.muzzleFlashMesh = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.38, 1),
      new THREE.MeshBasicMaterial({
        color: 0xffb703,
        transparent: true,
        opacity: 0.85,
      }),
    )
    this.muzzleFlashMesh.position.set(-0.38, 0.68, 0.86)
    this.muzzleFlashMesh.visible = false
    bay.add(this.muzzleFlashMesh)

    this.muzzleFlashLight = new THREE.PointLight(0xff8c2b, 0, 9, 1.4)
    this.muzzleFlashLight.position.set(-0.38, 0.72, 1.2)
    bay.add(this.muzzleFlashLight)

    // Swinging Crane Pivot (hinged on left edge of cylinder housing!)
    this.cranePivot = new THREE.Group()
    this.cranePivot.position.set(-0.96, -0.14, 0.22)

    const craneArm = new THREE.Mesh(
      new THREE.BoxGeometry(0.62, 0.14, 0.14),
      this.makeMetalMat(0x6d7a89, 0.3, 0.86),
    )
    craneArm.position.set(0.3, -0.52, 0.14)
    this.cranePivot.add(craneArm)

    // Spinning 6-Chamber Fluted Cylinder Drum
    this.cylinderSpinGroup = new THREE.Group()
    this.cylinderSpinGroup.position.set(0.58, 0, 0.18)

    const drum = new THREE.Mesh(
      new THREE.CylinderGeometry(0.56, 0.56, 0.44, 24),
      new THREE.MeshStandardMaterial({ color: 0x627080, roughness: 0.26, metalness: 0.88 }),
    )
    drum.rotation.x = Math.PI / 2
    this.cylinderSpinGroup.add(drum)

    // Center ejector rod pin
    const pin = new THREE.Mesh(
      new THREE.CylinderGeometry(0.08, 0.08, 0.54, 12),
      new THREE.MeshStandardMaterial({ color: 0xd8e2ec, roughness: 0.2, metalness: 0.94 }),
    )
    pin.rotation.x = Math.PI / 2
    pin.position.z = 0.04
    this.cylinderSpinGroup.add(pin)

    // 6 bores & cartridge shells
    for (let i = 0; i < REVOLVER_CHAMBERS; i++) {
      // Chamber 0 at 12 o'clock (+Y), clockwise/counter arranged so cylinderAngle = -activeIndex * STEP brings activeIndex to top
      const a = Math.PI / 2 + i * CHAMBER_STEP
      const cx = Math.cos(a) * 0.34
      const cy = Math.sin(a) * 0.34

      const bore = new THREE.Mesh(
        new THREE.CylinderGeometry(0.115, 0.115, 0.46, 14),
        new THREE.MeshStandardMaterial({ color: 0x090c10, roughness: 0.88 }),
      )
      bore.rotation.x = Math.PI / 2
      bore.position.set(cx, cy, 0.01)
      this.cylinderSpinGroup.add(bore)

      const shellGroup = new THREE.Group()
      shellGroup.position.set(cx, cy, 0.23)

      const bodyMat = new THREE.MeshStandardMaterial({
        color: 0xd4a442,
        roughness: 0.25,
        metalness: 0.86,
      })
      this.chamberBodyMats.push(bodyMat)
      const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.105, 0.105, 0.07, 14), bodyMat)
      rim.rotation.x = Math.PI / 2
      shellGroup.add(rim)

      const primerMat = new THREE.MeshStandardMaterial({
        color: 0xffe066,
        emissive: 0xffb703,
        emissiveIntensity: 1.0,
      })
      this.chamberPrimerMats.push(primerMat)
      const primer = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.085, 10), primerMat)
      primer.rotation.x = Math.PI / 2
      shellGroup.add(primer)

      this.chamberShellMeshes.push(shellGroup)
      this.cylinderSpinGroup.add(shellGroup)
    }

    this.addHitBox(this.cylinderSpinGroup, 'revolver-cylinder', 1.24, 1.24, 0.72, 0, 0, 0.12)
    this.cranePivot.add(this.cylinderSpinGroup)
    bay.add(this.cranePivot)

    // Right-side Revolver Sub-Controls (OPEN / LOAD / FIRE)
    // 1. OPEN / LOCK Swing Latch
    const swPanel = new THREE.Group()
    swPanel.position.set(0.76, 0.44, 0.16)
    swPanel.add(
      new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.56, 0.16), this.makeMetalMat(0x2f3742, 0.45, 0.65)),
    )
    const swLbl = this.makePlate('OPEN/LCK', 0.62, 0.17, '#ffcf5c', '#18140d')
    swLbl.position.set(0, -0.17, 0.09)
    swPanel.add(swLbl)
    this.swingLedMat = new THREE.MeshStandardMaterial({
      color: 0x1d3024,
      emissive: 0x39f27a,
      emissiveIntensity: 0.9,
    })
    const swLed = new THREE.Mesh(new THREE.SphereGeometry(0.048, 8, 8), this.swingLedMat)
    swLed.position.set(-0.22, 0.14, 0.1)
    swPanel.add(swLed)
    this.swingLeverPivot = new THREE.Group()
    this.swingLeverPivot.position.set(0.08, 0.12, 0.1)
    const swTab = new THREE.Mesh(
      new THREE.BoxGeometry(0.32, 0.12, 0.16),
      new THREE.MeshStandardMaterial({ color: 0xc8d2de, roughness: 0.25, metalness: 0.88 }),
    )
    this.swingLeverPivot.add(swTab)
    swPanel.add(this.swingLeverPivot)
    this.addHitBox(swPanel, 'revolver-swing', 0.78, 0.6, 0.58, 0, 0, 0.16)
    bay.add(swPanel)

    // 2. Brass Ammo Loader / Ejector Rack
    const ammoPanel = new THREE.Group()
    ammoPanel.position.set(0.76, -0.22, 0.16)
    ammoPanel.add(
      new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.62, 0.16), this.makeMetalMat(0x2a2720, 0.48, 0.6)),
    )
    const ammoLbl = this.makePlate('LOAD / EJ', 0.62, 0.17, '#ffd166', '#1c160c')
    ammoLbl.position.set(0, -0.2, 0.09)
    ammoPanel.add(ammoLbl)
    const brassMat = new THREE.MeshStandardMaterial({ color: 0xe3b34c, roughness: 0.24, metalness: 0.88 })
    const tipMat = new THREE.MeshStandardMaterial({ color: 0xcd7f32, roughness: 0.3, metalness: 0.8 })
    for (let i = 0; i < 3; i++) {
      const rx = -0.18 + i * 0.18
      const casing = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.22, 10), brassMat)
      casing.position.set(rx, 0.06, 0.14)
      ammoPanel.add(casing)
      const cone = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.09, 10), tipMat)
      cone.position.set(rx, 0.21, 0.14)
      ammoPanel.add(cone)
    }
    this.addHitBox(ammoPanel, 'revolver-ammo', 0.78, 0.64, 0.58, 0, 0, 0.16)
    bay.add(ammoPanel)

    // 3. Armored FIRE Trigger
    const firePanel = new THREE.Group()
    firePanel.position.set(0.76, -0.88, 0.16)
    firePanel.add(
      new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.58, 0.18), this.makeMetalMat(0x331b1d, 0.45, 0.62)),
    )
    const fireLbl = this.makePlate('FIRE', 0.62, 0.17, '#ff4d4d', '#1d1012')
    fireLbl.position.set(0, -0.19, 0.1)
    firePanel.add(fireLbl)

    this.triggerPivot = new THREE.Group()
    this.triggerPivot.position.set(0, 0.14, 0.12)
    const triggerBlade = new THREE.Mesh(
      new THREE.BoxGeometry(0.32, 0.2, 0.22),
      new THREE.MeshStandardMaterial({
        color: 0xe63946,
        emissive: 0xff2a36,
        emissiveIntensity: 0.75,
        roughness: 0.28,
        metalness: 0.35,
      }),
    )
    triggerBlade.position.set(0, -0.02, 0.12)
    this.triggerPivot.add(triggerBlade)
    firePanel.add(this.triggerPivot)

    this.addHitBox(firePanel, 'revolver-fire', 0.8, 0.64, 0.66, 0, 0, 0.22)
    bay.add(firePanel)

    this.root.add(bay)
  }

  private buildCasingsPool(): void {
    const geo = new THREE.CylinderGeometry(0.065, 0.065, 0.24, 10)
    const mat = new THREE.MeshStandardMaterial({ color: 0xe6b64c, roughness: 0.22, metalness: 0.9 })
    for (let i = 0; i < 12; i++) {
      const mesh = new THREE.Mesh(geo, mat)
      mesh.visible = false
      this.root.add(mesh)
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
      c.mesh.position.set(-1.3 + Math.random() * 0.4, -2.55 + Math.random() * 0.3, 0.68)
      c.vel.set(-1.2 - Math.random() * 2.2, 1.8 + Math.random() * 2.6, 2.2 + Math.random() * 2.0)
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

  handleEvent(event: CockpitEvent): void {
    switch (event.type) {
      case 'REVOLVER_FIRE':
        this.triggerPull = 1.0
        this.droneRecoil = 1.0
        break
      case 'REVOLVER_DRY_FIRE':
        this.triggerPull = 0.85
        break
      case 'REVOLVER_EJECT':
        this.spawnEjectedCasings(event.count)
        break
      case 'SWORD_LOCK':
      case 'SWORD_SURGE':
        this.droneRecoil = Math.max(this.droneRecoil, 0.72)
        break
    }
  }

  update(dt: number, state: Readonly<CockpitState>): void {
    this.time += dt
    const t = this.time
    const isDark = state.powerState === 'DARK'
    const core = state.coreSlot.insertedCoreId ? CORES[state.coreSlot.insertedCoreId] : null
    const coreColor = core ? core.primaryColor : 0x22e5ff

    // 1. Gearbox H-gate stick tilt + shift lights
    const gb = state.gearbox
    this.gearStickPivot.position.set(gb.stickX * 0.48, gb.stickY * 0.48, 0.06)
    this.gearStickPivot.rotation.y = gb.stickX * 0.22
    this.gearStickPivot.rotation.x = -gb.stickY * 0.22

    this.gearBootRings.forEach((ring, i) => {
      const f = (i + 1) / 3
      ring.position.set(gb.stickX * 0.48 * f * 0.45, gb.stickY * 0.48 * f * 0.45, 0.06 + i * 0.06)
    })

    const rpmFrac = gb.engineRpm / 9000
    this.shiftLights.forEach((m, i) => {
      const thresh = 0.35 + i * 0.13
      m.emissiveIntensity = isDark ? 0.04 : rpmFrac >= thresh ? 1.9 : 0.08
    })

    for (const [g, m] of this.gearLeds.entries()) {
      m.emissiveIntensity = isDark ? 0.04 : gb.gear === g ? 2.1 : 0.08
    }

    // 2. Ignition Sword depth, clamps, glow & slash beam
    const sw = state.sword
    this.swordGroup.position.y = THREE.MathUtils.lerp(1.55, -0.02, sw.depth)
    const surgeFrac = Math.min(1, sw.surgeTimer / 1.6)
    const bladeCol = surgeFrac > 0 ? 0x9afff7 : sw.locked ? 0x42ff88 : coreColor
    this.swordBladeCoreMat.color.setHex(bladeCol)
    this.swordBladeCoreMat.emissive.setHex(bladeCol)
    this.swordBladeCoreMat.emissiveIntensity = surgeFrac > 0 ? 2.6 + Math.sin(t * 28) * 0.6 : sw.locked ? 1.7 : 0.65
    this.swordGuardGlowMat.emissive.setHex(bladeCol)
    this.swordGuardGlowMat.emissiveIntensity = surgeFrac > 0 ? 2.4 : sw.locked ? 1.6 : 0.45

    // Hinged clamps snap inward over the crossguard
    this.swordClampL.rotation.z = THREE.MathUtils.lerp(0.55, -0.32, sw.clampProgress)
    this.swordClampR.rotation.z = THREE.MathUtils.lerp(-0.55, 0.32, sw.clampProgress)

    this.swordPedestalStrips.forEach((m, i) => {
      m.emissive.setHex(bladeCol)
      const lit = sw.locked || sw.depth > (i + 1) / 7
      const wave = sw.locked ? 0.75 + 0.25 * Math.sin(t * 8 - i * 0.7) : 1
      m.emissiveIntensity = isDark && !sw.locked ? 0.04 : lit ? (1.2 + surgeFrac * 1.4) * wave : 0.08
    })

    this.swordAuraLight.color.setHex(bladeCol)
    this.swordAuraLight.intensity = surgeFrac > 0 ? 2.8 : sw.locked ? 1.2 : 0.15

    this.slashBeamMat.opacity = surgeFrac * 0.85
    this.slashBeamMesh.scale.set(1 + (1 - surgeFrac) * 0.3, 0.5 + surgeFrac * 1.4, 1)

    // 3. Revolver swing-out, drum spin, chambers, hammer, trigger & muzzle flash
    const rev = state.revolver
    this.cranePivot.rotation.y = -rev.openProgress * 0.92
    this.cranePivot.position.x = -0.96 - rev.openProgress * 0.26
    this.cranePivot.position.z = 0.22 + rev.openProgress * 0.34
    this.cylinderSpinGroup.rotation.z = rev.cylinderAngle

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
        led.emissiveIntensity = isDark ? 0.3 : 1.7
      } else {
        // spent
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
    this.triggerPivot.rotation.x = this.triggerPull * 0.55

    const flash = rev.muzzleFlash
    this.muzzleFlashMesh.visible = flash > 0.05
    if (flash > 0.05) {
      const s = 0.6 + flash * 1.15
      this.muzzleFlashMesh.scale.set(s, s, s * 1.35)
      this.muzzleFlashMesh.rotation.z = t * 24
    }
    this.muzzleFlashLight.intensity = flash * 4.2

    // Hangar target drone recoil & flash
    this.droneRecoil = Math.max(0, this.droneRecoil - dt * 3.8)
    this.targetDronePivot.rotation.x = -this.droneRecoil * 0.72
    this.targetDroneCoreMat.emissiveIntensity = 0.7 + this.droneRecoil * 2.8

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

    // Tactical HUD canvas update
    if (t - this.lastHudUpdate > (state.quality === 'high' ? 0.055 : 0.11)) {
      this.lastHudUpdate = t
      this.armsHUD.updateArmsHUD(state, t)
    }
  }

  // Helper to resolve H-gate tap position to nearest gear
  static resolveGearFromLocalPoint(lx: number, ly: number): GearPosition {
    const col = lx < -0.32 ? -1 : lx > 0.32 ? 1 : 0
    if (Math.abs(ly) < 0.25) return 'N'
    if (ly >= 0) {
      return col === -1 ? '1' : col === 0 ? '3' : '5'
    }
    return col === -1 ? '2' : col === 0 ? '4' : 'R'
  }

  static getGearNorm(lx: number, ly: number): { nx: number; ny: number } {
    return {
      nx: THREE.MathUtils.clamp(lx / 0.52, -1, 1),
      ny: THREE.MathUtils.clamp(ly / 0.52, -1, 1),
    }
  }

  static getGearCenter(g: GearPosition): { x: number; y: number } {
    return { x: GEAR_POSITIONS[g].x * 0.48, y: GEAR_POSITIONS[g].y * 0.48 }
  }
}
