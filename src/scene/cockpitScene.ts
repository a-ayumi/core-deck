import * as THREE from 'three'
import {
  CAM_DEFAULT_ZOOM_PORTRAIT,
  CAM_DEFAULT_ZOOM_WIDE,
  CAM_ELEV_MAX,
  CAM_ELEV_MIN,
  CAM_PITCH_MAX,
  CAM_PITCH_MIN,
  CAM_YAW_CLOSED_LIMIT,
  CAM_ZOOM_MAX,
  CAM_ZOOM_MIN,
  CORE_ORDER,
  CORES,
} from '../core/constants.ts'
import type { CockpitEvent, CockpitState, CoreId, DeckView, QualityMode } from '../core/types.ts'
import {
  addScrewRow,
  makeHydraulicPipe,
  makeStencilDecal,
  makeVentLouver,
  makeWireBundle,
} from './greebles.ts'
import { LeftDoor } from './leftDoor.ts'
import {
  addPanelEdges,
  makeBezelBox,
  makeDetailedCoreCartridge,
  makeDetailedMushroomButton,
  makeDetailedToggle,
  makeJeweledLed,
  makePlate,
} from './parts.ts'
import { RightDoor } from './rightDoor.ts'
import {
  makeSculptedFlightYoke,
  makeSculptedPedal,
  makeSculptedPowerPlug,
  makeSculptedTwistPullLimiter,
} from './sculpted.ts'
import {
  DynamicDisplay,
  makeArmorBumpTexture,
  makeBrushedMetalTexture,
  makeGasPlanetTexture,
  makeGlassCrackTexture,
  makeGlowSpriteTexture,
  makeGratingTexture,
  makeHazardStripeTexture,
  makeLinearScaleTexture,
  makeMoonTexture,
  makePlanetRingTexture,
  makeSpaceSkyTexture,
  makeStarSpriteTexture,
} from './textures.ts'

function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2
}

function heavyDoorEase(progress: number): number {
  if (progress <= 0.22) return 0
  return easeInOutCubic(Math.min(1, (progress - 0.22) / 0.78))
}

function wrapAngle(rad: number): number {
  let a = (rad + Math.PI) % (Math.PI * 2)
  if (a < 0) a += Math.PI * 2
  return a - Math.PI
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)))
  return t * t * (3 - 2 * t)
}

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
  readonly leftDoor: LeftDoor
  readonly rightDoor: RightDoor

  private container: HTMLElement
  private quality: QualityMode = 'high'
  private activeDeck: DeckView = 'center'
  private isWideLayout = false
  private time = 0
  private shakeIntensity = 0

  private curYaw = 0
  private curPitch = 0
  private curElev = 0
  private curZoom = CAM_DEFAULT_ZOOM_PORTRAIT
  private goalYaw = 0
  private goalPitch = 0
  private goalElev = 0
  private goalZoom = CAM_DEFAULT_ZOOM_PORTRAIT
  private yawVel = 0
  private pitchVel = 0

  private curCamPos = new THREE.Vector3(0, 0.14, 11.2)
  private curCamTarget = new THREE.Vector3(0, 0.04, 0.8)
  private goalCamPos = new THREE.Vector3(0, 0.14, 11.2)
  private goalCamTarget = new THREE.Vector3(0, 0.04, 0.8)

  // Dynamic displays
  private crtDisplay = new DynamicDisplay(512, 256, false)
  private canopyHUD = new DynamicDisplay(768, 256, true)
  private visorHUD = new DynamicDisplay(512, 256, true)

  // Shared procedural weathered SF textures
  private metalTex = makeBrushedMetalTexture()
  private armorBumpTex = makeArmorBumpTexture()
  private gratingTex = makeGratingTexture()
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
  private targetDronePivot!: THREE.Group
  private targetDroneCoreMat!: THREE.MeshStandardMaterial
  private droneRecoil = 0
  private slashBeamMesh!: THREE.Mesh
  private slashBeamMat!: THREE.MeshBasicMaterial

  // 5-Face Cockpit: Overhead Ceiling (Toggles + Twist-Pull Limiter + Hyperdrive + Knobs + Aux Buttons) & Footwell Floor
  private overheadPivot!: THREE.Group
  private overheadTogglePivots: THREE.Group[] = []
  private overheadLeds: THREE.MeshStandardMaterial[] = []
  private overheadKnobGroups: THREE.Group[] = []
  private overheadPlugRefs: Array<{
    plugSlideGroup: THREE.Group
    ledMat: THREE.MeshStandardMaterial
    stripeMat: THREE.MeshStandardMaterial
  }> = []
  private hyperdriveLeverGroup!: THREE.Group
  private hyperdriveLedMat!: THREE.MeshStandardMaterial
  private limiterRodGroup!: THREE.Group
  private limiterRingMat!: THREE.MeshStandardMaterial
  private limiterCoreMat!: THREE.MeshStandardMaterial
  private limiterLedMat!: THREE.MeshStandardMaterial
  private footwellPivot!: THREE.Group
  private pedalL!: THREE.Group
  private pedalR!: THREE.Group
  private yokePitchPivot!: THREE.Group
  private yokeRollPivot!: THREE.Group
  private yokeThumbBtnL!: THREE.Mesh
  private yokeThumbBtnR!: THREE.Mesh
  private yokeThumbMatL!: THREE.MeshStandardMaterial
  private yokeThumbMatR!: THREE.MeshStandardMaterial
  private yokeStatusMat!: THREE.MeshStandardMaterial

  // Star Wars Hyperspace Starfield, 360° Space Vista & Twin Turbo-Laser Bolts
  private starMeshes: THREE.Mesh[] = []
  private laserBolts: Array<{ mesh: THREE.Mesh; velZ: number; life: number }> = []
  private orbitalStationPivot!: THREE.Group
  private asteroidBeltGroup!: THREE.Group
  private planetMesh!: THREE.Mesh

  // 360° Rear Cockpit Bulkhead & Interactive Reactor Bay
  private rearBulkhead!: THREE.Group
  private rearReactorCoreMat!: THREE.MeshStandardMaterial
  private rearReactorRings: THREE.Mesh[] = []
  private rearCapMats: THREE.MeshStandardMaterial[] = []
  private rearBreakerPivot!: THREE.Group
  private rearBreakerLedMat!: THREE.MeshStandardMaterial
  private rearValveWheel!: THREE.Group
  private rearValveLedMat!: THREE.MeshStandardMaterial
  private rearReactorLight!: THREE.PointLight

  // Hydraulic door pistons bridging console pillars to swinging doors
  private pistonL!: THREE.Mesh
  private pistonR!: THREE.Mesh

  // Center console 3D refs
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
  private overrideDomeGroup!: THREE.Group
  private overrideDomeMat!: THREE.MeshStandardMaterial
  private overrideCoreMat!: THREE.MeshStandardMaterial
  private overdriveLeds: THREE.MeshStandardMaterial[] = []

  private throttleLGroup!: THREE.Group
  private throttleRGroup!: THREE.Group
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

  private glassWorldPos = new THREE.Vector3(1.26, 0.64, 0.42)
  private ventWorldPos = new THREE.Vector3(1.52, -2.76, 0.52)
  private fuseWorldPos = new THREE.Vector3(0.06, -2.76, 0.46)
  private cableWorldPos = new THREE.Vector3(0.56, -2.82, 0.46)
  private lastCrtUpdate = 0
  private lastHudUpdate = 0

  constructor(container: HTMLElement) {
    this.container = container
    this.scene = new THREE.Scene()
    this.scene.background = new THREE.Color(0x040811)
    this.scene.fog = new THREE.FogExp2(0x060b14, 0.011)

    this.camera = new THREE.PerspectiveCamera(48, 1, 0.1, 180)

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    })
    this.renderer.outputColorSpace = THREE.SRGBColorSpace
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping
    this.renderer.toneMappingExposure = 1.24
    this.renderer.shadowMap.enabled = true
    this.renderer.shadowMap.type = THREE.PCFShadowMap

    this.scene.environment = this.buildStudioEnvMap()
    container.appendChild(this.renderer.domElement)

    this.buildLights()
    this.buildSpacePanorama()
    this.buildHangarBackdrop()
    this.buildCenterFrame()
    this.buildUpperDash()
    this.buildCoreDriveBay()
    this.buildLowerDeck()
    this.buildDropDownVisor()
    this.buildOverheadCanopy()
    this.buildFootwellDeck()
    this.buildRearBulkhead()

    // Wide-opening heavy armored Left & Right Doors
    this.leftDoor = new LeftDoor(this.hitTargets, this.metalTex, this.hazardTex)
    this.rightDoor = new RightDoor(this.hitTargets, this.metalTex, this.hazardTex)
    this.scene.add(this.leftDoor.pivot)
    this.scene.add(this.rightDoor.pivot)

    // Twin hydraulic pistons flanking top hinges
    const pMat = new THREE.MeshStandardMaterial({ color: 0xaab6c4, roughness: 0.25, metalness: 0.9 })
    this.pistonL = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 1.4, 10), pMat)
    this.pistonL.rotation.z = Math.PI / 2
    this.pistonL.position.set(-2.4, 3.6, 0.9)
    this.scene.add(this.pistonL)

    this.pistonR = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 1.4, 10), pMat)
    this.pistonR.rotation.z = Math.PI / 2
    this.pistonR.position.set(2.4, 3.6, 0.9)
    this.scene.add(this.pistonR)

    this.buildParticles()
    this.resize()
  }

  private buildStudioEnvMap(): THREE.Texture {
    const c = document.createElement('canvas')
    c.width = 256
    c.height = 128
    const ctx = c.getContext('2d')!
    const grad = ctx.createLinearGradient(0, 0, 0, 128)
    grad.addColorStop(0, '#9bb6cf')
    grad.addColorStop(0.38, '#3d4c5c')
    grad.addColorStop(0.62, '#1b232c')
    grad.addColorStop(1, '#0b0f14')
    ctx.fillStyle = grad
    ctx.fillRect(0, 0, 256, 128)
    ctx.fillStyle = 'rgba(240,248,255,0.75)'
    ctx.fillRect(28, 16, 86, 16)
    ctx.fillRect(142, 16, 86, 16)
    ctx.fillStyle = 'rgba(65,195,245,0.52)'
    ctx.fillRect(10, 54, 236, 8)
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

  private makeMetalMat(color = 0x526070, roughness = 0.72, metalness = 0.44): THREE.MeshStandardMaterial {
    return new THREE.MeshStandardMaterial({
      color,
      map: this.metalTex,
      bumpMap: this.armorBumpTex,
      bumpScale: 0.032,
      roughness,
      metalness,
    })
  }

  private buildLights(): void {
    this.ambientLight = new THREE.HemisphereLight(0x7c9db8, 0x1a212a, 0.78)
    this.scene.add(this.ambientLight)

    this.keyLight = new THREE.DirectionalLight(0xe6f0fa, 1.55)
    this.keyLight.position.set(2.2, 5.8, 9.2)
    this.keyLight.castShadow = true
    this.keyLight.shadow.mapSize.set(1024, 1024)
    this.keyLight.shadow.camera.near = 1
    this.keyLight.shadow.camera.far = 26
    this.scene.add(this.keyLight)

    this.rimLight = new THREE.DirectionalLight(0x3ba8e0, 1.05)
    this.rimLight.position.set(-5.8, 3.4, 5.2)
    this.scene.add(this.rimLight)

    this.consoleLight = new THREE.PointLight(0x3fd8ff, 0.65, 16, 1.35)
    this.consoleLight.position.set(0, 0.4, 4.2)
    this.scene.add(this.consoleLight)

    this.coreGlowLight = new THREE.PointLight(0x22e5ff, 0, 8, 1.5)
    this.coreGlowLight.position.set(-0.35, -0.8, 1.8)
    this.scene.add(this.coreGlowLight)

    this.warningBeaconLight = new THREE.PointLight(0xff2c38, 0, 15, 1.3)
    this.warningBeaconLight.position.set(1.25, 1.4, 2.8)
    this.scene.add(this.warningBeaconLight)

    this.hangarLight = new THREE.PointLight(0x4c9be8, 1.5, 28, 1.1)
    this.hangarLight.position.set(0, 4.4, -7.5)
    this.scene.add(this.hangarLight)
  }

  private buildSpacePanorama(): void {
    // 1. Seamless 360° Equirectangular Deep-Space Nebula & Milky Way Sky Dome
    const skyTex = makeSpaceSkyTexture()
    const skyDome = new THREE.Mesh(
      new THREE.SphereGeometry(92, 40, 26),
      new THREE.MeshBasicMaterial({
        map: skyTex,
        side: THREE.BackSide,
        fog: false,
        depthWrite: false,
      }),
    )
    this.scene.add(skyDome)

    // 1b. Crisp 900-star 360° THREE.Points Starfield (zero pixelation!)
    const starPositions = new Float32Array(900 * 3)
    const starColors = new Float32Array(900 * 3)
    let sSeed = 51923
    const sRand = () => {
      sSeed = (sSeed * 1664525 + 1013904223) >>> 0
      return sSeed / 4294967296
    }
    const palette = [
      new THREE.Color(0xffffff),
      new THREE.Color(0xdcf0ff),
      new THREE.Color(0x9ce3ff),
      new THREE.Color(0xffe4b5),
      new THREE.Color(0xffc2a4),
    ]
    for (let i = 0; i < 900; i++) {
      const u = sRand() * 2 - 1
      const theta = sRand() * Math.PI * 2
      const rad = 72 + sRand() * 16
      const sxy = Math.sqrt(Math.max(0, 1 - u * u))
      starPositions[i * 3] = rad * sxy * Math.cos(theta)
      starPositions[i * 3 + 1] = rad * u
      starPositions[i * 3 + 2] = rad * sxy * Math.sin(theta)
      const col = palette[Math.floor(sRand() * palette.length)]
      const b = 0.55 + sRand() * 0.45
      starColors[i * 3] = col.r * b
      starColors[i * 3 + 1] = col.g * b
      starColors[i * 3 + 2] = col.b * b
    }
    const ptsGeo = new THREE.BufferGeometry()
    ptsGeo.setAttribute('position', new THREE.BufferAttribute(starPositions, 3))
    ptsGeo.setAttribute('color', new THREE.BufferAttribute(starColors, 3))
    const starPoints = new THREE.Points(
      ptsGeo,
      new THREE.PointsMaterial({
        size: 1.55,
        map: makeStarSpriteTexture(),
        vertexColors: true,
        transparent: true,
        depthWrite: false,
        fog: false,
        sizeAttenuation: true,
      }),
    )
    this.scene.add(starPoints)

    // 2. Giant Ringed Gas Planet centered cleanly inside the Left (-90°) Panoramic Window!
    const planetGroup = new THREE.Group()
    planetGroup.position.set(-48, 12, 16)
    planetGroup.rotation.set(0.24, 0.4, -0.32)

    this.planetMesh = new THREE.Mesh(
      new THREE.SphereGeometry(14, 36, 26),
      new THREE.MeshBasicMaterial({
        map: makeGasPlanetTexture(),
        fog: false,
      }),
    )
    planetGroup.add(this.planetMesh)

    // Subtle atmospheric rim halo around the gas giant
    const halo = new THREE.Mesh(
      new THREE.SphereGeometry(14.9, 28, 20),
      new THREE.MeshBasicMaterial({
        color: 0x62b8e8,
        transparent: true,
        opacity: 0.14,
        side: THREE.BackSide,
        fog: false,
        depthWrite: false,
      }),
    )
    planetGroup.add(halo)

    // Concentric ice-crystal rings with corrected radial UVs
    const ringGeo = new THREE.RingGeometry(17.5, 31.5, 64, 1)
    const pos = ringGeo.attributes.position
    const uv = ringGeo.attributes.uv
    const v3 = new THREE.Vector3()
    for (let i = 0; i < pos.count; i++) {
      v3.fromBufferAttribute(pos, i)
      const r = v3.length()
      const u = THREE.MathUtils.clamp((r - 17.5) / (31.5 - 17.5), 0, 1)
      uv.setXY(i, u, 0.5)
    }
    const ringMesh = new THREE.Mesh(
      ringGeo,
      new THREE.MeshBasicMaterial({
        map: makePlanetRingTexture(),
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.88,
        fog: false,
        depthWrite: false,
      }),
    )
    ringMesh.rotation.x = Math.PI / 2
    planetGroup.add(ringMesh)
    this.scene.add(planetGroup)

    // 3. Shaded Cratered Twin Moons (front-right icy moon + rear-left amber moon)
    const iceMoon = new THREE.Mesh(
      new THREE.SphereGeometry(4.4, 24, 18),
      new THREE.MeshBasicMaterial({ map: makeMoonTexture('#a4cde0', '#4f7388', 1103), fog: false }),
    )
    iceMoon.position.set(48, 22, -38)
    this.scene.add(iceMoon)

    const amberMoon = new THREE.Mesh(
      new THREE.SphereGeometry(5.6, 24, 18),
      new THREE.MeshBasicMaterial({ map: makeMoonTexture('#cfa172', '#6e4e34', 2287), fog: false }),
    )
    amberMoon.position.set(-28, 12, 52)
    this.scene.add(amberMoon)

    // Distant warm binary horizon sun with silky radial Sprite glow (zero flat disk!)
    const sunSprite = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: makeGlowSpriteTexture('rgba(255, 250, 220, 1)', 'rgba(255, 186, 92, 0.65)'),
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        fog: false,
      }),
    )
    sunSprite.position.set(22, 16, 62)
    sunSprite.scale.set(22, 22, 1)
    this.scene.add(sunSprite)

    // 4. Rotating Orbital Ring Station centered cleanly inside the Right (+90°) Panoramic Window!
    this.orbitalStationPivot = new THREE.Group()
    this.orbitalStationPivot.position.set(48, 4, 20)
    this.orbitalStationPivot.rotation.set(0.18, -0.35, 0.25)

    const stMat = new THREE.MeshStandardMaterial({
      color: 0x4d5f72,
      roughness: 0.55,
      metalness: 0.65,
      fog: false,
    })
    const ringHull = new THREE.Mesh(new THREE.TorusGeometry(10.5, 0.95, 10, 40), stMat)
    this.orbitalStationPivot.add(ringHull)

    const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 1.35, 22, 10), stMat)
    this.orbitalStationPivot.add(spire)

    for (let i = 0; i < 4; i++) {
      const spoke = new THREE.Mesh(new THREE.BoxGeometry(20.5, 0.45, 0.55), stMat)
      spoke.rotation.z = (i * Math.PI) / 4
      this.orbitalStationPivot.add(spoke)
    }

    const beaconMat = new THREE.MeshBasicMaterial({ color: 0x38e8ff, fog: false })
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2
      const win = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.45, 1.25), beaconMat)
      win.position.set(Math.cos(a) * 10.5, Math.sin(a) * 10.5, 0.5)
      this.orbitalStationPivot.add(win)
    }
    const dockTipMat = new THREE.MeshBasicMaterial({ color: 0xffb703, fog: false })
    const tipTop = new THREE.Mesh(new THREE.SphereGeometry(0.85, 12, 10), dockTipMat)
    tipTop.position.set(0, 11.4, 0)
    this.orbitalStationPivot.add(tipTop)
    const tipBot = new THREE.Mesh(new THREE.SphereGeometry(0.85, 12, 10), dockTipMat)
    tipBot.position.set(0, -11.4, 0)
    this.orbitalStationPivot.add(tipBot)
    this.scene.add(this.orbitalStationPivot)

    // 5. 360° Faceted Asteroid Belt Ring surrounding the cockpit
    this.asteroidBeltGroup = new THREE.Group()
    const rockGeo = new THREE.DodecahedronGeometry(1, 0)
    const rockMatA = new THREE.MeshStandardMaterial({ color: 0x525760, roughness: 0.9, metalness: 0.12, fog: false })
    const rockMatB = new THREE.MeshStandardMaterial({ color: 0x6a5c52, roughness: 0.88, metalness: 0.08, fog: false })
    let aSeed = 7731
    const aRand = () => {
      aSeed = (aSeed * 1664525 + 1013904223) >>> 0
      return aSeed / 4294967296
    }
    for (let i = 0; i < 42; i++) {
      const ang = (i / 42) * Math.PI * 2 + (aRand() - 0.5) * 0.18
      const dist = 26 + aRand() * 34
      const y = (aRand() - 0.35) * 18
      // Keep the direct rear-window center line visually clean & scenic
      const rock = new THREE.Mesh(rockGeo, i % 2 === 0 ? rockMatA : rockMatB)
      const s = 0.55 + aRand() * 1.9
      rock.scale.set(s * (0.7 + aRand() * 0.6), s * (0.6 + aRand() * 0.5), s * (0.7 + aRand() * 0.6))
      rock.position.set(Math.sin(ang) * dist, y, Math.cos(ang) * dist)
      rock.rotation.set(aRand() * 6, aRand() * 6, aRand() * 6)
      this.asteroidBeltGroup.add(rock)
    }
    this.scene.add(this.asteroidBeltGroup)

    // 6. Omni-directional 360° 3D Starfield / Hyperspace Warp Streaks
    const starGeo = new THREE.BoxGeometry(0.065, 0.065, 0.48)
    for (let i = 0; i < 160; i++) {
      const col = i % 5 === 0 ? 0x8be9ff : i % 7 === 0 ? 0xffdf99 : 0xeef6ff
      const star = new THREE.Mesh(starGeo, new THREE.MeshBasicMaterial({ color: col, fog: false }))
      const theta = aRand() * Math.PI * 2
      const rad = 14 + aRand() * 32
      star.position.set(
        Math.sin(theta) * rad,
        -10 + aRand() * 28,
        Math.cos(theta) * rad,
      )
      this.scene.add(star)
      this.starMeshes.push(star)
    }
  }

  private buildHangarBackdrop(): void {
    const hangar = new THREE.Group()
    hangar.position.set(0, 2.4, -2.2)

    // Sleek open orbital launch deck runway leading into deep space (no closed black wall!)
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(14, 15),
      new THREE.MeshStandardMaterial({ color: 0x161b22, roughness: 0.72, metalness: 0.45 }),
    )
    floor.rotation.x = -Math.PI / 2
    floor.position.set(0, -1.65, -7.2)
    hangar.add(floor)

    const archMat = new THREE.MeshStandardMaterial({ color: 0x242c36, roughness: 0.65, metalness: 0.6 })
    for (let i = 0; i < 3; i++) {
      const z = -2.6 - i * 3.8
      const leftCol = new THREE.Mesh(new THREE.BoxGeometry(0.32, 5.2, 0.36), archMat)
      leftCol.position.set(-4.6 - i * 0.6, 0.9, z)
      hangar.add(leftCol)

      const rightCol = new THREE.Mesh(new THREE.BoxGeometry(0.32, 5.2, 0.36), archMat)
      rightCol.position.set(4.6 + i * 0.6, 0.9, z)
      hangar.add(rightCol)

      const stripMat = new THREE.MeshStandardMaterial({
        color: 0x224466,
        emissive: 0x1a75d1,
        emissiveIntensity: 0.55,
      })
      this.hangarStrips.push(stripMat)
      const stripL = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, 1.8), stripMat)
      stripL.position.set(-1.55, -1.56, z)
      hangar.add(stripL)
      const stripR = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, 1.8), stripMat)
      stripR.position.set(1.55, -1.56, z)
      hangar.add(stripR)
    }

    // Left-center target pylon (for visor lock-on)
    const pylon = new THREE.Mesh(
      new THREE.CylinderGeometry(0.3, 0.48, 2.0, 8),
      new THREE.MeshStandardMaterial({ color: 0x2d3744, roughness: 0.5, metalness: 0.65 }),
    )
    pylon.position.set(-0.82, -0.6, -8.5)
    hangar.add(pylon)

    this.pylonRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.68, 0.055, 8, 28),
      new THREE.MeshStandardMaterial({ color: 0x38e8ff, emissive: 0x22d3ee, emissiveIntensity: 1.4 }),
    )
    this.pylonRing.position.set(-0.82, 0.36, -8.3)
    hangar.add(this.pylonRing)

    // Right-center hinged shooting target drone (kicks back on revolver fire & blade surge!)
    this.targetDronePivot = new THREE.Group()
    this.targetDronePivot.position.set(1.05, 1.65, -7.8)
    const arm = new THREE.Mesh(
      new THREE.BoxGeometry(0.12, 1.0, 0.12),
      new THREE.MeshStandardMaterial({ color: 0x45505e, roughness: 0.45, metalness: 0.7 }),
    )
    arm.position.y = -0.5
    this.targetDronePivot.add(arm)
    const plate = new THREE.Mesh(
      new THREE.CylinderGeometry(0.66, 0.66, 0.16, 20),
      new THREE.MeshStandardMaterial({ color: 0x2a333e, roughness: 0.5, metalness: 0.65 }),
    )
    plate.rotation.x = Math.PI / 2
    plate.position.y = -1.0
    this.targetDronePivot.add(plate)
    const outerRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.5, 0.05, 8, 24),
      new THREE.MeshStandardMaterial({ color: 0xffd166, emissive: 0xffa600, emissiveIntensity: 0.65 }),
    )
    outerRing.position.set(0, -1.0, 0.1)
    this.targetDronePivot.add(outerRing)
    this.targetDroneCoreMat = new THREE.MeshStandardMaterial({
      color: 0xff5a36,
      emissive: 0xff3b30,
      emissiveIntensity: 0.9,
    })
    const bull = new THREE.Mesh(new THREE.SphereGeometry(0.2, 14, 14), this.targetDroneCoreMat)
    bull.position.set(0, -1.0, 0.1)
    this.targetDronePivot.add(bull)
    hangar.add(this.targetDronePivot)

    // Twin Starfighter Turbo-Laser Bolt Pool
    const boltGeo = new THREE.CylinderGeometry(0.075, 0.075, 2.4, 8)
    boltGeo.rotateX(Math.PI / 2)
    for (let i = 0; i < 8; i++) {
      const mesh = new THREE.Mesh(
        boltGeo,
        new THREE.MeshBasicMaterial({ color: 0x39f27a, fog: false }),
      )
      mesh.visible = false
      hangar.add(mesh)
      this.laserBolts.push({ mesh, velZ: -38, life: 0 })
    }

    this.scene.add(hangar)
  }

  private buildCenterFrame(): void {
    const frameMat = this.makeMetalMat(0x2c333c, 0.72, 0.46)
    const trimMat = this.makeMetalMat(0x4a5564, 0.62, 0.58)

    const mainChassis = new THREE.Mesh(new THREE.BoxGeometry(4.36, 5.45, 0.96), frameMat)
    mainChassis.position.set(0, -1.32, -0.58)
    mainChassis.receiveShadow = true
    this.scene.add(mainChassis)

    const dividersY = [1.42, -0.14, -1.78, -3.96]
    for (const dy of dividersY) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(4.42, 0.12, 0.3), trimMat)
      bar.position.set(0, dy, -0.02)
      addPanelEdges(bar, 0x06090e, 0.8)
      this.scene.add(bar)
    }

    // Thick left/right structural armored hinge pillars
    const pillarL = new THREE.Mesh(new THREE.BoxGeometry(0.32, 8.2, 1.25), trimMat)
    pillarL.position.set(-2.22, 0.04, 0.16)
    addPanelEdges(pillarL, 0x06090e, 0.85)
    this.scene.add(pillarL)

    const pillarR = new THREE.Mesh(new THREE.BoxGeometry(0.32, 8.2, 1.25), trimMat)
    pillarR.position.set(2.22, 0.04, 0.16)
    addPanelEdges(pillarR, 0x06090e, 0.85)
    this.scene.add(pillarR)

    // Top overhead canopy arch
    const topArch = new THREE.Mesh(new THREE.BoxGeometry(4.78, 0.48, 1.35), trimMat)
    topArch.position.set(0, 3.92, 0.16)
    addPanelEdges(topArch, 0x06090e, 0.85)
    this.scene.add(topArch)

    // Star Wars style radial armored canopy struts framing the viewport (gives deep fighter/freighter cockpit feel!)
    const strutMat = this.makeMetalMat(0x3a4554, 0.68, 0.56)
    const struts: Array<[number, number, number, number, number]> = [
      [-1.58, 3.38, -0.14, 1.48, -0.78], // upper-left diagonal brace
      [1.58, 3.38, -0.14, 1.48, 0.78],   // upper-right diagonal brace
      [-1.68, 1.78, -0.14, 1.15, 0.68],  // lower-left diagonal brace
      [1.68, 1.78, -0.14, 1.15, -0.68],  // lower-right diagonal brace
    ]
    for (const [sx, sy, sz, len, rotZ] of struts) {
      const strut = new THREE.Mesh(new THREE.BoxGeometry(0.16, len, 0.24), strutMat)
      strut.position.set(sx, sy, sz)
      strut.rotation.z = rotZ
      addPanelEdges(strut, 0x06090e, 0.85)
      this.scene.add(strut)
    }

    // Canopy glass & wide 768×256 holographic HUD
    const canopyGlass = new THREE.Mesh(
      new THREE.PlaneGeometry(4.08, 2.34),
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
      new THREE.PlaneGeometry(4.02, 1.34),
      new THREE.MeshBasicMaterial({
        map: this.canopyHUD.texture,
        transparent: true,
        depthWrite: false,
      }),
    )
    hudMesh.position.set(0, 2.6, -0.18)
    this.scene.add(hudMesh)

    // Diagonal 3D Blade Slash Beam across canopy
    this.slashBeamMat = new THREE.MeshBasicMaterial({
      color: 0x7afff5,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    })
    this.slashBeamMesh = new THREE.Mesh(new THREE.PlaneGeometry(3.8, 0.26), this.slashBeamMat)
    this.slashBeamMesh.position.set(0, 2.6, -0.12)
    this.slashBeamMesh.rotation.z = 0.42
    this.scene.add(this.slashBeamMesh)

    // Dense interior cockpit clutter: overhead wire looms, pillar hydraulic pipes, louvers, screws & stencils
    this.scene.add(
      makeWireBundle(
        [
          new THREE.Vector3(-2.0, 3.68, 0.36),
          new THREE.Vector3(-0.9, 3.74, 0.42),
          new THREE.Vector3(0.9, 3.74, 0.42),
          new THREE.Vector3(2.0, 3.68, 0.36),
        ],
        [0xe63946, 0xffd166, 0x38bdf8],
        0.028,
      ),
    )
    this.scene.add(
      makeHydraulicPipe(
        [
          new THREE.Vector3(-2.02, 3.65, 0.44),
          new THREE.Vector3(-2.02, 1.42, 0.44),
          new THREE.Vector3(-2.02, -0.95, 0.44),
          new THREE.Vector3(-2.02, -3.75, 0.44),
        ],
        0.044,
        0x9c7246,
      ),
    )
    this.scene.add(
      makeHydraulicPipe(
        [
          new THREE.Vector3(2.02, 3.65, 0.44),
          new THREE.Vector3(2.02, 1.42, 0.44),
          new THREE.Vector3(2.02, -0.95, 0.44),
          new THREE.Vector3(2.02, -3.75, 0.44),
        ],
        0.044,
        0x6f8296,
      ),
    )

    for (const dy of dividersY) {
      addScrewRow(this.scene, -1.96, dy, 1.96, dy, 0.14, 9, 0.024)
    }
    addScrewRow(this.scene, -1.96, 3.92, -1.16, 3.92, 0.85, 3, 0.028)
    addScrewRow(this.scene, 1.16, 3.92, 1.96, 3.92, 0.85, 3, 0.028)

    const archTag = makeStencilDecal('CORE-DECK MK-IV // OPTICS CAL', 1.86, 0.2, '#38e8ff')
    archTag.position.set(0, 3.92, 0.86)
    this.scene.add(archTag)

    const divTag1 = makeStencilDecal('NO STEP // HIGH TEMP', 1.24, 0.14, '#ffd166')
    divTag1.position.set(-1.15, -0.14, 0.165)
    this.scene.add(divTag1)

    const divTag2 = makeStencilDecal('SYNC BUS 48V', 0.96, 0.14, '#ff7b54')
    divTag2.position.set(1.24, -1.78, 0.165)
    this.scene.add(divTag2)

    const footVentL = makeVentLouver(1.4, 0.18, 3)
    footVentL.position.set(-1.12, -3.96, 0.15)
    this.scene.add(footVentL)
    const footVentR = makeVentLouver(1.4, 0.18, 3)
    footVentR.position.set(1.12, -3.96, 0.15)
    this.scene.add(footVentR)
  }

  private buildUpperDash(): void {
    // 1. Recessed beveled CRT Oscilloscope & Analog Pressure Gauge
    const crtFrame = new THREE.Group()
    crtFrame.position.set(-0.76, 0.64, -0.02)
    crtFrame.add(makeBezelBox(2.44, 1.32, 0.24, 0x23282f, 0x526070, this.metalTex, true))

    const screen = new THREE.Mesh(
      new THREE.PlaneGeometry(2.16, 1.06),
      new THREE.MeshBasicMaterial({ map: this.crtDisplay.texture }),
    )
    screen.position.z = 0.132
    crtFrame.add(screen)

    const crtGlass = new THREE.Mesh(
      new THREE.PlaneGeometry(2.16, 1.06),
      new THREE.MeshPhysicalMaterial({ color: 0xbcecff, transparent: true, opacity: 0.07, roughness: 0.1 }),
    )
    crtGlass.position.z = 0.14
    crtFrame.add(crtGlass)
    this.scene.add(crtFrame)

    // 2. Sculpted Smash-Glass Mushroom OVERRIDE Box
    const box = new THREE.Group()
    box.position.set(1.26, 0.64, 0.04)

    const hazardCollar = new THREE.Mesh(
      new THREE.BoxGeometry(1.4, 1.3, 0.2),
      new THREE.MeshStandardMaterial({ map: this.hazardTex, roughness: 0.48, metalness: 0.2 }),
    )
    box.add(hazardCollar)

    const innerBed = new THREE.Mesh(
      new THREE.BoxGeometry(1.16, 0.96, 0.22),
      new THREE.MeshStandardMaterial({ color: 0x15181d, roughness: 0.72, metalness: 0.4 }),
    )
    innerBed.position.set(0, 0.04, 0.02)
    box.add(innerBed)

    const mushroom = makeDetailedMushroomButton()
    this.overrideDomeGroup = mushroom.group
    this.overrideDomeGroup.position.set(0, 0.04, 0.14)
    this.overrideDomeMat = mushroom.domeMat
    this.overrideCoreMat = mushroom.coreMat
    box.add(this.overrideDomeGroup)

    // 3 jeweled crack warning LEDs across top
    for (let i = 0; i < 3; i++) {
      const led = makeJeweledLed(0x4a1618, 0xff2630, 0.048)
      led.group.position.set(-0.32 + i * 0.32, 0.49, 0.135)
      box.add(led.group)
      this.overdriveLeds.push(led.mat)
    }

    const overrideLbl = makePlate('OVERRIDE', 1.06, 0.2, '#ff4d4d', '#1d1214')
    overrideLbl.position.set(0, -0.49, 0.165)
    box.add(overrideLbl)

    // Translucent hinged acrylic glass cover (cracks & shatters into 3D shards!)
    this.glassCubeGroup = new THREE.Group()
    this.glassCubeGroup.position.set(0, 0.02, 0.28)
    this.glassFaceMat = new THREE.MeshPhysicalMaterial({
      color: 0xe2f7ff,
      map: this.glassTextures[0],
      transparent: true,
      opacity: 0.68,
      roughness: 0.08,
      metalness: 0.05,
      depthWrite: false,
    })
    const frontPane = new THREE.Mesh(new THREE.PlaneGeometry(1.06, 0.88), this.glassFaceMat)
    frontPane.position.z = 0.18
    this.glassCubeGroup.add(frontPane)

    const sideMat = new THREE.MeshPhysicalMaterial({
      color: 0xc2ebff,
      transparent: true,
      opacity: 0.3,
      roughness: 0.1,
    })
    const topPane = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.03, 0.36), sideMat)
    topPane.position.y = 0.43
    this.glassCubeGroup.add(topPane)
    const botPane = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.03, 0.36), sideMat)
    botPane.position.y = -0.43
    this.glassCubeGroup.add(botPane)
    const leftPane = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.88, 0.36), sideMat)
    leftPane.position.x = -0.52
    this.glassCubeGroup.add(leftPane)
    const rightPane = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.88, 0.36), sideMat)
    rightPane.position.x = 0.52
    this.glassCubeGroup.add(rightPane)

    box.add(this.glassCubeGroup)
    this.addHitBox(box, 'smash-glass', 1.46, 1.32, 0.78, 0, 0, 0.24)
    this.scene.add(box)
  }

  private buildCoreDriveBay(): void {
    const bay = new THREE.Group()
    bay.position.set(0, -0.96, -0.02)

    this.coreSlotGroup = new THREE.Group()
    this.coreSlotGroup.position.set(-0.48, 0.32, 0.04)
    this.coreSlotGroup.add(makeBezelBox(2.74, 0.72, 0.26, 0x1e242c, 0x4b5868, this.metalTex, true))

    const slotLabel = makePlate('CORE DRIVE BAY', 1.72, 0.2, '#22e5ff', '#0d141a')
    slotLabel.position.set(0, 0.31, 0.16)
    this.coreSlotGroup.add(slotLabel)

    const mouth = new THREE.Mesh(
      new THREE.BoxGeometry(1.98, 0.36, 0.22),
      new THREE.MeshStandardMaterial({ color: 0x080a0e, roughness: 0.82, metalness: 0.3 }),
    )
    mouth.position.set(0, -0.04, 0.06)
    this.coreSlotGroup.add(mouth)

    // Glowing belt energy rails (pulse with standby BPM)
    for (let i = 0; i < 6; i++) {
      const m = new THREE.MeshStandardMaterial({
        color: 0x1e2c36,
        emissive: 0x22e5ff,
        emissiveIntensity: 0.12,
      })
      this.coreSlotRails.push(m)
      const side = i < 3 ? -1 : 1
      const row = i % 3
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.08, 0.08), m)
      rail.position.set(side * (1.08 + row * 0.06), -0.16 + row * 0.12, 0.16)
      this.coreSlotGroup.add(rail)
    }

    // Inserted core cartridge visual
    this.coreInsertedMesh = new THREE.Group()
    this.coreInsertedMesh.position.set(0, -0.04, 0.18)
    this.coreInsertedMesh.visible = false
    const cBody = new THREE.Mesh(
      new THREE.BoxGeometry(1.76, 0.3, 0.22),
      this.makeMetalMat(0x2b3440, 0.32, 0.84),
    )
    this.coreInsertedMesh.add(cBody)
    this.coreInsertedMat = new THREE.MeshStandardMaterial({
      color: 0x22e5ff,
      emissive: 0x22e5ff,
      emissiveIntensity: 1.4,
    })
    const glowBar = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.13, 0.06), this.coreInsertedMat)
    glowBar.position.z = 0.115
    this.coreInsertedMesh.add(glowBar)
    this.coreInsertedAccentMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0x89fffd,
      emissiveIntensity: 1.0,
    })
    const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.08, 16), this.coreInsertedAccentMat)
    lens.rotation.x = Math.PI / 2
    lens.position.z = 0.12
    this.coreInsertedMesh.add(lens)
    this.coreSlotGroup.add(this.coreInsertedMesh)

    this.addHitBox(this.coreSlotGroup, 'core-slot', 2.34, 0.72, 0.56, 0, 0, 0.16)
    bay.add(this.coreSlotGroup)

    // Industrial Ratchet LOCK Lever
    const lockBase = new THREE.Group()
    lockBase.position.set(1.44, 0.02, 0.06)
    lockBase.add(makeBezelBox(0.88, 1.32, 0.22, 0x2d3540, 0x5d6a7a, this.metalTex, true))
    const lockLbl = makePlate('LOCK', 0.68, 0.18, '#ffcf5c', '#18140d')
    lockLbl.position.set(0, 0.5, 0.13)
    lockBase.add(lockLbl)

    this.coreLockPivot = new THREE.Group()
    this.coreLockPivot.position.set(0, -0.22, 0.14)
    const arm = new THREE.Mesh(
      new THREE.BoxGeometry(0.16, 0.58, 0.14),
      new THREE.MeshStandardMaterial({ color: 0xcbd4df, roughness: 0.24, metalness: 0.9 }),
    )
    arm.position.set(0, 0.26, 0.1)
    this.coreLockPivot.add(arm)
    const grip = new THREE.Mesh(
      new THREE.CylinderGeometry(0.13, 0.13, 0.48, 14),
      new THREE.MeshStandardMaterial({ color: 0xe64030, roughness: 0.36, metalness: 0.25 }),
    )
    grip.rotation.z = Math.PI / 2
    grip.position.set(0, 0.54, 0.18)
    this.coreLockPivot.add(grip)
    lockBase.add(this.coreLockPivot)

    this.addHitBox(lockBase, 'core-lock', 0.96, 1.32, 0.7, 0, 0, 0.2)
    bay.add(lockBase)

    // 3 Detailed Core Cartridges with cooling fins & copper edge contacts
    CORE_ORDER.forEach((coreId, idx) => {
      const built = makeDetailedCoreCartridge(CORES[coreId], this.metalTex, 0.84, 0.44)
      built.group.position.set(-1.36 + idx * 0.9, -0.42, 0.1)
      this.rackCoreGlowMats.set(coreId, built.glowMat)
      this.addHitBox(built.group, `core-rack:${coreId}`, 0.88, 0.54, 0.46, 0, 0, 0.12)
      this.rackCoreMeshes.set(coreId, built.group)
      bay.add(built.group)
    })

    this.scene.add(bay)
  }

  private buildLowerDeck(): void {
    const low = new THREE.Group()
    low.position.set(0, -2.86, 0.02)

    // 1. Contoured Twin Fighter THRUST L/R Throttles with quadrant scales
    const thrHousing = new THREE.Group()
    thrHousing.position.set(-1.14, 0, 0.02)
    thrHousing.add(makeBezelBox(1.56, 1.88, 0.18, 0x262d36, 0x526070, this.metalTex, true))
    const thrScale = new THREE.Mesh(
      new THREE.PlaneGeometry(0.42, 1.24),
      new THREE.MeshBasicMaterial({
        map: makeLinearScaleTexture(['IDLE', '25%', '50%', '75%', 'MAX']),
      }),
    )
    thrScale.position.set(0, 0.08, 0.105)
    thrHousing.add(thrScale)
    const thrLbl = makePlate('THRUST L / R', 1.22, 0.2, '#ffd166', '#14181e')
    thrLbl.position.set(0, -0.78, 0.115)
    thrHousing.add(thrLbl)
    low.add(thrHousing)

    const buildThrottle = (x: number, id: string): THREE.Group => {
      const slot = new THREE.Mesh(
        new THREE.BoxGeometry(0.11, 1.18, 0.08),
        new THREE.MeshStandardMaterial({ color: 0x090b0f, roughness: 0.85 }),
      )
      slot.position.set(x, 0.08, 0.11)
      low.add(slot)

      const g = new THREE.Group()
      g.position.set(x, -0.36, 0.2)
      const stalk = new THREE.Mesh(
        new THREE.BoxGeometry(0.09, 0.1, 0.26),
        new THREE.MeshStandardMaterial({ color: 0xbac4cf, roughness: 0.24, metalness: 0.92 }),
      )
      g.add(stalk)
      const grip = new THREE.Mesh(
        new THREE.CylinderGeometry(0.09, 0.09, 0.44, 14),
        new THREE.MeshStandardMaterial({ color: 0x353e48, roughness: 0.44, metalness: 0.45 }),
      )
      grip.rotation.z = Math.PI / 2
      grip.position.z = 0.15
      g.add(grip)
      const stripe = new THREE.Mesh(
        new THREE.BoxGeometry(0.36, 0.045, 0.04),
        new THREE.MeshStandardMaterial({ color: 0xffb703, emissive: 0xffb703, emissiveIntensity: 0.55 }),
      )
      stripe.position.set(0, 0, 0.24)
      g.add(stripe)
      low.add(g)

      this.addHitBox(low, id, 0.64, 1.56, 0.68, x, 0.08, 0.24)
      return g
    }

    this.throttleLGroup = buildThrottle(-1.54, 'throttle:L')
    this.throttleRGroup = buildThrottle(-0.74, 'throttle:R')

    // 2. Detailed Maintenance Bay (transparent filament fuse + aviation power plug)
    const mBay = new THREE.Group()
    mBay.position.set(0.32, 0, 0.02)
    mBay.add(makeBezelBox(1.16, 1.88, 0.18, 0x282c32, 0x5c6670, this.metalTex, true))
    const mbLbl = makePlate('MAINTENANCE', 0.94, 0.2, '#ff9f43', '#1a1510')
    mbLbl.position.set(0, -0.78, 0.115)
    mBay.add(mbLbl)

    const fLed = makeJeweledLed(0x203528, 0x39f27a, 0.048)
    fLed.group.position.set(-0.26, 0.72, 0.115)
    mBay.add(fLed.group)
    this.fuseLedMat = fLed.mat

    const brassMat = new THREE.MeshStandardMaterial({ color: 0xd9b355, roughness: 0.26, metalness: 0.88 })
    const topClip = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.12, 0.16), brassMat)
    topClip.position.set(-0.26, 0.44, 0.14)
    mBay.add(topClip)
    const botClip = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.12, 0.16), brassMat)
    botClip.position.set(-0.26, -0.34, 0.14)
    mBay.add(botClip)

    this.fuseGroup = new THREE.Group()
    this.fuseGroup.position.set(-0.26, 0.05, 0.16)
    this.fuseGlowMat = new THREE.MeshStandardMaterial({
      color: 0xffd166,
      emissive: 0xffb703,
      emissiveIntensity: 1.0,
      transparent: true,
      opacity: 0.88,
    })
    const fTube = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.095, 0.68, 14), this.fuseGlowMat)
    this.fuseGroup.add(fTube)
    const capT = new THREE.Mesh(new THREE.CylinderGeometry(0.105, 0.105, 0.11, 14), brassMat)
    capT.position.y = 0.34
    this.fuseGroup.add(capT)
    const capB = new THREE.Mesh(new THREE.CylinderGeometry(0.105, 0.105, 0.11, 14), brassMat)
    capB.position.y = -0.34
    this.fuseGroup.add(capB)
    mBay.add(this.fuseGroup)
    this.addHitBox(mBay, 'fuse', 0.54, 1.48, 0.58, -0.26, 0.08, 0.2)

    const cLed = makeJeweledLed(0x203528, 0x39f27a, 0.048)
    cLed.group.position.set(0.28, 0.72, 0.115)
    mBay.add(cLed.group)
    this.cableLedMat = cLed.mat

    const socket = new THREE.Mesh(
      new THREE.CylinderGeometry(0.13, 0.14, 0.14, 16),
      new THREE.MeshStandardMaterial({ color: 0x121519, roughness: 0.6 }),
    )
    socket.rotation.x = Math.PI / 2
    socket.position.set(0.28, 0.3, 0.12)
    mBay.add(socket)

    this.cablePlugGroup = new THREE.Group()
    this.cablePlugGroup.position.set(0.28, 0.3, 0.22)
    const plugBody = new THREE.Mesh(
      new THREE.CylinderGeometry(0.11, 0.115, 0.24, 14),
      new THREE.MeshStandardMaterial({ color: 0xd93a2b, roughness: 0.32, metalness: 0.35 }),
    )
    plugBody.rotation.x = Math.PI / 2
    this.cablePlugGroup.add(plugBody)
    const nutRing = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.02, 8, 16), brassMat)
    nutRing.position.z = -0.06
    this.cablePlugGroup.add(nutRing)
    mBay.add(this.cablePlugGroup)

    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.28, -0.52, 0.14),
      new THREE.Vector3(0.38, -0.3, 0.3),
      new THREE.Vector3(0.28, 0.14, 0.3),
      new THREE.Vector3(0.28, 0.3, 0.24),
    ])
    this.cableLineMesh = new THREE.Mesh(
      new THREE.TubeGeometry(curve, 18, 0.045, 10, false),
      new THREE.MeshStandardMaterial({ color: 0xf4a261, roughness: 0.52, metalness: 0.22 }),
    )
    mBay.add(this.cableLineMesh)
    this.addHitBox(mBay, 'cable', 0.56, 1.48, 0.62, 0.28, 0.06, 0.2)
    low.add(mBay)

    // 3. Bolted Armored T-Bar Steam VENT Pull Handle
    const vBase = new THREE.Group()
    vBase.position.set(1.48, 0, 0.02)
    vBase.add(makeBezelBox(0.94, 1.88, 0.18, 0x262d36, 0x5c6670, this.metalTex, true))
    const vLbl = makePlate('VENT PURGE', 0.74, 0.2, '#e5a910', '#18140d')
    vLbl.position.set(0, -0.78, 0.115)
    vBase.add(vLbl)

    const vHazard = new THREE.MeshStandardMaterial({ map: this.hazardTex, roughness: 0.45 })
    this.ventBarGroup = new THREE.Group()
    this.ventBarGroup.position.set(0, 0.06, 0.16)
    const vStem = new THREE.Mesh(
      new THREE.CylinderGeometry(0.055, 0.055, 0.44, 14),
      new THREE.MeshStandardMaterial({ color: 0xbac4cf, roughness: 0.24, metalness: 0.92 }),
    )
    vStem.rotation.x = Math.PI / 2
    this.ventBarGroup.add(vStem)
    const tBar = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.2, 0.16), vHazard)
    tBar.position.z = 0.24
    this.ventBarGroup.add(tBar)
    vBase.add(this.ventBarGroup)

    this.addHitBox(vBase, 'vent', 0.96, 1.64, 0.85, 0, 0.06, 0.26)
    low.add(vBase)

    this.scene.add(low)
  }

  private buildDropDownVisor(): void {
    this.visorArmPivot = new THREE.Group()
    this.visorArmPivot.position.set(0, 4.92, 0.22)

    const armMat = this.makeMetalMat(0x4b5563, 0.35, 0.85)
    for (const side of [-1, 1]) {
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.11, 1.55, 0.12), armMat)
      arm.position.set(side * 1.18, -0.68, 0.32)
      arm.rotation.x = -0.22
      this.visorArmPivot.add(arm)

      const hinge = new THREE.Mesh(
        new THREE.CylinderGeometry(0.12, 0.12, 0.22, 12),
        new THREE.MeshStandardMaterial({ color: 0xd9b355, roughness: 0.32, metalness: 0.82 }),
      )
      hinge.rotation.z = Math.PI / 2
      hinge.position.set(side * 1.18, 0, 0.12)
      this.visorArmPivot.add(hinge)
    }

    const scope = new THREE.Group()
    scope.position.set(0, -1.32, 0.56)
    scope.add(new THREE.Mesh(new THREE.BoxGeometry(2.68, 0.96, 0.44), this.makeMetalMat(0x2d3540, 0.42, 0.78)))

    for (const sx of [-0.66, 0.66]) {
      const barrel = new THREE.Mesh(
        new THREE.CylinderGeometry(0.42, 0.44, 0.32, 24),
        new THREE.MeshStandardMaterial({ color: 0x1c2128, roughness: 0.35, metalness: 0.85 }),
      )
      barrel.rotation.x = Math.PI / 2
      barrel.position.set(sx, 0, 0.2)
      scope.add(barrel)

      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(0.41, 0.032, 10, 28),
        new THREE.MeshStandardMaterial({ color: 0xd9b355, roughness: 0.3, metalness: 0.85 }),
      )
      ring.position.set(sx, 0, 0.36)
      scope.add(ring)
    }

    this.visorHudMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(2.58, 1.29),
      new THREE.MeshBasicMaterial({ map: this.visorHUD.texture, transparent: true, depthWrite: false }),
    )
    this.visorHudMesh.position.set(0, 0, 0.4)
    scope.add(this.visorHudMesh)

    const tab = new THREE.Mesh(
      new THREE.BoxGeometry(0.92, 0.12, 0.18),
      new THREE.MeshStandardMaterial({ color: 0xffcf5c, emissive: 0xffa600, emissiveIntensity: 0.35, roughness: 0.4 }),
    )
    tab.position.set(0, -0.54, 0.24)
    scope.add(tab)

    this.addHitBox(scope, 'visor', 2.86, 1.32, 0.84, 0, -0.06, 0.24)
    this.visorArmPivot.add(scope)
    this.scene.add(this.visorArmPivot)
  }

  private buildOverheadCanopy(): void {
    // Hinged at top canopy arch; unfolds forward over the pilot's head during heavy deploy
    this.overheadPivot = new THREE.Group()
    this.overheadPivot.position.set(0, 4.12, 0.28)

    const armorMat = this.makeMetalMat(0x36404c, 0.76, 0.42)
    const beamMat = this.makeMetalMat(0x4b5766, 0.64, 0.56)

    // Main deep angled overhead ceiling slab arching right over pilot's head!
    const roof = new THREE.Mesh(new THREE.BoxGeometry(4.56, 0.22, 4.45), armorMat)
    roof.position.set(0, 0.14, 2.22)
    addPanelEdges(roof, 0x06090e, 0.85)
    this.overheadPivot.add(roof)

    // Twin Star Wars / Gundam structural roll-cage side beams framing the ceiling
    for (const sx of [-2.12, 2.12]) {
      const sideBeam = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.34, 4.6), beamMat)
      sideBeam.position.set(sx, -0.04, 2.26)
      addPanelEdges(sideBeam, 0x06090e, 0.85)
      this.overheadPivot.add(sideBeam)

      // Diagonal corner gusset struts
      const gusset = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.72, 0.24), beamMat)
      gusset.position.set(sx * 0.84, -0.26, 0.42)
      gusset.rotation.z = sx < 0 ? -0.72 : 0.72
      addPanelEdges(gusset, 0x06090e, 0.8)
      this.overheadPivot.add(gusset)
    }

    // Bay 1 (Forward Overhead): 4 Guarded Toggles + Twist-Pull Bayonet Limiter Rod
    const pod = new THREE.Group()
    pod.position.set(0, -0.02, 1.48)
    pod.rotation.x = Math.PI / 2

    pod.add(makeBezelBox(3.56, 2.22, 0.16, 0x1e252e, 0x526070, this.metalTex, true))

    const hdr = makePlate('OVERHEAD // AUX SWITCHES & LIMITER', 2.86, 0.24, '#38e8ff', '#0e161d')
    hdr.position.set(0, 0.9, 0.11)
    pod.add(hdr)

    // Left half: 4 interactive guarded overhead toggle switches (O2 / PSI / RAD / ECM)
    const labels = ['O2', 'PSI', 'RAD', 'ECM']
    labels.forEach((lbl, idx) => {
      const sw = makeDetailedToggle(lbl, this.metalTex)
      sw.group.position.set(-1.38 + idx * 0.44, 0.14, 0.08)
      sw.group.scale.set(0.92, 0.92, 0.92)
      this.overheadTogglePivots.push(sw.pivot)
      this.overheadLeds.push(sw.ledMat)
      this.addHitBox(sw.group, `overhead-toggle:${idx}`, 0.46, 1.12, 0.72, 0, 0, 0.24)
      pod.add(sw.group)
    })

    // Right half: Centerpiece "回して引き抜く" Bayonet Safety Limiter Rod!
    const limFrame = makeBezelBox(1.42, 1.44, 0.14, 0x261d1f, 0x7c4844, this.metalTex, true)
    limFrame.position.set(0.94, 0.02, 0.06)
    pod.add(limFrame)

    const limBuilt = makeSculptedTwistPullLimiter()
    limBuilt.group.position.set(0.94, 0.1, 0.14)
    this.limiterRodGroup = limBuilt.rodGroup
    this.limiterRingMat = limBuilt.ringMat
    this.limiterCoreMat = limBuilt.coreMat
    this.limiterLedMat = limBuilt.ledMat
    this.addHitBox(limBuilt.group, 'limiter', 1.38, 1.44, 1.25, 0, -0.05, 0.35)
    pod.add(limBuilt.group)

    const limLbl = makePlate('TWIST -> PULL', 1.18, 0.19, '#ffcf5c', '#1e1312')
    limLbl.position.set(0.94, -0.56, 0.145)
    pod.add(limLbl)

    const ventL = makeVentLouver(1.62, 0.36, 4)
    ventL.position.set(-0.74, -0.62, 0.09)
    pod.add(ventL)

    const ejectTag = makeStencilDecal('SAFETY LIMITER // TWIST 180 THEN PULL', 2.48, 0.19, '#ff7b54')
    ejectTag.position.set(0, -0.94, 0.11)
    pod.add(ejectTag)

    addScrewRow(pod, -1.6, 1.02, 1.6, 1.02, 0.105, 8, 0.025)
    addScrewRow(pod, -1.6, -1.02, 1.6, -1.02, 0.105, 8, 0.025)

    // Bay 2 (Pilot-Brow Overhead): Star Wars 6-Button Bank + 3 Rotary Knobs + Dual HYPERDRIVE Lever!
    const browPod = new THREE.Group()
    browPod.position.set(0, -0.02, 3.42)
    browPod.rotation.x = Math.PI / 2

    browPod.add(makeBezelBox(3.56, 1.48, 0.16, 0x1b222c, 0x526070, this.metalTex, true))
    const browHdr = makePlate('HYPERDRIVE // NAV & SHIELD BUS', 2.86, 0.22, '#ffd166', '#16130d')
    browHdr.position.set(0, 0.56, 0.11)
    browPod.add(browHdr)

    // Left: 3 Heavy Detachable Industrial Power Plugs (MAIN / NAV / AUX, overhead-plug:0..2)
    const plugSpecs = [
      { label: 'MAIN', color: 0xffcf5c },
      { label: 'NAV', color: 0x38e8ff },
      { label: 'AUX', color: 0xff6b54 },
    ]
    plugSpecs.forEach((spec, idx) => {
      const px = -1.46 + idx * 0.44
      const plug = makeSculptedPowerPlug(spec.color, spec.label)
      plug.group.position.set(px, -0.02, 0.08)
      browPod.add(plug.group)
      this.overheadPlugRefs.push({
        plugSlideGroup: plug.plugSlideGroup,
        ledMat: plug.ledMat,
        stripeMat: plug.stripeMat,
      })
      this.addHitBox(browPod, `overhead-plug:${idx}`, 0.42, 0.96, 0.72, px, -0.02, 0.28)
    })

    // Center: 3 Knurled Rotary Knobs (SHD / NAV / COM, overhead-knob:0..2)
    const kLabels = ['SHD', 'NAV', 'COM']
    const knobMat = new THREE.MeshStandardMaterial({ color: 0x526070, roughness: 0.34, metalness: 0.84 })
    kLabels.forEach((lbl, idx) => {
      const kx = -0.26 + idx * 0.44
      const kGrp = new THREE.Group()
      kGrp.position.set(kx, 0.04, 0.12)
      const cyl = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.17, 0.16, 16), knobMat)
      cyl.rotation.x = Math.PI / 2
      kGrp.add(cyl)
      const ptr = new THREE.Mesh(
        new THREE.BoxGeometry(0.04, 0.13, 0.05),
        new THREE.MeshStandardMaterial({ color: 0x38e8ff, emissive: 0x22e5ff, emissiveIntensity: 1.2 }),
      )
      ptr.position.set(0, 0.07, 0.09)
      kGrp.add(ptr)
      browPod.add(kGrp)
      this.overheadKnobGroups.push(kGrp)

      const kTag = makePlate(lbl, 0.34, 0.16, '#38e8ff', '#0e161d')
      kTag.position.set(kx, -0.34, 0.1)
      browPod.add(kTag)
      this.addHitBox(browPod, `overhead-knob:${idx}`, 0.46, 0.78, 0.56, kx, -0.06, 0.22)
    })

    // Right: Iconic Star Wars Dual HYPERDRIVE Slide Lever!
    const hdTrack = new THREE.Mesh(
      new THREE.BoxGeometry(0.56, 0.88, 0.1),
      new THREE.MeshStandardMaterial({ color: 0x0b0f14, roughness: 0.85 }),
    )
    hdTrack.position.set(1.26, -0.02, 0.08)
    browPod.add(hdTrack)

    this.hyperdriveLedMat = new THREE.MeshStandardMaterial({
      color: 0x18303c,
      emissive: 0x38e8ff,
      emissiveIntensity: 0.5,
    })
    this.hyperdriveLeverGroup = new THREE.Group()
    this.hyperdriveLeverGroup.position.set(1.26, -0.28, 0.18)
    for (const sx of [-0.14, 0.14]) {
      const stalk = new THREE.Mesh(
        new THREE.CylinderGeometry(0.032, 0.036, 0.26, 10),
        new THREE.MeshStandardMaterial({ color: 0xd0dce8, roughness: 0.22, metalness: 0.94 }),
      )
      stalk.rotation.x = Math.PI / 2
      stalk.position.set(sx, 0, 0.04)
      this.hyperdriveLeverGroup.add(stalk)
    }
    const hdBar = new THREE.Mesh(
      new THREE.CylinderGeometry(0.075, 0.075, 0.52, 14),
      new THREE.MeshStandardMaterial({ color: 0x263240, roughness: 0.35, metalness: 0.78 }),
    )
    hdBar.rotation.z = Math.PI / 2
    hdBar.position.z = 0.16
    this.hyperdriveLeverGroup.add(hdBar)
    const hdGlow = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.05, 0.04), this.hyperdriveLedMat)
    hdGlow.position.z = 0.24
    this.hyperdriveLeverGroup.add(hdGlow)
    browPod.add(this.hyperdriveLeverGroup)

    const hdLbl = makePlate('HYPERDRIVE', 0.78, 0.18, '#38e8ff', '#0b1822')
    hdLbl.position.set(1.26, -0.56, 0.11)
    browPod.add(hdLbl)
    this.addHitBox(browPod, 'hyperdrive', 0.96, 1.28, 0.78, 1.26, -0.06, 0.26)

    this.overheadPivot.add(browPod)

    // Ceiling wiring looms & copper coolant pipe flanking both pods
    pod.add(
      makeWireBundle(
        [
          new THREE.Vector3(-1.86, 0.94, 0.12),
          new THREE.Vector3(-1.86, 0, 0.15),
          new THREE.Vector3(-1.86, -0.94, 0.12),
        ],
        [0xe63946, 0xffd166, 0x38bdf8],
        0.026,
      ),
    )
    pod.add(
      makeHydraulicPipe(
        [
          new THREE.Vector3(1.86, 0.94, 0.13),
          new THREE.Vector3(1.86, 0, 0.15),
          new THREE.Vector3(1.86, -0.94, 0.13),
        ],
        0.04,
        0x9c7246,
      ),
    )

    this.overheadPivot.add(pod)
    this.scene.add(this.overheadPivot)
  }

  private buildFootwellDeck(): void {
    // Hinged at bottom of center console; unfolds forward under pilot's knees & feet
    this.footwellPivot = new THREE.Group()
    this.footwellPivot.position.set(0, -3.98, 0.24)

    const grateMat = new THREE.MeshStandardMaterial({
      color: 0xbac6d4,
      map: this.gratingTex,
      roughness: 0.82,
      metalness: 0.45,
    })
    const beamMat = this.makeMetalMat(0x3a4450, 0.72, 0.5)

    // Heavy diamond-grating floor deck
    const floorDeck = new THREE.Mesh(new THREE.BoxGeometry(4.48, 0.22, 3.25), grateMat)
    floorDeck.position.set(0, -0.12, 1.58)
    addPanelEdges(floorDeck, 0x06090e, 0.85)
    this.footwellPivot.add(floorDeck)

    // Side sill curbs framing the footwell
    for (const sx of [-2.12, 2.12]) {
      const sill = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.34, 3.3), beamMat)
      sill.position.set(sx, 0.04, 1.58)
      addPanelEdges(sill, 0x06090e, 0.82)
      this.footwellPivot.add(sill)
    }

    // Center floor hydraulic conduit tunnel
    const tunnel = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.26, 2.95), beamMat)
    tunnel.position.set(0, 0.1, 1.55)
    addPanelEdges(tunnel, 0x06090e, 0.82)
    this.footwellPivot.add(tunnel)

    const floorTag = makeStencilDecal('RUDDER PEDALS // TAP TO BOOST', 1.62, 0.22, '#ffd166')
    floorTag.rotation.x = -Math.PI / 2
    floorTag.position.set(0, 0.245, 2.38)
    this.footwellPivot.add(floorTag)

    // Thick copper & steel hydraulic pipes + braided wire bundle along the floor tunnel
    this.footwellPivot.add(
      makeHydraulicPipe(
        [
          new THREE.Vector3(-0.42, 0.08, 0.18),
          new THREE.Vector3(-0.42, 0.08, 1.55),
          new THREE.Vector3(-0.42, 0.08, 2.95),
        ],
        0.046,
        0x9c7246,
      ),
    )
    this.footwellPivot.add(
      makeWireBundle(
        [
          new THREE.Vector3(0.42, 0.07, 0.18),
          new THREE.Vector3(0.42, 0.07, 1.55),
          new THREE.Vector3(0.42, 0.07, 2.95),
        ],
        [0xe63946, 0xffd166, 0x38bdf8],
        0.026,
      ),
    )

    // Left & Right Sculpted Perforated Interactive Rudder Pedals!
    this.pedalL = makeSculptedPedal(this.metalTex, this.hazardTex)
    this.pedalL.position.set(-1.12, 0.08, 1.92)
    this.addHitBox(this.pedalL, 'pedal:L', 0.96, 1.02, 0.86, 0, 0.36, 0.05)
    this.footwellPivot.add(this.pedalL)

    this.pedalR = makeSculptedPedal(this.metalTex, this.hazardTex)
    this.pedalR.position.set(1.12, 0.08, 1.92)
    this.addHitBox(this.pedalR, 'pedal:R', 0.96, 1.02, 0.86, 0, 0.36, 0.05)
    this.footwellPivot.add(this.pedalR)

    // Starfighter Center Flight Yoke with Twin Red Thumb-Fire Beam Buttons!
    const yoke = makeSculptedFlightYoke(this.metalTex)
    yoke.group.position.set(0, 0.04, 2.58)
    yoke.group.scale.set(0.84, 0.84, 0.84)
    this.yokePitchPivot = yoke.pitchPivot
    this.yokeRollPivot = yoke.rollPivot
    this.yokeThumbBtnL = yoke.thumbBtnL
    this.yokeThumbBtnR = yoke.thumbBtnR
    this.yokeThumbMatL = yoke.thumbMatL
    this.yokeThumbMatR = yoke.thumbMatR
    this.yokeStatusMat = yoke.statusMat

    // Priority hitboxes slightly proud in +Z directly over the twin red thumb-fire buttons
    this.addHitBox(this.yokeRollPivot, 'yoke-fire:L', 0.44, 0.44, 0.56, -0.52, 0.54, 0.24)
    this.addHitBox(this.yokeRollPivot, 'yoke-fire:R', 0.44, 0.44, 0.56, 0.52, 0.54, 0.24)
    // Flight stick crossbar & grip drag hitbox
    this.addHitBox(this.yokeRollPivot, 'yoke-stick', 1.42, 0.92, 0.64, 0, 0.16, 0.02)
    this.footwellPivot.add(yoke.group)

    this.scene.add(this.footwellPivot)
  }

  private buildRearBulkhead(): void {
    // Positioned at z = 8.4 rotated 180° around Y so local +Z faces inward straight toward the pilot!
    this.rearBulkhead = new THREE.Group()
    this.rearBulkhead.position.set(0, 0, 8.4)
    this.rearBulkhead.rotation.y = Math.PI

    const armorMat = this.makeMetalMat(0x2d3642, 0.72, 0.48)
    const trimMat = this.makeMetalMat(0x4b5868, 0.62, 0.58)
    const brassMat = new THREE.MeshStandardMaterial({ color: 0xb88b4a, roughness: 0.36, metalness: 0.78 })
    const glassMat = new THREE.MeshPhysicalMaterial({
      color: 0x99d8ff,
      transparent: true,
      opacity: 0.06,
      roughness: 0.08,
      metalness: 0.1,
      depthWrite: false,
    })

    // Lower armored bulkhead deck housing (leaves upper half wide open as a panoramic space viewport!)
    const lowerWall = new THREE.Mesh(new THREE.BoxGeometry(6.8, 3.9, 0.42), armorMat)
    lowerWall.position.set(0, -1.95, -0.22)
    addPanelEdges(lowerWall, 0x06090e, 0.85)
    this.rearBulkhead.add(lowerWall)

    // Wide grating floor bridge connecting aft bulkhead cleanly to footwell deck
    const rearFloor = new THREE.Mesh(
      new THREE.BoxGeometry(6.8, 0.22, 4.9),
      new THREE.MeshStandardMaterial({
        color: 0xaab8c8,
        map: this.gratingTex,
        roughness: 0.84,
        metalness: 0.42,
      }),
    )
    rearFloor.position.set(0, -3.98, 2.45)
    addPanelEdges(rearFloor, 0x06090e, 0.8)
    this.rearBulkhead.add(rearFloor)

    // Panoramic Upper Canopy Frame + Slim Radial Struts (shows rear nebula, amber moon, binary sun & asteroids!)
    const topBar = new THREE.Mesh(new THREE.BoxGeometry(6.8, 0.32, 0.46), trimMat)
    topBar.position.set(0, 3.85, -0.05)
    addPanelEdges(topBar, 0x06090e, 0.85)
    this.rearBulkhead.add(topBar)

    const sillBar = new THREE.Mesh(new THREE.BoxGeometry(6.8, 0.2, 0.42), trimMat)
    sillBar.position.set(0, 0.04, -0.02)
    addPanelEdges(sillBar, 0x06090e, 0.85)
    this.rearBulkhead.add(sillBar)

    for (const px of [-3.3, -1.85, 1.85, 3.3]) {
      const p = new THREE.Mesh(new THREE.BoxGeometry(0.18, 3.85, 0.28), trimMat)
      p.position.set(px, 1.94, -0.05)
      addPanelEdges(p, 0x06090e, 0.85)
      this.rearBulkhead.add(p)
    }
    // Overhead panoramic skylight ribs reaching toward the front cockpit arch!
    for (const sx of [-2.12, 2.12]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.22, 4.3), trimMat)
      rail.position.set(sx, 3.92, 2.15)
      addPanelEdges(rail, 0x06090e, 0.8)
      this.rearBulkhead.add(rail)
    }
    // Cross-brace skylight glass pane overhead rear
    const skyGlass = new THREE.Mesh(new THREE.PlaneGeometry(4.1, 4.2), glassMat)
    skyGlass.rotation.x = Math.PI / 2
    skyGlass.position.set(0, 3.96, 2.15)
    this.rearBulkhead.add(skyGlass)

    // Wide rear panoramic glass pane
    const rearGlass = new THREE.Mesh(new THREE.PlaneGeometry(6.4, 3.65), glassMat)
    rearGlass.position.set(0, 1.94, -0.1)
    this.rearBulkhead.add(rearGlass)

    // Angled rear-quarter panoramic window wings (visible on desktop & while rotating past ±120°)
    for (const side of [-1, 1]) {
      const wing = new THREE.Group()
      wing.position.set(side * 3.3, 0, -0.08)
      wing.rotation.y = side * -0.46
      const wBase = new THREE.Mesh(new THREE.BoxGeometry(3.1, 3.9, 0.34), armorMat)
      wBase.position.set(side * 1.55, -1.95, -0.12)
      addPanelEdges(wBase, 0x06090e, 0.85)
      wing.add(wBase)
      const wTop = new THREE.Mesh(new THREE.BoxGeometry(3.1, 0.26, 0.3), trimMat)
      wTop.position.set(side * 1.55, 3.85, 0)
      addPanelEdges(wTop, 0x06090e, 0.85)
      wing.add(wTop)
      const wSill = new THREE.Mesh(new THREE.BoxGeometry(3.1, 0.18, 0.3), trimMat)
      wSill.position.set(side * 1.55, 0.04, 0)
      addPanelEdges(wSill, 0x06090e, 0.85)
      wing.add(wSill)
      const wEnd = new THREE.Mesh(new THREE.BoxGeometry(0.2, 3.85, 0.28), trimMat)
      wEnd.position.set(side * 3.0, 1.94, 0)
      addPanelEdges(wEnd, 0x06090e, 0.85)
      wing.add(wEnd)
      const wGlass = new THREE.Mesh(new THREE.PlaneGeometry(2.85, 3.65), glassMat)
      wGlass.position.set(side * 1.5, 1.94, 0)
      wing.add(wGlass)
      wing.add(
        makeVentLouver(1.8, 0.65, 5),
      )
      wing.children[wing.children.length - 1].position.set(side * 1.55, -1.6, 0.08)
      this.rearBulkhead.add(wing)
    }

    // Centerpiece: Exposed Sculpted Warp / Fusion Reactor Core
    const reactorGrp = new THREE.Group()
    reactorGrp.position.set(0, -1.55, 0.38)
    const housingPts = [
      new THREE.Vector2(0.0, -1.35),
      new THREE.Vector2(0.82, -1.35),
      new THREE.Vector2(0.95, -0.95),
      new THREE.Vector2(0.68, -0.78),
      new THREE.Vector2(0.68, 0.78),
      new THREE.Vector2(0.95, 0.95),
      new THREE.Vector2(0.82, 1.35),
      new THREE.Vector2(0.0, 1.35),
    ]
    const reactorBack = new THREE.Mesh(
      new THREE.LatheGeometry(housingPts, 18),
      this.makeMetalMat(0x28303a, 0.52, 0.68),
    )
    reactorBack.position.z = -0.22
    reactorGrp.add(reactorBack)

    this.rearReactorCoreMat = new THREE.MeshStandardMaterial({
      color: 0x22e5ff,
      emissive: 0x22e5ff,
      emissiveIntensity: 1.5,
      roughness: 0.18,
      metalness: 0.1,
    })
    const plasmaCyl = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 1.72, 20), this.rearReactorCoreMat)
    plasmaCyl.position.z = 0.08
    reactorGrp.add(plasmaCyl)

    // 3 glowing magnetic containment rings
    for (let i = 0; i < 3; i++) {
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(0.62, 0.055, 10, 28),
        new THREE.MeshStandardMaterial({
          color: 0x3b4858,
          emissive: 0x22e5ff,
          emissiveIntensity: 0.85,
          roughness: 0.3,
          metalness: 0.8,
        }),
      )
      ring.rotation.x = Math.PI / 2
      ring.position.set(0, -0.56 + i * 0.56, 0.08)
      reactorGrp.add(ring)
      this.rearReactorRings.push(ring)
    }

    this.rearReactorLight = new THREE.PointLight(0x22e5ff, 1.4, 9, 1.4)
    this.rearReactorLight.position.set(0, 0, 1.35)
    reactorGrp.add(this.rearReactorLight)

    const rxPlate = makePlate('WARP REACTOR // MK-IV', 1.85, 0.22, '#38e8ff', '#0d151d')
    rxPlate.position.set(0, 1.38, 0.12)
    reactorGrp.add(rxPlate)
    this.rearBulkhead.add(reactorGrp)

    // Flanking Copper Coolant Pipes connecting Reactor to Left & Right Equipment Bays
    this.rearBulkhead.add(
      makeHydraulicPipe(
        [
          new THREE.Vector3(-0.78, -0.9, 0.28),
          new THREE.Vector3(-1.35, -0.9, 0.28),
          new THREE.Vector3(-1.75, -1.25, 0.28),
        ],
        0.048,
        0xb07c48,
      ),
    )
    this.rearBulkhead.add(
      makeHydraulicPipe(
        [
          new THREE.Vector3(0.78, -0.9, 0.28),
          new THREE.Vector3(1.35, -0.9, 0.28),
          new THREE.Vector3(1.75, -1.25, 0.28),
        ],
        0.048,
        0x6f8296,
      ),
    )

    // LEFT REAR BAY: Twin Life-Support O2 Cryo Tanks + Interactive COOLANT PURGE Handwheel Valve!
    const leftBay = new THREE.Group()
    leftBay.position.set(-1.75, -1.65, 0.08)
    leftBay.add(makeBezelBox(1.56, 2.38, 0.18, 0x222a34, 0x4f5d6e, this.metalTex, true))

    for (const tx of [-0.46, 0.06]) {
      const tank = new THREE.Mesh(
        new THREE.CapsuleGeometry(0.16, 0.68, 8, 14),
        new THREE.MeshStandardMaterial({ color: 0x3b6c88, roughness: 0.42, metalness: 0.62 }),
      )
      tank.position.set(tx, 0.24, 0.22)
      leftBay.add(tank)
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.085, 0.14, 10), brassMat)
      cap.position.set(tx, 0.72, 0.22)
      leftBay.add(cap)
    }
    const o2Lbl = makePlate('O2 CRYO // PURGE', 1.24, 0.18, '#7ee8fa', '#0f1820')
    o2Lbl.position.set(0, 1.03, 0.12)
    leftBay.add(o2Lbl)

    // Interactive Industrial Spoked Wheel Valve (rear-valve)
    this.rearValveWheel = new THREE.Group()
    this.rearValveWheel.position.set(0.18, -0.58, 0.36)
    const wheelMat = new THREE.MeshStandardMaterial({ color: 0xd93832, roughness: 0.4, metalness: 0.55 })
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.055, 10, 24), wheelMat)
    this.rearValveWheel.add(rim)
    for (let i = 0; i < 4; i++) {
      const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.055, 0.045), wheelMat)
      spoke.rotation.z = (i * Math.PI) / 4
      this.rearValveWheel.add(spoke)
    }
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.11, 0.24, 12), brassMat)
    hub.rotation.x = Math.PI / 2
    hub.position.z = -0.06
    this.rearValveWheel.add(hub)
    leftBay.add(this.rearValveWheel)

    const vLed = makeJeweledLed(0x16242b, 0x38e8ff, 0.05)
    vLed.group.position.set(-0.48, -0.58, 0.14)
    this.rearValveLedMat = vLed.mat
    leftBay.add(vLed.group)

    const vPlate = makePlate('COOLANT VALVE', 1.12, 0.18, '#ffd166', '#1a140d')
    vPlate.position.set(0, -1.04, 0.13)
    leftBay.add(vPlate)

    this.addHitBox(leftBay, 'rear-valve', 1.05, 1.05, 0.65, 0.18, -0.58, 0.34)
    this.rearBulkhead.add(leftBay)

    // RIGHT REAR BAY: Aft Shield Capacitor Tubes + Interactive Heavy Knife-Switch Breaker!
    const rightBay = new THREE.Group()
    rightBay.position.set(1.75, -1.65, 0.08)
    rightBay.add(makeBezelBox(1.56, 2.38, 0.18, 0x222a34, 0x4f5d6e, this.metalTex, true))

    const shLbl = makePlate('AFT SHIELD CAP', 1.24, 0.18, '#ffd166', '#17140e')
    shLbl.position.set(0, 1.03, 0.12)
    rightBay.add(shLbl)

    for (let i = 0; i < 3; i++) {
      const mat = new THREE.MeshStandardMaterial({
        color: 0x1b2e3d,
        emissive: 0x22e5ff,
        emissiveIntensity: 0.45,
        roughness: 0.2,
        metalness: 0.2,
      })
      this.rearCapMats.push(mat)
      const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.72, 12), mat)
      tube.position.set(-0.42 + i * 0.42, 0.42, 0.18)
      rightBay.add(tube)
      const topCap = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.08, 12), brassMat)
      topCap.position.set(-0.42 + i * 0.42, 0.80, 0.18)
      rightBay.add(topCap)
    }

    // Heavy Dual-Blade Aft Shield Knife-Breaker (rear-shield) positioned clear below capacitor tubes!
    this.rearBreakerPivot = new THREE.Group()
    this.rearBreakerPivot.position.set(0, -0.78, 0.18)
    for (const bx of [-0.18, 0.18]) {
      const blade = new THREE.Mesh(
        new THREE.BoxGeometry(0.06, 0.36, 0.08),
        new THREE.MeshStandardMaterial({ color: 0xcbd4df, roughness: 0.22, metalness: 0.9 }),
      )
      blade.position.set(bx, 0.18, 0.14)
      this.rearBreakerPivot.add(blade)
    }
    const barHandle = new THREE.Mesh(
      new THREE.CylinderGeometry(0.085, 0.085, 0.64, 14),
      new THREE.MeshStandardMaterial({ color: 0xd93832, roughness: 0.36, metalness: 0.25 }),
    )
    barHandle.rotation.z = Math.PI / 2
    barHandle.position.set(0, 0.36, 0.22)
    this.rearBreakerPivot.add(barHandle)
    rightBay.add(this.rearBreakerPivot)

    const bLed = makeJeweledLed(0x1a2822, 0x39f27a, 0.055)
    bLed.group.position.set(-0.56, -0.58, 0.14)
    this.rearBreakerLedMat = bLed.mat
    rightBay.add(bLed.group)

    const bPlate = makePlate('SHIELD BREAKER', 1.18, 0.18, '#ff7b54', '#1c1210')
    bPlate.position.set(0, -1.04, 0.13)
    rightBay.add(bPlate)

    this.addHitBox(rightBay, 'rear-shield', 1.05, 1.05, 0.72, 0, -0.62, 0.28)
    this.rearBulkhead.add(rightBay)

    // Wire looms & caution stencil positioned cleanly along sill above reactor header
    this.rearBulkhead.add(
      makeWireBundle(
        [
          new THREE.Vector3(-2.9, 0.16, 0.14),
          new THREE.Vector3(-1.4, 0.22, 0.16),
          new THREE.Vector3(1.4, 0.22, 0.16),
          new THREE.Vector3(2.9, 0.16, 0.14),
        ],
        [0xe63946, 0xffd166, 0x38bdf8],
        0.025,
      ),
    )
    const rTag = makeStencilDecal('AFT REACTOR COMPARTMENT // 360° PANORAMA', 2.8, 0.2, '#ffd166')
    rTag.position.set(0, 0.04, 0.22)
    this.rearBulkhead.add(rTag)
    addScrewRow(this.rearBulkhead, -2.6, 0.04, -1.5, 0.04, 0.22, 4, 0.024)
    addScrewRow(this.rearBulkhead, 1.5, 0.04, 2.6, 0.04, 0.22, 4, 0.024)

    this.rearBulkhead.visible = false
    this.scene.add(this.rearBulkhead)
  }

  private buildParticles(): void {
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
      this.shards.push({ mesh, vel: new THREE.Vector3(), rotVel: new THREE.Vector3(), life: 0 })
    }

    const sparkGeo = new THREE.BoxGeometry(0.05, 0.05, 0.16)
    const sparkMat = new THREE.MeshBasicMaterial({ color: 0xffd166 })
    for (let i = 0; i < 24; i++) {
      const mesh = new THREE.Mesh(sparkGeo, sparkMat)
      mesh.visible = false
      this.scene.add(mesh)
      this.sparks.push({ mesh, vel: new THREE.Vector3(), life: 0, maxLife: 0.4 })
    }

    const puffGeo = new THREE.SphereGeometry(0.22, 10, 10)
    for (let i = 0; i < 64; i++) {
      const mat = new THREE.MeshBasicMaterial({ color: 0xe6f2f8, transparent: true, opacity: 0, depthWrite: false })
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
      s.mesh.scale.set(0.7 + Math.random() * 1.1, 0.6 + Math.random() * 0.9, 0.25 + Math.random() * 0.35)
      s.vel.set((Math.random() - 0.5) * 5.2, 1.4 + Math.random() * 3.4, 1.8 + Math.random() * 3.4)
      s.rotVel.set((Math.random() - 0.5) * 14, (Math.random() - 0.5) * 14, (Math.random() - 0.5) * 14)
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
      sp.vel.set((Math.random() - 0.5) * 4.2, 0.6 + Math.random() * 3.0, 1.2 + Math.random() * 2.2)
      sp.maxLife = 0.25 + Math.random() * 0.3
      sp.life = sp.maxLife
      spawned++
      if (spawned >= max) break
    }
  }

  private spawnSteamBurst(origin: THREE.Vector3, count = 10, spreadY = 0.2, velScale = 1): void {
    const max = this.quality === 'high' ? count : Math.ceil(count * 0.5)
    let spawned = 0
    for (const p of this.steamPuffs) {
      if (p.life > 0) continue
      p.mesh.visible = true
      p.mesh.position.set(
        origin.x + (Math.random() - 0.5) * 0.55,
        origin.y + (Math.random() - 0.5) * spreadY,
        origin.z + Math.random() * 0.3,
      )
      p.mesh.scale.setScalar((0.75 + Math.random() * 0.75) * velScale)
      p.vel.set(
        (Math.random() - 0.5) * 1.9 * velScale,
        (0.9 + Math.random() * 1.5) * velScale,
        (0.8 + Math.random() * 1.4) * velScale,
      )
      p.maxLife = 0.85 + Math.random() * 0.65
      p.life = p.maxLife
      spawned++
      if (spawned >= max) break
    }
  }

  handleEvent(event: CockpitEvent): void {
    switch (event.type) {
      case 'AUTH_PASS_OK':
      case 'AUTH_RETINA_OK':
      case 'AUTH_SIGIL_LOCK':
        this.shakeIntensity = Math.max(this.shakeIntensity, 0.08)
        this.spawnSteamBurst(new THREE.Vector3(0, 0, 1.05), 8, 2.4, 1.0)
        break
      case 'HATCH_OPEN':
        this.shakeIntensity = Math.max(this.shakeIntensity, 0.2)
        this.spawnSteamBurst(new THREE.Vector3(0, 0, 1.15), 22, 5.6, 1.35)
        break
      case 'HATCH_CLOSE':
        this.shakeIntensity = Math.max(this.shakeIntensity, 0.18)
        this.spawnSteamBurst(new THREE.Vector3(0, 0, 1.1), 10, 4.0, 1.0)
        break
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
      case 'SWORD_SURGE':
        this.droneRecoil = Math.max(this.droneRecoil, 0.72)
        this.shakeIntensity = Math.max(this.shakeIntensity, event.type === 'SWORD_LOCK' ? 0.2 : 0.12)
        break
      case 'REVOLVER_FIRE':
        this.droneRecoil = 1.0
        this.shakeIntensity = Math.max(this.shakeIntensity, 0.24)
        break
      case 'REVOLVER_CLOSE':
        this.shakeIntensity = Math.max(this.shakeIntensity, 0.06)
        break
      case 'TOGGLE':
      case 'OVERHEAD_TOGGLE':
      case 'WEAPON_TOGGLE':
        this.shakeIntensity = Math.max(this.shakeIntensity, 0.022)
        break
      case 'OVERHEAD_PLUG':
        this.shakeIntensity = Math.max(this.shakeIntensity, 0.065)
        this.spawnSparks(new THREE.Vector3(-1.0 + event.index * 0.44, 3.6, 2.2), 6)
        break
      case 'PATCH_UNPLUG':
        this.shakeIntensity = Math.max(this.shakeIntensity, 0.035)
        this.spawnSparks(new THREE.Vector3(-3.2, 1.8, 2.2), 5)
        break
      case 'PATCH_PLUG':
        this.shakeIntensity = Math.max(this.shakeIntensity, 0.06)
        this.spawnSparks(new THREE.Vector3(-3.2, 1.8, 2.2), 8)
        break
      case 'YOKE_FIRE': {
        this.droneRecoil = Math.max(this.droneRecoil, 0.9)
        this.shakeIntensity = Math.max(this.shakeIntensity, 0.16)
        const boltHex = 0xff2b2b
        const sideX = event.side === 'L' ? -1.35 : 1.35
        for (const b of this.laserBolts) {
          if (b.life > 0) continue
          b.mesh.visible = true
          ;(b.mesh.material as THREE.MeshBasicMaterial).color.setHex(boltHex)
          b.mesh.position.set(sideX, 0.05, -1.6)
          b.velZ = -48
          b.life = 0.78
          break
        }
        break
      }
      case 'LIMITER_UNLOCK':
        this.shakeIntensity = Math.max(this.shakeIntensity, 0.08)
        this.spawnSteamBurst(new THREE.Vector3(0.9, 3.6, 1.8), 6, 0.4, 0.9)
        break
      case 'LIMITER_EXTRACT':
        this.shakeIntensity = Math.max(this.shakeIntensity, 0.16)
        this.spawnSteamBurst(new THREE.Vector3(0.9, 3.6, 1.8), 16, 0.7, 1.2)
        break
      case 'PEDAL_PRESS':
        this.shakeIntensity = Math.max(this.shakeIntensity, 0.08)
        break
      case 'HYPERDRIVE':
        this.shakeIntensity = Math.max(this.shakeIntensity, event.engaged ? 0.22 : 0.1)
        break
      case 'CANNON_FIRE': {
        this.droneRecoil = Math.max(this.droneRecoil, 0.85)
        this.shakeIntensity = Math.max(this.shakeIntensity, 0.14)
        const boltHex = event.mode === 'torp' ? 0xff4d30 : event.mode === 'ion' ? 0x22e5ff : 0x39f27a
        let fired = 0
        for (const b of this.laserBolts) {
          if (b.life > 0) continue
          b.mesh.visible = true
          ;(b.mesh.material as THREE.MeshBasicMaterial).color.setHex(boltHex)
          const side = fired === 0 ? -1.45 : 1.45
          b.mesh.position.set(side, 0.2, -1.8)
          b.velZ = event.mode === 'torp' ? -24 : -46
          b.life = 0.75
          fired++
          if (fired >= 2) break
        }
        break
      }
      case 'REAR_SHIELD':
        this.shakeIntensity = Math.max(this.shakeIntensity, 0.14)
        this.spawnSparks(new THREE.Vector3(-1.75, -1.65, 8.1), 8)
        break
      case 'REAR_VALVE':
        if (event.purged) {
          this.shakeIntensity = Math.max(this.shakeIntensity, 0.11)
          this.spawnSteamBurst(new THREE.Vector3(1.75, -1.65, 7.8), 16, 0.7, 1.3)
        }
        break
    }
    this.rightDoor.handleEvent(event)
  }

  private getDefaultZoom(): number {
    return this.isWideLayout ? CAM_DEFAULT_ZOOM_WIDE : CAM_DEFAULT_ZOOM_PORTRAIT
  }

  private updateDeckHeuristic(): void {
    const wy = wrapAngle(this.goalYaw)
    const ay = Math.abs(wy)
    const minDist = Math.min(ay, Math.PI - ay)
    if (Math.abs(this.goalPitch) > 0.3 && Math.abs(this.goalPitch) >= minDist) {
      this.activeDeck = this.goalPitch > 0 ? 'up' : 'down'
    } else if (ay > 2.35) {
      this.activeDeck = 'back'
    } else if (ay > 0.28) {
      this.activeDeck = wy < 0 ? 'left' : 'right'
    } else {
      this.activeDeck = 'center'
    }
  }

  panCamera(dYaw: number, dPitch: number, addVelocity = false): void {
    const closed = this.lastHatchProgress < 0.3
    if (closed) {
      this.goalYaw = THREE.MathUtils.clamp(this.goalYaw + dYaw, -CAM_YAW_CLOSED_LIMIT, CAM_YAW_CLOSED_LIMIT)
      this.goalPitch = THREE.MathUtils.clamp(this.goalPitch + dPitch, -CAM_YAW_CLOSED_LIMIT, CAM_YAW_CLOSED_LIMIT)
    } else {
      // Full seamless 360-degree continuous rotation!
      this.goalYaw += dYaw
      this.goalPitch = THREE.MathUtils.clamp(this.goalPitch + dPitch, CAM_PITCH_MIN, CAM_PITCH_MAX)
    }
    if (addVelocity) {
      this.yawVel = THREE.MathUtils.clamp(this.yawVel * 0.4 + dYaw * 5.5, -1.8, 1.8)
      this.pitchVel = THREE.MathUtils.clamp(this.pitchVel * 0.4 + dPitch * 5.5, -1.2, 1.2)
    } else {
      this.yawVel = 0
      this.pitchVel = 0
    }
    this.updateDeckHeuristic()
  }

  elevateCamera(dElev: number): void {
    this.goalElev = THREE.MathUtils.clamp(this.goalElev + dElev, CAM_ELEV_MIN, CAM_ELEV_MAX)
  }

  zoomCamera(multiplier: number): void {
    this.goalZoom = THREE.MathUtils.clamp(this.goalZoom * multiplier, CAM_ZOOM_MIN, CAM_ZOOM_MAX)
  }

  setCameraView(yaw: number, pitch: number, zoom?: number, instant = false, elev?: number): void {
    const closed = this.lastHatchProgress < 0.3
    if (closed) {
      this.goalYaw = THREE.MathUtils.clamp(yaw, -CAM_YAW_CLOSED_LIMIT, CAM_YAW_CLOSED_LIMIT)
      this.goalPitch = THREE.MathUtils.clamp(pitch, -CAM_YAW_CLOSED_LIMIT, CAM_YAW_CLOSED_LIMIT)
    } else {
      // Always take the shortest circular arc around 360°!
      this.goalYaw = this.curYaw + wrapAngle(yaw - this.curYaw)
      this.goalPitch = THREE.MathUtils.clamp(pitch, CAM_PITCH_MIN, CAM_PITCH_MAX)
    }
    if (zoom !== undefined) {
      this.goalZoom = THREE.MathUtils.clamp(zoom, CAM_ZOOM_MIN, CAM_ZOOM_MAX)
    }
    if (elev !== undefined) {
      this.goalElev = THREE.MathUtils.clamp(elev, CAM_ELEV_MIN, CAM_ELEV_MAX)
    }
    this.yawVel = 0
    this.pitchVel = 0
    this.updateDeckHeuristic()
    if (instant) {
      this.curYaw = this.goalYaw
      this.curPitch = this.goalPitch
      this.curZoom = this.goalZoom
      this.curElev = this.goalElev
      this.computeCameraGoal(this.lastHatchProgress)
      this.curCamPos.copy(this.goalCamPos)
      this.curCamTarget.copy(this.goalCamTarget)
    }
  }

  getCameraView(): { yaw: number; pitch: number; zoom: number; elev: number } {
    return {
      yaw: wrapAngle(this.goalYaw),
      pitch: this.goalPitch,
      zoom: this.goalZoom,
      elev: this.goalElev,
    }
  }

  resetCamera(instant = false): void {
    this.setCameraView(0, 0, this.getDefaultZoom(), instant, 0)
  }

  private computeCameraGoal(hatchProgress: number): void {
    const aspect = this.camera.aspect
    const vRad = THREE.MathUtils.degToRad(this.camera.fov * 0.5)
    const tanHalf = Math.tan(vRad)
    const deployP = heavyDoorEase(hatchProgress)

    let baseDist: number
    if (this.isWideLayout) {
      const needWidth = THREE.MathUtils.lerp(4.65, 10.6, deployP)
      const needHeight = THREE.MathUtils.lerp(8.5, 9.0, deployP)
      baseDist = Math.max(needHeight / (2 * tanHalf), needWidth / (2 * tanHalf * aspect))
    } else if (hatchProgress < 0.3) {
      baseDist = Math.max(8.5 / (2 * tanHalf), 4.75 / (2 * tanHalf * aspect)) + 0.6
    } else {
      baseDist = Math.max(8.3 / (2 * tanHalf), 4.65 / (2 * tanHalf * aspect))
    }

    const wy = wrapAngle(this.curYaw)
    const cosP = Math.cos(this.curPitch)
    const lx = Math.sin(wy) * cosP
    const ly = Math.sin(this.curPitch)
    const lz = -Math.cos(wy) * cosP

    // Front camera framing preserved cleanly around yaw = 0
    const frontZ = baseDist * this.curZoom
    const frontX = -Math.sin(wy) * 0.55
    const frontY = 0.12 + this.curElev - Math.sin(this.curPitch) * 0.65

    // Seamless transition inside the 360° cockpit pod when turning sideways (±90°) or rear (180°)
    const rearBlend = hatchProgress < 0.3 ? 0 : smoothstep(0.45, 1.48, Math.abs(wy))
    const backPull = THREE.MathUtils.clamp(3.3 * (this.curZoom / 1.16), 1.85, 4.45)
    const pullX = Math.min(2.05, backPull * 0.62)
    const podX = -lx * pullX
    const podY = 0.28 + this.curElev - Math.sin(this.curPitch) * 0.45
    const podZ = 4.75 - lz * backPull

    const camX = THREE.MathUtils.lerp(frontX, podX, rearBlend)
    const camY = THREE.MathUtils.lerp(frontY, podY, rearBlend)
    const camZ = THREE.MathUtils.lerp(frontZ, podZ, rearBlend)

    this.goalCamPos.set(camX, camY, camZ)
    this.goalCamTarget.set(camX + lx * 8, camY + ly * 8, camZ + lz * 8)
  }

  setDeck(deck: DeckView, instant = false): void {
    this.activeDeck = deck
    const defZ = this.getDefaultZoom()
    if (deck === 'left') {
      this.setCameraView(-0.36, 0, this.isWideLayout ? defZ : Math.max(this.goalZoom, 1.22), instant, 0)
    } else if (deck === 'right') {
      this.setCameraView(0.36, 0, this.isWideLayout ? defZ : Math.max(this.goalZoom, 1.22), instant, 0)
    } else if (deck === 'up') {
      this.setCameraView(0, 0.42, Math.min(this.goalZoom, defZ), instant, 1.15)
    } else if (deck === 'down') {
      this.setCameraView(0, -0.36, Math.min(this.goalZoom, defZ), instant, -1.65)
    } else if (deck === 'back') {
      this.setCameraView(Math.PI, 0.04, this.isWideLayout ? 1.22 : 1.62, instant, 0)
    } else {
      this.setCameraView(0, 0, defZ, instant, 0)
    }
    this.activeDeck = deck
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

  private lastHatchProgress = 0

  resize(): void {
    const w = Math.max(1, this.container.clientWidth)
    const h = Math.max(1, this.container.clientHeight)
    const aspect = w / h

    const wasWide = this.isWideLayout
    this.camera.aspect = aspect
    this.isWideLayout = aspect >= 1.05
    this.camera.fov = this.isWideLayout ? 56 : 58
    if (wasWide !== this.isWideLayout && Math.abs(this.goalYaw) < 0.05 && Math.abs(this.goalPitch) < 0.05) {
      this.goalZoom = this.getDefaultZoom()
      this.curZoom = this.goalZoom
    }

    this.computeCameraGoal(this.lastHatchProgress)
    this.curCamPos.copy(this.goalCamPos)
    this.curCamTarget.copy(this.goalCamTarget)
    this.camera.position.copy(this.curCamPos)
    this.camera.lookAt(this.curCamTarget)
    this.camera.updateProjectionMatrix()

    this.renderer.setPixelRatio(this.quality === 'high' ? Math.min(window.devicePixelRatio || 1, 2) : 1)
    this.renderer.setSize(w, h)
  }

  update(dt: number, state: Readonly<CockpitState>): void {
    this.time += dt
    const t = this.time
    this.lastHatchProgress = state.hatch.progress
    const deployP = heavyDoorEase(state.hatch.progress)

    // Update wide-opening left & right armored doors + wrap-around extension wings
    this.leftDoor.update(dt, state)
    this.rightDoor.update(dt, state)

    // Deploy 5-Face Overhead Canopy (tilted closer toward pilot for ergonomics) & Footwell Floor Deck
    this.overheadPivot.visible = state.hatch.progress > 0.24
    this.overheadPivot.rotation.x = THREE.MathUtils.lerp(-1.25, -0.36, deployP)

    this.footwellPivot.visible = state.hatch.progress > 0.24
    this.footwellPivot.rotation.x = THREE.MathUtils.lerp(1.25, 0.08, deployP)

    // Overhead 4-gang interactive toggles (heavyweight mechanical snap)
    for (let i = 0; i < this.overheadTogglePivots.length; i++) {
      const on = state.overheadToggles[i]
      const targetRot = on ? -0.58 : 0.58
      this.overheadTogglePivots[i].rotation.x +=
        (targetRot - this.overheadTogglePivots[i].rotation.x) * Math.min(1, dt * 9.5)
      this.overheadLeds[i].emissive.setHex(on ? 0x39f27a : 0x38e8ff)
      this.overheadLeds[i].emissiveIntensity = state.powerState === 'DARK' ? 0.06 : on ? 1.85 : 0.14
    }

    // Overhead Bay 2: 3 Heavy Pull-Out Power Plugs, 3 rotary knobs, and Dual HYPERDRIVE lever
    const isDarkOh = state.powerState === 'DARK'
    for (let i = 0; i < this.overheadPlugRefs.length; i++) {
      const plugged = state.overheadPlugs[i]
      const ref = this.overheadPlugRefs[i]
      const targetZ = plugged ? 0.04 : 0.36
      ref.plugSlideGroup.position.z += (targetZ - ref.plugSlideGroup.position.z) * Math.min(1, dt * 7.5)
      ref.ledMat.emissiveIntensity = isDarkOh ? 0.06 : plugged ? 1.9 : 0.12
      ref.stripeMat.emissiveIntensity = isDarkOh ? 0.08 : plugged ? 1.15 : 0.16
    }
    for (let i = 0; i < this.overheadKnobGroups.length; i++) {
      this.overheadKnobGroups[i].rotation.z = -state.overheadKnobs[i] * Math.PI * 2
    }
    const hdTargetY = -0.28 + state.hyperdrive.lever * 0.52
    this.hyperdriveLeverGroup.position.y += (hdTargetY - this.hyperdriveLeverGroup.position.y) * Math.min(1, dt * 7.5)
    this.hyperdriveLedMat.emissive.setHex(state.hyperdrive.engaged ? 0x7affff : 0x38e8ff)
    this.hyperdriveLedMat.emissiveIntensity = state.hyperdrive.engaged ? 2.4 + Math.sin(t * 14) * 0.5 : 0.65

    // 360° Space Vista slow drift & Omni-directional Hyperspace Starfield stretching
    if (this.planetMesh) {
      this.planetMesh.rotation.y += dt * 0.015
    }
    if (this.orbitalStationPivot) {
      this.orbitalStationPivot.rotation.z += dt * 0.08
    }
    if (this.asteroidBeltGroup) {
      this.asteroidBeltGroup.rotation.y += dt * 0.012
    }
    const warp = state.hyperdrive.warpStretch
    const starSpeed = 0.65 + warp * 44.0
    for (const st of this.starMeshes) {
      st.position.z += starSpeed * dt
      st.scale.z = 1 + warp * 24
      if (st.position.z > 42) {
        st.position.z = -42 - Math.random() * 6
      }
    }

    // Rear Bulkhead Reactor Core, Rings, Shield Capacitors, Valve & Knife-Breaker
    const rearCore = state.coreSlot.insertedCoreId ? CORES[state.coreSlot.insertedCoreId] : null
    const rearColor = state.rear.shieldBreaker
      ? 0x39f27a
      : state.powerState === 'OVERDRIVE'
        ? 0xff3b30
        : rearCore
          ? rearCore.primaryColor
          : 0x22e5ff
    const isRearDark = state.powerState === 'DARK' && !state.rear.shieldBreaker
    this.rearReactorCoreMat.color.setHex(rearColor)
    this.rearReactorCoreMat.emissive.setHex(rearColor)
    this.rearReactorCoreMat.emissiveIntensity = isRearDark
      ? 0.28
      : (state.hyperdrive.engaged ? 2.8 : 1.55) + Math.sin(t * (state.rear.shieldBreaker ? 9 : 4)) * 0.35
    this.rearReactorRings.forEach((ring, i) => {
      const m = ring.material as THREE.MeshStandardMaterial
      m.emissive.setHex(rearColor)
      m.emissiveIntensity = isRearDark ? 0.14 : 0.75 + Math.sin(t * 6 + i * 1.4) * 0.45
      ring.rotation.z = t * (state.rear.shieldBreaker ? 1.4 : 0.4) * (i % 2 === 0 ? 1 : -1)
    })
    this.rearReactorLight.color.setHex(rearColor)
    this.rearReactorLight.intensity = isRearDark ? 0.35 : state.rear.shieldBreaker ? 2.2 : 1.35

    const breakerTarget = state.rear.shieldBreaker ? -0.58 : 0.62
    this.rearBreakerPivot.rotation.x += (breakerTarget - this.rearBreakerPivot.rotation.x) * Math.min(1, dt * 8.5)
    this.rearBreakerLedMat.emissive.setHex(state.rear.shieldBreaker ? 0x39f27a : 0xff444f)
    this.rearBreakerLedMat.emissiveIntensity = state.rear.shieldBreaker ? 2.1 : 0.85
    this.rearCapMats.forEach((m, i) => {
      m.emissive.setHex(state.rear.shieldBreaker ? 0x39f27a : rearColor)
      m.emissiveIntensity = isRearDark
        ? 0.08
        : state.rear.shieldBreaker
          ? 1.85 + Math.sin(t * 8 - i * 0.8) * 0.35
          : 0.55
    })
    this.rearValveWheel.rotation.z += (-state.rear.valveAngle - this.rearValveWheel.rotation.z) * Math.min(1, dt * 9)
    this.rearValveLedMat.emissive.setHex(state.rear.valvePulse > 0.1 ? 0x7affff : 0xffcf5c)
    this.rearValveLedMat.emissiveIntensity = state.rear.valvePulse > 0.1 ? 2.2 : 0.85

    // Twin Turbo-Laser bolts flying into deep space
    for (const b of this.laserBolts) {
      if (b.life <= 0) continue
      b.life -= dt
      b.mesh.position.z += b.velZ * dt
      if (b.life <= 0) b.mesh.visible = false
    }

    // Centerpiece "回して引き抜く" Bayonet Safety Limiter Rod animation
    const lim = state.limiter
    const targetTwistZ = -lim.twist * Math.PI
    const targetPullZ = 0.08 + lim.pull * 0.58
    this.limiterRodGroup.rotation.z += (targetTwistZ - this.limiterRodGroup.rotation.z) * Math.min(1, dt * 11)
    this.limiterRodGroup.position.z += (targetPullZ - this.limiterRodGroup.position.z) * Math.min(1, dt * 9.5)
    const limHex = lim.extracted ? 0x22e5ff : lim.unlocked ? 0xffcf5c : 0xff3b3b
    this.limiterRingMat.emissive.setHex(limHex)
    this.limiterRingMat.emissiveIntensity = lim.extracted ? 2.2 : lim.unlocked ? 1.6 + Math.sin(t * 10) * 0.5 : 1.1
    this.limiterLedMat.emissive.setHex(limHex)
    this.limiterLedMat.emissiveIntensity = lim.extracted ? 2.4 : 1.4
    this.limiterCoreMat.emissive.setHex(lim.extracted ? 0x22e5ff : 0xff8c2b)
    this.limiterCoreMat.emissiveIntensity = lim.extracted ? 2.2 + Math.sin(t * 12) * 0.4 : 1.2

    // Articulated rudder pedals respond to both throttle & direct foot stomp!
    this.pedalL.rotation.x = state.throttleL * 0.22 + state.pedals.left * 0.48
    this.pedalR.rotation.x = state.throttleR * 0.22 + state.pedals.right * 0.48

    // Starfighter Center Flight Yoke pitch/roll & twin red thumb-fire button plungers
    const yk = state.yoke
    this.yokePitchPivot.rotation.x += (-yk.pitch * 0.34 - this.yokePitchPivot.rotation.x) * Math.min(1, dt * 11)
    this.yokeRollPivot.rotation.z += (-yk.roll * 0.48 - this.yokeRollPivot.rotation.z) * Math.min(1, dt * 11)
    this.yokeThumbBtnL.position.z = 0.16 - yk.firePulseL * 0.055
    this.yokeThumbBtnR.position.z = 0.16 - yk.firePulseR * 0.055
    this.yokeThumbMatL.emissiveIntensity = isDarkOh ? 0.25 : 1.4 + yk.firePulseL * 2.6
    this.yokeThumbMatR.emissiveIntensity = isDarkOh ? 0.25 : 1.4 + yk.firePulseR * 2.6
    this.yokeStatusMat.emissiveIntensity = isDarkOh
      ? 0.08
      : 0.9 + Math.max(yk.firePulseL, yk.firePulseR) * 1.8

    // Continuous thick pressurized steam pouring from center seam, top & bottom while gears & doors deploy
    if (state.hatch.progress > 0.02 && state.hatch.progress < 0.94) {
      const rate = this.quality === 'high' ? 32 : 14
      if (Math.random() < dt * rate) {
        const yOff = (Math.random() - 0.5) * 6.4
        this.spawnSteamBurst(new THREE.Vector3(0, yOff, 1.05), 2, 0.6, 1.3)
      }
    }

    // Subtle hydraulic piston strut tracking
    this.pistonL.scale.x = 0.65 + deployP * 0.52
    this.pistonR.scale.x = 0.65 + deployP * 0.52

    // Dynamic lighting
    const isDark = state.powerState === 'DARK'
    const isOvr = state.powerState === 'OVERDRIVE'
    const isFault = state.powerState === 'FAULT'
    const core = state.coreSlot.insertedCoreId ? CORES[state.coreSlot.insertedCoreId] : null
    const coreColor = core ? core.primaryColor : 0x22e5ff

    this.ambientLight.intensity = isDark ? 0.58 : isOvr ? 0.88 : 0.82
    this.consoleLight.color.setHex(isOvr ? 0xff4242 : isFault ? 0xff7030 : coreColor)
    this.consoleLight.intensity = isDark
      ? 0.38
      : isOvr
        ? 2.3 + Math.sin(t * 16) * 0.6
        : state.powerState === 'ACTIVE'
          ? 1.7
          : 1.05

    const pulse = core && state.coreSlot.locked ? 0.6 + 0.4 * Math.abs(Math.sin(state.coreSlot.standbyBeat * Math.PI)) : 0
    this.coreGlowLight.color.setHex(coreColor)
    this.coreGlowLight.intensity = isDark ? 0 : core ? 0.8 + pulse * 1.4 : 0

    this.warningBeaconLight.intensity =
      isOvr ? 1.8 + Math.max(0, Math.sin(t * 11)) * 2.4 : isFault ? 0.6 + Math.max(0, Math.sin(t * 5)) * 1.8 : 0

    const stripColor = isOvr ? 0xff3038 : isFault ? 0xff6b2b : isDark ? 0x16324f : coreColor
    this.hangarStrips.forEach((m, i) => {
      m.emissive.setHex(stripColor)
      m.emissiveIntensity =
        state.powerState === 'ACTIVE' || isOvr
          ? 0.6 + Math.max(0, Math.sin(t * (isOvr ? 10 : 5) - i * 1.1)) * 1.4
          : isDark
            ? 0.28
            : 0.65
    })
    this.hangarLight.color.setHex(stripColor)
    this.hangarLight.intensity = isDark ? 0.9 : isOvr ? 2.6 : 1.7
    this.pylonRing.rotation.z = t * (state.powerState === 'ACTIVE' ? 0.9 : isOvr ? 2.6 : 0.2)
    ;(this.pylonRing.material as THREE.MeshStandardMaterial).emissive.setHex(stripColor)

    // Hangar target drone recoil & canopy blade slash beam
    this.droneRecoil = Math.max(0, this.droneRecoil - dt * 3.8)
    this.targetDronePivot.rotation.x = -this.droneRecoil * 0.72
    this.targetDroneCoreMat.emissiveIntensity = 0.7 + this.droneRecoil * 2.8

    const surgeFrac = Math.min(1, state.sword.surgeTimer / 1.6)
    this.slashBeamMat.opacity = surgeFrac * 0.85
    this.slashBeamMesh.scale.set(1 + (1 - surgeFrac) * 0.3, 0.5 + surgeFrac * 1.4, 1)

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
    this.coreLockPivot.rotation.x = THREE.MathUtils.lerp(-0.35, 0.82, state.coreSlot.lockProgress)

    CORE_ORDER.forEach((id) => {
      const mesh = this.rackCoreMeshes.get(id)!
      const mat = this.rackCoreGlowMats.get(id)!
      const inserted = state.coreSlot.insertedCoreId === id
      mesh.position.z = inserted ? 0.02 : 0.1
      mat.emissiveIntensity = inserted ? 0.18 : 1.0
    })

    // Smash-glass override mushroom dome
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
    this.overrideDomeGroup.position.z = state.smashGlass.buttonPressed ? 0.06 : 0.14
    this.overrideDomeMat.emissiveIntensity =
      isOvr ? 2.4 + Math.sin(t * 18) * 0.8 : state.smashGlass.shattered ? 1.5 + Math.sin(t * 8) * 0.5 : 0.65
    this.overrideCoreMat.emissiveIntensity = isOvr ? 2.8 : 0.9
    this.overdriveLeds.forEach((m, i) => {
      m.emissiveIntensity = isOvr ? 2.2 : i < state.smashGlass.cracks ? 1.7 : 0.12
    })

    // Dual throttles
    this.throttleLGroup.position.y = -0.36 + state.throttleL * 0.92
    this.throttleRGroup.position.y = -0.36 + state.throttleR * 0.92

    // Vent pull bar
    this.ventBarGroup.position.z = 0.16 + state.vent.pull * 0.34
    if (state.heat > 80 && Math.random() < dt * (this.quality === 'high' ? 8 : 3)) {
      this.spawnSteamBurst(this.ventWorldPos, 1)
    }

    // Fuse & Cable maintenance visuals
    if (state.maintenance.fusePulled) {
      this.fuseGroup.position.set(-0.26, 0.05, 0.56)
      this.fuseGroup.rotation.x = 0.22
      this.fuseGlowMat.color.setHex(0x555555)
      this.fuseGlowMat.emissive.setHex(0x111111)
      this.fuseGlowMat.emissiveIntensity = 0
      this.fuseLedMat.emissive.setHex(0xff3b3b)
      this.fuseLedMat.emissiveIntensity = 1.4
    } else if (state.maintenance.fuseBlown) {
      this.fuseGroup.position.set(-0.26, 0.05, 0.16)
      this.fuseGroup.rotation.x = 0
      this.fuseGlowMat.color.setHex(0x2a2420)
      this.fuseGlowMat.emissive.setHex(0xff4222)
      this.fuseGlowMat.emissiveIntensity = 0.35 + Math.abs(Math.sin(t * 9)) * 0.65
      this.fuseLedMat.emissive.setHex(0xff3b3b)
      this.fuseLedMat.emissiveIntensity = 1.8
    } else {
      this.fuseGroup.position.set(-0.26, 0.05, 0.16)
      this.fuseGroup.rotation.x = 0
      this.fuseGlowMat.color.setHex(0xffd166)
      this.fuseGlowMat.emissive.setHex(0xffb703)
      this.fuseGlowMat.emissiveIntensity = isDark ? 0.15 : 1.0
      this.fuseLedMat.emissive.setHex(0x39f27a)
      this.fuseLedMat.emissiveIntensity = isDark ? 0.15 : 1.2
    }

    this.cablePlugGroup.position.set(
      0.28,
      state.maintenance.cableConnected ? 0.3 : 0.1,
      state.maintenance.cableConnected ? 0.22 : 0.44,
    )
    this.cablePlugGroup.rotation.x = state.maintenance.cableConnected ? 0 : 0.42
    this.cableLineMesh.visible = true
    this.cableLedMat.emissive.setHex(state.maintenance.cableConnected ? 0x39f27a : 0xff3b3b)
    this.cableLedMat.emissiveIntensity = isDark ? 0.15 : 1.2

    // Drop-down optics visor smooth rail descent (hidden behind sealed blast doors)
    this.visorArmPivot.visible = state.hatch.progress > 0.35
    this.visorArmPivot.position.y = THREE.MathUtils.lerp(4.92, 3.92, state.visor.deployed)
    this.visorArmPivot.rotation.x = THREE.MathUtils.lerp(-0.18, 0.0, state.visor.deployed)
    this.visorHudMesh.visible = state.visor.deployed > 0.35

    // Particle updates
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

    // Dynamic canvas displays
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

    // Free-camera flick inertia & smooth 360° yaw/pitch/zoom glide
    if (Math.abs(this.yawVel) > 0.005 || Math.abs(this.pitchVel) > 0.005) {
      const closed = state.hatch.progress < 0.3
      if (closed) {
        this.goalYaw = THREE.MathUtils.clamp(this.goalYaw + this.yawVel * dt, -CAM_YAW_CLOSED_LIMIT, CAM_YAW_CLOSED_LIMIT)
        this.goalPitch = THREE.MathUtils.clamp(this.goalPitch + this.pitchVel * dt, -CAM_YAW_CLOSED_LIMIT, CAM_YAW_CLOSED_LIMIT)
      } else {
        this.goalYaw += this.yawVel * dt
        this.goalPitch = THREE.MathUtils.clamp(this.goalPitch + this.pitchVel * dt, CAM_PITCH_MIN, CAM_PITCH_MAX)
      }
      const damp = Math.exp(-9.5 * dt)
      this.yawVel *= damp
      this.pitchVel *= damp
      this.updateDeckHeuristic()
    } else {
      this.yawVel = 0
      this.pitchVel = 0
    }

    const camRate = Math.min(1, dt * 11)
    this.curYaw += (this.goalYaw - this.curYaw) * camRate
    this.curPitch += (this.goalPitch - this.curPitch) * camRate
    this.curElev += (this.goalElev - this.curElev) * camRate
    this.curZoom += (this.goalZoom - this.curZoom) * camRate

    this.computeCameraGoal(state.hatch.progress)
    const lerpRate = Math.min(1, dt * 11)
    this.curCamPos.lerp(this.goalCamPos, lerpRate)
    this.curCamTarget.lerp(this.goalCamTarget, lerpRate)

    // Smart rear-bulkhead visibility: hide cleanly only when front camera sits outside behind z=8.05
    this.rearBulkhead.visible = state.hatch.progress > 0.25 && this.curCamPos.z < 8.05

    let sx = 0
    let sy = 0
    if (this.shakeIntensity > 0.002) {
      sx = (Math.random() - 0.5) * this.shakeIntensity
      sy = (Math.random() - 0.5) * this.shakeIntensity
      this.shakeIntensity *= Math.exp(-12 * dt)
    } else {
      this.shakeIntensity = 0
    }
    this.camera.position.set(this.curCamPos.x + sx, this.curCamPos.y + sy, this.curCamPos.z)
    this.camera.lookAt(this.curCamTarget)

    this.renderer.render(this.scene, this.camera)
  }
}
