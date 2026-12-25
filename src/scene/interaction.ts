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
  movedDist: number
  initialVal: number
  swipedToggles: Set<number>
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
    window.addEventListener('pointermove', this.onMove)
    window.addEventListener('pointerup', this.onUp)
    window.addEventListener('pointercancel', this.onUp)
  }

  private hitResult(clientX: number, clientY: number): { id: string; point: THREE.Vector3 } | null {
    const rect = this.el.getBoundingClientRect()
    this.ndc.x = ((clientX - rect.left) / rect.width) * 2 - 1
    this.ndc.y = -((clientY - rect.top) / rect.height) * 2 + 1
    this.raycaster.setFromCamera(this.ndc, this.scene.camera)
    const hits = this.raycaster.intersectObjects(this.scene.hitTargets, false)
    if (hits.length === 0) return null

    const hatchProgress = this.engine.getState().hatch.progress
    // When hatch is closed (<0.45), ONLY exterior 'auth-*' controls respond.
    // When open (>=0.45), IGNORE exterior 'auth-*' hitboxes!
    for (const h of hits) {
      const id = h.object.userData.controlId
      if (typeof id !== 'string') continue
      if (hatchProgress < 0.45) {
        if (id.startsWith('auth-')) return { id, point: h.point }
      } else {
        if (!id.startsWith('auth-')) return { id, point: h.point }
      }
    }
    return null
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
    // Intersect pointer ray with the angled 3D plane of the open LeftDoor H-gate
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

  private onDown = (e: PointerEvent): void => {
    this.onFirstGesture()
    const hit = this.hitResult(e.clientX, e.clientY)
    if (!hit) {
      // Allow horizontal swipe on empty canvas to turn pilot head left/center/right
      if (this.engine.getState().hatch.open && !this.scene.isWide()) {
        this.pointers.set(e.pointerId, {
          controlId: 'camera-pan',
          startX: e.clientX,
          startY: e.clientY,
          lastX: e.clientX,
          lastY: e.clientY,
          movedDist: 0,
          initialVal: 0,
          swipedToggles: new Set<number>(),
        })
      }
      return
    }
    const controlId = hit.id

    e.preventDefault()
    try {
      this.el.setPointerCapture(e.pointerId)
    } catch {
      // Ignore synthetic events
    }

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
    if (controlId.startsWith('toggle:')) {
      const idx = Number(controlId.split(':')[1])
      this.engine.flipToggle(idx)
      swipedToggles.add(idx)
    } else if (controlId.startsWith('overhead-toggle:')) {
      const idx = Number(controlId.split(':')[1])
      this.engine.flipOverheadToggle(idx)
    } else if (controlId.startsWith('aux-btn:')) {
      const idx = Number(controlId.split(':')[1])
      this.engine.pressAuxButton(idx)
    } else if (controlId.startsWith('weapon-toggle:')) {
      const idx = Number(controlId.split(':')[1])
      this.engine.flipWeaponToggle(idx)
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
    }

    this.pointers.set(e.pointerId, {
      controlId,
      startX: e.clientX,
      startY: e.clientY,
      lastX: e.clientX,
      lastY: e.clientY,
      movedDist: 0,
      initialVal,
      swipedToggles,
    })
  }

  private onMove = (e: PointerEvent): void => {
    const p = this.pointers.get(e.pointerId)
    if (!p) return

    const dx = e.clientX - p.lastX
    const dy = e.clientY - p.lastY
    p.lastX = e.clientX
    p.lastY = e.clientY
    p.movedDist += Math.hypot(dx, dy)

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
      this.engine.spinRevolver((dx - dy * 0.7) * 0.045)
    }
  }

  private onUp = (e: PointerEvent): void => {
    const p = this.pointers.get(e.pointerId)
    if (!p) return
    this.pointers.delete(e.pointerId)

    const isTap = p.movedDist < 16

    if (p.controlId === 'camera-pan') {
      const dx = e.clientX - p.startX
      const dy = e.clientY - p.startY
      const cur = this.scene.getDeck()
      if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.1) {
        if (dx > 0) {
          this.scene.setDeck(cur === 'right' ? 'center' : 'left')
        } else {
          this.scene.setDeck(cur === 'left' ? 'center' : 'right')
        }
        this.onDeckChange?.()
      } else if (Math.abs(dy) > 48 && Math.abs(dy) > Math.abs(dx) * 1.1) {
        if (dy > 0) {
          // Swipe down -> tilt head UP toward Overhead Canopy (or back to center from down)
          this.scene.setDeck(cur === 'down' ? 'center' : 'up')
        } else {
          // Swipe up -> tilt head DOWN toward Footwell Pedals (or back to center from up)
          this.scene.setDeck(cur === 'up' ? 'center' : 'down')
        }
        this.onDeckChange?.()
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
    } else if (p.controlId === 'revolver-cylinder' && isTap) {
      const s = this.engine.getState()
      if (s.revolver.open) this.engine.loadRevolverRound()
      else this.engine.spinRevolver(1)
    }
  }

  dispose(): void {
    this.el.removeEventListener('pointerdown', this.onDown)
    window.removeEventListener('pointermove', this.onMove)
    window.removeEventListener('pointerup', this.onUp)
    window.removeEventListener('pointercancel', this.onUp)
  }
}
