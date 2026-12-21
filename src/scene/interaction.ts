import * as THREE from 'three'
import type { CockpitEngine } from '../core/engine.ts'
import type { CoreId } from '../core/types.ts'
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

export class CockpitInteraction {
  private raycaster = new THREE.Raycaster()
  private ndc = new THREE.Vector2()
  private pointers = new Map<number, ActivePointer>()
  private scene: CockpitScene
  private engine: CockpitEngine
  private onFirstGesture: () => void
  private el: HTMLElement

  constructor(scene: CockpitScene, engine: CockpitEngine, onFirstGesture: () => void) {
    this.scene = scene
    this.engine = engine
    this.onFirstGesture = onFirstGesture
    this.el = scene.renderer.domElement

    this.el.addEventListener('pointerdown', this.onDown)
    window.addEventListener('pointermove', this.onMove)
    window.addEventListener('pointerup', this.onUp)
    window.addEventListener('pointercancel', this.onUp)
  }

  private hitTest(clientX: number, clientY: number): string | null {
    const rect = this.el.getBoundingClientRect()
    this.ndc.x = ((clientX - rect.left) / rect.width) * 2 - 1
    this.ndc.y = -((clientY - rect.top) / rect.height) * 2 + 1
    this.raycaster.setFromCamera(this.ndc, this.scene.camera)
    const hits = this.raycaster.intersectObjects(this.scene.hitTargets, false)
    if (hits.length === 0) return null
    const id = hits[0].object.userData.controlId
    return typeof id === 'string' ? id : null
  }

  private onDown = (e: PointerEvent): void => {
    this.onFirstGesture()
    const controlId = this.hitTest(e.clientX, e.clientY)
    if (!controlId) return

    e.preventDefault()
    try {
      this.el.setPointerCapture(e.pointerId)
    } catch {
      // Ignore synthetic events
    }

    const s = this.engine.getState()
    let initialVal = 0
    if (controlId === 'throttle:L') initialVal = s.throttleL
    else if (controlId === 'throttle:R') initialVal = s.throttleR
    else if (controlId === 'pressure') initialVal = s.pressure.value

    const swipedToggles = new Set<number>()
    if (controlId.startsWith('toggle:')) {
      const idx = Number(controlId.split(':')[1])
      this.engine.flipToggle(idx)
      swipedToggles.add(idx)
    } else if (controlId === 'smash-glass') {
      if (s.smashGlass.shattered) {
        this.engine.pressOverride()
      } else {
        this.engine.hitGlass()
      }
    } else if (controlId === 'core-lock') {
      this.engine.toggleCoreLock()
    } else if (controlId === 'ignition') {
      // Smart 2-step tap: open cover first, then toggle ignition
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
      // Horizontal swipe flips neighboring toggles smoothly in sequence!
      const over = this.hitTest(e.clientX, e.clientY)
      if (over && over.startsWith('toggle:')) {
        const idx = Number(over.split(':')[1])
        if (!p.swipedToggles.has(idx)) {
          p.swipedToggles.add(idx)
          this.engine.flipToggle(idx)
        }
      }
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
    }
  }

  private onUp = (e: PointerEvent): void => {
    const p = this.pointers.get(e.pointerId)
    if (!p) return
    this.pointers.delete(e.pointerId)

    const isTap = p.movedDist < 16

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
    } else if (p.controlId === 'shift') {
      if (isTap) {
        this.engine.stepShiftGate(1)
      } else {
        const dy = e.clientY - p.startY
        if (Math.abs(dy) > 18) this.engine.stepShiftGate(dy < 0 ? 1 : -1)
      }
    } else if (p.controlId === 'dial' && isTap) {
      // Friendly tap nudge toward lock or slight step
      const s = this.engine.getState()
      this.engine.setDialFreq((s.dial.freq + 0.08) % 1)
    } else if (p.controlId === 'crank' && isTap) {
      // Tap gives a brisk quarter-turn spin
      this.engine.spinCrank(Math.PI * 0.75)
    } else if (p.controlId === 'throttle:L' && isTap) {
      const s = this.engine.getState()
      this.engine.setThrottle(s.throttleL < 0.5 ? 0.8 : 0, s.throttleR)
    } else if (p.controlId === 'throttle:R' && isTap) {
      const s = this.engine.getState()
      this.engine.setThrottle(s.throttleL, s.throttleR < 0.5 ? 0.8 : 0)
    } else if (p.controlId === 'pressure' && isTap) {
      this.engine.setPressure(0.65)
    }
  }

  dispose(): void {
    this.el.removeEventListener('pointerdown', this.onDown)
    window.removeEventListener('pointermove', this.onMove)
    window.removeEventListener('pointerup', this.onUp)
    window.removeEventListener('pointercancel', this.onUp)
  }
}
