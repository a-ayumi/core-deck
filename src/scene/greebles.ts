import * as THREE from 'three'

export function makeSpurGear(
  radius: number,
  teeth: number,
  thickness: number,
  color = 0x8b7242,
  metalness = 0.86,
): THREE.Group {
  const g = new THREE.Group()
  const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.3, metalness })
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x1d232b, roughness: 0.65, metalness: 0.5 })

  // Outer rim + inner recess ring
  const rim = new THREE.Mesh(new THREE.TorusGeometry(radius * 0.8, radius * 0.16, 8, 28), mat)
  rim.scale.set(1, 1, thickness / Math.max(0.04, radius * 0.32))
  g.add(rim)

  const hub = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.34, radius * 0.36, thickness * 1.18, 16), mat)
  hub.rotation.x = Math.PI / 2
  g.add(hub)

  const bore = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.14, radius * 0.14, thickness * 1.24, 12), darkMat)
  bore.rotation.x = Math.PI / 2
  g.add(bore)

  // 4 structural spokes
  for (let i = 0; i < 4; i++) {
    const spoke = new THREE.Mesh(
      new THREE.BoxGeometry(radius * 1.48, radius * 0.14, thickness * 0.72),
      mat,
    )
    spoke.rotation.z = (i * Math.PI) / 4
    g.add(spoke)
  }

  // Gear teeth around perimeter
  const toothW = (Math.PI * 2 * radius) / (teeth * 2.15)
  const toothH = radius * 0.22
  const toothGeo = new THREE.BoxGeometry(toothW, toothH, thickness * 0.96)
  for (let i = 0; i < teeth; i++) {
    const a = (i / teeth) * Math.PI * 2
    const t = new THREE.Mesh(toothGeo, mat)
    t.position.set(Math.cos(a) * (radius + toothH * 0.28), Math.sin(a) * (radius + toothH * 0.28), 0)
    t.rotation.z = a + Math.PI / 2
    g.add(t)
  }

  return g
}

export function makeGeometricSigil(
  radius: number,
  color = 0xd9b355,
  emissiveColor = 0x22e5ff,
): { group: THREE.Group; glowMat: THREE.MeshStandardMaterial } {
  const group = new THREE.Group()
  const metalMat = new THREE.MeshStandardMaterial({ color, roughness: 0.24, metalness: 0.9 })
  const glowMat = new THREE.MeshStandardMaterial({
    color: emissiveColor,
    emissive: emissiveColor,
    emissiveIntensity: 1.1,
    roughness: 0.16,
  })

  // Outer octagonal sacred frame
  const outer = new THREE.Mesh(new THREE.TorusGeometry(radius, radius * 0.08, 8, 8), metalMat)
  group.add(outer)

  // Inner circle ring
  const innerRing = new THREE.Mesh(new THREE.TorusGeometry(radius * 0.72, radius * 0.055, 8, 24), glowMat)
  innerRing.position.z = 0.02
  group.add(innerRing)

  // Interlocking dual triangular star (hexagram)
  for (let rot = 0; rot < 2; rot++) {
    const tri = new THREE.Mesh(new THREE.TorusGeometry(radius * 0.86, radius * 0.055, 6, 3), metalMat)
    tri.rotation.z = rot * Math.PI + Math.PI / 6
    tri.position.z = 0.03 + rot * 0.015
    group.add(tri)
  }

  // Counter-rotated square diamond
  const sq = new THREE.Mesh(new THREE.TorusGeometry(radius * 0.48, radius * 0.048, 6, 4), glowMat)
  sq.position.z = 0.055
  group.add(sq)

  // Central glowing crystal core
  const orb = new THREE.Mesh(new THREE.OctahedronGeometry(radius * 0.22, 0), glowMat)
  orb.position.z = 0.07
  group.add(orb)

  return { group, glowMat }
}

export function makeWireBundle(
  points: THREE.Vector3[],
  colors: number[],
  radius = 0.026,
): THREE.Group {
  const g = new THREE.Group()
  const clampMat = new THREE.MeshStandardMaterial({ color: 0x7e8a98, roughness: 0.3, metalness: 0.88 })

  colors.forEach((hex, idx) => {
    const offset = (idx - (colors.length - 1) * 0.5) * radius * 2.1
    const shifted = points.map((p) => new THREE.Vector3(p.x + offset, p.y + offset * 0.5, p.z))
    const curve = new THREE.CatmullRomCurve3(shifted)
    const tube = new THREE.Mesh(
      new THREE.TubeGeometry(curve, 18, radius, 6, false),
      new THREE.MeshStandardMaterial({ color: hex, roughness: 0.52, metalness: 0.18 }),
    )
    g.add(tube)
  })

  // Add metallic saddle clamps at intermediate control points
  for (let i = 1; i < points.length - 1; i++) {
    const p = points[i]
    const clamp = new THREE.Mesh(
      new THREE.BoxGeometry(colors.length * radius * 2.8 + 0.04, 0.075, radius * 3.4),
      clampMat,
    )
    clamp.position.copy(p)
    g.add(clamp)
  }
  return g
}

export function makeHydraulicPipe(
  points: THREE.Vector3[],
  radius = 0.046,
  color = 0x8f6b47,
): THREE.Group {
  const g = new THREE.Group()
  const curve = new THREE.CatmullRomCurve3(points)
  const pipeMat = new THREE.MeshStandardMaterial({ color, roughness: 0.3, metalness: 0.84 })
  const flangeMat = new THREE.MeshStandardMaterial({ color: 0x627080, roughness: 0.32, metalness: 0.88 })

  g.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 20, radius, 10, false), pipeMat))

  for (let i = 0; i < points.length; i++) {
    const collar = new THREE.Mesh(new THREE.SphereGeometry(radius * 1.38, 10, 10), flangeMat)
    collar.position.copy(points[i])
    g.add(collar)
  }
  return g
}

export function makeVentLouver(w: number, h: number, slats = 5): THREE.Group {
  const g = new THREE.Group()
  const back = new THREE.Mesh(
    new THREE.BoxGeometry(w, h, 0.05),
    new THREE.MeshStandardMaterial({ color: 0x0a0d12, roughness: 0.9 }),
  )
  g.add(back)

  const slatMat = new THREE.MeshStandardMaterial({ color: 0x485463, roughness: 0.42, metalness: 0.72 })
  const step = h / (slats + 1)
  for (let i = 0; i < slats; i++) {
    const slat = new THREE.Mesh(new THREE.BoxGeometry(w - 0.05, step * 0.48, 0.07), slatMat)
    slat.position.set(0, -h * 0.5 + step * (i + 1), 0.025)
    slat.rotation.x = 0.38
    g.add(slat)
  }
  return g
}

export function addScrewRow(
  parent: THREE.Object3D,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  z: number,
  count: number,
  radius = 0.026,
): void {
  const headMat = new THREE.MeshStandardMaterial({ color: 0x8d9aa8, roughness: 0.28, metalness: 0.9 })
  const slotMat = new THREE.MeshStandardMaterial({ color: 0x181c22, roughness: 0.8 })
  const geo = new THREE.CylinderGeometry(radius, radius, 0.028, 10)
  const slotGeo = new THREE.BoxGeometry(radius * 1.5, radius * 0.32, 0.032)

  for (let i = 0; i < count; i++) {
    const f = count === 1 ? 0.5 : i / (count - 1)
    const sx = THREE.MathUtils.lerp(x0, x1, f)
    const sy = THREE.MathUtils.lerp(y0, y1, f)
    const head = new THREE.Mesh(geo, headMat)
    head.rotation.x = Math.PI / 2
    head.position.set(sx, sy, z)
    parent.add(head)
    const slot = new THREE.Mesh(slotGeo, slotMat)
    slot.position.set(sx, sy, z + 0.004)
    slot.rotation.z = (i * 0.9) % Math.PI
    parent.add(slot)
  }
}

export function makeStencilDecal(
  text: string,
  w: number,
  h: number,
  color = '#ffd166',
  bg = 'rgba(15, 20, 27, 0.72)',
): THREE.Mesh {
  const c = document.createElement('canvas')
  c.width = 256
  c.height = 64
  const ctx = c.getContext('2d')!
  ctx.clearRect(0, 0, 256, 64)
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, 256, 64)
  ctx.strokeStyle = color
  ctx.lineWidth = 3
  ctx.strokeRect(3, 3, 250, 58)
  ctx.fillStyle = color
  ctx.font = 'bold 24px ui-monospace, monospace'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(text, 128, 33, 234)
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  return new THREE.Mesh(
    new THREE.PlaneGeometry(w, h),
    new THREE.MeshBasicMaterial({ map: tex, transparent: true }),
  )
}
