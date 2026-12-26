import * as THREE from 'three'
import type { CockpitEngine } from '../core/engine.ts'
import type { CoreId, GearPosition } from '../core/types.ts'
import type { CockpitScene } from './cockpitScene.ts'

interface ActivePointer {
  controlId: string
  startX: number
  startY: number
  lastX: number
  lastY: number
  lastTime: number
  movedDist: number
  initialVal: number
  pendingTap: boolean
  spinVelEma: number
  swipedToggles: Set<number>
}

const TAP_DRAG_THRESHOLD = 11

const IMMEDIATE_DRAG_EXACT = new Set([
  'pressure',
  'dial',
  'crank',
  'gear-stick',
  'sword',
  'limiter',
  'hyperdrive',
  'revolver-cylinder',
  'visor',
  'vent',
  'yoke-stick',
  'rear-valve',
])

function isImmediateDragControl(id: string): boolean {
  return (
    IMMEDIATE_DRAG_EXACT.has(id) ||
    id.startsWith('throttle:') ||
    id.startsWith('power-dist:') ||
    id.startsWith('overhead-knob:') ||
    id.startsWith('toggle:') ||
    id.startsWith('patch-jack:')
  )
}

function isIndependentMultiTouch(id: string): boolean {
  return id.startsWith('yoke-fire:') || id.startsWith('throttle:')
}

function resolveGearFromLocalPoint(lx: number, ly: number): GearPosition {
  const col = lx < -0.3 ? -1 : lx > 0.3 ? 1 : 0
  if (Math.abs(ly) < 0.24) return 'N'
  if (ly >= 0) return col === -1 ? '1' : col === 0 ? '3' : '5'
  return col === -1 ? '2' : col === 0 ? '4' : 'R'
}

export class CockpitInteraction {
  private raycaster = new THREE.Raycaster()
  private ndc = new THREE.Vector2()
  private tmpVec = new THREE.Vector3()
  private tmpNormal = new THREE.Vector3()
  private tmpQuat = new THREE.Quaternion()
  private tmpOrigin = new THREE.Vector3()
  private tmpPlane = new THREE.Plane()
  private pointers = new Map<number, ActivePointer>()
  private pinchActive = false
  private lastPinchDist = 0
  private lastPinchMidX = 0
  private lastPinchMidY = 0
  private scene: CockpitScene
  private engine: CockpitEngine
  private onFirstGesture: () => void
  private onDeckChange?: () => void
  private el: HTMLElement

  constructor(
    scene: CockpitScene,
    engine: CockpitEngine,
    onFirstGesture: () => void,
    onDeckChange?: () => void,
  ) {
    this.scene = scene
    this.engine = engine
    this.onFirstGesture = onFirstGesture
    this.onDeckChange = onDeckChange
    this.el = scene.renderer.domElement

    this.el.addEventListener('pointerdown', this.onDown)
    this.el.addEventListener('wheel', this.onWheel, { passive: false })
    this.el.addEventListener('contextmenu', this.onContextMenu)
    window.addEventListener('pointermove', this.onMove)
    window.addEventListener('pointerup', this.onUp)
    window.addEventListener('pointercancel', this.onUp)
  }

  private onContextMenu = (e: MouseEvent): void => {
    e.preventDefault()
  }

  private onWheel = (e: WheelEvent): void => {
    e.preventDefault()
    this.onFirstGesture()
    if (e.deltaY === 0) return
    if (e.shiftKey) {
      this.scene.elevateCamera(-Math.sign(e.deltaY) * 0.28)
      return
    }
    this.scene.zoomCamera(1 + Math.sign(e.deltaY) * 0.09)
  }

  private hitResult(clientX: number, clientY: number): { id: string; point: THREE.Vector3 } | null {
    const rect = this.el.getBoundingClientRect()
    this.ndc.x = ((clientX - rect.left) / rect.width) * 2 - 1
    this.ndc.y = -((clientY - rect.top) / rect.height) * 2 + 1
    this.raycaster.setFromCamera(this.ndc, this.scene.camera)
    const hits = this.raycaster.intersectObjects(this.scene.hitTargets, false)
    if (hits.length === 0) return null

    const isVisibleChain = (obj: THREE.Object3D): boolean => {
      let cur: THREE.Object3D | null = obj
      while (cur) {
        if (!cur.visible) return false
        cur = cur.parent
      }
      return true
    }

    const hatchProgress = this.engine.getState().hatch.progress
    // When hatch is closed (<0.45), ONLY exterior 'auth-*' controls respond.
    // When open (>=0.45), IGNORE exterior 'auth-*' hitboxes!
    let firstValid: { id: string; point: THREE.Vector3 } | null = null
    for (const h of hits) {
      if (!isVisibleChain(h.object)) continue
      const id = h.object.userData.controlId
      if (typeof id !== 'string') continue
      if (hatchProgress < 0.45) {
        if (id.startsWith('auth-')) return { id, point: h.point }
      } else if (!id.startsWith('auth-')) {
        // Always prioritize thumb-fire buttons over flight stick body so rapid shots never miss!
        if (id === 'yoke-fire:L' || id === 'yoke-fire:R') return { id, point: h.point }
        if (!firstValid) firstValid = { id, point: h.point }
      }
    }
    return firstValid
  }

  private hitTest(clientX: number, clientY: number): string | null {
    return this.hitResult(clientX, clientY)?.id ?? null
  }

  private worldToGearLocal(clientX: number, clientY: number): { lx: number; ly: number } {
    const gateObj = this.scene.leftDoor.gearGateLocal
    gateObj.updateWorldMatrix(true, false)
    const hit = this.hitResult(clientX, clientY)
    if (hit && hit.id === 'gear-stick') {
      this.tmpVec.copy(hit.point)
      gateObj.worldToLocal(this.tmpVec)
      return { lx: this.tmpVec.x, ly: this.tmpVec.y }
    }
    const rect = this.el.getBoundingClientRect()
    this.ndc.x = ((clientX - rect.left) / rect.width) * 2 - 1
    this.ndc.y = -((clientY - rect.top) / rect.height) * 2 + 1
    this.raycaster.setFromCamera(this.ndc, this.scene.camera)
    gateObj.getWorldPosition(this.tmpOrigin)
    gateObj.getWorldQuaternion(this.tmpQuat)
    this.tmpNormal.set(0, 0, 1).applyQuaternion(this.tmpQuat)
    this.tmpPlane.setFromNormalAndCoplanarPoint(this.tmpNormal, this.tmpOrigin)
    if (this.raycaster.ray.intersectPlane(this.tmpPlane, this.tmpVec)) {
      gateObj.worldToLocal(this.tmpVec)
      return { lx: this.tmpVec.x, ly: this.tmpVec.y }
    }
    return { lx: 0, ly: 0 }
  }

  private initPinchFromActivePointers(): void {
    const arr = Array.from(this.pointers.values())
    if (arr.length < 2) return
    const p1 = arr[0]
    const p2 = arr[1]
    this.pinchActive = true
    this.lastPinchDist = Math.max(12, Math.hypot(p2.lastX - p1.lastX, p2.lastY - p1.lastY))
    this.lastPinchMidX = (p1.lastX + p2.lastX) * 0.5
    this.lastPinchMidY = (p1.lastY + p2.lastY) * 0.5
    for (const p of arr) {
      p.pendingTap = false
      p.controlId = 'camera-look'
    }
  }

  private executeTapControl(controlId: string): void {
    if (controlId.startsWith('auth-key:')) {
      this.engine.pressAuthKey(controlId.slice(9))
      return
    }
    if (controlId === 'auth-retina') {
      this.engine.startRetinaScan()
      return
    }
    if (controlId === 'auth-sigil') {
      this.engine.insertSigil()
      return
    }

    const s = this.engine.getState()
    if (controlId.startsWith('overhead-toggle:')) {
      this.engine.flipOverheadToggle(Number(controlId.split(':')[1]))
    } else if (controlId.startsWith('overhead-plug:')) {
      this.engine.toggleOverheadPlug(Number(controlId.split(':')[1]))
    } else if (controlId.startsWith('weapon-toggle:')) {
      this.engine.flipWeaponToggle(Number(controlId.split(':')[1]))
    } else if (controlId === 'cannon-fire') {
      this.engine.fireCannon()
    } else if (controlId === 'pedal:L') {
      this.engine.pressPedal('L')
    } else if (controlId === 'pedal:R') {
      this.engine.pressPedal('R')
    } else if (controlId === 'smash-glass') {
      if (s.smashGlass.shattered) {
        this.engine.pressOverride()
      } else {
        this.engine.hitGlass()
      }
    } else if (controlId === 'core-lock') {
      this.engine.toggleCoreLock()
    } else if (controlId === 'ignition') {
      if (!s.safetyCoverOpen) {
        this.engine.setSafetyCover(true)
      } else {
        this.engine.setIgnition(!s.ignitionToggle)
      }
    } else if (controlId === 'fuse') {
      this.engine.interactFuse()
    } else if (controlId === 'cable') {
      this.engine.toggleCable()
    } else if (controlId === 'core-slot') {
      if (s.coreSlot.insertedCoreId) {
        if (!s.coreSlot.locked) {
          this.engine.ejectCore()
        } else {
          this.engine.setCoreLocked(false)
        }
      }
    } else if (controlId === 'revolver-swing') {
      this.engine.toggleRevolverOpen()
    } else if (controlId === 'revolver-ammo') {
      this.engine.loadRevolverRound()
    } else if (controlId === 'revolver-fire') {
      this.engine.fireRevolver()
    } else if (controlId === 'rear-shield') {
      this.engine.toggleRearShield()
    }
  }

  private onDown = (e: PointerEvent): void => {
    this.onFirstGesture()
    e.preventDefault()
    try {
      this.el.setPointerCapture(e.pointerId)
    } catch {
      // Ignore synthetic events
    }

    const now = performance.now()
    // Non-left mouse button always pans/elevates the free camera
    if (e.pointerType === 'mouse' && e.button !== 0) {
      this.pointers.set(e.pointerId, {
        controlId: 'camera-look',
        startX: e.clientX,
        startY: e.clientY,
        lastX: e.clientX,
        lastY: e.clientY,
        lastTime: now,
        movedDist: 0,
        initialVal: 0,
        pendingTap: false,
        spinVelEma: 0,
        swipedToggles: new Set<number>(),
      })
      return
    }

    const hit = this.hitResult(e.clientX, e.clientY)

    // Allow dual-thumb firing (yoke-fire:L/R) & twin throttles independently without triggering pinch-pan!
    if (this.pointers.size >= 1) {
      const existing = Array.from(this.pointers.values())
      const allowMulti =
        hit !== null &&
        isIndependentMultiTouch(hit.id) &&
        existing.every((ep) => isIndependentMultiTouch(ep.controlId))

      if (!allowMulti) {
        this.pointers.set(e.pointerId, {
          controlId: 'camera-look',
          startX: e.clientX,
          startY: e.clientY,
          lastX: e.clientX,
          lastY: e.clientY,
          lastTime: now,
          movedDist: 0,
          initialVal: 0,
          pendingTap: false,
          spinVelEma: 0,
          swipedToggles: new Set<number>(),
        })
        if (this.pointers.size === 2) {
          this.initPinchFromActivePointers()
        }
        return
      }
    }

    if (!hit) {
      this.pointers.set(e.pointerId, {
        controlId: 'camera-look',
        startX: e.clientX,
        startY: e.clientY,
        lastX: e.clientX,
        lastY: e.clientY,
        lastTime: now,
        movedDist: 0,
        initialVal: 0,
        pendingTap: false,
        spinVelEma: 0,
        swipedToggles: new Set<number>(),
      })
      return
    }

    const controlId = hit.id

    // Instant thumb-trigger firing on Starfighter Flight Yoke!
    if (controlId === 'yoke-fire:L' || controlId === 'yoke-fire:R') {
      this.engine.fireYoke(controlId === 'yoke-fire:L' ? 'L' : 'R')
      this.pointers.set(e.pointerId, {
        controlId,
        startX: e.clientX,
        startY: e.clientY,
        lastX: e.clientX,
        lastY: e.clientY,
        lastTime: now,
        movedDist: 0,
        initialVal: 0,
        pendingTap: false,
        spinVelEma: 0,
        swipedToggles: new Set<number>(),
      })
      return
    }

    const s = this.engine.getState()
    let initialVal = 0
    if (controlId === 'throttle:L') initialVal = s.throttleL
    else if (controlId === 'throttle:R') initialVal = s.throttleR
    else if (controlId === 'pressure') initialVal = s.pressure.value
    else if (controlId === 'sword') initialVal = s.sword.depth
    else if (controlId === 'limiter') initialVal = s.limiter.pull
    else if (controlId === 'hyperdrive') initialVal = s.hyperdrive.lever
    else if (controlId.startsWith('power-dist:')) {
      const idx = Number(controlId.split(':')[1])
      initialVal = s.powerDist[idx] ?? 0.5
    }

    const swipedToggles = new Set<number>()
    let pendingTap = false
    if (controlId.startsWith('toggle:')) {
      const idx = Number(controlId.split(':')[1])
      this.engine.flipToggle(idx)
      swipedToggles.add(idx)
    } else if (!isImmediateDragControl(controlId) && !controlId.startsWith('core-rack:')) {
      pendingTap = true
    }

    this.pointers.set(e.pointerId, {
      controlId,
      startX: e.clientX,
      startY: e.clientY,
      lastX: e.clientX,
      lastY: e.clientY,
      lastTime: now,
      movedDist: 0,
      initialVal,
      pendingTap,
      spinVelEma: 0,
      swipedToggles,
    })
  }

  private onMove = (e: PointerEvent): void => {
    const p = this.pointers.get(e.pointerId)
    if (!p) return

    const now = performance.now()
    const dt = Math.max(0.008, (now - p.lastTime) / 1000)
    const dx = e.clientX - p.lastX
    const dy = e.clientY - p.lastY
    p.lastX = e.clientX
    p.lastY = e.clientY
    p.lastTime = now
    p.movedDist += Math.hypot(dx, dy)

    // 2-finger pinch-zoom + horizontal yaw pan + vertical camera elevation!
    if (this.pinchActive && this.pointers.size >= 2) {
      const arr = Array.from(this.pointers.values())
      const p1 = arr[0]
      const p2 = arr[1]
      const dist = Math.max(12, Math.hypot(p2.lastX - p1.lastX, p2.lastY - p1.lastY))
      const midX = (p1.lastX + p2.lastX) * 0.5
      const midY = (p1.lastY + p2.lastY) * 0.5
      const ratio = this.lastPinchDist / dist
      const mdx = midX - this.lastPinchMidX
      const mdy = midY - this.lastPinchMidY
      this.lastPinchDist = dist
      this.lastPinchMidX = midX
      this.lastPinchMidY = midY
      this.scene.zoomCamera(ratio)
      this.scene.panCamera(-mdx * 0.0028, 0, false)
      this.scene.elevateCamera(mdy * 0.011)
      this.onDeckChange?.()
      return
    }

    // Deferred tap converts smoothly into free-camera look on drag!
    if (p.pendingTap && p.movedDist > TAP_DRAG_THRESHOLD) {
      p.pendingTap = false
      p.controlId = 'camera-look'
    }

    if (p.controlId === 'camera-look') {
      if (e.shiftKey) {
        this.scene.panCamera(-dx * 0.0032, 0, false)
        this.scene.elevateCamera(dy * 0.012)
      } else {
        this.scene.panCamera(-dx * 0.0032, dy * 0.0032, true)
      }
      this.onDeckChange?.()
      return
    }

    if (p.pendingTap) return

    const s = this.engine.getState()

    if (p.controlId.startsWith('toggle:')) {
      const over = this.hitTest(e.clientX, e.clientY)
      if (over && over.startsWith('toggle:')) {
        const idx = Number(over.split(':')[1])
        if (!p.swipedToggles.has(idx)) {
          p.swipedToggles.add(idx)
          this.engine.flipToggle(idx)
        }
      }
    } else if (p.controlId.startsWith('patch-jack:')) {
      // Allow dragging cleanly from jack to jack; fall back to camera-look only if pulled far off bay
      if (p.movedDist > 22) {
        const over = this.hitTest(e.clientX, e.clientY)
        if (!over || !over.startsWith('patch-jack:')) {
          const distFromBay = Math.hypot(e.clientX - p.startX, e.clientY - p.startY)
          if (distFromBay > 150) {
            p.controlId = 'camera-look'
          }
        }
      }
    } else if (p.controlId === 'yoke-stick') {
      const pitch = THREE.MathUtils.clamp(-(e.clientY - p.startY) / 80, -1, 1)
      const roll = THREE.MathUtils.clamp((e.clientX - p.startX) / 80, -1, 1)
      this.engine.setYokeDrag(pitch, roll)
    } else if (p.controlId === 'limiter') {
      if (!s.limiter.unlocked) {
        this.engine.twistLimiter((dx - dy * 0.35) * 0.0085)
      } else {
        const pullDelta = (e.clientY - p.startY) / 95
        this.engine.pullLimiter(p.initialVal + pullDelta)
      }
    } else if (p.controlId === 'hyperdrive') {
      const delta = -(e.clientY - p.startY) / 85
      this.engine.setHyperdriveLever(p.initialVal + delta)
    } else if (p.controlId.startsWith('overhead-knob:')) {
      const idx = Number(p.controlId.split(':')[1])
      this.engine.rotateOverheadKnob(idx, (dx - dy * 0.5) * 0.006)
    } else if (p.controlId.startsWith('power-dist:')) {
      const idx = Number(p.controlId.split(':')[1])
      const delta = -(e.clientY - p.startY) / 88
      this.engine.setPowerDist(idx, p.initialVal + delta)
    } else if (p.controlId === 'throttle:L') {
      const delta = -(e.clientY - p.startY) / 90
      this.engine.setThrottle(p.initialVal + delta, s.throttleR)
    } else if (p.controlId === 'throttle:R') {
      const delta = -(e.clientY - p.startY) / 90
      this.engine.setThrottle(s.throttleL, p.initialVal + delta)
    } else if (p.controlId === 'pressure') {
      const delta = -(e.clientY - p.startY) / 88
      this.engine.setPressure(p.initialVal + delta)
    } else if (p.controlId === 'dial') {
      this.engine.rotateDial((dx - dy * 0.6) * 0.028)
    } else if (p.controlId === 'crank') {
      this.engine.spinCrank((dx - dy * 0.85) * 0.048)
    } else if (p.controlId === 'visor') {
      const dragY = e.clientY - p.startY
      if (dragY > 28) this.engine.setVisorDeployed(true)
      else if (dragY < -28) this.engine.setVisorDeployed(false)
    } else if (p.controlId === 'vent') {
      const pull = Math.max(0, Math.min(1, (e.clientY - p.startY) / 60))
      this.engine.setVentPull(pull)
    } else if (p.controlId === 'gear-stick') {
      if (p.movedDist > 8) {
        const { lx, ly } = this.worldToGearLocal(e.clientX, e.clientY)
        this.engine.dragGearStick(
          THREE.MathUtils.clamp(lx / 0.5, -1, 1),
          THREE.MathUtils.clamp(ly / 0.5, -1, 1),
        )
      }
    } else if (p.controlId === 'sword') {
      if (p.movedDist > 10) {
        const dragDelta = (e.clientY - p.startY) / 130
        this.engine.setSwordDrag(p.initialVal + dragDelta)
      }
    } else if (p.controlId === 'revolver-cylinder') {
      const deltaRad = (dx - dy * 0.7) * 0.048
      const instVel = deltaRad / dt
      p.spinVelEma = p.spinVelEma * 0.55 + instVel * 0.45
      this.engine.spinRevolver(deltaRad, THREE.MathUtils.clamp(p.spinVelEma, -60, 60))
    } else if (p.controlId === 'rear-valve') {
      this.engine.turnRearValve((dx - dy * 0.6) * 0.036)
    }
  }

  private onUp = (e: PointerEvent): void => {
    const p = this.pointers.get(e.pointerId)
    if (!p) return
    this.pointers.delete(e.pointerId)

    if (this.pinchActive) {
      if (this.pointers.size < 2) {
        this.pinchActive = false
      }
      return
    }

    if (p.controlId === 'camera-look') {
      this.onDeckChange?.()
      return
    }

    if (p.controlId === 'yoke-stick') {
      this.engine.releaseYokeDrag()
      return
    }

    if (p.controlId.startsWith('yoke-fire:')) {
      return
    }

    const isTap = p.movedDist <= TAP_DRAG_THRESHOLD
    if (p.pendingTap) {
      if (isTap) {
        this.onFirstGesture()
        this.executeTapControl(p.controlId)
      }
      return
    }

    if (p.controlId.startsWith('patch-jack:')) {
      const startJack = Number(p.controlId.split(':')[1])
      if (isTap) {
        this.engine.interactPatchJack(startJack)
      } else {
        const over = this.hitTest(e.clientX, e.clientY)
        if (over && over.startsWith('patch-jack:')) {
          const endJack = Number(over.split(':')[1])
          if (endJack !== startJack) {
            this.engine.connectPatchJacks(startJack, endJack)
          }
        }
      }
      return
    }

    if (p.controlId === 'limiter' && isTap) {
      this.engine.interactLimiter()
      return
    }
    if (p.controlId === 'hyperdrive' && isTap) {
      this.engine.toggleHyperdrive()
      return
    }
    if (p.controlId.startsWith('overhead-knob:') && isTap) {
      const idx = Number(p.controlId.split(':')[1])
      this.engine.rotateOverheadKnob(idx, 0.15)
      return
    }
    if (p.controlId.startsWith('power-dist:') && isTap) {
      const idx = Number(p.controlId.split(':')[1])
      const curVal = this.engine.getState().powerDist[idx] ?? 0.5
      this.engine.setPowerDist(idx, curVal > 0.75 ? 0.25 : curVal + 0.3)
      return
    }

    if (p.controlId.startsWith('core-rack:')) {
      const coreId = p.controlId.split(':')[1] as CoreId
      const over = this.hitTest(e.clientX, e.clientY)
      if (isTap || over === 'core-slot') {
        this.engine.insertCore(coreId)
      }
    } else if (p.controlId === 'visor' && isTap) {
      this.engine.toggleVisor()
    } else if (p.controlId === 'vent' && isTap) {
      this.engine.pullVent()
    } else if (p.controlId === 'dial' && isTap) {
      const s = this.engine.getState()
      this.engine.setDialFreq((s.dial.freq + 0.08) % 1)
    } else if (p.controlId === 'crank' && isTap) {
      this.engine.spinCrank(Math.PI * 0.75)
    } else if (p.controlId === 'throttle:L' && isTap) {
      const s = this.engine.getState()
      this.engine.setThrottle(s.throttleL < 0.5 ? 0.8 : 0, s.throttleR)
    } else if (p.controlId === 'throttle:R' && isTap) {
      const s = this.engine.getState()
      this.engine.setThrottle(s.throttleL, s.throttleR < 0.5 ? 0.8 : 0)
    } else if (p.controlId === 'pressure' && isTap) {
      this.engine.setPressure(0.65)
    } else if (p.controlId === 'gear-stick') {
      if (isTap) {
        const { lx, ly } = this.worldToGearLocal(e.clientX, e.clientY)
        this.engine.setGear(resolveGearFromLocalPoint(lx, ly))
      } else {
        this.engine.releaseGearStick()
      }
    } else if (p.controlId === 'sword') {
      if (isTap) {
        const s = this.engine.getState()
        if (s.sword.locked) this.engine.drawSword()
        else this.engine.insertSword()
      } else {
        this.engine.releaseSwordDrag()
      }
    } else if (p.controlId === 'rear-valve' && isTap) {
      this.engine.turnRearValve(Math.PI * 0.85)
    } else if (p.controlId === 'revolver-cylinder') {
      const s = this.engine.getState()
      if (isTap) {
        if (Math.abs(s.revolver.spinVelocity) > 6) {
          this.engine.brakeRevolver()
        } else if (s.revolver.open) {
          this.engine.loadRevolverRound()
        } else {
          this.engine.spinRevolver(0.45, 26)
        }
      } else if (Math.abs(p.spinVelEma) > 2) {
        this.engine.spinRevolver(0, THREE.MathUtils.clamp(p.spinVelEma * 1.15, -64, 64))
      }
    }
  }

  dispose(): void {
    this.el.removeEventListener('pointerdown', this.onDown)
    this.el.removeEventListener('wheel', this.onWheel)
    this.el.removeEventListener('contextmenu', this.onContextMenu)
    window.removeEventListener('pointermove', this.onMove)
    window.removeEventListener('pointerup', this.onUp)
    window.removeEventListener('pointercancel', this.onUp)
  }
}
