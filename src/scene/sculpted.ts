import * as THREE from 'three'
import { addPanelEdges } from './parts.ts'

export function makeChamferedShape(w: number, h: number, c: number): THREE.Shape {
  const hw = w * 0.5
  const hh = h * 0.5
  const ch = Math.min(c, hw * 0.45, hh * 0.45)
  const s = new THREE.Shape()
  s.moveTo(-hw + ch, -hh)
  s.lineTo(hw - ch, -hh)
  s.lineTo(hw, -hh + ch)
  s.lineTo(hw, hh - ch)
  s.lineTo(hw - ch, hh)
  s.lineTo(-hw + ch, hh)
  s.lineTo(-hw, hh - ch)
  s.lineTo(-hw, -hh + ch)
  s.closePath()
  return s
}

export function makeChamferedBox(
  w: number,
  h: number,
  d: number,
  chamfer: number,
  material: THREE.Material,
  edgeOpacity = 0.78,
): THREE.Mesh {
  const shape = makeChamferedShape(w, h, chamfer)
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(0.02, d - 0.04),
    bevelEnabled: true,
    bevelThickness: 0.02,
    bevelSize: 0.018,
    bevelSegments: 2,
  })
  geo.center()
  const mesh = new THREE.Mesh(geo, material)
  addPanelEdges(mesh, 0x06090e, edgeOpacity)
  return mesh
}

/**
 * Sculpted Tactical Hyper-Blade:
 * - Beveled multi-faceted blade with sharp tanto point & twin machined cutouts (ExtrudeGeometry)
 * - Swept winged mechanical crossguard (ExtrudeGeometry)
 * - Ergonomic contoured grip & flared pommel (LatheGeometry)
 */
export function makeSculptedHyperBlade(): {
  group: THREE.Group
  bladeCoreMat: THREE.MeshStandardMaterial
  guardGlowMat: THREE.MeshStandardMaterial
} {
  const group = new THREE.Group()

  const steelMat = new THREE.MeshStandardMaterial({
    color: 0xd2e0ee,
    roughness: 0.22,
    metalness: 0.92,
  })
  const darkArmorMat = new THREE.MeshStandardMaterial({
    color: 0x384452,
    roughness: 0.54,
    metalness: 0.68,
  })
  const brassMat = new THREE.MeshStandardMaterial({
    color: 0xc9a34c,
    roughness: 0.3,
    metalness: 0.86,
  })

  // 1. Sculpted beveled steel blade pointing downward (-Y from 0 to -1.70)
  const bladeShape = new THREE.Shape()
  bladeShape.moveTo(-0.18, 0.02)
  bladeShape.lineTo(0.18, 0.02)
  bladeShape.lineTo(0.22, -0.22)
  bladeShape.lineTo(0.19, -0.34)
  bladeShape.lineTo(0.21, -1.24)
  bladeShape.lineTo(0.13, -1.48)
  bladeShape.lineTo(0.0, -1.72) // Razor tip
  bladeShape.lineTo(-0.14, -1.46)
  bladeShape.lineTo(-0.21, -1.16)
  bladeShape.lineTo(-0.18, -0.34)
  bladeShape.lineTo(-0.22, -0.22)
  bladeShape.closePath()

  // Twin machined weight-reduction / heat-vent slots cut right through the blade
  for (const sy of [-0.52, -0.96]) {
    const hole = new THREE.Path()
    hole.moveTo(-0.045, sy + 0.14)
    hole.lineTo(0.045, sy + 0.14)
    hole.lineTo(0.045, sy - 0.14)
    hole.lineTo(-0.045, sy - 0.14)
    hole.closePath()
    bladeShape.holes.push(hole)
  }

  const bladeGeo = new THREE.ExtrudeGeometry(bladeShape, {
    depth: 0.032,
    bevelEnabled: true,
    bevelThickness: 0.026,
    bevelSize: 0.022,
    bevelSegments: 3,
  })
  bladeGeo.translate(0, 0, -0.016)
  const bladeMesh = new THREE.Mesh(bladeGeo, steelMat)
  addPanelEdges(bladeMesh, 0x0a1018, 0.55)
  group.add(bladeMesh)

  // Tapered glowing plasma conduit channel along blade center
  const bladeCoreMat = new THREE.MeshStandardMaterial({
    color: 0x38e8ff,
    emissive: 0x22e5ff,
    emissiveIntensity: 1.1,
    roughness: 0.15,
  })
  const coreShape = new THREE.Shape()
  coreShape.moveTo(-0.032, -0.04)
  coreShape.lineTo(0.032, -0.04)
  coreShape.lineTo(0.018, -1.48)
  coreShape.lineTo(0, -1.58)
  coreShape.lineTo(-0.018, -1.48)
  coreShape.closePath()
  const coreGeo = new THREE.ExtrudeGeometry(coreShape, {
    depth: 0.095,
    bevelEnabled: true,
    bevelThickness: 0.008,
    bevelSize: 0.008,
    bevelSegments: 2,
  })
  coreGeo.translate(0, 0, -0.047)
  group.add(new THREE.Mesh(coreGeo, bladeCoreMat))

  // 2. Swept winged mechanical crossguard (ExtrudeGeometry)
  const guardShape = new THREE.Shape()
  guardShape.moveTo(-0.72, 0.18)
  guardShape.lineTo(-0.46, 0.22)
  guardShape.lineTo(-0.22, 0.14)
  guardShape.lineTo(0.22, 0.14)
  guardShape.lineTo(0.46, 0.22)
  guardShape.lineTo(0.72, 0.18)
  guardShape.lineTo(0.56, -0.06)
  guardShape.lineTo(0.24, -0.1)
  guardShape.lineTo(0, -0.18)
  guardShape.lineTo(-0.24, -0.1)
  guardShape.lineTo(-0.56, -0.06)
  guardShape.closePath()

  const guardGeo = new THREE.ExtrudeGeometry(guardShape, {
    depth: 0.18,
    bevelEnabled: true,
    bevelThickness: 0.03,
    bevelSize: 0.025,
    bevelSegments: 2,
  })
  guardGeo.translate(0, 0.04, -0.04)
  const guardMesh = new THREE.Mesh(guardGeo, darkArmorMat)
  addPanelEdges(guardMesh, 0x06090e, 0.85)
  group.add(guardMesh)

  // Swept brass accent fins on guard tips
  for (const side of [-1, 1]) {
    const finShape = new THREE.Shape()
    finShape.moveTo(side * 0.34, 0.18)
    finShape.lineTo(side * 0.74, 0.25)
    finShape.lineTo(side * 0.64, 0.08)
    finShape.lineTo(side * 0.36, 0.06)
    finShape.closePath()
    const finGeo = new THREE.ExtrudeGeometry(finShape, {
      depth: 0.12,
      bevelEnabled: true,
      bevelThickness: 0.015,
      bevelSize: 0.012,
      bevelSegments: 2,
    })
    finGeo.translate(0, 0.02, -0.01)
    const fin = new THREE.Mesh(finGeo, brassMat)
    addPanelEdges(fin, 0x0a0d12, 0.7)
    group.add(fin)
  }

  // Hexagonal reactor core gem embedded in crossguard center
  const guardGlowMat = new THREE.MeshStandardMaterial({
    color: 0x38e8ff,
    emissive: 0x22e5ff,
    emissiveIntensity: 1.0,
    roughness: 0.12,
  })
  const gem = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.09, 0.1, 6), guardGlowMat)
  gem.rotation.x = Math.PI / 2
  gem.position.set(0, 0.05, 0.16)
  group.add(gem)

  // 3. Ergonomic lathe-turned contoured grip & flared tactical pommel (LatheGeometry)
  const gripPts: THREE.Vector2[] = [
    new THREE.Vector2(0.01, 0.16),
    new THREE.Vector2(0.115, 0.18),
    new THREE.Vector2(0.095, 0.24),
    new THREE.Vector2(0.082, 0.32),
    new THREE.Vector2(0.098, 0.42),
    new THREE.Vector2(0.086, 0.52),
    new THREE.Vector2(0.096, 0.62),
    new THREE.Vector2(0.082, 0.72),
    new THREE.Vector2(0.12, 0.8),
    new THREE.Vector2(0.155, 0.88),
    new THREE.Vector2(0.11, 0.98),
    new THREE.Vector2(0.01, 1.04),
  ]
  const gripMesh = new THREE.Mesh(
    new THREE.LatheGeometry(gripPts, 16),
    new THREE.MeshStandardMaterial({ color: 0x222830, roughness: 0.72, metalness: 0.32 }),
  )
  gripMesh.position.set(0, 0, 0.05)
  group.add(gripMesh)

  for (const ry of [0.24, 0.42, 0.62, 0.81]) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.098, 0.018, 8, 18), brassMat)
    ring.rotation.x = Math.PI / 2
    ring.position.set(0, ry, 0.05)
    group.add(ring)
  }

  return { group, bladeCoreMat, guardGlowMat }
}

/**
 * Curved hydraulic talon locking claw for Sword Pedestal (replaces blocky box!)
 */
export function makeSculptedClampClaw(side: -1 | 1): THREE.Group {
  const g = new THREE.Group()
  const mat = new THREE.MeshStandardMaterial({ color: 0x9aa8b8, roughness: 0.38, metalness: 0.82 })

  const s = new THREE.Shape()
  s.moveTo(0, 0)
  s.lineTo(side * 0.14, 0.06)
  s.lineTo(side * 0.16, 0.34)
  s.lineTo(-side * 0.1, 0.52)
  s.lineTo(-side * 0.22, 0.46)
  s.lineTo(-side * 0.04, 0.32)
  s.lineTo(-side * 0.06, 0.04)
  s.closePath()

  const geo = new THREE.ExtrudeGeometry(s, {
    depth: 0.16,
    bevelEnabled: true,
    bevelThickness: 0.02,
    bevelSize: 0.018,
    bevelSegments: 2,
  })
  geo.translate(0, 0, -0.08)
  const claw = new THREE.Mesh(geo, mat)
  addPanelEdges(claw, 0x06090e, 0.82)
  g.add(claw)

  const bolt = new THREE.Mesh(
    new THREE.CylinderGeometry(0.08, 0.08, 0.24, 12),
    new THREE.MeshStandardMaterial({ color: 0xc9a34c, roughness: 0.32, metalness: 0.86 }),
  )
  bolt.rotation.x = Math.PI / 2
  g.add(bolt)

  return g
}

/**
 * Ventilated polygonal revolver barrel shroud + curved-spur hammer + tapered crane yoke
 */
export function makeSculptedRevolverShroud(metalTex: THREE.CanvasTexture): THREE.Group {
  const g = new THREE.Group()
  const mat = new THREE.MeshStandardMaterial({
    color: 0x526070,
    map: metalTex,
    roughness: 0.48,
    metalness: 0.74,
  })

  // Octagonal chamfered barrel shroud profile (extruded along Z)
  const s = makeChamferedShape(0.4, 0.34, 0.1)
  const geo = new THREE.ExtrudeGeometry(s, {
    depth: 0.62,
    bevelEnabled: true,
    bevelThickness: 0.02,
    bevelSize: 0.018,
    bevelSegments: 2,
  })
  geo.translate(0, 0, -0.31)
  const shroud = new THREE.Mesh(geo, mat)
  addPanelEdges(shroud, 0x06090e, 0.85)
  g.add(shroud)

  // Raised ventilated top sight rib
  const rib = makeChamferedBox(0.14, 0.08, 0.6, 0.03, mat, 0.75)
  rib.position.set(0, 0.2, 0)
  g.add(rib)

  // Front glowing iron sight blade
  const sight = new THREE.Mesh(
    new THREE.ConeGeometry(0.045, 0.1, 4),
    new THREE.MeshStandardMaterial({ color: 0xff6b2b, emissive: 0xff4d2b, emissiveIntensity: 0.8 }),
  )
  sight.position.set(0, 0.28, 0.24)
  g.add(sight)

  return g
}

export function makeSculptedRevolverHammer(): THREE.Group {
  const g = new THREE.Group()
  const mat = new THREE.MeshStandardMaterial({ color: 0xc8d4e2, roughness: 0.26, metalness: 0.9 })
  const s = new THREE.Shape()
  s.moveTo(-0.06, 0)
  s.lineTo(0.06, 0)
  s.lineTo(0.07, 0.26)
  s.lineTo(0.16, 0.36) // Swept thumb spur!
  s.lineTo(0.12, 0.42)
  s.lineTo(-0.04, 0.34)
  s.lineTo(-0.07, 0.18)
  s.closePath()
  const geo = new THREE.ExtrudeGeometry(s, {
    depth: 0.11,
    bevelEnabled: true,
    bevelThickness: 0.015,
    bevelSize: 0.012,
    bevelSegments: 2,
  })
  geo.rotateY(Math.PI / 2)
  geo.translate(-0.055, 0, 0.02)
  const mesh = new THREE.Mesh(geo, mat)
  addPanelEdges(mesh, 0x070a0f, 0.75)
  g.add(mesh)
  return g
}

/**
 * Centerpiece "回して引き抜く" Bayonet Twist-Pull Safety Limiter Rod!
 * - LatheGeometry flanged bayonet socket + 4 lug notches
 * - Internal glowing high-pressure core rod revealed when pulled out (+Z)
 * - Knurled rotary collar + ergonomic sculpted pull-bail T-handle (ExtrudeGeometry with finger cutout)
 */
export function makeSculptedTwistPullLimiter(): {
  group: THREE.Group
  rodGroup: THREE.Group
  ringMat: THREE.MeshStandardMaterial
  coreMat: THREE.MeshStandardMaterial
  ledMat: THREE.MeshStandardMaterial
} {
  const group = new THREE.Group()

  const housingMat = new THREE.MeshStandardMaterial({
    color: 0x3b4654,
    roughness: 0.52,
    metalness: 0.74,
  })
  const brassMat = new THREE.MeshStandardMaterial({
    color: 0xc9a34c,
    roughness: 0.3,
    metalness: 0.88,
  })

  // Lathe-turned stepped bayonet socket housing
  const sockPts = [
    new THREE.Vector2(0.18, 0.0),
    new THREE.Vector2(0.38, 0.0),
    new THREE.Vector2(0.38, 0.06),
    new THREE.Vector2(0.31, 0.09),
    new THREE.Vector2(0.28, 0.18),
    new THREE.Vector2(0.22, 0.18),
    new THREE.Vector2(0.2, 0.04),
  ]
  const sock = new THREE.Mesh(new THREE.LatheGeometry(sockPts, 24), housingMat)
  sock.rotation.x = Math.PI / 2
  group.add(sock)

  // Glowing bayonet lock ring around socket mouth
  const ringMat = new THREE.MeshStandardMaterial({
    color: 0x3d1e1e,
    emissive: 0xff3b3b,
    emissiveIntensity: 1.4,
    roughness: 0.2,
  })
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.026, 8, 24), ringMat)
  ring.position.z = 0.09
  group.add(ring)

  // 4 bayonet locking lug tabs around perimeter
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4
    const lug = makeChamferedBox(0.08, 0.14, 0.08, 0.02, brassMat, 0.65)
    lug.position.set(Math.cos(a) * 0.35, Math.sin(a) * 0.35, 0.09)
    lug.rotation.z = a
    group.add(lug)
  }

  // Movable Twist + Pull Rod Assembly!
  const rodGroup = new THREE.Group()
  rodGroup.position.z = 0.08

  // Internal glowing high-pressure limiter core shaft (slides out when pulled!)
  const coreMat = new THREE.MeshStandardMaterial({
    color: 0xffcf5c,
    emissive: 0xff8c2b,
    emissiveIntensity: 1.4,
    roughness: 0.18,
  })
  const innerCore = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.72, 16), coreMat)
  innerCore.rotation.x = Math.PI / 2
  innerCore.position.z = -0.28
  rodGroup.add(innerCore)

  // Machined containment rings along the inner rod
  for (const rz of [-0.14, -0.32, -0.5]) {
    const band = new THREE.Mesh(new THREE.TorusGeometry(0.125, 0.024, 8, 16), housingMat)
    band.position.z = rz
    rodGroup.add(band)
  }

  // Knurled rotary bayonet collar cap
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.24, 0.16, 20), brassMat)
  cap.rotation.x = Math.PI / 2
  cap.position.z = 0.12
  rodGroup.add(cap)

  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2
    const knurl = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.04, 0.14), housingMat)
    knurl.position.set(Math.cos(a) * 0.23, Math.sin(a) * 0.23, 0.12)
    knurl.rotation.z = a
    rodGroup.add(knurl)
  }

  // Sculpted ergonomic pull-bail T-handle with center finger cutout (ExtrudeGeometry!)
  const handleShape = new THREE.Shape()
  handleShape.moveTo(-0.44, -0.09)
  handleShape.lineTo(0.44, -0.09)
  handleShape.lineTo(0.48, 0.0)
  handleShape.lineTo(0.42, 0.11)
  handleShape.lineTo(-0.42, 0.11)
  handleShape.lineTo(-0.48, 0.0)
  handleShape.closePath()

  for (const hx of [-0.24, 0.24]) {
    const slot = new THREE.Path()
    slot.moveTo(hx - 0.11, -0.035)
    slot.lineTo(hx + 0.11, -0.035)
    slot.lineTo(hx + 0.11, 0.045)
    slot.lineTo(hx - 0.11, 0.045)
    slot.closePath()
    handleShape.holes.push(slot)
  }

  const handleGeo = new THREE.ExtrudeGeometry(handleShape, {
    depth: 0.12,
    bevelEnabled: true,
    bevelThickness: 0.022,
    bevelSize: 0.018,
    bevelSegments: 2,
  })
  handleGeo.translate(0, 0, 0.18)
  const handleMat = new THREE.MeshStandardMaterial({
    color: 0xd9382e,
    roughness: 0.42,
    metalness: 0.35,
  })
  const handleMesh = new THREE.Mesh(handleGeo, handleMat)
  addPanelEdges(handleMesh, 0x1a0808, 0.78)
  rodGroup.add(handleMesh)

  // Center jewel status cap on T-handle
  const ledMat = new THREE.MeshStandardMaterial({
    color: 0x3a1818,
    emissive: 0xff3b3b,
    emissiveIntensity: 1.5,
  })
  const jewel = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.075, 0.06, 12), ledMat)
  jewel.rotation.x = Math.PI / 2
  jewel.position.z = 0.32
  rodGroup.add(jewel)

  group.add(rodGroup)
  return { group, rodGroup, ringMat, coreMat, ledMat }
}

/**
 * Contoured perforated aircraft/mecha rudder foot pedal (replaces blocky box pedal!)
 */
export function makeSculptedPedal(
  metalTex: THREE.CanvasTexture,
  hazardTex: THREE.CanvasTexture,
): THREE.Group {
  const pGrp = new THREE.Group()

  const metalMat = new THREE.MeshStandardMaterial({
    color: 0x4c5968,
    map: metalTex,
    roughness: 0.68,
    metalness: 0.56,
  })

  // Hydraulic linkage piston stalk
  const stalk = new THREE.Mesh(
    new THREE.CylinderGeometry(0.065, 0.08, 0.64, 12),
    new THREE.MeshStandardMaterial({ color: 0x8694a4, roughness: 0.34, metalness: 0.84 }),
  )
  stalk.position.set(0, 0.22, -0.18)
  stalk.rotation.x = 0.45
  pGrp.add(stalk)

  // Contoured tapered rudder pedal plate with 3 weight-reduction slots
  const s = new THREE.Shape()
  s.moveTo(-0.24, -0.38)
  s.lineTo(0.24, -0.38)
  s.lineTo(0.34, -0.1)
  s.lineTo(0.32, 0.36)
  s.lineTo(0.2, 0.44)
  s.lineTo(-0.2, 0.44)
  s.lineTo(-0.32, 0.36)
  s.lineTo(-0.34, -0.1)
  s.closePath()

  for (const py of [-0.16, 0.06, 0.26]) {
    const hole = new THREE.Path()
    hole.moveTo(-0.18, py - 0.045)
    hole.lineTo(0.18, py - 0.045)
    hole.lineTo(0.18, py + 0.045)
    hole.lineTo(-0.18, py + 0.045)
    hole.closePath()
    s.holes.push(hole)
  }

  const plateGeo = new THREE.ExtrudeGeometry(s, {
    depth: 0.07,
    bevelEnabled: true,
    bevelThickness: 0.018,
    bevelSize: 0.015,
    bevelSegments: 2,
  })
  plateGeo.center()
  const plate = new THREE.Mesh(plateGeo, metalMat)
  plate.position.set(0, 0.36, 0.05)
  plate.rotation.x = -0.58
  addPanelEdges(plate, 0x06090e, 0.85)
  pGrp.add(plate)

  // Top curved toe-guard bar with hazard stripes
  const toeGuard = makeChamferedBox(
    0.52,
    0.12,
    0.12,
    0.04,
    new THREE.MeshStandardMaterial({ map: hazardTex, roughness: 0.58 }),
    0.75,
  )
  toeGuard.position.set(0, 0.65, -0.12)
  toeGuard.rotation.x = -0.58
  pGrp.add(toeGuard)

  return pGrp
}
