import * as THREE from 'three'
import type { CoreSpec } from '../core/types.ts'
import { makeHazardStripeTexture, makeLabelTexture } from './textures.ts'

export function addCornerBolts(
  parent: THREE.Object3D,
  w: number,
  h: number,
  z: number,
  radius = 0.032,
): void {
  const mat = new THREE.MeshStandardMaterial({ color: 0x9aa6b4, roughness: 0.25, metalness: 0.9 })
  const geo = new THREE.CylinderGeometry(radius, radius, 0.04, 6)
  const ox = w * 0.5 - radius * 2.2
  const oy = h * 0.5 - radius * 2.2
  const corners = [
    [-ox, oy],
    [ox, oy],
    [-ox, -oy],
    [ox, -oy],
  ]
  for (const [bx, by] of corners) {
    const b = new THREE.Mesh(geo, mat)
    b.rotation.x = Math.PI / 2
    b.position.set(bx, by, z)
    parent.add(b)
  }
}

export function makeJeweledLed(
  baseColor: number,
  emissiveColor: number,
  radius = 0.052,
): { group: THREE.Group; mat: THREE.MeshStandardMaterial } {
  const group = new THREE.Group()
  const bezel = new THREE.Mesh(
    new THREE.TorusGeometry(radius, radius * 0.28, 8, 16),
    new THREE.MeshStandardMaterial({ color: 0xb0bcc9, roughness: 0.22, metalness: 0.92 }),
  )
  group.add(bezel)

  const mat = new THREE.MeshStandardMaterial({
    color: baseColor,
    emissive: emissiveColor,
    emissiveIntensity: 0.14,
    roughness: 0.12,
    metalness: 0.1,
  })
  const dome = new THREE.Mesh(new THREE.SphereGeometry(radius * 0.92, 12, 12), mat)
  dome.scale.set(1, 1, 0.72)
  dome.position.z = radius * 0.15
  group.add(dome)
  return { group, mat }
}

export function addPanelEdges(
  mesh: THREE.Mesh,
  color = 0x090d12,
  opacity = 0.72,
): THREE.LineSegments {
  const edges = new THREE.EdgesGeometry(mesh.geometry, 24)
  const line = new THREE.LineSegments(
    edges,
    new THREE.LineBasicMaterial({ color, transparent: true, opacity }),
  )
  mesh.add(line)
  return line
}

export function makeBezelBox(
  w: number,
  h: number,
  d: number,
  bodyColor: number,
  trimColor: number,
  metalTex: THREE.CanvasTexture,
  addBolts = true,
): THREE.Group {
  const group = new THREE.Group()
  const body = new THREE.Mesh(
    new THREE.BoxGeometry(w, h, d),
    new THREE.MeshStandardMaterial({
      color: bodyColor,
      map: metalTex,
      roughness: 0.74,
      metalness: 0.44,
    }),
  )
  addPanelEdges(body, 0x070a0e, 0.78)
  group.add(body)

  const trimMat = new THREE.MeshStandardMaterial({
    color: trimColor,
    roughness: 0.56,
    metalness: 0.62,
  })
  const thickness = 0.048
  const top = new THREE.Mesh(new THREE.BoxGeometry(w + 0.025, thickness, d + 0.045), trimMat)
  top.position.y = h * 0.5 - thickness * 0.5
  addPanelEdges(top, 0x0a0f14, 0.65)
  group.add(top)
  const bot = new THREE.Mesh(new THREE.BoxGeometry(w + 0.025, thickness, d + 0.045), trimMat)
  bot.position.y = -h * 0.5 + thickness * 0.5
  addPanelEdges(bot, 0x0a0f14, 0.65)
  group.add(bot)
  const left = new THREE.Mesh(new THREE.BoxGeometry(thickness, h, d + 0.045), trimMat)
  left.position.x = -w * 0.5 + thickness * 0.5
  addPanelEdges(left, 0x0a0f14, 0.65)
  group.add(left)
  const right = new THREE.Mesh(new THREE.BoxGeometry(thickness, h, d + 0.045), trimMat)
  right.position.x = w * 0.5 - thickness * 0.5
  addPanelEdges(right, 0x0a0f14, 0.65)
  group.add(right)

  if (addBolts) {
    addCornerBolts(group, w, h, d * 0.5 + 0.024, Math.min(0.036, Math.min(w, h) * 0.045))
  }
  return group
}

export function makePlate(
  text: string,
  w: number,
  h: number,
  accent = '#ffd166',
  bg = '#161b22',
  sub = '',
): THREE.Mesh {
  const tex = makeLabelTexture(text, accent, bg, sub)
  return new THREE.Mesh(
    new THREE.PlaneGeometry(w, h),
    new THREE.MeshStandardMaterial({ map: tex, roughness: 0.48, metalness: 0.22 }),
  )
}

export function makeDetailedToggle(
  label: string,
  metalTex: THREE.CanvasTexture,
): { group: THREE.Group; pivot: THREE.Group; ledMat: THREE.MeshStandardMaterial } {
  const group = new THREE.Group()
  const base = makeBezelBox(0.36, 1.06, 0.14, 0x2c3440, 0x576373, metalTex, false)
  group.add(base)

  const led = makeJeweledLed(0x183024, 0x39f27a, 0.056)
  led.group.position.set(0, 0.36, 0.095)
  group.add(led.group)

  // Threaded bushing & hex jam nut
  const chromeMat = new THREE.MeshStandardMaterial({ color: 0xe2eaf2, roughness: 0.16, metalness: 0.94 })
  const bushing = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.072, 0.08, 12), chromeMat)
  bushing.rotation.x = Math.PI / 2
  bushing.position.set(0, 0.0, 0.09)
  group.add(bushing)

  const nut = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.095, 0.05, 6), chromeMat)
  nut.rotation.x = Math.PI / 2
  nut.position.set(0, 0.0, 0.085)
  group.add(nut)

  // Twin brushed-steel aviation switch guard fins
  const finMat = new THREE.MeshStandardMaterial({ color: 0x7e8a98, roughness: 0.32, metalness: 0.86 })
  for (const sx of [-0.115, 0.115]) {
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.36, 0.18), finMat)
    fin.position.set(sx, 0.0, 0.15)
    group.add(fin)
  }

  // Tapered chrome toggle bat with spherical ball tip
  const pivot = new THREE.Group()
  pivot.position.set(0, 0.0, 0.12)
  const bat = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.024, 0.36, 12), chromeMat)
  bat.rotation.x = Math.PI / 2
  bat.position.z = 0.17
  pivot.add(bat)
  const tip = new THREE.Mesh(new THREE.SphereGeometry(0.046, 12, 12), chromeMat)
  tip.position.z = 0.35
  pivot.add(tip)
  group.add(pivot)

  const plate = makePlate(label, 0.3, 0.16, '#ffe082', '#12161c')
  plate.position.set(0, -0.37, 0.082)
  group.add(plate)

  return { group, pivot, ledMat: led.mat }
}

export function makeDetailedIgnition(
  metalTex: THREE.CanvasTexture,
  hazardTex?: THREE.CanvasTexture,
): {
  group: THREE.Group
  coverPivot: THREE.Group
  togglePivot: THREE.Group
  ledMat: THREE.MeshStandardMaterial
} {
  const group = new THREE.Group()
  const base = makeBezelBox(0.56, 1.06, 0.16, 0x2e2124, 0x754148, metalTex, true)
  group.add(base)

  const led = makeJeweledLed(0x3b1818, 0xff4048, 0.062)
  led.group.position.set(0, 0.36, 0.105)
  group.add(led.group)

  const chromeMat = new THREE.MeshStandardMaterial({ color: 0xdbe5ef, roughness: 0.2, metalness: 0.92 })
  const nut = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.06, 6), chromeMat)
  nut.rotation.x = Math.PI / 2
  nut.position.set(0, 0, 0.095)
  group.add(nut)

  const togglePivot = new THREE.Group()
  togglePivot.position.set(0, 0, 0.12)
  const redMat = new THREE.MeshStandardMaterial({
    color: 0xe63946,
    emissive: 0xaa111a,
    emissiveIntensity: 0.35,
    roughness: 0.26,
    metalness: 0.4,
  })
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.045, 0.32, 12), chromeMat)
  shaft.rotation.x = Math.PI / 2
  shaft.position.z = 0.14
  togglePivot.add(shaft)
  const capTip = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.046, 0.14, 12), redMat)
  capTip.rotation.x = Math.PI / 2
  capTip.position.z = 0.28
  togglePivot.add(capTip)
  group.add(togglePivot)

  // Steel hinge ears
  for (const sx of [-0.17, 0.17]) {
    const ear = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.1, 0.14), chromeMat)
    ear.position.set(sx, 0.23, 0.13)
    group.add(ear)
  }

  // Hinged translucent ribbed red missile-switch hood with yellow hazard lip
  const coverPivot = new THREE.Group()
  coverPivot.position.set(0, 0.23, 0.13)
  const hoodMat = new THREE.MeshPhysicalMaterial({
    color: 0xff2c38,
    transparent: true,
    opacity: 0.64,
    roughness: 0.14,
    metalness: 0.08,
  })
  const hood = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.48, 0.36), hoodMat)
  hood.position.set(0, -0.22, 0.18)
  coverPivot.add(hood)

  // Protective top ribs
  for (let i = 0; i < 3; i++) {
    const rib = new THREE.Mesh(
      new THREE.BoxGeometry(0.33, 0.03, 0.04),
      new THREE.MeshStandardMaterial({ color: 0xff6b72, roughness: 0.3 }),
    )
    rib.position.set(0, -0.08 - i * 0.12, 0.365)
    coverPivot.add(rib)
  }

  const lipMat = new THREE.MeshStandardMaterial({
    map: hazardTex ?? makeHazardStripeTexture(),
    roughness: 0.45,
  })
  const lip = new THREE.Mesh(new THREE.BoxGeometry(0.33, 0.06, 0.08), lipMat)
  lip.position.set(0, -0.45, 0.34)
  coverPivot.add(lip)
  group.add(coverPivot)

  const plate = makePlate('IGN', 0.46, 0.16, '#ff5c5c', '#1c1113')
  plate.position.set(0, -0.37, 0.09)
  group.add(plate)

  return { group, coverPivot, togglePivot, ledMat: led.mat }
}

export function makeDetailedMushroomButton(): {
  group: THREE.Group
  domeMat: THREE.MeshStandardMaterial
  coreMat: THREE.MeshStandardMaterial
} {
  const group = new THREE.Group()

  // Anodized black mounting collar + brass retaining ring
  const collar = new THREE.Mesh(
    new THREE.CylinderGeometry(0.38, 0.42, 0.12, 24),
    new THREE.MeshStandardMaterial({ color: 0x1d2228, roughness: 0.42, metalness: 0.72 }),
  )
  collar.rotation.x = Math.PI / 2
  collar.position.z = -0.04
  group.add(collar)

  const brassRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.36, 0.034, 10, 28),
    new THREE.MeshStandardMaterial({ color: 0xd9b355, roughness: 0.28, metalness: 0.86 }),
  )
  brassRing.position.z = 0.02
  group.add(brassRing)

  // Sculpted mushroom skirt + hemispherical cap
  const domeMat = new THREE.MeshStandardMaterial({
    color: 0xd61f29,
    emissive: 0xff2630,
    emissiveIntensity: 0.65,
    roughness: 0.2,
    metalness: 0.12,
  })
  const skirt = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.33, 0.12, 24), domeMat)
  skirt.rotation.x = Math.PI / 2
  skirt.position.z = 0.06
  group.add(skirt)

  const cap = new THREE.Mesh(
    new THREE.SphereGeometry(0.31, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.5),
    domeMat,
  )
  cap.rotation.x = Math.PI / 2
  cap.scale.set(1, 1, 0.58)
  cap.position.z = 0.11
  group.add(cap)

  const coreMat = new THREE.MeshStandardMaterial({
    color: 0xffb3b3,
    emissive: 0xff4d4d,
    emissiveIntensity: 0.9,
    roughness: 0.12,
  })
  const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.04, 16), coreMat)
  lens.rotation.x = Math.PI / 2
  lens.position.z = 0.285
  group.add(lens)

  return { group, domeMat, coreMat }
}

export function makeDetailedCoreCartridge(
  spec: CoreSpec,
  metalTex: THREE.CanvasTexture,
  w = 0.84,
  h = 0.44,
): { group: THREE.Group; glowMat: THREE.MeshStandardMaterial } {
  const group = new THREE.Group()
  const casing = makeBezelBox(w, h, 0.24, 0x262e39, 0x526070, metalTex, false)
  group.add(casing)

  // Side cooling fins
  const finMat = new THREE.MeshStandardMaterial({ color: 0x6f7c8c, roughness: 0.35, metalness: 0.85 })
  for (let i = 0; i < 3; i++) {
    const fin = new THREE.Mesh(new THREE.BoxGeometry(w + 0.05, 0.032, 0.14), finMat)
    fin.position.set(0, -0.09 + i * 0.09, -0.02)
    group.add(fin)
  }

  // Exposed copper edge connector contacts along bottom
  const copperMat = new THREE.MeshStandardMaterial({ color: 0xcd7f32, roughness: 0.28, metalness: 0.88 })
  for (let i = 0; i < 5; i++) {
    const pin = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.045, 0.08), copperMat)
    pin.position.set(-0.24 + i * 0.12, -h * 0.5 - 0.01, -0.02)
    group.add(pin)
  }

  // Plasma crystal window bar
  const glowMat = new THREE.MeshStandardMaterial({
    color: spec.primaryColor,
    emissive: spec.primaryColor,
    emissiveIntensity: 1.0,
    roughness: 0.15,
  })
  const windowBar = new THREE.Mesh(new THREE.BoxGeometry(w * 0.78, 0.095, 0.07), glowMat)
  windowBar.position.set(0, 0.1, 0.13)
  group.add(windowBar)

  const label = makePlate(spec.label, w * 0.8, h * 0.42, spec.primaryHex, '#0e141b')
  label.position.set(0, -0.065, 0.135)
  group.add(label)

  return { group, glowMat }
}

export function makeDetailedTrigger(): { group: THREE.Group; pivot: THREE.Group } {
  const group = new THREE.Group()

  // Cast-steel U-shaped trigger guard loop
  const guardMat = new THREE.MeshStandardMaterial({ color: 0x627080, roughness: 0.3, metalness: 0.88 })
  const guard = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.024, 8, 18, Math.PI * 1.1), guardMat)
  guard.rotation.y = Math.PI / 2
  guard.rotation.z = Math.PI * 0.94
  guard.position.set(0, 0.03, 0.1)
  group.add(guard)

  // Pivot pin & curved red serrated trigger shoe
  const pivot = new THREE.Group()
  pivot.position.set(0, 0.15, 0.06)
  const pin = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.15, 10), guardMat)
  pin.rotation.z = Math.PI / 2
  pivot.add(pin)

  const shoeMat = new THREE.MeshStandardMaterial({
    color: 0xe63946,
    emissive: 0xcc1822,
    emissiveIntensity: 0.55,
    roughness: 0.24,
    metalness: 0.48,
  })
  const blade = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.19, 0.085), shoeMat)
  blade.position.set(0, -0.09, 0.09)
  blade.rotation.x = -0.32
  pivot.add(blade)

  const tip = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.055, 0.1), shoeMat)
  tip.position.set(0, -0.17, 0.15)
  tip.rotation.x = 0.22
  pivot.add(tip)

  group.add(pivot)
  return { group, pivot }
}
