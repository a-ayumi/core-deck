import * as THREE from 'three'
import { CORE_ORDER, CORES, SHIFT_ORDER, TOGGLE_LABELS } from '../core/constants.ts'
import type { CockpitEvent, CockpitState, CoreId, DeckView, QualityMode } from '../core/types.ts'
import { ArmsDeck } from './armsDeck.ts'
import {
  DynamicDisplay,
  makeBrushedMetalTexture,
  makeGlassCrackTexture,
  makeHazardStripeTexture,
  makeLabelTexture,
} from './textures.ts'

const ARMS_DECK_OFFSET_X = 4.46

interface GlassShard {
  mesh: THREE.Mesh
  vel: THREE.Vector3
  rotVel: THREE.Vector3
  life: number
}

interface SparkParticle {
  mesh: THREE.Mesh
  vel: THREE.Vector3
  life: number
  maxLife: number
}

interface SteamPuff {
  mesh: THREE.Mesh
  vel: THREE.Vector3
  life: number
  maxLife: number
}

export class CockpitScene {
  readonly renderer: THREE.WebGLRenderer
  readonly scene: THREE.Scene
  readonly camera: THREE.PerspectiveCamera
  readonly hitTargets: THREE.Object3D[] = []
  readonly armsDeck!: ArmsDeck

  private container: HTMLElement
  private quality: QualityMode = 'high'
  private activeDeck: DeckView = 'main'
  private isWideLayout = false
  private currentCamX = 0
  private targetCamX = 0
  private time = 0
  private shakeIntensity = 0
  private baseCamPos = new THREE.Vector3(0, 0.25, 10.6)
  private baseCamTarget = new THREE.Vector3(0, 0.08, 0)

  // Dynamic displays
  private crtDisplay = new DynamicDisplay(512, 256, false)
  private canopyHUD = new DynamicDisplay(512, 256, true)
  private visorHUD = new DynamicDisplay(512, 256, true)

  // Materials
  private metalTex = makeBrushedMetalTexture()
  private hazardTex = makeHazardStripeTexture()
  private glassTextures = [
    makeGlassCrackTexture(0),
    makeGlassCrackTexture(1),
    makeGlassCrackTexture(2),
  ]

  // Lights
  private ambientLight!: THREE.HemisphereLight
  private keyLight!: THREE.DirectionalLight
  private rimLight!: THREE.DirectionalLight
  private consoleLight!: THREE.PointLight
  private coreGlowLight!: THREE.PointLight
  private warningBeaconLight!: THREE.PointLight
  private hangarLight!: THREE.PointLight

  // Hangar backdrop animated parts
  private hangarStrips: THREE.MeshStandardMaterial[] = []
  private pylonRing!: THREE.Mesh

  // Interactive 3D refs
  private togglePivots: THREE.Group[] = []
  private toggleLeds: THREE.MeshStandardMaterial[] = []
  private safetyCoverPivot!: THREE.Group
  private ignitionPivot!: THREE.Group
  private ignitionLed!: THREE.MeshStandardMaterial

  private coreSlotGroup!: THREE.Group
  private coreSlotRails: THREE.MeshStandardMaterial[] = []
  private coreLockPivot!: THREE.Group
  private coreInsertedMesh!: THREE.Group
  private coreInsertedMat!: THREE.MeshStandardMaterial
  private coreInsertedAccentMat!: THREE.MeshStandardMaterial
  private rackCoreMeshes = new Map<CoreId, THREE.Group>()
  private rackCoreGlowMats = new Map<CoreId, THREE.MeshStandardMaterial>()

  private glassCubeGroup!: THREE.Group
  private glassFaceMat!: THREE.MeshPhysicalMaterial
  private overrideDomeMesh!: THREE.Mesh
  private overrideDomeMat!: THREE.MeshStandardMaterial
  private overdriveLeds: THREE.MeshStandardMaterial[] = []

  private dialKnobGroup!: THREE.Group
  private dialLedMat!: THREE.MeshStandardMaterial
  private pressureCarriage!: THREE.Group
  private pressureLedMat!: THREE.MeshStandardMaterial

  private crankHubGroup!: THREE.Group
  private crankLedMats: THREE.MeshStandardMaterial[] = []

  private throttleLGroup!: THREE.Group
  private throttleRGroup!: THREE.Group
  private shiftStickGroup!: THREE.Group
  private shiftLedMats: THREE.MeshStandardMaterial[] = []

  private ventBarGroup!: THREE.Group
  private fuseGroup!: THREE.Group
  private fuseGlowMat!: THREE.MeshStandardMaterial
  private fuseLedMat!: THREE.MeshStandardMaterial
  private cablePlugGroup!: THREE.Group
  private cableLineMesh!: THREE.Mesh
  private cableLedMat!: THREE.MeshStandardMaterial

  private visorArmPivot!: THREE.Group
  private visorHudMesh!: THREE.Mesh

  // Particle pools
  private shards: GlassShard[] = []
  private sparks: SparkParticle[] = []
  private steamPuffs: SteamPuff[] = []

  // Shared anchors for effect spawns
  private glassWorldPos = new THREE.Vector3(1.25, 0.72, 0.42)
  private ventWorldPos = new THREE.Vector3(1.52, -3.15, 0.55)
  private fuseWorldPos = new THREE.Vector3(0.46, -3.15, 0.45)
  private cableWorldPos = new THREE.Vector3(0.92, -3.28, 0.45)
  private swordWorldPos = new THREE.Vector3(ARMS_DECK_OFFSET_X + 1.26, -1.26, 0.55)
  private revolverWorldPos = new THREE.Vector3(ARMS_DECK_OFFSET_X - 1.16, -1.94, 0.9)
  private lastCrtUpdate = 0
  private lastHudUpdate = 0

  constructor(container: HTMLElement) {
    this.container = container
    this.scene = new THREE.Scene()
    this.scene.background = new THREE.Color(0x0b1017)
    this.scene.fog = new THREE.FogExp2(0x0a1018, 0.036)

    this.camera = new THREE.PerspectiveCamera(48, 1, 0.1, 60)

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    })
    this.renderer.outputColorSpace = THREE.SRGBColorSpace
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping
    this.renderer.toneMappingExposure = 1.32
    this.renderer.shadowMap.enabled = true
    this.renderer.shadowMap.type = THREE.PCFShadowMap

    // Procedural studio environment map so machined metals, chrome & glass gleam
    this.scene.environment = this.buildStudioEnvMap()

    container.appendChild(this.renderer.domElement)

    this.buildLights()
    this.buildHangarBackdrop()
    this.buildCockpitFrame()
    this.buildUpperDash()
    this.buildCoreDriveBay()
    this.buildControlDeck()
    this.buildLowerDeck()
    this.buildDropDownVisor()
    this.armsDeck = new ArmsDeck(this.hitTargets, this.metalTex, this.hazardTex, ARMS_DECK_OFFSET_X)
    this.scene.add(this.armsDeck.root)
    this.buildParticles()

    this.resize()
  }

  private buildStudioEnvMap(): THREE.Texture {
    const c = document.createElement('canvas')
    c.width = 256
    c.height = 128
    const ctx = c.getContext('2d')!
    const grad = ctx.createLinearGradient(0, 0, 0, 128)
    grad.addColorStop(0, '#c2d8f0')
    grad.addColorStop(0.4, '#4e6278')
    grad.addColorStop(0.6, '#26303d')
    grad.addColorStop(1, '#121820')
    ctx.fillStyle = grad
    ctx.fillRect(0, 0, 256, 128)
    // Soft overhead light strips
    ctx.fillStyle = 'rgba(255,250,235,0.85)'
    ctx.fillRect(30, 16, 80, 16)
    ctx.fillRect(146, 16, 80, 16)
    ctx.fillStyle = 'rgba(110,210,255,0.55)'
    ctx.fillRect(10, 52, 236, 10)
    const tex = new THREE.CanvasTexture(c)
    tex.mapping = THREE.EquirectangularReflectionMapping
    tex.colorSpace = THREE.SRGBColorSpace
    const pmrem = new THREE.PMREMGenerator(this.renderer)
    const env = pmrem.fromEquirectangular(tex).texture
    tex.dispose()
    pmrem.dispose()
    return env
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

  private makePlate(
    text: string,
    w: number,
    h: number,
    accent = '#ffd166',
    bg = '#1a1e24',
    sub = '',
  ): THREE.Mesh {
    const tex = makeLabelTexture(text, accent, bg, sub)
    const mat = new THREE.MeshStandardMaterial({
      map: tex,
      roughness: 0.5,
      metalness: 0.2,
    })
    return new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat)
  }

  private buildLights(): void {
    // Cool ambient fill so DARK state stays readable & atmospheric
    this.ambientLight = new THREE.HemisphereLight(0x88aad0, 0x262e3a, 0.95)
    this.scene.add(this.ambientLight)

    this.keyLight = new THREE.DirectionalLight(0xeef5ff, 1.35)
    this.keyLight.position.set(2.8, 5.2, 6.4)
    this.keyLight.castShadow = true
    this.keyLight.shadow.mapSize.set(1024, 1024)
    this.keyLight.shadow.camera.near = 1
    this.keyLight.shadow.camera.far = 22
    this.scene.add(this.keyLight)

    this.rimLight = new THREE.DirectionalLight(0x52a0e0, 0.85)
    this.rimLight.position.set(-4.0, 3.0, 2.5)
    this.scene.add(this.rimLight)

    this.consoleLight = new THREE.PointLight(0x3fd8ff, 0.45, 12, 1.5)
    this.consoleLight.position.set(0, 0.1, 3.2)
    this.scene.add(this.consoleLight)

    this.coreGlowLight = new THREE.PointLight(0x22e5ff, 0, 7, 1.6)
    this.coreGlowLight.position.set(-0.35, -0.45, 1.55)
    this.scene.add(this.coreGlowLight)

    this.warningBeaconLight = new THREE.PointLight(0xff2c38, 0, 14, 1.3)
    this.warningBeaconLight.position.set(1.25, 1.4, 2.6)
    this.scene.add(this.warningBeaconLight)

    this.hangarLight = new THREE.PointLight(0x4c9be8, 1.4, 26, 1.1)
    this.hangarLight.position.set(0, 4.4, -7.5)
    this.scene.add(this.hangarLight)
  }

  private buildHangarBackdrop(): void {
    const hangar = new THREE.Group()
    hangar.position.set(0, 2.4, -2.2)

    // Wide bay floor spanning both MAIN and ARMS decks
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(34, 18),
      new THREE.MeshStandardMaterial({ color: 0x161b22, roughness: 0.72, metalness: 0.4 }),
    )
    floor.rotation.x = -Math.PI / 2
    floor.position.set(2.2, -1.65, -7)
    hangar.add(floor)

    // Structural bay arches centered across panoramic view
    const archMat = new THREE.MeshStandardMaterial({ color: 0x242c36, roughness: 0.65, metalness: 0.6 })
    for (let i = 0; i < 4; i++) {
      const z = -2.2 - i * 3.1
      const leftCol = new THREE.Mesh(new THREE.BoxGeometry(0.42, 6.2, 0.48), archMat)
      leftCol.position.set(-3.1 - i * 0.4, 1.2, z)
      hangar.add(leftCol)

      const rightCol = new THREE.Mesh(new THREE.BoxGeometry(0.42, 6.2, 0.48), archMat)
      rightCol.position.set(7.6 + i * 0.4, 1.2, z)
      hangar.add(rightCol)

      const beam = new THREE.Mesh(new THREE.BoxGeometry(11.8 + i * 0.8, 0.36, 0.5), archMat)
      beam.position.set(2.25, 4.0, z)
      hangar.add(beam)

      const stripMat = new THREE.MeshStandardMaterial({
        color: 0x224466,
        emissive: 0x1a75d1,
        emissiveIntensity: 0.5,
      })
      this.hangarStrips.push(stripMat)
      const stripL = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, 1.6), stripMat)
      stripL.position.set(-1.35, -1.56, z)
      hangar.add(stripL)
      const stripR = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, 1.6), stripMat)
      stripR.position.set(5.8, -1.56, z)
      hangar.add(stripR)
    }

    // Distant launch rail & holographic target pylon (for visor lock-on)
    const pylon = new THREE.Mesh(
      new THREE.CylinderGeometry(0.32, 0.52, 2.2, 8),
      new THREE.MeshStandardMaterial({ color: 0x2d3744, roughness: 0.5, metalness: 0.65 }),
    )
    pylon.position.set(0, -0.55, -8.5)
    hangar.add(pylon)

    this.pylonRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.75, 0.055, 8, 28),
      new THREE.MeshStandardMaterial({
        color: 0x38e8ff,
        emissive: 0x22d3ee,
        emissiveIntensity: 1.4,
      }),
    )
    this.pylonRing.position.set(0, 0.4, -8.3)
    hangar.add(this.pylonRing)

    // Wide back wall
    const backWall = new THREE.Mesh(
      new THREE.PlaneGeometry(32, 11),
      new THREE.MeshStandardMaterial({ color: 0x0f1620, roughness: 0.85, metalness: 0.3 }),
    )
    backWall.position.set(2.2, 1.5, -14.5)
    hangar.add(backWall)

    this.scene.add(hangar)
  }

  private buildCockpitFrame(): void {
    const frameMat = this.makeMetalMat(0x2d333b, 0.56, 0.68)
    const trimMat = this.makeMetalMat(0x47515e, 0.38, 0.82)

    // Main lower chassis body behind all 4 control rows
    const mainChassis = new THREE.Mesh(new THREE.BoxGeometry(4.24, 5.45, 0.9), frameMat)
    mainChassis.position.set(0, -1.32, -0.45)
    mainChassis.receiveShadow = true
    this.scene.add(mainChassis)

    // Recessed horizontal bay dividers
    const dividersY = [1.42, -0.02, -1.36, -2.60, -3.96]
    for (const dy of dividersY) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(4.32, 0.11, 0.28), trimMat)
      bar.position.set(0, dy, 0.12)
      this.scene.add(bar)
    }

    // Side structural armored pillars (center pillar shared between MAIN & ARMS decks!)
    const pillarL = new THREE.Mesh(new THREE.BoxGeometry(0.32, 8.2, 0.95), trimMat)
    pillarL.position.set(-2.14, 0.05, 0.04)
    this.scene.add(pillarL)

    const pillarCenter = new THREE.Mesh(new THREE.BoxGeometry(0.34, 8.2, 0.98), trimMat)
    pillarCenter.position.set(2.23, 0.05, 0.04)
    this.scene.add(pillarCenter)

    // Top overhead canopy arch
    const topArch = new THREE.Mesh(new THREE.BoxGeometry(4.64, 0.5, 1.25), trimMat)
    topArch.position.set(0, 3.92, 0.15)
    this.scene.add(topArch)

    // Outer bulkhead wings placed outside both panoramic decks
    const wingMat = this.makeMetalMat(0x1f252c, 0.65, 0.6)
    const pipeMat = new THREE.MeshStandardMaterial({ color: 0x616b76, roughness: 0.35, metalness: 0.85 })
    const wingL = new THREE.Mesh(new THREE.BoxGeometry(5.2, 9.2, 1.0), wingMat)
    wingL.position.set(-4.88, 0.0, -0.7)
    wingL.rotation.y = 0.28
    this.scene.add(wingL)

    const wingR = new THREE.Mesh(new THREE.BoxGeometry(5.2, 9.2, 1.0), wingMat)
    wingR.position.set(9.34, 0.0, -0.7)
    wingR.rotation.y = -0.28
    this.scene.add(wingR)

    const pipeL = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 7.6, 12), pipeMat)
    pipeL.position.set(-2.48, 0.0, 0.18)
    this.scene.add(pipeL)

    const pipeR = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 7.6, 12), pipeMat)
    pipeR.position.set(6.94, 0.0, 0.18)
    this.scene.add(pipeR)

    for (const side of [-1, 1]) {
      // Angled brace strut
      const strut = new THREE.Mesh(new THREE.BoxGeometry(0.22, 2.8, 0.22), trimMat)
      strut.position.set(side * 1.9, 2.85, -0.05)
      strut.rotation.z = side * 0.18
      this.scene.add(strut)
    }

    // Armored canopy glass + holographic HUD overlay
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
    this.scene.add(canopyGlass)

    const hudMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(3.86, 1.98),
      new THREE.MeshBasicMaterial({
        map: this.canopyHUD.texture,
        transparent: true,
        depthWrite: false,
      }),
    )
    hudMesh.position.set(0, 2.62, -0.18)
    this.scene.add(hudMesh)
  }

  private buildUpperDash(): void {
    // 1. CRT Oscilloscope & Analog Pressure Gauge (left)
    const crtFrame = new THREE.Group()
    crtFrame.position.set(-0.74, 0.72, 0.06)
    const bezel = new THREE.Mesh(
      new THREE.BoxGeometry(2.38, 1.24, 0.28),
      this.makeMetalMat(0x23282f, 0.52, 0.7),
    )
    crtFrame.add(bezel)

    const screen = new THREE.Mesh(
      new THREE.PlaneGeometry(2.16, 1.06),
      new THREE.MeshBasicMaterial({ map: this.crtDisplay.texture }),
    )
    screen.position.z = 0.146
    crtFrame.add(screen)

    // Subtle glass sheen over CRT
    const crtGlass = new THREE.Mesh(
      new THREE.PlaneGeometry(2.16, 1.06),
      new THREE.MeshPhysicalMaterial({
        color: 0xbcecff,
        transparent: true,
        opacity: 0.07,
        roughness: 0.1,
      }),
    )
    crtGlass.position.z = 0.155
    crtFrame.add(crtGlass)
    this.scene.add(crtFrame)

    // 2. Smash-Glass Override Box (right)
    const box = new THREE.Group()
    box.position.set(1.24, 0.72, 0.14)

    const hazardMat = new THREE.MeshStandardMaterial({
      map: this.hazardTex,
      roughness: 0.5,
      metalness: 0.2,
    })
    const collar = new THREE.Mesh(new THREE.BoxGeometry(1.36, 1.2, 0.22), hazardMat)
    box.add(collar)

    const recess = new THREE.Mesh(
      new THREE.BoxGeometry(1.12, 0.96, 0.24),
      new THREE.MeshStandardMaterial({ color: 0x16191d, roughness: 0.7, metalness: 0.4 }),
    )
    recess.position.z = 0.02
    box.add(recess)

    const overrideLabel = this.makePlate('OVERRIDE', 1.04, 0.2, '#ff4d4d', '#1d1214')
    overrideLabel.position.set(0, -0.44, 0.145)
    box.add(overrideLabel)

    // Exposed glowing red dome button
    this.overrideDomeMat = new THREE.MeshStandardMaterial({
      color: 0xc81e24,
      emissive: 0xff2630,
      emissiveIntensity: 0.6,
      roughness: 0.22,
      metalness: 0.15,
    })
    this.overrideDomeMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.32, 0.36, 0.26, 20),
      this.overrideDomeMat,
    )
    this.overrideDomeMesh.rotation.x = Math.PI / 2
    this.overrideDomeMesh.position.set(0, 0.05, 0.22)
    box.add(this.overrideDomeMesh)

    // Top warning LED strip (3 LEDs showing crack / ready state)
    for (let i = 0; i < 3; i++) {
      const m = new THREE.MeshStandardMaterial({
        color: 0x4a1618,
        emissive: 0xff2630,
        emissiveIntensity: 0.2,
      })
      this.overdriveLeds.push(m)
      const led = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.07, 0.06), m)
      led.position.set(-0.3 + i * 0.3, 0.44, 0.15)
      box.add(led)
    }

    // Translucent hinged glass cover (cracks & shatters!)
    this.glassCubeGroup = new THREE.Group()
    this.glassCubeGroup.position.set(0, 0.04, 0.31)
    this.glassFaceMat = new THREE.MeshPhysicalMaterial({
      color: 0xe2f7ff,
      map: this.glassTextures[0],
      transparent: true,
      opacity: 0.72,
      roughness: 0.08,
      metalness: 0.05,
      depthWrite: false,
    })
    const frontPane = new THREE.Mesh(new THREE.PlaneGeometry(1.04, 0.86), this.glassFaceMat)
    frontPane.position.z = 0.16
    this.glassCubeGroup.add(frontPane)

    const sideMat = new THREE.MeshPhysicalMaterial({
      color: 0xc2ebff,
      transparent: true,
      opacity: 0.32,
      roughness: 0.1,
    })
    const topPane = new THREE.Mesh(new THREE.BoxGeometry(1.04, 0.03, 0.32), sideMat)
    topPane.position.y = 0.42
    this.glassCubeGroup.add(topPane)
    const botPane = new THREE.Mesh(new THREE.BoxGeometry(1.04, 0.03, 0.32), sideMat)
    botPane.position.y = -0.42
    this.glassCubeGroup.add(botPane)
    const leftPane = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.86, 0.32), sideMat)
    leftPane.position.x = -0.52
    this.glassCubeGroup.add(leftPane)
    const rightPane = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.86, 0.32), sideMat)
    rightPane.position.x = 0.52
    this.glassCubeGroup.add(rightPane)

    box.add(this.glassCubeGroup)
    this.addHitBox(box, 'smash-glass', 1.44, 1.24, 0.82, 0, 0, 0.25)
    this.scene.add(box)
  }

  private buildCoreDriveBay(): void {
    const bay = new THREE.Group()
    bay.position.set(0, -0.68, 0.06)

    // Belt-style recessed slot housing
    this.coreSlotGroup = new THREE.Group()
    this.coreSlotGroup.position.set(-0.46, 0.24, 0.08)

    const housing = new THREE.Mesh(
      new THREE.BoxGeometry(2.68, 0.62, 0.36),
      this.makeMetalMat(0x1f242c, 0.42, 0.78),
    )
    this.coreSlotGroup.add(housing)

    const slotLabel = this.makePlate('CORE DRIVE BAY', 1.66, 0.2, '#22e5ff', '#0d141a')
    slotLabel.position.set(0, 0.29, 0.19)
    this.coreSlotGroup.add(slotLabel)

    // Dark recessed mouth
    const mouth = new THREE.Mesh(
      new THREE.BoxGeometry(1.94, 0.34, 0.24),
      new THREE.MeshStandardMaterial({ color: 0x090b0f, roughness: 0.8, metalness: 0.3 }),
    )
    mouth.position.set(0, -0.02, 0.09)
    this.coreSlotGroup.add(mouth)

    // Glowing belt energy rails (pulse with standby BPM!)
    for (let i = 0; i < 6; i++) {
      const m = new THREE.MeshStandardMaterial({
        color: 0x1e2c36,
        emissive: 0x22e5ff,
        emissiveIntensity: 0.12,
      })
      this.coreSlotRails.push(m)
      const side = i < 3 ? -1 : 1
      const row = i % 3
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.08, 0.08), m)
      rail.position.set(side * (1.06 + row * 0.06), -0.14 + row * 0.12, 0.19)
      this.coreSlotGroup.add(rail)
    }

    // Inserted core cartridge visual
    this.coreInsertedMesh = new THREE.Group()
    this.coreInsertedMesh.position.set(0, -0.02, 0.21)
    this.coreInsertedMesh.visible = false
    const cBody = new THREE.Mesh(
      new THREE.BoxGeometry(1.72, 0.28, 0.24),
      this.makeMetalMat(0x28313c, 0.35, 0.82),
    )
    this.coreInsertedMesh.add(cBody)
    this.coreInsertedMat = new THREE.MeshStandardMaterial({
      color: 0x22e5ff,
      emissive: 0x22e5ff,
      emissiveIntensity: 1.4,
    })
    const glowBar = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.12, 0.06), this.coreInsertedMat)
    glowBar.position.z = 0.12
    this.coreInsertedMesh.add(glowBar)
    this.coreInsertedAccentMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0x89fffd,
      emissiveIntensity: 1.0,
    })
    const centerLens = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.08, 16), this.coreInsertedAccentMat)
    centerLens.rotation.x = Math.PI / 2
    centerLens.position.z = 0.125
    this.coreInsertedMesh.add(centerLens)
    this.coreSlotGroup.add(this.coreInsertedMesh)

    this.addHitBox(this.coreSlotGroup, 'core-slot', 2.25, 0.64, 0.56, 0, 0, 0.16)
    bay.add(this.coreSlotGroup)

    // Heavy Mechanical LOCK LEVER (right of core slot)
    const lockBase = new THREE.Group()
    lockBase.position.set(1.42, 0.04, 0.12)
    const lbPlate = new THREE.Mesh(
      new THREE.BoxGeometry(0.84, 1.04, 0.24),
      this.makeMetalMat(0x3a4452, 0.45, 0.58),
    )
    lockBase.add(lbPlate)
    const lockLbl = this.makePlate('LOCK', 0.68, 0.18, '#ffcf5c', '#18140d')
    lockLbl.position.set(0, 0.43, 0.13)
    lockBase.add(lockLbl)

    this.coreLockPivot = new THREE.Group()
    this.coreLockPivot.position.set(0, -0.16, 0.14)
    const arm = new THREE.Mesh(
      new THREE.BoxGeometry(0.14, 0.48, 0.14),
      new THREE.MeshStandardMaterial({ color: 0xcbd4df, roughness: 0.24, metalness: 0.88 }),
    )
    arm.position.set(0, 0.22, 0.12)
    this.coreLockPivot.add(arm)
    const grip = new THREE.Mesh(
      new THREE.CylinderGeometry(0.12, 0.12, 0.46, 14),
      new THREE.MeshStandardMaterial({ color: 0xe64030, roughness: 0.38, metalness: 0.25 }),
    )
    grip.rotation.z = Math.PI / 2
    grip.position.set(0, 0.44, 0.2)
    this.coreLockPivot.add(grip)
    lockBase.add(this.coreLockPivot)

    this.addHitBox(lockBase, 'core-lock', 0.96, 1.12, 0.72, 0, 0, 0.22)
    bay.add(lockBase)

    // 3-Core Magnetic Rack (directly below slot — tap or drag into slot!)
    CORE_ORDER.forEach((coreId, idx) => {
      const spec = CORES[coreId]
      const g = new THREE.Group()
      g.position.set(-1.32 + idx * 0.88, -0.37, 0.14)

      const casing = new THREE.Mesh(
        new THREE.BoxGeometry(0.8, 0.42, 0.24),
        this.makeMetalMat(0x282f39, 0.4, 0.78),
      )
      g.add(casing)

      const glowMat = new THREE.MeshStandardMaterial({
        color: spec.primaryColor,
        emissive: spec.primaryColor,
        emissiveIntensity: 0.95,
      })
      this.rackCoreGlowMats.set(coreId, glowMat)
      const strip = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.08, 0.05), glowMat)
      strip.position.set(0, 0.11, 0.125)
      g.add(strip)

      const label = this.makePlate(spec.label, 0.68, 0.2, spec.primaryHex, '#11161d')
      label.position.set(0, -0.06, 0.13)
      g.add(label)

      this.addHitBox(g, `core-rack:${coreId}`, 0.84, 0.5, 0.46, 0, 0, 0.12)
      this.rackCoreMeshes.set(coreId, g)
      bay.add(g)
    })

    this.scene.add(bay)
  }

  private buildControlDeck(): void {
    const deck = new THREE.Group()
    deck.position.set(0, -1.98, 0.08)

    // 1. 4-Gang Toggle Switches (left) — swipe across to flip in sequence!
    TOGGLE_LABELS.forEach((lbl, idx) => {
      const x = -1.72 + idx * 0.36
      const sw = new THREE.Group()
      sw.position.set(x, 0.02, 0.08)

      const plate = new THREE.Mesh(
        new THREE.BoxGeometry(0.32, 0.96, 0.14),
        this.makeMetalMat(0x2b323b, 0.5, 0.72),
      )
      sw.add(plate)

      const ledMat = new THREE.MeshStandardMaterial({
        color: 0x1b3026,
        emissive: 0x35ff88,
        emissiveIntensity: 0.12,
      })
      this.toggleLeds.push(ledMat)
      const led = new THREE.Mesh(new THREE.SphereGeometry(0.055, 10, 10), ledMat)
      led.position.set(0, 0.34, 0.09)
      sw.add(led)

      const nut = new THREE.Mesh(
        new THREE.CylinderGeometry(0.08, 0.08, 0.07, 6),
        new THREE.MeshStandardMaterial({ color: 0x8a95a3, roughness: 0.3, metalness: 0.88 }),
      )
      nut.rotation.x = Math.PI / 2
      nut.position.set(0, -0.02, 0.08)
      sw.add(nut)

      const pivot = new THREE.Group()
      pivot.position.set(0, -0.02, 0.1)
      const bat = new THREE.Mesh(
        new THREE.CylinderGeometry(0.032, 0.048, 0.36, 10),
        new THREE.MeshStandardMaterial({ color: 0xe6edf5, roughness: 0.18, metalness: 0.95 }),
      )
      bat.rotation.x = Math.PI / 2
      bat.position.z = 0.17
      pivot.add(bat)
      sw.add(pivot)
      this.togglePivots.push(pivot)

      const lblPlate = this.makePlate(lbl, 0.3, 0.13, '#ffe082', '#14181e')
      lblPlate.position.set(0, -0.34, 0.076)
      sw.add(lblPlate)

      this.addHitBox(sw, `toggle:${idx}`, 0.36, 1.04, 0.62, 0, 0, 0.2)
      deck.add(sw)
    })

    // 2. Guarded IGNITION Switch
    const ign = new THREE.Group()
    ign.position.set(-0.24, 0.02, 0.09)
    const ignBase = new THREE.Mesh(
      new THREE.BoxGeometry(0.56, 0.96, 0.16),
      this.makeMetalMat(0x282328, 0.48, 0.7),
    )
    ign.add(ignBase)
    const ignLbl = this.makePlate('IGN', 0.46, 0.16, '#ff5c5c', '#1c1113')
    ignLbl.position.set(0, -0.34, 0.086)
    ign.add(ignLbl)

    this.ignitionLed = new THREE.MeshStandardMaterial({
      color: 0x3b1818,
      emissive: 0xff4048,
      emissiveIntensity: 0.15,
    })
    const ignLedMesh = new THREE.Mesh(new THREE.SphereGeometry(0.06, 10, 10), this.ignitionLed)
    ignLedMesh.position.set(0, 0.36, 0.1)
    ign.add(ignLedMesh)

    this.ignitionPivot = new THREE.Group()
    this.ignitionPivot.position.set(0, -0.02, 0.11)
    const ignBat = new THREE.Mesh(
      new THREE.CylinderGeometry(0.045, 0.06, 0.36, 12),
      new THREE.MeshStandardMaterial({ color: 0xff3b3b, roughness: 0.3, metalness: 0.55 }),
    )
    ignBat.rotation.x = Math.PI / 2
    ignBat.position.z = 0.16
    this.ignitionPivot.add(ignBat)
    ign.add(this.ignitionPivot)

    // Translucent red safety cover hinged at top
    this.safetyCoverPivot = new THREE.Group()
    this.safetyCoverPivot.position.set(0, 0.25, 0.11)
    const cap = new THREE.Mesh(
      new THREE.BoxGeometry(0.32, 0.5, 0.36),
      new THREE.MeshPhysicalMaterial({
        color: 0xff2c38,
        transparent: true,
        opacity: 0.62,
        roughness: 0.15,
      }),
    )
    cap.position.set(0, -0.24, 0.18)
    this.safetyCoverPivot.add(cap)
    ign.add(this.safetyCoverPivot)

    this.addHitBox(ign, 'ignition', 0.6, 1.04, 0.72, 0, 0, 0.26)
    deck.add(ign)

    // 3. Knurled Rotary Tuning Dial
    const dialBase = new THREE.Group()
    dialBase.position.set(0.42, 0.02, 0.1)
    const dbPlate = new THREE.Mesh(
      new THREE.BoxGeometry(0.68, 0.96, 0.14),
      this.makeMetalMat(0x272f38, 0.48, 0.72),
    )
    dialBase.add(dbPlate)
    const dialLbl = this.makePlate('TUNE', 0.54, 0.16, '#38e8ff', '#10181f')
    dialLbl.position.set(0, -0.35, 0.076)
    dialBase.add(dialLbl)

    this.dialLedMat = new THREE.MeshStandardMaterial({
      color: 0x1e3844,
      emissive: 0x38e8ff,
      emissiveIntensity: 0.25,
    })
    const dialRing = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.025, 8, 24), this.dialLedMat)
    dialRing.position.set(0, 0.04, 0.09)
    dialBase.add(dialRing)

    this.dialKnobGroup = new THREE.Group()
    this.dialKnobGroup.position.set(0, 0.04, 0.12)
    const knob = new THREE.Mesh(
      new THREE.CylinderGeometry(0.23, 0.25, 0.22, 16),
      new THREE.MeshStandardMaterial({ color: 0x56616e, roughness: 0.35, metalness: 0.85 }),
    )
    knob.rotation.x = Math.PI / 2
    knob.position.z = 0.09
    this.dialKnobGroup.add(knob)
    const marker = new THREE.Mesh(
      new THREE.BoxGeometry(0.05, 0.18, 0.06),
      new THREE.MeshStandardMaterial({ color: 0xffe066, emissive: 0xffd166, emissiveIntensity: 0.7 }),
    )
    marker.position.set(0, 0.1, 0.21)
    this.dialKnobGroup.add(marker)
    dialBase.add(this.dialKnobGroup)

    this.addHitBox(dialBase, 'dial', 0.72, 1.0, 0.58, 0, 0, 0.18)
    deck.add(dialBase)

    // 4. Hydraulic Pressure Vertical Slider
    const pBase = new THREE.Group()
    pBase.position.set(1.02, 0.02, 0.1)
    const pbPlate = new THREE.Mesh(
      new THREE.BoxGeometry(0.46, 0.96, 0.14),
      this.makeMetalMat(0x283038, 0.5, 0.7),
    )
    pBase.add(pbPlate)
    const pLbl = this.makePlate('PSI', 0.36, 0.14, '#42ff88', '#111b15')
    pLbl.position.set(0, -0.37, 0.076)
    pBase.add(pLbl)

    const pTrack = new THREE.Mesh(
      new THREE.BoxGeometry(0.08, 0.62, 0.06),
      new THREE.MeshStandardMaterial({ color: 0x0c0f14, roughness: 0.8 }),
    )
    pTrack.position.set(0, 0.04, 0.08)
    pBase.add(pTrack)

    // Green zone indicator strip beside track
    const greenZone = new THREE.Mesh(
      new THREE.BoxGeometry(0.05, 0.16, 0.04),
      new THREE.MeshStandardMaterial({ color: 0x39f27a, emissive: 0x39f27a, emissiveIntensity: 0.8 }),
    )
    greenZone.position.set(-0.1, 0.04 + (0.65 - 0.5) * 0.54, 0.08)
    pBase.add(greenZone)

    this.pressureLedMat = new THREE.MeshStandardMaterial({
      color: 0x26402e,
      emissive: 0x42ff88,
      emissiveIntensity: 0.25,
    })
    this.pressureCarriage = new THREE.Group()
    this.pressureCarriage.position.set(0, -0.1, 0.16)
    const pHandle = new THREE.Mesh(
      new THREE.BoxGeometry(0.3, 0.13, 0.16),
      new THREE.MeshStandardMaterial({ color: 0xaab4bf, roughness: 0.28, metalness: 0.86 }),
    )
    this.pressureCarriage.add(pHandle)
    const pStrip = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.035, 0.05), this.pressureLedMat)
    pStrip.position.z = 0.085
    this.pressureCarriage.add(pStrip)
    pBase.add(this.pressureCarriage)

    this.addHitBox(pBase, 'pressure', 0.52, 1.0, 0.52, 0, 0, 0.16)
    deck.add(pBase)

    // 5. Manual Charge Crank (right)
    const crankBase = new THREE.Group()
    crankBase.position.set(1.58, 0.02, 0.1)
    const cbPlate = new THREE.Mesh(
      new THREE.BoxGeometry(0.66, 0.96, 0.14),
      this.makeMetalMat(0x2a2f36, 0.48, 0.72),
    )
    crankBase.add(cbPlate)
    const cLbl = this.makePlate('CHARGE', 0.56, 0.14, '#ffcf5c', '#18140d')
    cLbl.position.set(0, -0.37, 0.076)
    crankBase.add(cLbl)

    // 8 radial charge LEDs
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 - Math.PI / 2
      const m = new THREE.MeshStandardMaterial({
        color: 0x332d18,
        emissive: 0xffd166,
        emissiveIntensity: 0.1,
      })
      this.crankLedMats.push(m)
      const led = new THREE.Mesh(new THREE.SphereGeometry(0.038, 8, 8), m)
      led.position.set(Math.cos(a) * 0.27, 0.04 + Math.sin(a) * 0.27, 0.09)
      crankBase.add(led)
    }

    this.crankHubGroup = new THREE.Group()
    this.crankHubGroup.position.set(0, 0.04, 0.12)
    const hub = new THREE.Mesh(
      new THREE.CylinderGeometry(0.11, 0.13, 0.14, 14),
      new THREE.MeshStandardMaterial({ color: 0x9aa4b0, roughness: 0.3, metalness: 0.88 }),
    )
    hub.rotation.x = Math.PI / 2
    hub.position.z = 0.06
    this.crankHubGroup.add(hub)
    const arm = new THREE.Mesh(
      new THREE.BoxGeometry(0.07, 0.28, 0.06),
      new THREE.MeshStandardMaterial({ color: 0xd9b355, roughness: 0.32, metalness: 0.82 }),
    )
    arm.position.set(0, 0.12, 0.12)
    this.crankHubGroup.add(arm)
    const handle = new THREE.Mesh(
      new THREE.CylinderGeometry(0.065, 0.065, 0.24, 12),
      new THREE.MeshStandardMaterial({ color: 0xd96e2b, roughness: 0.42, metalness: 0.25 }),
    )
    handle.rotation.x = Math.PI / 2
    handle.position.set(0, 0.24, 0.24)
    this.crankHubGroup.add(handle)
    crankBase.add(this.crankHubGroup)

    this.addHitBox(crankBase, 'crank', 0.72, 1.0, 0.65, 0, 0, 0.22)
    deck.add(crankBase)

    this.scene.add(deck)
  }

  private buildLowerDeck(): void {
    const low = new THREE.Group()
    low.position.set(0, -3.26, 0.1)

    // 1. Dual Thrust Throttles (independent multi-touch!)
    const thrPlate = new THREE.Mesh(
      new THREE.BoxGeometry(1.24, 1.12, 0.16),
      this.makeMetalMat(0x272d36, 0.5, 0.72),
    )
    thrPlate.position.set(-1.26, 0, 0)
    low.add(thrPlate)
    const thrLbl = this.makePlate('THRUST L/R', 1.06, 0.16, '#ffd166', '#14181e')
    thrLbl.position.set(-1.26, -0.47, 0.088)
    low.add(thrLbl)

    const buildThrottle = (x: number, id: string): THREE.Group => {
      const slot = new THREE.Mesh(
        new THREE.BoxGeometry(0.11, 0.68, 0.08),
        new THREE.MeshStandardMaterial({ color: 0x0b0e12, roughness: 0.8 }),
      )
      slot.position.set(x, 0.1, 0.07)
      low.add(slot)

      const g = new THREE.Group()
      g.position.set(x, -0.18, 0.18)
      const stalk = new THREE.Mesh(
        new THREE.BoxGeometry(0.08, 0.08, 0.28),
        new THREE.MeshStandardMaterial({ color: 0xaab4c0, roughness: 0.28, metalness: 0.9 }),
      )
      g.add(stalk)
      const grip = new THREE.Mesh(
        new THREE.BoxGeometry(0.42, 0.16, 0.16),
        new THREE.MeshStandardMaterial({ color: 0x3b444f, roughness: 0.45, metalness: 0.5 }),
      )
      grip.position.z = 0.16
      g.add(grip)
      const stripe = new THREE.Mesh(
        new THREE.BoxGeometry(0.36, 0.04, 0.04),
        new THREE.MeshStandardMaterial({ color: 0xffb703, emissive: 0xffb703, emissiveIntensity: 0.35 }),
      )
      stripe.position.set(0, 0, 0.24)
      g.add(stripe)
      low.add(g)

      this.addHitBox(low, id, 0.58, 1.08, 0.68, x, 0.02, 0.24)
      return g
    }

    this.throttleLGroup = buildThrottle(-1.54, 'throttle:L')
    this.throttleRGroup = buildThrottle(-0.98, 'throttle:R')

    // 2. Mechanical Shift Gate (REV / N / DRV / OVR)
    const shBase = new THREE.Group()
    shBase.position.set(-0.22, 0, 0.02)
    const shPlate = new THREE.Mesh(
      new THREE.BoxGeometry(0.74, 1.12, 0.16),
      this.makeMetalMat(0x282e37, 0.5, 0.72),
    )
    shBase.add(shPlate)
    SHIFT_ORDER.forEach((gate, i) => {
      const y = -0.3 + i * 0.22
      const notch = new THREE.Mesh(
        new THREE.BoxGeometry(0.36, 0.06, 0.05),
        new THREE.MeshStandardMaterial({ color: 0x0b0d11 }),
      )
      notch.position.set(-0.08, y, 0.08)
      shBase.add(notch)

      const m = new THREE.MeshStandardMaterial({
        color: gate === 'OVR' ? 0x451618 : 0x1b3036,
        emissive: gate === 'OVR' ? 0xff3b3b : gate === 'DRV' ? 0x39f27a : 0xffd166,
        emissiveIntensity: 0.18,
      })
      this.shiftLedMats.push(m)
      const led = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.08, 0.06), m)
      led.position.set(0.22, y, 0.08)
      shBase.add(led)
    })

    const shLbl = this.makePlate('SHIFT', 0.58, 0.15, '#ffd166', '#14181e')
    shLbl.position.set(0, -0.46, 0.088)
    shBase.add(shLbl)

    this.shiftStickGroup = new THREE.Group()
    this.shiftStickGroup.position.set(-0.08, -0.08, 0.16)
    const shaft = new THREE.Mesh(
      new THREE.CylinderGeometry(0.032, 0.032, 0.34, 10),
      new THREE.MeshStandardMaterial({ color: 0xd8e0ea, roughness: 0.2, metalness: 0.92 }),
    )
    shaft.rotation.x = Math.PI / 2
    shaft.position.z = 0.12
    this.shiftStickGroup.add(shaft)
    const ball = new THREE.Mesh(
      new THREE.SphereGeometry(0.115, 16, 16),
      new THREE.MeshStandardMaterial({ color: 0xe63946, roughness: 0.24, metalness: 0.35 }),
    )
    ball.position.z = 0.3
    this.shiftStickGroup.add(ball)
    shBase.add(this.shiftStickGroup)

    this.addHitBox(shBase, 'shift', 0.78, 1.12, 0.72, 0, 0, 0.26)
    low.add(shBase)

    // 3. Maintenance Mini-Bay (Fuse Cartridge + Power Cable Plug)
    const mBay = new THREE.Group()
    mBay.position.set(0.68, 0, 0.02)
    const mbPlate = new THREE.Mesh(
      new THREE.BoxGeometry(0.94, 1.12, 0.16),
      this.makeMetalMat(0x272a2f, 0.55, 0.65),
    )
    mBay.add(mbPlate)
    const mbLbl = this.makePlate('MAINT', 0.76, 0.15, '#ff9f43', '#1a1510')
    mbLbl.position.set(0, -0.46, 0.088)
    mBay.add(mbLbl)

    // Fuse clips & cartridge (left side of maint bay)
    this.fuseLedMat = new THREE.MeshStandardMaterial({
      color: 0x203528,
      emissive: 0x39f27a,
      emissiveIntensity: 0.5,
    })
    const fLed = new THREE.Mesh(new THREE.SphereGeometry(0.042, 8, 8), this.fuseLedMat)
    fLed.position.set(-0.22, 0.4, 0.09)
    mBay.add(fLed)

    const clipMat = new THREE.MeshStandardMaterial({ color: 0xd9b355, roughness: 0.32, metalness: 0.85 })
    const topClip = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.09, 0.14), clipMat)
    topClip.position.set(-0.22, 0.26, 0.12)
    mBay.add(topClip)
    const botClip = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.09, 0.14), clipMat)
    botClip.position.set(-0.22, -0.22, 0.12)
    mBay.add(botClip)

    this.fuseGroup = new THREE.Group()
    this.fuseGroup.position.set(-0.22, 0.02, 0.15)
    this.fuseGlowMat = new THREE.MeshStandardMaterial({
      color: 0xffd166,
      emissive: 0xffb703,
      emissiveIntensity: 0.9,
      transparent: true,
      opacity: 0.9,
    })
    const fTube = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.42, 12), this.fuseGlowMat)
    this.fuseGroup.add(fTube)
    const capT = new THREE.Mesh(new THREE.CylinderGeometry(0.082, 0.082, 0.08, 12), clipMat)
    capT.position.y = 0.2
    this.fuseGroup.add(capT)
    const capB = new THREE.Mesh(new THREE.CylinderGeometry(0.082, 0.082, 0.08, 12), clipMat)
    capB.position.y = -0.2
    this.fuseGroup.add(capB)
    mBay.add(this.fuseGroup)
    this.addHitBox(mBay, 'fuse', 0.46, 0.9, 0.56, -0.22, 0.06, 0.18)

    // Braided Power Cable + Plug (right side of maint bay)
    this.cableLedMat = new THREE.MeshStandardMaterial({
      color: 0x203528,
      emissive: 0x39f27a,
      emissiveIntensity: 0.5,
    })
    const cLed = new THREE.Mesh(new THREE.SphereGeometry(0.042, 8, 8), this.cableLedMat)
    cLed.position.set(0.24, 0.4, 0.09)
    mBay.add(cLed)

    const socket = new THREE.Mesh(
      new THREE.CylinderGeometry(0.11, 0.12, 0.14, 14),
      new THREE.MeshStandardMaterial({ color: 0x121519, roughness: 0.6 }),
    )
    socket.rotation.x = Math.PI / 2
    socket.position.set(0.24, 0.18, 0.1)
    mBay.add(socket)

    this.cablePlugGroup = new THREE.Group()
    this.cablePlugGroup.position.set(0.24, 0.18, 0.2)
    const plugBody = new THREE.Mesh(
      new THREE.CylinderGeometry(0.095, 0.1, 0.22, 12),
      new THREE.MeshStandardMaterial({ color: 0xd93a2b, roughness: 0.35, metalness: 0.35 }),
    )
    plugBody.rotation.x = Math.PI / 2
    this.cablePlugGroup.add(plugBody)
    mBay.add(this.cablePlugGroup)

    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.24, -0.34, 0.12),
      new THREE.Vector3(0.32, -0.22, 0.28),
      new THREE.Vector3(0.24, 0.08, 0.28),
      new THREE.Vector3(0.24, 0.18, 0.22),
    ])
    this.cableLineMesh = new THREE.Mesh(
      new THREE.TubeGeometry(curve, 16, 0.038, 8, false),
      new THREE.MeshStandardMaterial({ color: 0xf4a261, roughness: 0.55, metalness: 0.2 }),
    )
    mBay.add(this.cableLineMesh)
    this.addHitBox(mBay, 'cable', 0.48, 0.9, 0.62, 0.24, 0.04, 0.2)
    low.add(mBay)

    // 4. Hazard T-Bar Vent Pull Handle (right)
    const vBase = new THREE.Group()
    vBase.position.set(1.56, 0, 0.02)
    const vbPlate = new THREE.Mesh(
      new THREE.BoxGeometry(0.72, 1.12, 0.16),
      this.makeMetalMat(0x282e36, 0.5, 0.72),
    )
    vBase.add(vbPlate)
    const vLbl = this.makePlate('VENT', 0.56, 0.15, '#e5a910', '#18140d')
    vLbl.position.set(0, -0.46, 0.088)
    vBase.add(vLbl)

    const vHazard = new THREE.MeshStandardMaterial({ map: this.hazardTex, roughness: 0.45 })
    this.ventBarGroup = new THREE.Group()
    this.ventBarGroup.position.set(0, 0.06, 0.18)
    const vStem = new THREE.Mesh(
      new THREE.CylinderGeometry(0.045, 0.045, 0.44, 12),
      new THREE.MeshStandardMaterial({ color: 0xbac4cf, roughness: 0.25, metalness: 0.9 }),
    )
    vStem.rotation.x = Math.PI / 2
    this.ventBarGroup.add(vStem)
    const tBar = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.16, 0.15), vHazard)
    tBar.position.z = 0.24
    this.ventBarGroup.add(tBar)
    vBase.add(this.ventBarGroup)

    this.addHitBox(vBase, 'vent', 0.78, 1.12, 0.85, 0, 0.04, 0.28)
    low.add(vBase)

    this.scene.add(low)
  }

  private buildDropDownVisor(): void {
    // Pivots from overhead canopy brow downward directly in front of canopy!
    this.visorArmPivot = new THREE.Group()
    this.visorArmPivot.position.set(0, 3.84, 0.26)

    const armMat = this.makeMetalMat(0x4b5563, 0.35, 0.85)
    for (const side of [-1, 1]) {
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.11, 1.55, 0.12), armMat)
      arm.position.set(side * 1.18, -0.68, 0.48)
      arm.rotation.x = -0.34
      this.visorArmPivot.add(arm)

      const hinge = new THREE.Mesh(
        new THREE.CylinderGeometry(0.12, 0.12, 0.22, 12),
        new THREE.MeshStandardMaterial({ color: 0xd9b355, roughness: 0.32, metalness: 0.82 }),
      )
      hinge.rotation.z = Math.PI / 2
      hinge.position.set(side * 1.18, 0, 0.12)
      this.visorArmPivot.add(hinge)
    }

    // Chunky Dual-Lens Optical Visor Housing
    const scope = new THREE.Group()
    scope.position.set(0, -1.32, 0.78)
    const housing = new THREE.Mesh(
      new THREE.BoxGeometry(2.68, 0.96, 0.48),
      this.makeMetalMat(0x2d3540, 0.42, 0.78),
    )
    scope.add(housing)

    // Twin protruding lens barrels
    for (const sx of [-0.66, 0.66]) {
      const barrel = new THREE.Mesh(
        new THREE.CylinderGeometry(0.42, 0.44, 0.34, 24),
        new THREE.MeshStandardMaterial({ color: 0x1c2128, roughness: 0.35, metalness: 0.85 }),
      )
      barrel.rotation.x = Math.PI / 2
      barrel.position.set(sx, 0, 0.22)
      scope.add(barrel)

      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(0.41, 0.032, 10, 28),
        new THREE.MeshStandardMaterial({ color: 0xd9b355, roughness: 0.3, metalness: 0.85 }),
      )
      ring.position.set(sx, 0, 0.38)
      scope.add(ring)
    }

    // Live twin-lens optical HUD overlay plane
    this.visorHudMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(2.58, 1.29),
      new THREE.MeshBasicMaterial({
        map: this.visorHUD.texture,
        transparent: true,
        depthWrite: false,
      }),
    )
    this.visorHudMesh.position.set(0, 0, 0.42)
    scope.add(this.visorHudMesh)

    // Bottom yellow pull-tab bar
    const tab = new THREE.Mesh(
      new THREE.BoxGeometry(0.92, 0.12, 0.18),
      new THREE.MeshStandardMaterial({
        color: 0xffcf5c,
        emissive: 0xffa600,
        emissiveIntensity: 0.35,
        roughness: 0.4,
      }),
    )
    tab.position.set(0, -0.54, 0.26)
    scope.add(tab)

    this.addHitBox(scope, 'visor', 2.86, 1.32, 0.86, 0, -0.06, 0.24)
    this.visorArmPivot.add(scope)
    this.scene.add(this.visorArmPivot)
  }

  private buildParticles(): void {
    // Glass shard pool
    const shardGeo = new THREE.TetrahedronGeometry(0.11, 0)
    const shardMat = new THREE.MeshPhysicalMaterial({
      color: 0xdcf7ff,
      emissive: 0x62b8d4,
      emissiveIntensity: 0.35,
      transparent: true,
      opacity: 0.88,
      roughness: 0.08,
    })
    for (let i = 0; i < 24; i++) {
      const mesh = new THREE.Mesh(shardGeo, shardMat)
      mesh.visible = false
      this.scene.add(mesh)
      this.shards.push({
        mesh,
        vel: new THREE.Vector3(),
        rotVel: new THREE.Vector3(),
        life: 0,
      })
    }

    // Electric spark pool
    const sparkGeo = new THREE.BoxGeometry(0.05, 0.05, 0.16)
    const sparkMat = new THREE.MeshBasicMaterial({ color: 0xffd166 })
    for (let i = 0; i < 24; i++) {
      const mesh = new THREE.Mesh(sparkGeo, sparkMat)
      mesh.visible = false
      this.scene.add(mesh)
      this.sparks.push({ mesh, vel: new THREE.Vector3(), life: 0, maxLife: 0.4 })
    }

    // Steam puff pool
    const puffGeo = new THREE.SphereGeometry(0.16, 10, 10)
    for (let i = 0; i < 26; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xe6f2f8,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      })
      const mesh = new THREE.Mesh(puffGeo, mat)
      mesh.visible = false
      this.scene.add(mesh)
      this.steamPuffs.push({ mesh, vel: new THREE.Vector3(), life: 0, maxLife: 1.0 })
    }
  }

  private spawnGlassShatter(): void {
    const count = this.quality === 'high' ? this.shards.length : 12
    for (let i = 0; i < count; i++) {
      const s = this.shards[i]
      s.mesh.visible = true
      s.mesh.position.set(
        this.glassWorldPos.x + (Math.random() - 0.5) * 0.9,
        this.glassWorldPos.y + (Math.random() - 0.5) * 0.7,
        this.glassWorldPos.z + 0.12,
      )
      s.mesh.scale.set(
        0.7 + Math.random() * 1.1,
        0.6 + Math.random() * 0.9,
        0.25 + Math.random() * 0.35,
      )
      s.vel.set(
        (Math.random() - 0.5) * 5.2,
        1.4 + Math.random() * 3.4,
        1.8 + Math.random() * 3.4,
      )
      s.rotVel.set(
        (Math.random() - 0.5) * 14,
        (Math.random() - 0.5) * 14,
        (Math.random() - 0.5) * 14,
      )
      s.life = 1.6 + Math.random() * 0.8
    }
    this.shakeIntensity = Math.max(this.shakeIntensity, 0.24)
  }

  private spawnSparks(origin: THREE.Vector3, count = 12): void {
    const max = this.quality === 'high' ? count : Math.ceil(count * 0.5)
    let spawned = 0
    for (const sp of this.sparks) {
      if (sp.life > 0) continue
      sp.mesh.visible = true
      sp.mesh.position.copy(origin)
      sp.vel.set(
        (Math.random() - 0.5) * 4.2,
        0.6 + Math.random() * 3.0,
        1.2 + Math.random() * 2.2,
      )
      sp.maxLife = 0.25 + Math.random() * 0.3
      sp.life = sp.maxLife
      spawned++
      if (spawned >= max) break
    }
  }

  private spawnSteamBurst(origin: THREE.Vector3, count = 10): void {
    const max = this.quality === 'high' ? count : Math.ceil(count * 0.5)
    let spawned = 0
    for (const p of this.steamPuffs) {
      if (p.life > 0) continue
      p.mesh.visible = true
      p.mesh.position.set(
        origin.x + (Math.random() - 0.5) * 0.45,
        origin.y + (Math.random() - 0.5) * 0.2,
        origin.z + Math.random() * 0.25,
      )
      p.mesh.scale.setScalar(0.6 + Math.random() * 0.6)
      p.vel.set(
        (Math.random() - 0.5) * 1.1,
        1.4 + Math.random() * 1.6,
        0.4 + Math.random() * 0.8,
      )
      p.maxLife = 0.7 + Math.random() * 0.6
      p.life = p.maxLife
      spawned++
      if (spawned >= max) break
    }
  }

  handleEvent(event: CockpitEvent): void {
    switch (event.type) {
      case 'CORE_LOCK':
        if (event.locked) this.shakeIntensity = Math.max(this.shakeIntensity, 0.11)
        break
      case 'GLASS_CRACK':
        this.shakeIntensity = Math.max(this.shakeIntensity, 0.14)
        this.spawnSparks(this.glassWorldPos, 6)
        break
      case 'GLASS_SHATTER':
        this.spawnGlassShatter()
        break
      case 'OVERDRIVE':
        if (event.active) {
          this.shakeIntensity = Math.max(this.shakeIntensity, 0.26)
          this.spawnSparks(this.glassWorldPos, 10)
        }
        break
      case 'IGNITION':
        this.shakeIntensity = Math.max(this.shakeIntensity, 0.1)
        break
      case 'IGNITION_DENIED':
        this.shakeIntensity = Math.max(this.shakeIntensity, 0.08)
        break
      case 'VENT_PURGE':
        this.spawnSteamBurst(this.ventWorldPos, 14)
        this.shakeIntensity = Math.max(this.shakeIntensity, 0.07)
        break
      case 'CABLE_TOGGLE':
        if (!event.connected) this.spawnSparks(this.cableWorldPos, 10)
        break
      case 'FUSE_BLOW':
        this.spawnSparks(this.fuseWorldPos, 18)
        this.spawnSteamBurst(this.fuseWorldPos, 6)
        this.shakeIntensity = Math.max(this.shakeIntensity, 0.22)
        break
      case 'GEAR_SHIFT':
        this.shakeIntensity = Math.max(this.shakeIntensity, 0.065)
        break
      case 'SWORD_LOCK':
        this.spawnSparks(this.swordWorldPos, 14)
        this.spawnSteamBurst(this.swordWorldPos, 5)
        this.shakeIntensity = Math.max(this.shakeIntensity, 0.2)
        break
      case 'SWORD_SURGE':
        this.shakeIntensity = Math.max(this.shakeIntensity, 0.12)
        break
      case 'REVOLVER_FIRE':
        this.spawnSparks(this.revolverWorldPos, 16)
        this.spawnSteamBurst(this.revolverWorldPos, 4)
        this.shakeIntensity = Math.max(this.shakeIntensity, 0.24)
        break
      case 'REVOLVER_CLOSE':
        this.shakeIntensity = Math.max(this.shakeIntensity, 0.06)
        break
    }
    this.armsDeck.handleEvent(event)
  }

  setDeck(deck: DeckView, instant = false): void {
    this.activeDeck = deck
    if (!this.isWideLayout) {
      this.targetCamX = deck === 'main' ? 0 : ARMS_DECK_OFFSET_X
      if (instant) this.currentCamX = this.targetCamX
    }
  }

  getDeck(): DeckView {
    return this.activeDeck
  }

  isWide(): boolean {
    return this.isWideLayout
  }

  setQuality(quality: QualityMode): void {
    this.quality = quality
    this.renderer.shadowMap.enabled = quality === 'high'
    this.renderer.setPixelRatio(quality === 'high' ? Math.min(window.devicePixelRatio || 1, 2) : 1)
    this.resize()
  }

  resize(): void {
    const w = Math.max(1, this.container.clientWidth)
    const h = Math.max(1, this.container.clientHeight)
    const aspect = w / h

    this.camera.aspect = aspect
    this.isWideLayout = aspect >= 1.05
    this.camera.fov = this.isWideLayout ? 46 : 50

    // Wide desktop shows BOTH MAIN + ARMS side by side; portrait focuses cleanly on active deck
    const vRad = THREE.MathUtils.degToRad(this.camera.fov * 0.5)
    const tanHalf = Math.tan(vRad)
    const needHeight = this.isWideLayout ? 9.15 : 8.65
    const needWidth = this.isWideLayout ? 9.45 : 4.65
    const distForH = needHeight / (2 * tanHalf)
    const distForW = needWidth / (2 * tanHalf * aspect)
    const dist = Math.max(distForH, distForW)

    this.targetCamX = this.isWideLayout
      ? ARMS_DECK_OFFSET_X * 0.5
      : this.activeDeck === 'main'
        ? 0
        : ARMS_DECK_OFFSET_X
    this.currentCamX = this.targetCamX

    this.baseCamPos.set(this.currentCamX, this.isWideLayout ? 0.18 : 0.14, dist)
    this.baseCamTarget.set(this.currentCamX, this.isWideLayout ? 0.08 : 0.04, 0)
    this.camera.position.copy(this.baseCamPos)
    this.camera.lookAt(this.baseCamTarget)
    this.camera.updateProjectionMatrix()

    this.renderer.setPixelRatio(this.quality === 'high' ? Math.min(window.devicePixelRatio || 1, 2) : 1)
    this.renderer.setSize(w, h)
  }

  update(dt: number, state: Readonly<CockpitState>): void {
    this.time += dt
    const t = this.time

    // Dynamic lighting based on power state
    const isDark = state.powerState === 'DARK'
    const isOvr = state.powerState === 'OVERDRIVE'
    const isFault = state.powerState === 'FAULT'
    const core = state.coreSlot.insertedCoreId ? CORES[state.coreSlot.insertedCoreId] : null
    const coreColor = core ? core.primaryColor : 0x22e5ff

    this.ambientLight.intensity = isDark ? 0.65 : isOvr ? 0.92 : 0.95
    this.consoleLight.color.setHex(isOvr ? 0xff4242 : isFault ? 0xff7030 : coreColor)
    this.consoleLight.intensity = isDark
      ? 0.25
      : isOvr
        ? 2.2 + Math.sin(t * 16) * 0.6
        : state.powerState === 'ACTIVE'
          ? 1.55
          : 0.9

    const pulse = core && state.coreSlot.locked
      ? 0.6 + 0.4 * Math.abs(Math.sin(state.coreSlot.standbyBeat * Math.PI))
      : 0
    this.coreGlowLight.color.setHex(coreColor)
    this.coreGlowLight.intensity = isDark ? 0 : core ? 0.8 + pulse * 1.4 : 0

    this.warningBeaconLight.intensity =
      isOvr ? 1.8 + Math.max(0, Math.sin(t * 11)) * 2.4 : isFault ? 0.6 + Math.max(0, Math.sin(t * 5)) * 1.8 : 0

    // Hangar lights & pylon ring
    const stripColor = isOvr ? 0xff3038 : isFault ? 0xff6b2b : isDark ? 0x16324f : coreColor
    this.hangarStrips.forEach((m, i) => {
      m.emissive.setHex(stripColor)
      const chase = state.powerState === 'ACTIVE' || isOvr
        ? 0.6 + Math.max(0, Math.sin(t * (isOvr ? 10 : 5) - i * 1.1)) * 1.4
        : isDark
          ? 0.28
          : 0.65
      m.emissiveIntensity = chase
    })
    this.hangarLight.color.setHex(stripColor)
    this.hangarLight.intensity = isDark ? 0.9 : isOvr ? 2.6 : 1.7
    this.pylonRing.rotation.z = t * (state.powerState === 'ACTIVE' ? 0.9 : isOvr ? 2.6 : 0.2)
    ;(this.pylonRing.material as THREE.MeshStandardMaterial).emissive.setHex(stripColor)

    // 4-gang toggles
    for (let i = 0; i < 4; i++) {
      const on = state.toggles[i]
      const targetRot = on ? -0.58 : 0.58
      this.togglePivots[i].rotation.x += (targetRot - this.togglePivots[i].rotation.x) * Math.min(1, dt * 16)
      this.toggleLeds[i].emissiveIntensity = on ? 1.8 : 0.08
    }

    // Ignition & Safety Cover
    const coverTarget = state.safetyCoverOpen ? -1.42 : 0
    this.safetyCoverPivot.rotation.x += (coverTarget - this.safetyCoverPivot.rotation.x) * Math.min(1, dt * 14)
    const ignTarget = state.ignitionToggle ? -0.58 : 0.58
    this.ignitionPivot.rotation.x += (ignTarget - this.ignitionPivot.rotation.x) * Math.min(1, dt * 14)
    this.ignitionLed.emissive.setHex(state.powerState === 'READY' ? 0xffd166 : state.ignitionToggle ? 0x39f27a : 0xff4048)
    this.ignitionLed.emissiveIntensity =
      state.powerState === 'READY' ? 1.2 + Math.sin(t * 9) * 0.7 : state.ignitionToggle ? 1.8 : 0.16

    // Core drive slot & lock lever
    if (core) {
      this.coreInsertedMesh.visible = true
      this.coreInsertedMat.color.setHex(core.primaryColor)
      this.coreInsertedMat.emissive.setHex(core.primaryColor)
      this.coreInsertedMat.emissiveIntensity = isDark ? 0.15 : 1.0 + pulse * 1.3
      this.coreInsertedAccentMat.emissive.setHex(core.accentColor)
      this.coreInsertedAccentMat.emissiveIntensity = isDark ? 0.1 : 0.8 + pulse
    } else {
      this.coreInsertedMesh.visible = false
    }

    this.coreSlotRails.forEach((m, idx) => {
      m.emissive.setHex(coreColor)
      const beatWave = state.coreSlot.locked
        ? 0.5 + 0.5 * Math.sin(state.coreSlot.standbyBeat * Math.PI * 2 - (idx % 3) * 0.8)
        : 0.1
      m.emissiveIntensity = isDark ? 0.05 : core ? 0.35 + beatWave * 1.6 : 0.2
    })

    // Lock lever swings forward when locked
    this.coreLockPivot.rotation.x = THREE.MathUtils.lerp(-0.35, 0.82, state.coreSlot.lockProgress)

    // Rack highlight
    CORE_ORDER.forEach((id) => {
      const mesh = this.rackCoreMeshes.get(id)!
      const mat = this.rackCoreGlowMats.get(id)!
      const inserted = state.coreSlot.insertedCoreId === id
      mesh.position.z = inserted ? 0.04 : 0.14
      mat.emissiveIntensity = inserted ? 0.18 : 0.95
    })

    // Smash-glass override box
    if (state.smashGlass.shattered) {
      this.glassCubeGroup.visible = false
    } else {
      this.glassCubeGroup.visible = true
      const stage = Math.min(2, state.smashGlass.cracks) as 0 | 1 | 2
      if (this.glassFaceMat.map !== this.glassTextures[stage]) {
        this.glassFaceMat.map = this.glassTextures[stage]
        this.glassFaceMat.needsUpdate = true
      }
      this.glassFaceMat.opacity = stage === 0 ? 0.62 : stage === 1 ? 0.78 : 0.9
    }
    this.overrideDomeMesh.position.z = state.smashGlass.buttonPressed ? 0.14 : 0.22
    this.overrideDomeMat.emissiveIntensity =
      isOvr ? 2.4 + Math.sin(t * 18) * 0.8 : state.smashGlass.shattered ? 1.5 + Math.sin(t * 8) * 0.5 : 0.55

    this.overdriveLeds.forEach((m, i) => {
      m.emissiveIntensity = isOvr ? 2.2 : i < state.smashGlass.cracks ? 1.7 : 0.12
    })

    // Rotary dial & pressure slider
    this.dialKnobGroup.rotation.z = -state.dial.angle
    this.dialLedMat.emissive.setHex(state.dial.locked ? 0x39f27a : 0x38e8ff)
    this.dialLedMat.emissiveIntensity = isDark ? 0.05 : state.dial.locked ? 1.9 : 0.6

    this.pressureCarriage.position.y = -0.23 + state.pressure.value * 0.54
    this.pressureLedMat.emissive.setHex(
      state.pressure.value > 0.85 ? 0xff3b3b : state.pressure.inZone ? 0x39f27a : 0xffcf5c,
    )
    this.pressureLedMat.emissiveIntensity = isDark ? 0.05 : 1.5

    // Manual crank & 8 charge LEDs
    this.crankHubGroup.rotation.z = -state.crank.angle
    const litLeds = Math.round((state.crank.charge / 100) * 8)
    this.crankLedMats.forEach((m, i) => {
      m.emissiveIntensity = isDark ? 0.05 : i < litLeds ? 1.65 : 0.08
    })

    // Dual throttles
    this.throttleLGroup.position.y = -0.18 + state.throttleL * 0.56
    this.throttleRGroup.position.y = -0.18 + state.throttleR * 0.56

    // Shift gate
    const gateIdx = SHIFT_ORDER.indexOf(state.shiftGate)
    const targetShiftY = -0.3 + gateIdx * 0.22
    this.shiftStickGroup.position.y += (targetShiftY - this.shiftStickGroup.position.y) * Math.min(1, dt * 15)
    this.shiftLedMats.forEach((m, i) => {
      m.emissiveIntensity = isDark ? 0.05 : i === gateIdx ? 2.0 : 0.12
    })

    // Vent pull bar
    this.ventBarGroup.position.z = 0.16 + state.vent.pull * 0.34
    if (state.heat > 80 && Math.random() < dt * (this.quality === 'high' ? 8 : 3)) {
      this.spawnSteamBurst(this.ventWorldPos, 1)
    }

    // Fuse & Cable maintenance visuals
    if (state.maintenance.fusePulled) {
      this.fuseGroup.position.set(-0.22, 0.02, 0.56)
      this.fuseGroup.rotation.x = 0.22
      this.fuseGlowMat.color.setHex(0x555555)
      this.fuseGlowMat.emissive.setHex(0x111111)
      this.fuseGlowMat.emissiveIntensity = 0
      this.fuseLedMat.emissive.setHex(0xff3b3b)
      this.fuseLedMat.emissiveIntensity = 1.4
    } else if (state.maintenance.fuseBlown) {
      this.fuseGroup.position.set(-0.22, 0.02, 0.15)
      this.fuseGroup.rotation.x = 0
      this.fuseGlowMat.color.setHex(0x2a2420)
      this.fuseGlowMat.emissive.setHex(0xff4222)
      this.fuseGlowMat.emissiveIntensity = 0.35 + Math.abs(Math.sin(t * 9)) * 0.65
      this.fuseLedMat.emissive.setHex(0xff3b3b)
      this.fuseLedMat.emissiveIntensity = 1.8
    } else {
      this.fuseGroup.position.set(-0.22, 0.02, 0.15)
      this.fuseGroup.rotation.x = 0
      this.fuseGlowMat.color.setHex(0xffd166)
      this.fuseGlowMat.emissive.setHex(0xffb703)
      this.fuseGlowMat.emissiveIntensity = isDark ? 0.15 : 1.0
      this.fuseLedMat.emissive.setHex(0x39f27a)
      this.fuseLedMat.emissiveIntensity = isDark ? 0.15 : 1.2
    }

    this.cablePlugGroup.position.set(
      0.24,
      state.maintenance.cableConnected ? 0.18 : 0.02,
      state.maintenance.cableConnected ? 0.2 : 0.44,
    )
    this.cablePlugGroup.rotation.x = state.maintenance.cableConnected ? 0 : 0.42
    this.cableLineMesh.visible = true
    this.cableLedMat.emissive.setHex(state.maintenance.cableConnected ? 0x39f27a : 0xff3b3b)
    this.cableLedMat.emissiveIntensity = isDark ? 0.15 : 1.2

    // Drop-down optics visor smooth rail descent
    // Stowed: retracted up against overhead arch showing brass lower rims + yellow pull tab
    // Deployed: dropped straight down right across canopy center over target pylon
    this.visorArmPivot.position.y = THREE.MathUtils.lerp(4.92, 3.92, state.visor.deployed)
    this.visorArmPivot.rotation.x = THREE.MathUtils.lerp(-0.18, 0.0, state.visor.deployed)
    this.visorHudMesh.visible = state.visor.deployed > 0.35

    // Update particles
    for (const s of this.shards) {
      if (s.life <= 0) continue
      s.life -= dt
      s.vel.y -= 9.2 * dt
      s.mesh.position.addScaledVector(s.vel, dt)
      s.mesh.rotation.x += s.rotVel.x * dt
      s.mesh.rotation.y += s.rotVel.y * dt
      s.mesh.rotation.z += s.rotVel.z * dt
      if (s.life <= 0) s.mesh.visible = false
    }

    for (const sp of this.sparks) {
      if (sp.life <= 0) continue
      sp.life -= dt
      sp.vel.y -= 8.0 * dt
      sp.mesh.position.addScaledVector(sp.vel, dt)
      if (sp.life <= 0) sp.mesh.visible = false
    }

    for (const p of this.steamPuffs) {
      if (p.life <= 0) continue
      p.life -= dt
      const ratio = Math.max(0, p.life / p.maxLife)
      p.mesh.position.addScaledVector(p.vel, dt)
      p.mesh.scale.addScalar(dt * 1.45)
      ;(p.mesh.material as THREE.MeshBasicMaterial).opacity = ratio * 0.42
      if (p.life <= 0) p.mesh.visible = false
    }

    // Dynamic canvas textures (throttled lightly for smooth performance)
    if (t - this.lastCrtUpdate > (this.quality === 'high' ? 0.045 : 0.1)) {
      this.lastCrtUpdate = t
      this.crtDisplay.updateCRT(state, t)
    }
    if (t - this.lastHudUpdate > (this.quality === 'high' ? 0.06 : 0.12)) {
      this.lastHudUpdate = t
      this.canopyHUD.updateCanopyHUD(state, t)
      if (state.visor.deployed > 0.25) {
        this.visorHUD.updateVisorHUD(state, t)
      }
    }

    // Smooth horizontal pan between MAIN and ARMS decks on portrait screens
    this.currentCamX += (this.targetCamX - this.currentCamX) * Math.min(1, dt * 10)
    this.baseCamPos.x = this.currentCamX
    this.baseCamTarget.x = this.currentCamX

    // Update right-hand ArmsDeck (gearbox, sword pedestal, revolver)
    this.armsDeck.update(dt, state)

    // Camera micro-shake
    let sx = 0
    let sy = 0
    if (this.shakeIntensity > 0.002) {
      sx = (Math.random() - 0.5) * this.shakeIntensity
      sy = (Math.random() - 0.5) * this.shakeIntensity
      this.shakeIntensity *= Math.exp(-12 * dt)
    } else {
      this.shakeIntensity = 0
    }
    this.camera.position.set(this.baseCamPos.x + sx, this.baseCamPos.y + sy, this.baseCamPos.z)
    this.camera.lookAt(this.baseCamTarget)

    this.renderer.render(this.scene, this.camera)
  }
}
