import * as THREE from 'three'
import { CORES } from '../core/constants.ts'
import type { CockpitState } from '../core/types.ts'

export function makeBrushedMetalTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = 512
  c.height = 512
  const ctx = c.getContext('2d')!

  // Base military matte gunmetal / olive-slate coat
  ctx.fillStyle = '#535c66'
  ctx.fillRect(0, 0, 512, 512)

  // Matte military paint micro-speckle & subtle mottling (kills plastic smoothness!)
  for (let i = 0; i < 4200; i++) {
    const x = Math.random() * 512
    const y = Math.random() * 512
    const sz = 1 + Math.random() * 2.5
    const a = 0.035 + Math.random() * 0.065
    ctx.fillStyle = Math.random() > 0.52 ? `rgba(215,228,240,${a})` : `rgba(10,14,18,${a})`
    ctx.fillRect(x, y, sz, sz)
  }

  // Directional wear streaks & subtle vertical oil grime
  for (let i = 0; i < 900; i++) {
    const y = Math.random() * 512
    const x = Math.random() * 512
    const w = 18 + Math.random() * 95
    const alpha = 0.025 + Math.random() * 0.045
    ctx.fillStyle = Math.random() > 0.5 ? `rgba(225,236,248,${alpha})` : `rgba(8,11,15,${alpha})`
    ctx.fillRect(x, y, w, 1)
  }
  for (let i = 0; i < 42; i++) {
    const gx = Math.random() * 512
    const gy = Math.random() * 340
    const gh = 40 + Math.random() * 140
    const grad = ctx.createLinearGradient(gx, gy, gx, gy + gh)
    grad.addColorStop(0, 'rgba(8,10,12,0.22)')
    grad.addColorStop(1, 'rgba(8,10,12,0)')
    ctx.fillStyle = grad
    ctx.fillRect(gx, gy, 4 + Math.random() * 10, gh)
  }

  // Gundam / GitS style inked panel-line seams (墨入れ) with chamfered maintenance hatch
  ctx.strokeStyle = 'rgba(6,9,13,0.78)'
  ctx.lineWidth = 3.5
  ctx.strokeRect(8, 8, 496, 496)
  ctx.beginPath()
  ctx.moveTo(0, 256)
  ctx.lineTo(148, 256)
  ctx.lineTo(176, 228)
  ctx.lineTo(336, 228)
  ctx.lineTo(364, 256)
  ctx.lineTo(512, 256)
  ctx.moveTo(160, 8)
  ctx.lineTo(160, 240)
  ctx.moveTo(352, 240)
  ctx.lineTo(352, 504)
  ctx.stroke()

  // Metallic edge-chipping highlights along panel seams
  ctx.strokeStyle = 'rgba(218,232,246,0.24)'
  ctx.lineWidth = 1.5
  ctx.beginPath()
  ctx.moveTo(0, 259)
  ctx.lineTo(148, 259)
  ctx.lineTo(176, 231)
  ctx.lineTo(336, 231)
  ctx.lineTo(364, 259)
  ctx.lineTo(512, 259)
  ctx.stroke()

  // Edge paint chips along outer armor border
  for (let i = 0; i < 55; i++) {
    const side = i % 4
    const pos = 16 + Math.random() * 480
    ctx.fillStyle = 'rgba(205,220,234,0.34)'
    if (side === 0) ctx.fillRect(pos, 8, 4 + Math.random() * 12, 2.5)
    else if (side === 1) ctx.fillRect(pos, 501, 4 + Math.random() * 12, 2.5)
    else if (side === 2) ctx.fillRect(8, pos, 2.5, 4 + Math.random() * 12)
    else ctx.fillRect(501, pos, 2.5, 4 + Math.random() * 12)
  }

  // Micro industrial caution stencil ticks
  ctx.fillStyle = 'rgba(240,190,65,0.42)'
  ctx.fillRect(24, 268, 22, 4)
  ctx.fillRect(50, 268, 8, 4)
  ctx.fillRect(442, 22, 28, 4)

  // Recessed rivets + oil smudge halo
  const rivets = [
    [22, 22], [144, 22], [176, 22], [490, 22],
    [22, 240], [144, 240], [368, 240], [490, 240],
    [22, 272], [336, 272], [368, 272], [490, 272],
    [22, 490], [336, 490], [368, 490], [490, 490],
  ]
  for (const [rx, ry] of rivets) {
    ctx.fillStyle = 'rgba(8,10,14,0.35)'
    ctx.beginPath()
    ctx.arc(rx, ry + 3, 7.5, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = '#141920'
    ctx.beginPath()
    ctx.arc(rx, ry, 5.5, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = '#9aa6b4'
    ctx.beginPath()
    ctx.arc(rx - 1, ry - 1, 3.2, 0, Math.PI * 2)
    ctx.fill()
  }

  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.RepeatWrapping
  return tex
}

export function makeArmorBumpTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = 512
  c.height = 512
  const ctx = c.getContext('2d')!
  ctx.fillStyle = '#808080'
  ctx.fillRect(0, 0, 512, 512)

  for (let i = 0; i < 3200; i++) {
    const v = 112 + Math.floor(Math.random() * 32)
    ctx.fillStyle = `rgb(${v},${v},${v})`
    ctx.fillRect(Math.random() * 512, Math.random() * 512, 2, 2)
  }

  // Deep engraved panel-line grooves
  ctx.strokeStyle = '#181818'
  ctx.lineWidth = 4
  ctx.strokeRect(8, 8, 496, 496)
  ctx.beginPath()
  ctx.moveTo(0, 256)
  ctx.lineTo(148, 256)
  ctx.lineTo(176, 228)
  ctx.lineTo(336, 228)
  ctx.lineTo(364, 256)
  ctx.lineTo(512, 256)
  ctx.moveTo(160, 8)
  ctx.lineTo(160, 240)
  ctx.moveTo(352, 240)
  ctx.lineTo(352, 504)
  ctx.stroke()

  const tex = new THREE.CanvasTexture(c)
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.RepeatWrapping
  return tex
}

export function makeGratingTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = 256
  c.height = 256
  const ctx = c.getContext('2d')!
  ctx.fillStyle = '#12171d'
  ctx.fillRect(0, 0, 256, 256)
  ctx.strokeStyle = '#3f4b57'
  ctx.lineWidth = 6
  for (let i = -256; i < 512; i += 24) {
    ctx.beginPath()
    ctx.moveTo(i, 0)
    ctx.lineTo(i + 256, 256)
    ctx.moveTo(i + 256, 0)
    ctx.lineTo(i, 256)
    ctx.stroke()
  }
  ctx.strokeStyle = '#090c10'
  ctx.lineWidth = 8
  ctx.strokeRect(4, 4, 248, 248)
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.RepeatWrapping
  tex.repeat.set(3, 3)
  return tex
}

export function makeHazardStripeTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = 256
  c.height = 64
  const ctx = c.getContext('2d')!
  ctx.fillStyle = '#e5a910'
  ctx.fillRect(0, 0, 256, 64)
  ctx.fillStyle = '#181a1d'
  for (let x = -64; x < 320; x += 32) {
    ctx.beginPath()
    ctx.moveTo(x, 64)
    ctx.lineTo(x + 16, 64)
    ctx.lineTo(x + 48, 0)
    ctx.lineTo(x + 32, 0)
    ctx.closePath()
    ctx.fill()
  }
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.RepeatWrapping
  return tex
}

export function makeLabelTexture(
  text: string,
  accent = '#ffd166',
  bg = '#1a1e24',
  sub = '',
): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = 256
  c.height = 72
  const ctx = c.getContext('2d')!
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, 256, 72)

  ctx.strokeStyle = accent
  ctx.lineWidth = 4
  ctx.strokeRect(4, 4, 248, 64)

  ctx.fillStyle = '#f5f8fc'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  if (sub) {
    ctx.font = 'bold 28px ui-monospace, monospace'
    ctx.fillText(text, 128, 28, 224)
    ctx.fillStyle = accent
    ctx.font = 'bold 16px ui-monospace, monospace'
    ctx.fillText(sub, 128, 53, 224)
  } else {
    ctx.font = 'bold 34px ui-monospace, monospace'
    ctx.fillText(text, 128, 37, 226)
  }

  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

export function makeGlassCrackTexture(stage: 0 | 1 | 2): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = 256
  c.height = 256
  const ctx = c.getContext('2d')!
  ctx.clearRect(0, 0, 256, 256)

  // Subtle specular streak
  const grad = ctx.createLinearGradient(0, 0, 256, 256)
  grad.addColorStop(0, 'rgba(255,255,255,0.22)')
  grad.addColorStop(0.28, 'rgba(255,255,255,0.03)')
  grad.addColorStop(0.52, 'rgba(200,240,255,0.12)')
  grad.addColorStop(1, 'rgba(255,255,255,0.04)')
  ctx.fillStyle = grad
  ctx.fillRect(0, 0, 256, 256)

  ctx.strokeStyle = 'rgba(220,245,255,0.6)'
  ctx.lineWidth = 4
  ctx.strokeRect(4, 4, 248, 248)

  if (stage >= 1) {
    const cx = 128
    const cy = 128
    const rays = stage === 1 ? 6 : 12
    ctx.lineCap = 'round'
    for (let i = 0; i < rays; i++) {
      const baseAngle = (i / rays) * Math.PI * 2 + (i % 2 === 0 ? 0.1 : -0.14)
      ctx.strokeStyle = 'rgba(255,255,255,0.92)'
      ctx.lineWidth = stage === 1 ? 2.6 : 3.2
      ctx.beginPath()
      ctx.moveTo(cx, cy)
      let px = cx
      let py = cy
      const segs = stage === 1 ? 3 : 5
      for (let s = 1; s <= segs; s++) {
        const len = stage === 1 ? 28 : 26
        const jitter = (Math.sin(i * 13 + s * 7) * 0.25)
        px += Math.cos(baseAngle + jitter) * len
        py += Math.sin(baseAngle + jitter) * len
        ctx.lineTo(px, py)
      }
      ctx.stroke()

      if (stage === 2) {
        // Cross cracks
        ctx.strokeStyle = 'rgba(215,245,255,0.78)'
        ctx.lineWidth = 1.6
        ctx.beginPath()
        const r = 34 + (i % 3) * 26
        const a1 = baseAngle
        const a2 = baseAngle + (Math.PI * 2) / rays
        ctx.moveTo(cx + Math.cos(a1) * r, cy + Math.sin(a1) * r)
        ctx.lineTo(cx + Math.cos(a2) * (r + 8), cy + Math.sin(a2) * (r + 8))
        ctx.stroke()
      }
    }

    // Impact core
    ctx.fillStyle = stage === 1 ? 'rgba(255,255,255,0.45)' : 'rgba(255,255,255,0.72)'
    ctx.beginPath()
    ctx.arc(cx, cy, stage === 1 ? 7 : 13, 0, Math.PI * 2)
    ctx.fill()
  }

  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

export class DynamicDisplay {
  readonly canvas: HTMLCanvasElement
  readonly ctx: CanvasRenderingContext2D
  readonly texture: THREE.CanvasTexture

  constructor(width = 512, height = 256, transparent = false) {
    this.canvas = document.createElement('canvas')
    this.canvas.width = width
    this.canvas.height = height
    this.ctx = this.canvas.getContext('2d')!
    this.texture = new THREE.CanvasTexture(this.canvas)
    this.texture.colorSpace = THREE.SRGBColorSpace
    if (!transparent) {
      this.ctx.fillStyle = '#080c10'
      this.ctx.fillRect(0, 0, width, height)
    }
  }

  updateCRT(state: Readonly<CockpitState>, time: number): void {
    const ctx = this.ctx
    const w = this.canvas.width
    const h = this.canvas.height
    ctx.fillStyle = '#070b0f'
    ctx.fillRect(0, 0, w, h)

    const powered = state.powerState !== 'DARK'
    const fault = state.powerState === 'FAULT'
    const overdrive = state.powerState === 'OVERDRIVE'
    const core = state.coreSlot.insertedCoreId ? CORES[state.coreSlot.insertedCoreId] : null
    const accent = overdrive
      ? '#ff3d47'
      : fault
        ? '#ff5a2b'
        : core
          ? core.primaryHex
          : '#38e8ff'

    // Divider
    ctx.strokeStyle = '#1b2833'
    ctx.lineWidth = 3
    ctx.beginPath()
    ctx.moveTo(270, 8)
    ctx.lineTo(270, h - 8)
    ctx.stroke()

    if (!powered) {
      ctx.fillStyle = 'rgba(90,115,130,0.38)'
      ctx.font = 'bold 20px ui-monospace, monospace'
      ctx.textAlign = 'center'
      ctx.fillText('CRT STANDBY // OFFLINE', 135, 128)
      ctx.fillText('NO PSI', 392, 128)
      this.texture.needsUpdate = true
      return
    }

    // Left: CRT Oscilloscope
    ctx.strokeStyle = 'rgba(60,120,145,0.28)'
    ctx.lineWidth = 1
    for (let x = 16; x < 264; x += 31) {
      ctx.beginPath()
      ctx.moveTo(x, 22)
      ctx.lineTo(x, 200)
      ctx.stroke()
    }
    for (let y = 22; y <= 200; y += 29.6) {
      ctx.beginPath()
      ctx.moveTo(16, y)
      ctx.lineTo(264, y)
      ctx.stroke()
    }

    // Target wave (dashed)
    const targetCycles = 1.6 + state.dial.targetFreq * 3.8
    ctx.save()
    ctx.setLineDash([6, 6])
    ctx.strokeStyle = 'rgba(255,220,120,0.65)'
    ctx.lineWidth = 2.5
    ctx.beginPath()
    for (let x = 18; x <= 262; x += 4) {
      const t = (x - 18) / 244
      const y = 110 + Math.sin(t * Math.PI * 2 * targetCycles + time * 2.2) * 52
      if (x === 18) ctx.moveTo(x, y)
      else ctx.lineTo(x, y)
    }
    ctx.stroke()
    ctx.restore()

    // Live dial wave
    const liveCycles = 1.6 + state.dial.freq * 3.8
    const waveColor = fault ? '#ff3d47' : state.dial.locked ? '#42ff88' : accent
    ctx.strokeStyle = waveColor
    ctx.lineWidth = state.dial.locked ? 4.5 : 3.2
    ctx.shadowColor = waveColor
    ctx.shadowBlur = 10
    ctx.beginPath()
    for (let x = 18; x <= 262; x += 3) {
      const t = (x - 18) / 244
      const jitter = fault ? (Math.random() - 0.5) * 18 : 0
      const y = 110 + Math.sin(t * Math.PI * 2 * liveCycles + time * (2.2 + (fault ? 8 : 0))) * 52 + jitter
      if (x === 18) ctx.moveTo(x, y)
      else ctx.lineTo(x, y)
    }
    ctx.stroke()
    ctx.shadowBlur = 0

    ctx.fillStyle = waveColor
    ctx.font = 'bold 18px ui-monospace, monospace'
    ctx.textAlign = 'left'
    ctx.fillText(
      state.dial.locked ? 'SYNC: LOCKED' : `FREQ: ${Math.round(state.dial.freq * 100)}Hz`,
      18,
      230,
    )
    ctx.textAlign = 'right'
    ctx.fillStyle = '#ffe082'
    ctx.fillText(`${Math.round(state.syncRate)}%`, 260, 230)

    // Right: Analog Pressure Gauge
    const gx = 392
    const gy = 106
    const r = 74
    ctx.strokeStyle = '#334552'
    ctx.lineWidth = 10
    ctx.beginPath()
    ctx.arc(gx, gy, r, Math.PI * 0.78, Math.PI * 2.22)
    ctx.stroke()

    const startA = Math.PI * 0.78
    const span = Math.PI * 1.44
    // Green zone arc
    ctx.strokeStyle = '#39f27a'
    ctx.lineWidth = 10
    ctx.beginPath()
    ctx.arc(
      gx,
      gy,
      r,
      startA + span * state.pressure.targetMin,
      startA + span * state.pressure.targetMax,
    )
    ctx.stroke()

    // Red overpressure zone
    ctx.strokeStyle = '#ff3d47'
    ctx.beginPath()
    ctx.arc(gx, gy, r, startA + span * 0.85, startA + span)
    ctx.stroke()

    // Needle
    const nAngle = startA + span * state.pressure.value
    ctx.strokeStyle = '#fffae0'
    ctx.lineWidth = 4
    ctx.beginPath()
    ctx.moveTo(gx, gy)
    ctx.lineTo(gx + Math.cos(nAngle) * (r - 12), gy + Math.sin(nAngle) * (r - 12))
    ctx.stroke()
    ctx.fillStyle = '#cfd8dc'
    ctx.beginPath()
    ctx.arc(gx, gy, 8, 0, Math.PI * 2)
    ctx.fill()

    ctx.fillStyle = state.pressure.inZone ? '#42ff88' : state.pressure.value > 0.85 ? '#ff4a52' : '#d8e4ec'
    ctx.font = 'bold 17px ui-monospace, monospace'
    ctx.textAlign = 'center'
    ctx.fillText(`PSI ${Math.round(state.pressure.value * 120)}`, gx, 166)

    // Heat bar below gauge
    ctx.fillStyle = '#18222a'
    ctx.fillRect(292, 198, 200, 22)
    const heatColor = state.heat > 78 ? '#ff3d47' : state.heat > 50 ? '#ff9d2e' : '#35d9ff'
    ctx.fillStyle = heatColor
    ctx.fillRect(294, 200, (state.heat / 100) * 196, 18)
    ctx.fillStyle = '#e6f0f7'
    ctx.font = 'bold 14px ui-monospace, monospace'
    ctx.textAlign = 'center'
    ctx.fillText(`TEMP ${Math.round(state.heat)}%`, 392, 238)

    // Subtle CRT scanlines
    ctx.fillStyle = 'rgba(0,0,0,0.16)'
    for (let y = 0; y < h; y += 4) {
      ctx.fillRect(0, y, w, 1.5)
    }

    this.texture.needsUpdate = true
  }

  updateCanopyHUD(state: Readonly<CockpitState>, time: number): void {
    const ctx = this.ctx
    const w = this.canvas.width
    const h = this.canvas.height
    ctx.clearRect(0, 0, w, h)

    if (state.powerState === 'DARK') {
      this.texture.needsUpdate = true
      return
    }

    const core = state.coreSlot.insertedCoreId ? CORES[state.coreSlot.insertedCoreId] : null
    const isOvr = state.powerState === 'OVERDRIVE'
    const isFault = state.powerState === 'FAULT'
    const surge = state.sword.surgeTimer > 0
    const color = isOvr
      ? '#ff3d47'
      : isFault
        ? '#ff7034'
        : surge
          ? '#64fff0'
          : core
            ? core.primaryHex
            : '#38e8ff'

    ctx.strokeStyle = color
    ctx.fillStyle = color
    ctx.lineWidth = 2

    // Outer HUD corner brackets
    ctx.beginPath()
    ctx.moveTo(20, 48); ctx.lineTo(20, 20); ctx.lineTo(64, 20)
    ctx.moveTo(w - 20, 48); ctx.lineTo(w - 20, 20); ctx.lineTo(w - 64, 20)
    ctx.moveTo(20, h - 48); ctx.lineTo(20, h - 20); ctx.lineTo(64, h - 20)
    ctx.moveTo(w - 20, h - 48); ctx.lineTo(w - 20, h - 20); ctx.lineTo(w - 64, h - 20)
    ctx.stroke()

    const cx = w / 2
    const cy = h * 0.54

    // Center horizon / pitch ladder when STANDBY+
    if (state.powerState !== 'AUX') {
      ctx.globalAlpha = 0.55
      ctx.beginPath()
      ctx.moveTo(cx - 102, cy); ctx.lineTo(cx - 42, cy)
      ctx.moveTo(cx + 42, cy); ctx.lineTo(cx + 102, cy)
      ctx.moveTo(cx - 64, cy - 28); ctx.lineTo(cx - 38, cy - 28)
      ctx.moveTo(cx + 38, cy - 28); ctx.lineTo(cx + 64, cy - 28)
      ctx.moveTo(cx - 64, cy + 28); ctx.lineTo(cx - 38, cy + 28)
      ctx.moveTo(cx + 38, cy + 28); ctx.lineTo(cx + 64, cy + 28)
      ctx.stroke()
      ctx.globalAlpha = 1
    }

    // Center reticle
    const pulse = 1 + Math.sin(time * (isOvr ? 14 : 4)) * 0.08
    ctx.beginPath()
    ctx.arc(cx, cy, 20 * pulse, 0, Math.PI * 2)
    ctx.stroke()

    // Top status banner
    const banner =
      state.powerState === 'OVERDRIVE'
        ? 'LIMITER OFF // OVERDRIVE'
        : state.powerState === 'FAULT'
          ? `FAULT // ${state.warningCode ?? 'CHECK SYS'}`
          : state.powerState === 'ACTIVE'
            ? `ONLINE // ${state.shiftGate}`
            : state.powerState === 'READY'
              ? 'READY FOR IGNITION'
              : state.powerState === 'STANDBY'
                ? `${core ? core.label : 'CORE'} STANDBY`
                : 'AUX POWER ON'

    ctx.font = 'bold 21px ui-monospace, monospace'
    ctx.textAlign = 'center'
    ctx.fillText(banner, cx, 42)

    // Bottom main telemetry
    ctx.font = 'bold 16px ui-monospace, monospace'
    ctx.textAlign = 'left'
    ctx.fillText(`PWR ${Math.round(state.powerOutput)}%`, 46, h - 32)
    ctx.textAlign = 'right'
    ctx.fillText(`RPM ${Math.round(state.rpm)}`, w - 46, h - 32)
    ctx.textAlign = 'center'
    ctx.fillText(`SYNC ${Math.round(state.syncRate)}%`, cx, h - 32)

    // Side summary widgets when using wide canopy canvas (768x256)
    if (w >= 700) {
      // Left widget: Tachometer + H-Gear
      const tx = 112
      const ty = 128
      const tr = 52
      const startA = Math.PI * 0.78
      const span = Math.PI * 1.44
      ctx.strokeStyle = 'rgba(70,95,115,0.55)'
      ctx.lineWidth = 7
      ctx.beginPath()
      ctx.arc(tx, ty, tr, startA, startA + span)
      ctx.stroke()
      ctx.strokeStyle = '#ff3d47'
      ctx.beginPath()
      ctx.arc(tx, ty, tr, startA + span * 0.78, startA + span)
      ctx.stroke()
      const rpmFrac = Math.max(0, Math.min(1, state.gearbox.engineRpm / 9000))
      ctx.strokeStyle = rpmFrac > 0.78 ? '#ff444f' : color
      ctx.beginPath()
      ctx.arc(tx, ty, tr, startA, startA + span * rpmFrac)
      ctx.stroke()
      ctx.fillStyle = state.gearbox.gear === 'R' ? '#ff6b6b' : '#ffffff'
      ctx.font = 'bold 42px ui-monospace, monospace'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(state.gearbox.gear, tx, ty - 2)
      ctx.fillStyle = color
      ctx.font = 'bold 12px ui-monospace, monospace'
      ctx.fillText(`${Math.round(state.gearbox.engineRpm)} RPM`, tx, ty + 38)

      // Right widget: Compact 6-Chamber Revolver + Blade status
      const rx = w - 112
      const ry = 122
      const rr = 34
      ctx.strokeStyle = state.revolver.open ? '#ffcf5c' : color
      ctx.lineWidth = 2
      ctx.beginPath()
      ctx.arc(rx, ry, rr + 14, 0, Math.PI * 2)
      ctx.stroke()
      for (let i = 0; i < 6; i++) {
        const a = -Math.PI / 2 + i * (Math.PI / 3) + state.revolver.cylinderAngle
        const chX = rx + Math.cos(a) * rr
        const chY = ry + Math.sin(a) * rr
        const st = state.revolver.chambers[i]
        ctx.beginPath()
        ctx.arc(chX, chY, 8.5, 0, Math.PI * 2)
        ctx.fillStyle = st === 'loaded' ? '#ffd166' : st === 'spent' ? '#5a3a28' : 'rgba(12,18,24,0.75)'
        ctx.fill()
        ctx.strokeStyle = st === 'loaded' ? '#fff6c2' : st === 'spent' ? '#b06d44' : 'rgba(140,175,200,0.4)'
        ctx.lineWidth = 1.6
        ctx.stroke()
      }
      ctx.fillStyle = surge ? '#9afff7' : state.sword.locked ? '#42ff88' : '#b8cbd8'
      ctx.font = 'bold 13px ui-monospace, monospace'
      ctx.fillText(surge ? 'BLADE SURGE' : state.sword.locked ? 'BLADE LOCK' : 'BLADE OUT', rx, 188)
      const loaded = state.revolver.chambers.filter((c) => c === 'loaded').length
      ctx.fillStyle = state.revolver.open ? '#ffcf5c' : '#d8eaf5'
      ctx.font = 'bold 12px ui-monospace, monospace'
      ctx.fillText(state.revolver.open ? 'CYL OPEN' : `REV ${loaded}/6`, rx, 206)
      ctx.textBaseline = 'alphabetic'
    }

    this.texture.needsUpdate = true
  }

  updateVisorHUD(state: Readonly<CockpitState>, time: number): void {
    const ctx = this.ctx
    const w = this.canvas.width
    const h = this.canvas.height
    ctx.clearRect(0, 0, w, h)

    const powered = state.powerState !== 'DARK' && state.powerState !== 'FAULT'
    const core = state.coreSlot.insertedCoreId ? CORES[state.coreSlot.insertedCoreId] : null
    const color = state.visor.targetLocked
      ? '#ff4048'
      : state.powerState === 'OVERDRIVE'
        ? '#ff5f30'
        : core
          ? core.primaryHex
          : '#38f2ff'

    const drawLens = (cx: number, cy: number, r: number) => {
      ctx.save()
      ctx.beginPath()
      ctx.arc(cx, cy, r, 0, Math.PI * 2)
      ctx.clip()

      ctx.fillStyle = powered ? 'rgba(6, 26, 36, 0.72)' : 'rgba(10, 14, 18, 0.85)'
      ctx.fillRect(cx - r, cy - r, r * 2, r * 2)

      if (powered) {
        // Rotating rangefinder ring
        ctx.strokeStyle = color
        ctx.globalAlpha = 0.75
        ctx.lineWidth = 2
        ctx.beginPath()
        ctx.arc(cx, cy, r * 0.76, time * 0.6, time * 0.6 + Math.PI * 1.2)
        ctx.stroke()
        ctx.beginPath()
        ctx.arc(cx, cy, r * 0.76, time * 0.6 + Math.PI * 1.4, time * 0.6 + Math.PI * 1.9)
        ctx.stroke()

        // Crosshair ticks
        ctx.globalAlpha = 0.55 + state.visor.focus * 0.45
        ctx.beginPath()
        ctx.moveTo(cx - r * 0.62, cy); ctx.lineTo(cx - 18, cy)
        ctx.moveTo(cx + 18, cy); ctx.lineTo(cx + r * 0.62, cy)
        ctx.moveTo(cx, cy - r * 0.62); ctx.lineTo(cx, cy - 18)
        ctx.moveTo(cx, cy + 18); ctx.lineTo(cx, cy + r * 0.62)
        ctx.stroke()

        // Lock diamond
        const dSize = state.visor.targetLocked ? 18 : 28 - state.visor.lockProgress * 10
        ctx.save()
        ctx.translate(cx, cy)
        ctx.rotate(state.visor.targetLocked ? Math.PI / 4 : time * (1 - state.visor.lockProgress))
        ctx.strokeStyle = state.visor.targetLocked ? '#ff4048' : '#ffe066'
        ctx.lineWidth = state.visor.targetLocked ? 3.5 : 2
        ctx.strokeRect(-dSize / 2, -dSize / 2, dSize, dSize)
        ctx.restore()

        ctx.fillStyle = color
        ctx.font = 'bold 14px ui-monospace, monospace'
        ctx.textAlign = 'center'
        ctx.fillText(
          state.visor.targetLocked ? 'LOCK-ON' : `FOC ${Math.round(state.visor.focus * 100)}%`,
          cx,
          cy + r * 0.64,
        )
      }
      ctx.restore()

      // Lens rim glow
      ctx.strokeStyle = powered ? color : '#3b4a56'
      ctx.lineWidth = 4
      ctx.beginPath()
      ctx.arc(cx, cy, r, 0, Math.PI * 2)
      ctx.stroke()
    }

    drawLens(128, 128, 79)
    drawLens(384, 128, 79)

    this.texture.needsUpdate = true
  }

  updateArmsHUD(state: Readonly<CockpitState>, time: number): void {
    const ctx = this.ctx
    const w = this.canvas.width
    const h = this.canvas.height
    ctx.clearRect(0, 0, w, h)

    const core = state.coreSlot.insertedCoreId ? CORES[state.coreSlot.insertedCoreId] : null
    const surge = state.sword.surgeTimer > 0
    const revFlash = state.revolver.muzzleFlash > 0.1
    const baseColor = revFlash
      ? '#ff8533'
      : surge
        ? '#52ffea'
        : state.powerState === 'OVERDRIVE'
          ? '#ff4048'
          : core
            ? core.primaryHex
            : '#38e8ff'

    // Subtle outer frame
    ctx.strokeStyle = baseColor
    ctx.globalAlpha = state.powerState === 'DARK' ? 0.35 : 0.85
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.moveTo(16, 42); ctx.lineTo(16, 16); ctx.lineTo(54, 16)
    ctx.moveTo(w - 16, 42); ctx.lineTo(w - 16, 16); ctx.lineTo(w - 54, 16)
    ctx.moveTo(16, h - 42); ctx.lineTo(16, h - 16); ctx.lineTo(54, h - 16)
    ctx.moveTo(w - 16, h - 42); ctx.lineTo(w - 16, h - 16); ctx.lineTo(w - 54, h - 16)
    ctx.stroke()
    ctx.globalAlpha = 1

    // Left third: Semi-circular tachometer & bold gear readout
    const tx = 98
    const ty = 138
    const tr = 66
    const startA = Math.PI * 0.78
    const span = Math.PI * 1.44
    ctx.strokeStyle = 'rgba(70,95,115,0.55)'
    ctx.lineWidth = 9
    ctx.beginPath()
    ctx.arc(tx, ty, tr, startA, startA + span)
    ctx.stroke()

    // Redline segment
    ctx.strokeStyle = '#ff3d47'
    ctx.beginPath()
    ctx.arc(tx, ty, tr, startA + span * 0.78, startA + span)
    ctx.stroke()

    // Live RPM arc
    const rpmFrac = Math.max(0, Math.min(1, state.gearbox.engineRpm / 9000))
    ctx.strokeStyle = rpmFrac > 0.78 ? '#ff444f' : baseColor
    ctx.lineWidth = 9
    ctx.beginPath()
    ctx.arc(tx, ty, tr, startA, startA + span * rpmFrac)
    ctx.stroke()

    ctx.fillStyle = state.gearbox.gear === 'R' ? '#ff6b6b' : '#ffffff'
    ctx.font = 'bold 54px ui-monospace, monospace'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(state.gearbox.gear, tx, ty - 4)

    ctx.fillStyle = baseColor
    ctx.font = 'bold 14px ui-monospace, monospace'
    ctx.fillText(`${Math.round(state.gearbox.engineRpm)} RPM`, tx, ty + 48)

    // Center third: Blade Drive banner + slash graphic
    const cx = w / 2
    ctx.textBaseline = 'middle'
    ctx.fillStyle = surge ? '#9afff7' : state.sword.locked ? '#42ff88' : '#b8cbd8'
    ctx.font = 'bold 18px ui-monospace, monospace'
    ctx.fillText(
      surge ? 'BLADE SURGE!' : state.sword.locked ? 'BLADE LOCKED' : 'BLADE DRAWN',
      cx,
      82,
    )

    if (surge) {
      ctx.save()
      ctx.strokeStyle = '#7afff5'
      ctx.lineWidth = 6 * (state.sword.surgeTimer / 1.6)
      ctx.shadowColor = '#22e5ff'
      ctx.shadowBlur = 16
      ctx.beginPath()
      ctx.moveTo(cx - 58, 178)
      ctx.lineTo(cx + 58, 108)
      ctx.stroke()
      ctx.restore()
    } else {
      // Minimal sword silhouette icon
      ctx.strokeStyle = state.sword.locked ? '#42ff88' : 'rgba(160,190,210,0.45)'
      ctx.lineWidth = 3
      ctx.beginPath()
      ctx.moveTo(cx, 108); ctx.lineTo(cx, 168)
      ctx.moveTo(cx - 18, 126); ctx.lineTo(cx + 18, 126)
      ctx.stroke()
    }

    ctx.fillStyle = '#d8eaf5'
    ctx.font = 'bold 13px ui-monospace, monospace'
    ctx.fillText(`OUT ${Math.round(state.powerOutput)}%`, cx, 198)

    // Right third: 6-Chamber Revolver Diagram
    const rx = w - 98
    const ry = 128
    const ringR = 46
    ctx.strokeStyle = state.revolver.open ? '#ffcf5c' : baseColor
    ctx.lineWidth = 2.5
    ctx.beginPath()
    ctx.arc(rx, ry, ringR + 18, 0, Math.PI * 2)
    ctx.stroke()

    // Active top triangle indicator
    ctx.fillStyle = '#ffe066'
    ctx.beginPath()
    ctx.moveTo(rx, ry - ringR - 14)
    ctx.lineTo(rx - 7, ry - ringR - 25)
    ctx.lineTo(rx + 7, ry - ringR - 25)
    ctx.closePath()
    ctx.fill()

    for (let i = 0; i < 6; i++) {
      const a = -Math.PI / 2 + i * (Math.PI / 3) + state.revolver.cylinderAngle
      const chX = rx + Math.cos(a) * ringR
      const chY = ry + Math.sin(a) * ringR
      const st = state.revolver.chambers[i]
      ctx.beginPath()
      ctx.arc(chX, chY, 12, 0, Math.PI * 2)
      if (st === 'loaded') {
        ctx.fillStyle = '#ffd166'
        ctx.fill()
        ctx.strokeStyle = '#fff6c2'
      } else if (st === 'spent') {
        ctx.fillStyle = '#5a3a28'
        ctx.fill()
        ctx.strokeStyle = '#b06d44'
      } else {
        ctx.fillStyle = 'rgba(12,18,24,0.7)'
        ctx.fill()
        ctx.strokeStyle = 'rgba(140,175,200,0.45)'
      }
      ctx.lineWidth = 2
      ctx.stroke()
    }

    const loaded = state.revolver.chambers.filter((c) => c === 'loaded').length
    const pulse = state.revolver.open && Math.sin(time * 9) > 0
    ctx.fillStyle = state.revolver.open
      ? pulse
        ? '#ffe066'
        : '#ffaa33'
      : loaded > 0
        ? '#42ff88'
        : '#ff5c5c'
    ctx.font = 'bold 14px ui-monospace, monospace'
    ctx.fillText(
      state.revolver.open ? 'CYL OPEN' : loaded > 0 ? `ARMED ${loaded}/6` : 'EMPTY',
      rx,
      206,
    )
    ctx.fillStyle = '#c8dae8'
    ctx.font = 'bold 12px ui-monospace, monospace'
    ctx.fillText(`SHOTS: ${state.revolver.shotsFired}`, rx, 228)

    this.texture.needsUpdate = true
  }

  updatePasscodeDisplay(state: Readonly<CockpitState>): void {
    const ctx = this.ctx
    const w = this.canvas.width
    const h = this.canvas.height
    ctx.fillStyle = '#070e12'
    ctx.fillRect(0, 0, w, h)

    const a = state.auth
    const borderCol = a.passcodeOk ? '#39f27a' : a.passcodeErrorTimer > 0 ? '#ff3d47' : '#38e8ff'
    ctx.strokeStyle = borderCol
    ctx.lineWidth = 6
    ctx.strokeRect(6, 6, w - 12, h - 12)

    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillStyle = borderCol
    ctx.font = 'bold 20px ui-monospace, monospace'
    ctx.fillText(
      a.passcodeOk ? 'PASSCODE VERIFIED' : a.passcodeErrorTimer > 0 ? 'ACCESS DENIED' : 'ENTER CODE: 0428',
      w / 2,
      36,
    )

    const shown = a.passcodeOk ? '0 4 2 8' : a.passcodeInput.padEnd(4, '_').split('').join(' ')
    ctx.font = 'bold 54px ui-monospace, monospace'
    ctx.fillStyle = a.passcodeOk ? '#42ff88' : a.passcodeErrorTimer > 0 ? '#ff5555' : '#e6fbff'
    ctx.fillText(shown, w / 2, 92)

    this.texture.needsUpdate = true
  }

  updateRetinaDisplay(state: Readonly<CockpitState>, time: number): void {
    const ctx = this.ctx
    const w = this.canvas.width
    const h = this.canvas.height
    ctx.clearRect(0, 0, w, h)

    const cx = w / 2
    const cy = h / 2
    const r = Math.min(w, h) * 0.44
    const a = state.auth
    const col = a.retinaOk ? '#39f27a' : a.retinaScanning ? '#38f2ff' : '#ff4a52'

    ctx.save()
    ctx.beginPath()
    ctx.arc(cx, cy, r, 0, Math.PI * 2)
    ctx.clip()

    ctx.fillStyle = '#061218'
    ctx.fillRect(0, 0, w, h)

    // Iris radial fibers
    ctx.strokeStyle = a.retinaOk ? 'rgba(57,242,122,0.5)' : 'rgba(56,232,255,0.38)'
    ctx.lineWidth = 2
    for (let i = 0; i < 24; i++) {
      const ang = (i / 24) * Math.PI * 2 + time * (a.retinaScanning ? 1.8 : 0.25)
      ctx.beginPath()
      ctx.moveTo(cx + Math.cos(ang) * (r * 0.32), cy + Math.sin(ang) * (r * 0.32))
      ctx.lineTo(cx + Math.cos(ang) * (r * 0.88), cy + Math.sin(ang) * (r * 0.88))
      ctx.stroke()
    }

    // Pupil & concentric scan rings
    ctx.fillStyle = '#03080b'
    ctx.beginPath()
    ctx.arc(cx, cy, r * 0.28, 0, Math.PI * 2)
    ctx.fill()

    ctx.strokeStyle = col
    ctx.lineWidth = 3
    ctx.beginPath()
    ctx.arc(cx, cy, r * 0.56, time * 1.4, time * 1.4 + Math.PI * 1.3)
    ctx.stroke()
    ctx.beginPath()
    ctx.arc(cx, cy, r * 0.82, -time * 1.1, -time * 1.1 + Math.PI * 1.4)
    ctx.stroke()

    // Laser scan sweep bar when scanning!
    if (a.retinaScanning) {
      const sy = cy - r + ((time * 240) % (r * 2))
      ctx.strokeStyle = '#52ffea'
      ctx.lineWidth = 6
      ctx.beginPath()
      ctx.moveTo(cx - r, sy)
      ctx.lineTo(cx + r, sy)
      ctx.stroke()
    }

    ctx.fillStyle = col
    ctx.font = 'bold 20px ui-monospace, monospace'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(
      a.retinaOk ? 'CORNEA OK' : a.retinaScanning ? `SCAN ${Math.round(a.retinaProgress * 100)}%` : 'TAP EYE',
      cx,
      cy + r * 0.58,
    )
    ctx.restore()

    ctx.strokeStyle = col
    ctx.lineWidth = 6
    ctx.beginPath()
    ctx.arc(cx, cy, r, 0, Math.PI * 2)
    ctx.stroke()

    this.texture.needsUpdate = true
  }
}

export function makeHGatePlateTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = 512
  c.height = 512
  const ctx = c.getContext('2d')!

  // Brushed billet aluminum base
  const grad = ctx.createLinearGradient(0, 0, 512, 512)
  grad.addColorStop(0, '#cfd8e3')
  grad.addColorStop(0.5, '#9eaab8')
  grad.addColorStop(1, '#7c8897')
  ctx.fillStyle = grad
  ctx.fillRect(0, 0, 512, 512)

  for (let i = 0; i < 1200; i++) {
    const y = Math.random() * 512
    const x = Math.random() * 512
    const w = 30 + Math.random() * 140
    ctx.fillStyle = Math.random() > 0.5 ? 'rgba(255,255,255,0.08)' : 'rgba(20,25,35,0.07)'
    ctx.fillRect(x, y, w, 1.5)
  }

  // Dark bezel border + corner hex bolts
  ctx.strokeStyle = '#252c36'
  ctx.lineWidth = 18
  ctx.strokeRect(9, 9, 494, 494)

  const bolts = [
    [40, 40], [472, 40], [40, 472], [472, 472],
  ]
  for (const [bx, by] of bolts) {
    ctx.fillStyle = '#2a323d'
    ctx.beginPath()
    ctx.arc(bx, by, 14, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = '#687585'
    ctx.beginPath()
    ctx.arc(bx - 2, by - 2, 8, 0, Math.PI * 2)
    ctx.fill()
  }

  // Recessed H-pattern dark channel guides
  const cols = [128, 256, 384]
  ctx.strokeStyle = '#151920'
  ctx.lineCap = 'round'
  ctx.lineWidth = 38
  // Horizontal crossbar (N)
  ctx.beginPath()
  ctx.moveTo(cols[0], 256)
  ctx.lineTo(cols[2], 256)
  ctx.stroke()
  // Three vertical lanes
  for (const cx of cols) {
    ctx.beginPath()
    ctx.moveTo(cx, 118)
    ctx.lineTo(cx, 394)
    ctx.stroke()
  }

  // Inner subtle highlight bevel
  ctx.strokeStyle = '#364150'
  ctx.lineWidth = 8
  ctx.beginPath()
  ctx.moveTo(cols[0], 256)
  ctx.lineTo(cols[2], 256)
  ctx.stroke()
  for (const cx of cols) {
    ctx.beginPath()
    ctx.moveTo(cx, 118)
    ctx.lineTo(cx, 394)
    ctx.stroke()
  }

  // Engraved labels: 1 / 3 / 5 top, 2 / 4 / R bottom, N center
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.font = 'bold 54px ui-monospace, monospace'
  const labels: Array<[string, number, number, string]> = [
    ['1', cols[0], 72, '#161b22'],
    ['3', cols[1], 72, '#161b22'],
    ['5', cols[2], 72, '#b01e26'],
    ['2', cols[0], 442, '#161b22'],
    ['4', cols[1], 442, '#161b22'],
    ['R', cols[2], 442, '#c81e24'],
  ]
  for (const [txt, lx, ly, col] of labels) {
    ctx.fillStyle = col
    ctx.fillText(txt, lx, ly)
  }

  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

export function makeDoorArmorTexture(side: 'L' | 'R'): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = 512
  c.height = 1024
  const ctx = c.getContext('2d')!

  // Heavy painted steel blast-door armor
  const grad = ctx.createLinearGradient(0, 0, 512, 1024)
  grad.addColorStop(0, '#3a4654')
  grad.addColorStop(0.5, '#2b3440')
  grad.addColorStop(1, '#1e252e')
  ctx.fillStyle = grad
  ctx.fillRect(0, 0, 512, 1024)

  // Subtle horizontal brushed wear
  for (let i = 0; i < 1600; i++) {
    ctx.fillStyle = Math.random() > 0.5 ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.05)'
    ctx.fillRect(Math.random() * 512, Math.random() * 1024, 24 + Math.random() * 120, 1.5)
  }

  // Thick armored panel seams
  ctx.strokeStyle = 'rgba(0,0,0,0.52)'
  ctx.lineWidth = 6
  ctx.strokeRect(18, 18, 476, 988)
  ctx.beginPath()
  ctx.moveTo(18, 340); ctx.lineTo(494, 340)
  ctx.moveTo(18, 690); ctx.lineTo(494, 690)
  ctx.stroke()

  ctx.strokeStyle = 'rgba(255,255,255,0.09)'
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.moveTo(18, 345); ctx.lineTo(494, 345)
  ctx.moveTo(18, 695); ctx.lineTo(494, 695)
  ctx.stroke()

  // Diagonal caution stripes top & bottom
  const drawHazard = (y: number, h: number) => {
    ctx.save()
    ctx.beginPath()
    ctx.rect(24, y, 464, h)
    ctx.clip()
    ctx.fillStyle = '#d99e12'
    ctx.fillRect(24, y, 464, h)
    ctx.fillStyle = '#181b20'
    for (let x = -40; x < 560; x += 48) {
      ctx.beginPath()
      ctx.moveTo(x, y + h)
      ctx.lineTo(x + 24, y + h)
      ctx.lineTo(x + 56, y)
      ctx.lineTo(x + 32, y)
      ctx.closePath()
      ctx.fill()
    }
    ctx.restore()
  }
  drawHazard(34, 42)
  drawHazard(948, 42)

  // Corner & seam rivets
  const rivetXs = [44, 256, 468]
  const rivetYs = [108, 316, 372, 666, 722, 920]
  for (const ry of rivetYs) {
    for (const rx of rivetXs) {
      ctx.fillStyle = '#14191f'
      ctx.beginPath()
      ctx.arc(rx, ry, 9, 0, Math.PI * 2)
      ctx.fill()
      ctx.fillStyle = '#6f7d8d'
      ctx.beginPath()
      ctx.arc(rx - 2, ry - 2, 5.5, 0, Math.PI * 2)
      ctx.fill()
    }
  }

  // Painted military stencils
  ctx.fillStyle = '#d8e3ec'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.font = 'bold 42px ui-monospace, monospace'
  ctx.fillText(side === 'L' ? 'CORE-' : '-DECK', side === 'L' ? 360 : 152, 210)
  ctx.fillStyle = '#ffcf5c'
  ctx.font = 'bold 26px ui-monospace, monospace'
  ctx.fillText(side === 'L' ? 'PORT BAY // L-01' : 'STBD BAY // R-02', 256, 275)

  // Center hatch seam warning band (clear of central lock handwheel)
  ctx.fillStyle = '#ffcf5c'
  ctx.font = 'bold 24px ui-monospace, monospace'
  ctx.fillText(side === 'L' ? 'TAP LOCK ▸' : '◂ TAP LOCK', side === 'L' ? 235 : 277, 622)

  ctx.fillStyle = 'rgba(220,235,248,0.68)'
  ctx.font = 'bold 20px ui-monospace, monospace'
  ctx.fillText('PRESSURIZED HATCH', 256, 800)
  ctx.fillText('CLAMSHELL MK-II', 256, 834)

  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

export function makeDialScaleTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = 256
  c.height = 256
  const ctx = c.getContext('2d')!
  ctx.clearRect(0, 0, 256, 256)
  ctx.translate(128, 128)
  for (let i = 0; i <= 20; i++) {
    const a = (i / 20) * Math.PI * 1.65 - Math.PI * 1.325
    const major = i % 2 === 0
    ctx.strokeStyle = i >= 16 ? '#ff5555' : major ? '#dff2ff' : 'rgba(180,210,230,0.5)'
    ctx.lineWidth = major ? 3.5 : 1.8
    ctx.beginPath()
    ctx.moveTo(Math.cos(a) * (major ? 96 : 104), Math.sin(a) * (major ? 96 : 104))
    ctx.lineTo(Math.cos(a) * 118, Math.sin(a) * 118)
    ctx.stroke()
  }
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

export function makeLinearScaleTexture(
  labels: string[],
  greenMin?: number,
  greenMax?: number,
): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = 128
  c.height = 256
  const ctx = c.getContext('2d')!
  ctx.fillStyle = '#141920'
  ctx.fillRect(0, 0, 128, 256)

  if (greenMin !== undefined && greenMax !== undefined) {
    const yTop = 232 - greenMax * 208
    const yBot = 232 - greenMin * 208
    ctx.fillStyle = 'rgba(57, 242, 122, 0.35)'
    ctx.fillRect(10, yTop, 28, yBot - yTop)
    ctx.fillStyle = '#39f27a'
    ctx.fillRect(10, yTop, 8, yBot - yTop)
  }

  for (let i = 0; i <= 10; i++) {
    const y = 232 - i * 20.8
    const major = i % 2 === 0
    ctx.strokeStyle = i >= 9 ? '#ff4a52' : major ? '#dce9f2' : 'rgba(170,195,215,0.45)'
    ctx.lineWidth = major ? 3 : 1.5
    ctx.beginPath()
    ctx.moveTo(major ? 22 : 32, y)
    ctx.lineTo(60, y)
    ctx.stroke()
  }

  ctx.fillStyle = '#dcebf5'
  ctx.font = 'bold 20px ui-monospace, monospace'
  ctx.textAlign = 'left'
  ctx.textBaseline = 'middle'
  labels.forEach((txt, idx) => {
    const frac = idx / Math.max(1, labels.length - 1)
    ctx.fillText(txt, 68, 232 - frac * 208)
  })

  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

export function makeSpaceSkyTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = 1024
  c.height = 512
  const ctx = c.getContext('2d')!

  // Deep cosmic gradient
  const bg = ctx.createLinearGradient(0, 0, 0, 512)
  bg.addColorStop(0.0, '#02050c')
  bg.addColorStop(0.28, '#050c1a')
  bg.addColorStop(0.5, '#091529')
  bg.addColorStop(0.72, '#050c18')
  bg.addColorStop(1.0, '#02040a')
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, 1024, 512)

  // Sweeping diagonal Milky Way / galactic dust band wrapping seamlessly around 360°
  ctx.save()
  for (let i = 0; i < 48; i++) {
    const t = i / 48
    const x = t * 1024
    const y = 256 + Math.sin(t * Math.PI * 2 + 0.6) * 78
    const r = 82 + (i % 5) * 20
    const grad = ctx.createRadialGradient(x, y, 4, x, y, r)
    if (i % 3 === 0) {
      grad.addColorStop(0, 'rgba(34, 150, 196, 0.16)')
      grad.addColorStop(0.5, 'rgba(18, 66, 108, 0.08)')
      grad.addColorStop(1, 'rgba(0,0,0,0)')
    } else if (i % 3 === 1) {
      grad.addColorStop(0, 'rgba(180, 96, 145, 0.13)')
      grad.addColorStop(0.55, 'rgba(72, 34, 78, 0.06)')
      grad.addColorStop(1, 'rgba(0,0,0,0)')
    } else {
      grad.addColorStop(0, 'rgba(235, 168, 92, 0.10)')
      grad.addColorStop(0.5, 'rgba(65, 58, 92, 0.05)')
      grad.addColorStop(1, 'rgba(0,0,0,0)')
    }
    ctx.fillStyle = grad
    ctx.fillRect(x - r, y - r, r * 2, r * 2)
    if (x - r < 0) ctx.fillRect(x - r + 1024, y - r, r * 2, r * 2)
    if (x + r > 1024) ctx.fillRect(x - r - 1024, y - r, r * 2, r * 2)
  }
  ctx.restore()

  // Crisp stars are now rendered via THREE.Points + makeStarSpriteTexture() so zero pixelation!
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.mapping = THREE.EquirectangularReflectionMapping
  return tex
}

export function makeStarSpriteTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = 64
  c.height = 64
  const ctx = c.getContext('2d')!
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 30)
  g.addColorStop(0.0, 'rgba(255,255,255,1)')
  g.addColorStop(0.22, 'rgba(240,248,255,0.92)')
  g.addColorStop(0.5, 'rgba(160,215,255,0.28)')
  g.addColorStop(1.0, 'rgba(0,0,0,0)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, 64, 64)
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

export function makeGlowSpriteTexture(innerHex: string, outerRgba: string): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = 128
  c.height = 128
  const ctx = c.getContext('2d')!
  const g = ctx.createRadialGradient(64, 64, 2, 64, 64, 62)
  g.addColorStop(0.0, innerHex)
  g.addColorStop(0.25, outerRgba)
  g.addColorStop(0.6, 'rgba(255, 140, 52, 0.12)')
  g.addColorStop(1.0, 'rgba(0, 0, 0, 0)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, 128, 128)
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

export function makeMoonTexture(baseHex: string, craterHex: string, seedInit: number): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = 256
  c.height = 128
  const ctx = c.getContext('2d')!
  ctx.fillStyle = baseHex
  ctx.fillRect(0, 0, 256, 128)

  let seed = seedInit
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0
    return seed / 4294967296
  }
  for (let i = 0; i < 38; i++) {
    const x = rand() * 256
    const y = 12 + rand() * 104
    const r = 3 + rand() * 13
    ctx.fillStyle = craterHex
    ctx.globalAlpha = 0.25 + rand() * 0.35
    ctx.beginPath()
    ctx.arc(x, y, r, 0, Math.PI * 2)
    ctx.fill()
    ctx.strokeStyle = 'rgba(255,255,255,0.16)'
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.arc(x - r * 0.1, y - r * 0.1, r, Math.PI * 0.9, Math.PI * 1.9)
    ctx.stroke()
  }
  ctx.globalAlpha = 1

  // Dramatic soft shadow terminator across right hemisphere
  const term = ctx.createLinearGradient(0, 0, 256, 0)
  term.addColorStop(0.0, 'rgba(6, 10, 18, 0.72)')
  term.addColorStop(0.28, 'rgba(6, 10, 18, 0.15)')
  term.addColorStop(0.62, 'rgba(0, 0, 0, 0)')
  term.addColorStop(1.0, 'rgba(6, 10, 18, 0.85)')
  ctx.fillStyle = term
  ctx.fillRect(0, 0, 256, 128)

  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

export function makeGasPlanetTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = 512
  c.height = 256
  const ctx = c.getContext('2d')!
  const grad = ctx.createLinearGradient(0, 0, 0, 256)
  grad.addColorStop(0.0, '#1f364d')
  grad.addColorStop(0.16, '#39617c')
  grad.addColorStop(0.28, '#8faeb8')
  grad.addColorStop(0.38, '#c7b08e')
  grad.addColorStop(0.50, '#5a8098')
  grad.addColorStop(0.62, '#d1a46b')
  grad.addColorStop(0.75, '#466a82')
  grad.addColorStop(0.88, '#28455c')
  grad.addColorStop(1.0, '#162838')
  ctx.fillStyle = grad
  ctx.fillRect(0, 0, 512, 256)

  // Soft zonal cloud bands
  for (let i = 0; i < 36; i++) {
    const y = (i / 36) * 256
    const h = 3 + (i % 4) * 3
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255, 240, 214, 0.14)' : 'rgba(18, 38, 56, 0.18)'
    ctx.fillRect(0, y, 512, h)
  }
  // Subtle storm oval
  const storm = ctx.createRadialGradient(210, 152, 2, 210, 152, 34)
  storm.addColorStop(0, 'rgba(245, 168, 96, 0.65)')
  storm.addColorStop(0.6, 'rgba(196, 110, 68, 0.28)')
  storm.addColorStop(1, 'rgba(0,0,0,0)')
  ctx.fillStyle = storm
  ctx.fillRect(170, 128, 80, 48)

  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

export function makePlanetRingTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = 512
  c.height = 32
  const ctx = c.getContext('2d')!
  ctx.clearRect(0, 0, 512, 32)
  const bands: Array<[number, number, string]> = [
    [0.06, 0.22, 'rgba(162, 216, 238, 0.28)'],
    [0.24, 0.42, 'rgba(224, 210, 184, 0.52)'],
    [0.45, 0.48, 'rgba(0, 0, 0, 0)'], // Cassini-style gap
    [0.50, 0.72, 'rgba(216, 234, 248, 0.62)'],
    [0.75, 0.88, 'rgba(148, 194, 218, 0.34)'],
    [0.91, 0.96, 'rgba(212, 196, 166, 0.22)'],
  ]
  for (const [a, b, col] of bands) {
    ctx.fillStyle = col
    ctx.fillRect(a * 512, 0, (b - a) * 512, 32)
  }
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

