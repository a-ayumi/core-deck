import { CORES } from '../core/constants.ts'
import type { CockpitEvent, CockpitState } from '../core/types.ts'

export class SoundEngine {
  private ctx: AudioContext | null = null
  private masterGain: GainNode | null = null
  private noiseBuffer: AudioBuffer | null = null
  private humOsc: OscillatorNode | null = null
  private humSubOsc: OscillatorNode | null = null
  private humGain: GainNode | null = null
  private humFilter: BiquadFilterNode | null = null
  private spinnerFilter: BiquadFilterNode | null = null
  private spinnerNoiseGain: GainNode | null = null
  private spinnerToneOsc: OscillatorNode | null = null
  private spinnerToneGain: GainNode | null = null
  private muted = false
  private hapticsEnabled = true
  private lastHapticMs = 0
  private lastSpinTickMs = 0
  private iosHapticLabel: HTMLLabelElement | null = null
  private standbyStep = 0
  private lastStandbyStep = -1
  private klaxonAccum = 0

  unlock(): void {
    if (typeof window === 'undefined') return
    try {
      const nav = navigator as unknown as { audioSession?: { type: string } }
      if (nav.audioSession && nav.audioSession.type !== 'playback') {
        nav.audioSession.type = 'playback'
      }
    } catch {
      // Ignore unsupported audioSession API
    }
    if (!this.ctx) {
      const AC =
        window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
      if (!AC) return
      try {
        this.ctx = new AC()
        const comp = this.ctx.createDynamicsCompressor()
        comp.threshold.value = -14
        comp.knee.value = 12
        comp.ratio.value = 6
        comp.attack.value = 0.003
        comp.release.value = 0.12

        const bassBoost = this.ctx.createBiquadFilter()
        bassBoost.type = 'lowshelf'
        bassBoost.frequency.value = 140
        bassBoost.gain.value = 6.0

        const master = this.ctx.createGain()
        master.gain.value = 1.65
        master.connect(bassBoost)
        bassBoost.connect(comp)
        comp.connect(this.ctx.destination)
        this.masterGain = master

        this.buildNoiseBuffer()
        this.buildHumChain()
        this.buildSpinnerChain()
      } catch {
        this.ctx = null
        this.masterGain = null
      }
    }
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {})
      }
      try {
        // Silent 1-sample buffer forces iOS Safari audio unlock on gesture
        const b = this.ctx.createBuffer(1, 1, this.ctx.sampleRate)
        const s = this.ctx.createBufferSource()
        s.buffer = b
        s.connect(this.ctx.destination)
        s.start(0)
      } catch {
        // Ignore
      }
    }
  }

  setMuted(muted: boolean): void {
    this.muted = muted
    if (this.ctx) {
      if (this.humGain) {
        this.humGain.gain.setTargetAtTime(muted ? 0 : 0.04, this.ctx.currentTime, 0.05)
      }
      if (muted) {
        this.spinnerNoiseGain?.gain.setTargetAtTime(0, this.ctx.currentTime, 0.03)
        this.spinnerToneGain?.gain.setTargetAtTime(0, this.ctx.currentTime, 0.03)
      }
    }
  }

  setHapticsEnabled(enabled: boolean): void {
    this.hapticsEnabled = enabled
  }

  private ensureIosHapticLabel(): HTMLLabelElement | null {
    if (typeof document === 'undefined') return null
    if (this.iosHapticLabel) return this.iosHapticLabel
    try {
      const label = document.createElement('label')
      label.setAttribute('aria-hidden', 'true')
      label.style.cssText = 'position:fixed;left:-9999px;top:-9999px;opacity:0;pointer-events:none;'
      const input = document.createElement('input')
      input.type = 'checkbox'
      input.setAttribute('switch', '')
      label.appendChild(input)
      document.body.appendChild(label)
      this.iosHapticLabel = label
      return label
    } catch {
      return null
    }
  }

  private vibrate(pattern: number | number[]): void {
    if (!this.hapticsEnabled) return
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        navigator.vibrate(pattern)
        return
      }
      // iOS Safari 17.4+ Taptic Engine fallback via hidden switch checkbox
      const nowMs = performance.now()
      if (nowMs - this.lastHapticMs >= 36) {
        const label = this.ensureIosHapticLabel()
        if (label) {
          this.lastHapticMs = nowMs
          label.click()
        }
      }
    } catch {
      // Ignore on unsupported browsers
    }
  }

  private buildNoiseBuffer(): void {
    if (!this.ctx) return
    const length = Math.floor(this.ctx.sampleRate * 1.4)
    const buffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate)
    const data = buffer.getChannelData(0)
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1
    }
    this.noiseBuffer = buffer
  }

  private buildHumChain(): void {
    if (!this.ctx || !this.masterGain) return
    const osc = this.ctx.createOscillator()
    const sub = this.ctx.createOscillator()
    const filter = this.ctx.createBiquadFilter()
    const gain = this.ctx.createGain()

    osc.type = 'sawtooth'
    osc.frequency.value = 46
    sub.type = 'sine'
    sub.frequency.value = 28

    filter.type = 'lowpass'
    filter.frequency.value = 110
    filter.Q.value = 3.2

    gain.gain.value = 0

    osc.connect(filter)
    sub.connect(filter)
    filter.connect(gain)
    gain.connect(this.masterGain)

    osc.start()
    sub.start()

    this.humOsc = osc
    this.humSubOsc = sub
    this.humFilter = filter
    this.humGain = gain
  }

  private buildSpinnerChain(): void {
    if (!this.ctx || !this.noiseBuffer || !this.masterGain) return
    const src = this.ctx.createBufferSource()
    src.buffer = this.noiseBuffer
    src.loop = true

    const filter = this.ctx.createBiquadFilter()
    filter.type = 'bandpass'
    filter.Q.value = 4.2
    filter.frequency.value = 2200

    const nGain = this.ctx.createGain()
    nGain.gain.value = 0

    src.connect(filter)
    filter.connect(nGain)
    nGain.connect(this.masterGain)
    src.start()

    const osc = this.ctx.createOscillator()
    osc.type = 'sine'
    osc.frequency.value = 1200

    const tGain = this.ctx.createGain()
    tGain.gain.value = 0

    osc.connect(tGain)
    tGain.connect(this.masterGain)
    osc.start()

    this.spinnerFilter = filter
    this.spinnerNoiseGain = nGain
    this.spinnerToneOsc = osc
    this.spinnerToneGain = tGain
  }

  private tone(
    freq: number,
    endFreq: number,
    duration: number,
    type: OscillatorType,
    volume: number,
    delay = 0,
  ): void {
    if (this.muted) return
    if (!this.ctx) this.unlock()
    if (!this.ctx || !this.masterGain) return
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {})
    }
    const now = this.ctx.currentTime + delay
    const osc = this.ctx.createOscillator()
    const g = this.ctx.createGain()
    osc.type = type
    osc.frequency.setValueAtTime(Math.max(20, freq), now)
    if (endFreq !== freq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration)
    }
    g.gain.setValueAtTime(0.0001, now)
    g.gain.linearRampToValueAtTime(volume, now + Math.min(0.012, duration * 0.2))
    g.gain.exponentialRampToValueAtTime(0.0001, now + duration)
    osc.connect(g)
    g.connect(this.masterGain)
    osc.start(now)
    osc.stop(now + duration + 0.02)
  }

  private noise(
    duration: number,
    filterType: BiquadFilterType,
    freqStart: number,
    freqEnd: number,
    q: number,
    volume: number,
    delay = 0,
  ): void {
    if (this.muted) return
    if (!this.ctx) this.unlock()
    if (!this.ctx || !this.noiseBuffer || !this.masterGain) return
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {})
    }
    const now = this.ctx.currentTime + delay
    const src = this.ctx.createBufferSource()
    src.buffer = this.noiseBuffer
    const filter = this.ctx.createBiquadFilter()
    filter.type = filterType
    filter.Q.value = q
    filter.frequency.setValueAtTime(freqStart, now)
    if (freqEnd !== freqStart) {
      filter.frequency.exponentialRampToValueAtTime(Math.max(80, freqEnd), now + duration)
    }
    const g = this.ctx.createGain()
    g.gain.setValueAtTime(0.0001, now)
    g.gain.linearRampToValueAtTime(volume, now + 0.008)
    g.gain.exponentialRampToValueAtTime(0.0001, now + duration)
    src.connect(filter)
    filter.connect(g)
    g.connect(this.masterGain)
    src.start(now)
    src.stop(now + duration + 0.02)
  }

  private heavyThud(freq = 92, vol = 0.24, delay = 0): void {
    this.tone(freq, 28, 0.14, 'sine', vol, delay)
    this.noise(0.065, 'lowpass', 520, 110, 2.2, vol * 0.85, delay)
  }

  handleEvent(event: CockpitEvent, state: Readonly<CockpitState>): void {
    switch (event.type) {
      case 'TOGGLE':
        this.noise(0.024, 'bandpass', event.value ? 3100 : 2100, 1250, 4.8, 0.24)
        this.heavyThud(event.value ? 102 : 78, 0.18, 0.008)
        this.tone(event.value ? 540 : 340, event.value ? 820 : 210, 0.045, 'square', 0.065)
        this.vibrate(22)
        break
      case 'SAFETY_COVER':
        this.noise(0.045, 'bandpass', event.open ? 1800 : 1200, 900, 2.5, 0.14)
        this.tone(event.open ? 420 : 280, event.open ? 610 : 180, 0.06, 'triangle', 0.07)
        this.vibrate(14)
        break
      case 'CORE_INSERT': {
        this.noise(0.09, 'bandpass', 520, 180, 3.0, 0.28)
        this.tone(160, 62, 0.14, 'triangle', 0.2)
        this.tone(720, 1080, 0.09, 'sine', 0.11, 0.07)
        this.vibrate([22, 20, 35])
        break
      }
      case 'CORE_REMOVE':
        this.noise(0.07, 'bandpass', 900, 420, 2.5, 0.2)
        this.tone(420, 190, 0.11, 'triangle', 0.12)
        this.vibrate(20)
        break
      case 'CORE_LOCK': {
        const core = event.coreId ? CORES[event.coreId] : null
        if (event.locked) {
          this.heavyThud(86, 0.3)
          this.noise(0.07, 'lowpass', 950, 260, 3, 0.34)
          this.tone(130, 52, 0.16, 'sawtooth', 0.16)
          if (core) {
            this.tone(core.standbyNotes[0] * 2, core.standbyNotes[2] * 2, 0.18, 'triangle', 0.13, 0.06)
            this.tone(core.standbyNotes[3] * 2, core.standbyNotes[3] * 2, 0.24, 'sine', 0.1, 0.16)
          }
          this.lastStandbyStep = -1
          this.vibrate([50, 24, 52])
        } else {
          this.heavyThud(74, 0.18)
          this.noise(0.06, 'bandpass', 1200, 600, 3, 0.22)
          this.tone(240, 120, 0.1, 'triangle', 0.12)
          this.vibrate(28)
        }
        break
      }
      case 'CRANK_TICK': {
        const p = 320 + event.charge * 6
        this.noise(0.022, 'bandpass', p * 2.2, p, 6, 0.16)
        this.tone(p, p * 0.82, 0.032, 'triangle', 0.08)
        this.vibrate(8)
        break
      }
      case 'DIAL_LOCK':
        if (event.locked) {
          this.tone(880, 880, 0.09, 'sine', 0.12)
          this.tone(1320, 1320, 0.18, 'sine', 0.11, 0.07)
          this.vibrate([15, 20, 25])
        } else {
          this.tone(440, 360, 0.06, 'sine', 0.06)
        }
        break
      case 'THROTTLE_DETENT':
        this.noise(0.025, 'lowpass', 1100, 420, 3, 0.15)
        this.tone(190 + event.value * 140, 120, 0.04, 'triangle', 0.09)
        this.vibrate(12)
        break
      case 'SHIFT':
        this.noise(0.055, 'bandpass', 880, 300, 3.8, 0.26)
        this.tone(240, 95, 0.08, 'sawtooth', 0.11)
        this.vibrate(28)
        break
      case 'IGNITION':
        if (state.powerState === 'ACTIVE' || state.powerState === 'OVERDRIVE') {
          this.tone(68, 220, 0.72, 'sawtooth', 0.14)
          this.tone(136, 440, 0.8, 'triangle', 0.11, 0.05)
          this.tone(880, 1174, 0.3, 'sine', 0.1, 0.48)
          this.noise(0.55, 'bandpass', 240, 2400, 2.2, 0.18)
          this.vibrate([50, 30, 80, 30, 110])
        } else {
          this.tone(220, 75, 0.24, 'sawtooth', 0.12)
          this.vibrate(30)
        }
        break
      case 'IGNITION_DENIED':
        this.tone(185, 165, 0.1, 'sawtooth', 0.12)
        this.tone(160, 140, 0.14, 'sawtooth', 0.12, 0.13)
        this.vibrate([30, 30, 30])
        break
      case 'GLASS_CRACK': {
        const pitch = 2400 + event.cracks * 650
        this.noise(0.09, 'highpass', 1800, 3600, 2, 0.32)
        this.tone(pitch, pitch * 0.45, 0.09, 'triangle', 0.13)
        this.tone(pitch * 1.4, pitch * 0.9, 0.06, 'sine', 0.09, 0.02)
        this.vibrate([40, 15, 30])
        break
      }
      case 'GLASS_SHATTER': {
        this.noise(0.32, 'highpass', 1400, 4800, 1.2, 0.42)
        this.noise(0.18, 'bandpass', 800, 240, 2.2, 0.3)
        const pings = [2600, 3250, 4100, 4850, 5600, 3700, 6200]
        pings.forEach((f, idx) => {
          this.tone(f, f * 0.92, 0.14 + (idx % 3) * 0.08, 'sine', 0.065, idx * 0.024)
        })
        this.vibrate([90, 25, 60, 25, 45])
        break
      }
      case 'GLASS_REPAIR':
        this.noise(0.06, 'bandpass', 1600, 2200, 4, 0.18)
        this.tone(520, 780, 0.09, 'triangle', 0.1)
        this.tone(1040, 1040, 0.12, 'sine', 0.08, 0.08)
        this.vibrate(20)
        break
      case 'OVERDRIVE':
        if (event.active) {
          this.tone(120, 44, 0.42, 'sawtooth', 0.25)
          this.noise(0.35, 'lowpass', 720, 160, 2, 0.3)
          this.tone(660, 990, 0.28, 'sawtooth', 0.12, 0.08)
          this.tone(990, 1320, 0.35, 'square', 0.08, 0.34)
          this.vibrate([120, 40, 120, 40, 160])
        } else {
          this.tone(440, 165, 0.36, 'triangle', 0.12)
        }
        break
      case 'VISOR_MOVE':
        if (event.deployed) {
          this.tone(240, 520, 0.24, 'sawtooth', 0.07)
          this.noise(0.24, 'bandpass', 600, 1400, 4, 0.12)
          this.tone(180, 110, 0.09, 'triangle', 0.14, 0.25)
        } else {
          this.tone(480, 210, 0.22, 'sawtooth', 0.06)
          this.noise(0.2, 'bandpass', 1200, 480, 4, 0.1)
        }
        this.vibrate(22)
        break
      case 'VISOR_LOCK':
        this.tone(1320, 1320, 0.07, 'square', 0.07)
        this.tone(1760, 1760, 0.11, 'sine', 0.09, 0.09)
        this.vibrate([18, 18, 28])
        break
      case 'VENT_PURGE':
        this.noise(1.15, 'bandpass', 2400, 460, 1.4, 0.32)
        this.tone(190, 82, 0.25, 'triangle', 0.12)
        this.vibrate([40, 30, 80])
        break
      case 'CABLE_TOGGLE':
        if (event.connected) {
          this.noise(0.08, 'bandpass', 1100, 380, 3, 0.25)
          this.tone(360, 720, 0.09, 'triangle', 0.1)
        } else {
          this.noise(0.14, 'highpass', 1600, 3200, 3, 0.28)
          this.tone(280, 110, 0.14, 'sawtooth', 0.12)
        }
        this.vibrate([25, 20, 25])
        break
      case 'FUSE_BLOW':
        this.noise(0.24, 'highpass', 1500, 4200, 2, 0.35)
        this.tone(920, 90, 0.28, 'sawtooth', 0.2)
        this.tone(310, 220, 0.22, 'square', 0.11, 0.25)
        this.vibrate([80, 30, 80, 30, 80])
        break
      case 'FUSE_PULL':
        this.noise(0.05, 'bandpass', 1500, 700, 3, 0.18)
        this.tone(420, 220, 0.06, 'triangle', 0.08)
        this.vibrate(18)
        break
      case 'FUSE_REPLACE':
        this.noise(0.06, 'bandpass', 900, 1800, 3, 0.2)
        this.tone(520, 1040, 0.12, 'sine', 0.12)
        this.vibrate([20, 15, 25])
        break
      case 'SHUTDOWN':
        this.tone(340, 48, 0.52, 'sawtooth', 0.12)
        this.noise(0.32, 'lowpass', 1000, 140, 2, 0.16)
        this.vibrate(35)
        break
      case 'GEAR_SHIFT': {
        // Heavy double-clack H-gate metal shift
        this.noise(0.036, 'bandpass', 1100, 380, 4.5, 0.28)
        this.tone(175, 82, 0.06, 'triangle', 0.14)
        this.heavyThud(96, 0.24, 0.05)
        this.noise(0.048, 'bandpass', 760, 240, 3.6, 0.34, 0.052)
        this.tone(132, 58, 0.09, 'sawtooth', 0.14, 0.052)
        if (event.gear === 'R') {
          this.tone(1480, 1480, 0.14, 'sine', 0.08, 0.09)
          this.tone(1480, 1480, 0.14, 'sine', 0.07, 0.34)
        }
        this.vibrate([26, 18, 38])
        break
      }
      case 'SWORD_LOCK': {
        // Steel blade slide -> heavy clamp slam -> harmonic lock chord
        this.noise(0.18, 'highpass', 1200, 3400, 2.5, 0.24)
        this.heavyThud(78, 0.34, 0.14)
        this.tone(110, 48, 0.26, 'sawtooth', 0.24, 0.14)
        this.noise(0.12, 'lowpass', 880, 180, 2.2, 0.34, 0.14)
        this.tone(330, 660, 0.28, 'triangle', 0.12, 0.18)
        this.tone(495, 990, 0.32, 'sine', 0.09, 0.24)
        this.vibrate([52, 22, 92])
        break
      }
      case 'SWORD_DRAW': {
        this.noise(0.22, 'highpass', 1800, 4200, 3.0, 0.24)
        this.tone(2200, 3800, 0.2, 'sine', 0.065)
        this.tone(1100, 1860, 0.16, 'triangle', 0.045, 0.03)
        this.vibrate([20, 16, 20])
        break
      }
      case 'SWORD_SURGE': {
        this.tone(980, 260, 0.42, 'sawtooth', 0.12)
        this.tone(1470, 520, 0.36, 'sine', 0.09, 0.04)
        this.noise(0.32, 'bandpass', 2800, 520, 3.2, 0.22)
        this.vibrate([35, 18, 55])
        break
      }
      case 'REVOLVER_OPEN': {
        this.noise(0.03, 'bandpass', 2400, 1200, 5, 0.22)
        this.tone(320, 140, 0.09, 'triangle', 0.14, 0.03)
        this.vibrate([18, 15, 28])
        break
      }
      case 'REVOLVER_CLOSE': {
        this.heavyThud(94, 0.28)
        this.noise(0.055, 'lowpass', 1200, 280, 3.2, 0.38)
        this.tone(320, 90, 0.11, 'sawtooth', 0.18)
        this.noise(0.025, 'highpass', 2600, 3800, 4, 0.16, 0.02)
        this.vibrate([40, 18, 28])
        break
      }
      case 'REVOLVER_LOAD': {
        this.tone(1600, 2100, 0.055, 'sine', 0.09)
        this.tone(2900, 2400, 0.08, 'triangle', 0.07, 0.04)
        this.noise(0.028, 'bandpass', 3000, 1800, 5, 0.14, 0.02)
        this.vibrate(14)
        break
      }
      case 'REVOLVER_EJECT': {
        const shells = Math.min(6, Math.max(1, event.count))
        for (let i = 0; i < shells; i++) {
          const base = 3200 + Math.random() * 1600
          const d = i * 0.065 + Math.random() * 0.02
          this.tone(base, base * 0.96, 0.09, 'sine', 0.06, d)
          this.tone(base * 1.38, base * 1.32, 0.06, 'sine', 0.04, d + 0.015)
        }
        this.noise(0.08, 'highpass', 1800, 3200, 3, 0.18)
        this.vibrate([16, 20, 16])
        break
      }
      case 'REVOLVER_SPIN_TICK': {
        const nowMs = performance.now()
        if (nowMs - this.lastSpinTickMs < 26) break
        this.lastSpinTickMs = nowMs
        const spd = event.speed ?? 12
        const fast = Math.min(1, Math.max(0, spd / 38))
        this.noise(0.01 + (1 - fast) * 0.008, 'bandpass', 2600 + fast * 2600, 1500 + fast * 1100, 7.5, 0.16 + (1 - fast) * 0.1)
        this.tone(920 + fast * 980, 640 + fast * 480, 0.014, 'triangle', 0.045 + (1 - fast) * 0.035)
        this.vibrate(fast > 0.45 ? 4 : 10)
        break
      }
      case 'REVOLVER_BRAKE': {
        this.noise(0.042, 'bandpass', 1900, 520, 4.5, 0.28)
        this.tone(420, 120, 0.075, 'triangle', 0.14)
        this.vibrate(16)
        break
      }
      case 'DIAL_TICK': {
        this.noise(0.012, 'bandpass', 3600, 1900, 6.5, 0.18)
        this.tone(980, 520, 0.018, 'triangle', 0.06)
        this.vibrate(6)
        break
      }
      case 'PRESSURE_TICK': {
        this.noise(0.014, 'bandpass', 2200, 960, 4.8, 0.18)
        this.tone(360 + event.value * 240, 210, 0.024, 'triangle', 0.065)
        this.vibrate(6)
        break
      }
      case 'SWORD_SLIDE_TICK': {
        this.noise(0.028, 'highpass', 2200, 3400, 3.2, 0.16)
        this.tone(680 + event.depth * 620, 760 + event.depth * 620, 0.03, 'sine', 0.045)
        this.vibrate(8)
        break
      }
      case 'REVOLVER_FIRE': {
        // Punchy magnum cannon blast
        this.tone(150, 32, 0.28, 'sawtooth', 0.34)
        this.noise(0.32, 'lowpass', 2400, 180, 1.1, 0.48)
        this.noise(0.14, 'highpass', 1400, 4200, 1.5, 0.34)
        this.tone(620, 240, 0.22, 'triangle', 0.09, 0.03)
        this.vibrate([95, 25, 45])
        break
      }
      case 'REVOLVER_DRY_FIRE': {
        this.noise(0.018, 'highpass', 2100, 3400, 4, 0.24)
        this.tone(820, 420, 0.032, 'square', 0.06)
        this.vibrate(14)
        break
      }
      case 'HATCH_OPEN': {
        // Stage 1 (0..0.78s): 7 slow, heavy meshing steel gear ratchets unlocking
        for (let i = 0; i < 7; i++) {
          const d = i * 0.115
          this.noise(0.055, 'bandpass', 780 + i * 70, 240, 4.2, 0.3, d)
          this.tone(118 + i * 10, 56, 0.09, 'sawtooth', 0.14, d)
        }
        // Stage 2 (0.25..2.35s): massive pressurized steam vent + low hydraulic actuator groan
        this.noise(1.9, 'bandpass', 2200, 380, 1.3, 0.36, 0.22)
        this.tone(68, 152, 1.95, 'sawtooth', 0.12, 0.32)
        this.tone(104, 218, 1.85, 'triangle', 0.08, 0.38)
        // Final lock-in thud at full open (~2.35s)
        this.tone(76, 28, 0.38, 'sawtooth', 0.28, 2.32)
        this.noise(0.22, 'lowpass', 540, 110, 1.8, 0.44, 2.32)
        this.vibrate([45, 35, 55, 35, 75, 45, 130])
        break
      }
      case 'HATCH_CLOSE': {
        this.tone(190, 68, 1.75, 'sawtooth', 0.11)
        this.noise(1.3, 'bandpass', 1500, 380, 2.0, 0.24, 0.08)
        this.tone(108, 32, 0.34, 'sawtooth', 0.28, 1.85)
        this.noise(0.2, 'lowpass', 640, 120, 2.0, 0.44, 1.85)
        this.vibrate([50, 35, 120])
        break
      }
      case 'AUTH_KEY': {
        const dNum = Number.isNaN(Number(event.digit)) ? 5 : Number(event.digit)
        const f = 540 + dNum * 65
        this.tone(f, f * 1.02, 0.055, 'sine', 0.1)
        this.noise(0.02, 'bandpass', 2600, 1600, 5, 0.12)
        this.vibrate(10)
        break
      }
      case 'AUTH_PASS_OK': {
        this.tone(660, 660, 0.08, 'sine', 0.11)
        this.tone(880, 880, 0.08, 'sine', 0.11, 0.08)
        this.tone(1320, 1320, 0.22, 'triangle', 0.12, 0.16)
        this.vibrate([20, 18, 35])
        break
      }
      case 'AUTH_PASS_ERR': {
        this.tone(210, 180, 0.12, 'sawtooth', 0.12)
        this.tone(165, 140, 0.18, 'sawtooth', 0.12, 0.14)
        this.vibrate([40, 25, 40])
        break
      }
      case 'AUTH_RETINA_START': {
        this.tone(320, 1480, 0.58, 'sine', 0.09)
        this.tone(640, 1960, 0.52, 'triangle', 0.06, 0.06)
        this.noise(0.45, 'bandpass', 1800, 3600, 5, 0.1, 0.04)
        this.vibrate([18, 30, 18, 30, 18])
        break
      }
      case 'AUTH_RETINA_OK': {
        this.tone(988, 988, 0.08, 'sine', 0.11)
        this.tone(1480, 1480, 0.24, 'sine', 0.12, 0.09)
        this.vibrate([22, 18, 42])
        break
      }
      case 'AUTH_SIGIL_LOCK': {
        // Mysterious geometric resonance + heavy stone/metal socket clunk
        this.noise(0.07, 'lowpass', 920, 220, 3, 0.32)
        this.tone(146.83, 73.42, 0.22, 'triangle', 0.2)
        this.tone(440, 880, 0.36, 'sine', 0.1, 0.05)
        this.tone(659.25, 1318.5, 0.42, 'triangle', 0.08, 0.12)
        this.vibrate([40, 22, 65])
        break
      }
      case 'OVERHEAD_TOGGLE': {
        this.noise(0.024, 'bandpass', event.value ? 3200 : 2150, 1250, 4.8, 0.24)
        this.heavyThud(event.value ? 104 : 78, 0.19, 0.008)
        this.tone(event.value ? 620 : 390, event.value ? 890 : 250, 0.045, 'square', 0.068)
        this.vibrate(20)
        break
      }
      case 'LIMITER_TWIST': {
        this.noise(0.024, 'bandpass', 1900, 850, 5, 0.22)
        this.tone(240 + event.twist * 180, 140, 0.035, 'sawtooth', 0.08)
        this.vibrate(12)
        break
      }
      case 'LIMITER_UNLOCK': {
        // Heavy steel bayonet lug disengaging + short hiss
        this.heavyThud(86, 0.26)
        this.noise(0.055, 'bandpass', 1200, 380, 4, 0.32)
        this.tone(180, 74, 0.12, 'sawtooth', 0.18)
        this.noise(0.28, 'bandpass', 2600, 780, 1.8, 0.22, 0.05)
        this.tone(520, 780, 0.14, 'triangle', 0.09, 0.08)
        this.vibrate([36, 18, 52])
        break
      }
      case 'LIMITER_EXTRACT': {
        // Pneumatic pop + pressurized steam rush + ascending power-limiter-off chime!
        this.heavyThud(76, 0.32)
        this.tone(92, 36, 0.22, 'sawtooth', 0.26)
        this.noise(0.75, 'bandpass', 2900, 520, 1.3, 0.36, 0.02)
        this.tone(330, 660, 0.24, 'triangle', 0.11, 0.08)
        this.tone(660, 1320, 0.32, 'sine', 0.1, 0.18)
        this.vibrate([60, 22, 92])
        break
      }
      case 'LIMITER_REINSERT': {
        this.heavyThud(84, 0.28)
        this.noise(0.08, 'lowpass', 980, 240, 3.2, 0.34)
        this.tone(160, 64, 0.15, 'sawtooth', 0.2)
        this.tone(440, 280, 0.12, 'triangle', 0.09, 0.09)
        this.vibrate([32, 20, 46])
        break
      }
      case 'PEDAL_PRESS': {
        // Hydraulic rudder stomp + thruster burst
        this.heavyThud(event.side === 'L' ? 88 : 96, 0.3)
        this.tone(event.side === 'L' ? 112 : 126, 46, 0.22, 'sawtooth', 0.24)
        this.noise(0.26, 'lowpass', 1400, 260, 1.6, 0.34)
        this.vibrate([42, 16, 28])
        break
      }
      case 'HYPERDRIVE': {
        if (event.engaged) {
          // Iconic SF hyperspace turbine spool-up + deep sub-bass punch + crystalline shimmer!
          this.tone(85, 620, 0.72, 'sawtooth', 0.16)
          this.tone(170, 1240, 0.68, 'triangle', 0.1, 0.05)
          this.noise(0.85, 'bandpass', 600, 3400, 1.6, 0.28, 0.04)
          this.heavyThud(96, 0.38, 0.52)
          this.tone(110, 32, 0.48, 'sawtooth', 0.28, 0.52)
          this.vibrate([35, 20, 50, 20, 120])
        } else {
          this.heavyThud(82, 0.26)
          this.tone(520, 90, 0.55, 'sawtooth', 0.14)
          this.noise(0.45, 'lowpass', 1800, 240, 1.5, 0.24)
          this.vibrate([45, 20, 30])
        }
        break
      }
      case 'OVERHEAD_KNOB': {
        this.noise(0.015, 'bandpass', 3200, 1800, 6, 0.18)
        this.tone(420 + event.value * 360, 320 + event.value * 280, 0.025, 'triangle', 0.065)
        this.vibrate(8)
        break
      }
      case 'OVERHEAD_PLUG': {
        // Heavy brass connector slam / pull "GA-CHON" + spark crackle
        this.heavyThud(event.plugged ? 86 : 74, event.plugged ? 0.32 : 0.24)
        this.noise(0.05, 'bandpass', event.plugged ? 1800 : 2600, 620, 3.8, 0.32)
        this.noise(0.06, 'highpass', 2400, 4200, 2.5, 0.18, 0.015)
        this.tone(event.plugged ? 220 : 340, event.plugged ? 110 : 180, 0.09, 'sawtooth', 0.13, 0.01)
        this.vibrate([32, 16, 44])
        break
      }
      case 'PATCH_UNPLUG': {
        // Crisp metallic brass sleeve pull "SHUNK" + short HV snap
        this.noise(0.042, 'bandpass', 2900, 1100, 4.2, 0.28)
        this.tone(380, 165, 0.06, 'triangle', 0.12)
        this.noise(0.024, 'highpass', 3200, 4800, 3.0, 0.15, 0.01)
        this.vibrate([20, 14, 24])
        break
      }
      case 'PATCH_PLUG': {
        // Deep industrial jack seating "KA-CHUNK" + relay hum swell
        this.heavyThud(84, 0.32)
        this.noise(0.048, 'bandpass', 1400, 480, 3.8, 0.32)
        this.tone(110, 165, 0.16, 'sine', 0.1, 0.03)
        this.vibrate([35, 16, 48])
        break
      }
      case 'YOKE_FIRE': {
        // Iconic Starfighter twin-thumb plasma cannon punch!
        const pitchShift = event.side === 'L' ? 1.0 : 1.06
        this.heavyThud(105, 0.38)
        this.tone(1480 * pitchShift, 160, 0.2, 'sawtooth', 0.24)
        this.tone(980 * pitchShift, 120, 0.2, 'square', 0.13, 0.018)
        this.noise(0.16, 'bandpass', 2600, 460, 1.6, 0.32)
        this.vibrate([55, 16, 48])
        break
      }
      case 'YOKE_MOVE': {
        this.tone(190, 130, 0.045, 'triangle', 0.065)
        this.noise(0.035, 'lowpass', 720, 260, 2.5, 0.1)
        this.vibrate(6)
        break
      }
      case 'POWER_DIST': {
        this.noise(0.014, 'bandpass', 2400, 1200, 5.2, 0.16)
        this.tone(260 + event.value * 320, 280 + event.value * 320, 0.028, 'triangle', 0.065)
        this.vibrate(8)
        break
      }
      case 'WEAPON_TOGGLE': {
        this.noise(0.024, 'bandpass', 2900, 1250, 4.6, 0.24)
        this.heavyThud(event.value ? 100 : 76, 0.19, 0.008)
        this.tone(event.value ? 560 : 310, event.value ? 840 : 190, 0.05, 'square', 0.072)
        this.vibrate(20)
        break
      }
      case 'CANNON_FIRE': {
        // Punchy SF twin turbo-laser / ion / torpedo blast!
        this.heavyThud(96, 0.36)
        if (event.mode === 'torp') {
          this.tone(240, 48, 0.32, 'sawtooth', 0.28)
          this.noise(0.36, 'lowpass', 1600, 180, 1.2, 0.44)
        } else if (event.mode === 'ion') {
          this.tone(1680, 240, 0.24, 'sine', 0.18)
          this.tone(1120, 160, 0.24, 'sawtooth', 0.14, 0.02)
          this.noise(0.18, 'highpass', 1800, 3600, 2.2, 0.22)
        } else {
          this.tone(1320, 190, 0.18, 'sawtooth', 0.22)
          this.tone(880, 130, 0.18, 'square', 0.12, 0.025)
          this.noise(0.14, 'bandpass', 2400, 520, 1.8, 0.3)
        }
        this.vibrate([52, 16, 42])
        break
      }
      case 'REAR_SHIELD': {
        // Heavy aft knife-switch clunk + rising shield capacitor hum or power-down groan
        this.heavyThud(event.on ? 88 : 70, 0.32)
        this.noise(0.06, 'bandpass', event.on ? 1500 : 900, 380, 3.6, 0.3)
        if (event.on) {
          this.tone(110, 330, 0.38, 'triangle', 0.14, 0.03)
          this.tone(220, 660, 0.34, 'sine', 0.09, 0.06)
          this.vibrate([45, 22, 65])
        } else {
          this.tone(290, 74, 0.28, 'sawtooth', 0.12, 0.02)
          this.vibrate([32, 18, 28])
        }
        break
      }
      case 'REAR_VALVE': {
        // Brass wheel creak + pressurized coolant steam hiss
        this.noise(event.purged ? 0.85 : 0.08, 'bandpass', event.purged ? 2100 : 1200, 420, 1.5, event.purged ? 0.3 : 0.18)
        this.tone(event.purged ? 180 : 280, event.purged ? 72 : 160, event.purged ? 0.24 : 0.07, 'triangle', 0.12)
        this.vibrate(event.purged ? [35, 25, 60] : 12)
        break
      }
    }
  }

  update(dt: number, state: Readonly<CockpitState>): void {
    if (!this.ctx || this.ctx.state !== 'running') return
    const now = this.ctx.currentTime

    // Continuous ball-bearing fidget spinner whirr ("シャーッ") when revolver cylinder spins fast
    if (this.spinnerNoiseGain && this.spinnerFilter && this.spinnerToneGain && this.spinnerToneOsc) {
      if (this.muted) {
        this.spinnerNoiseGain.gain.setTargetAtTime(0, now, 0.03)
        this.spinnerToneGain.gain.setTargetAtTime(0, now, 0.03)
      } else {
        const spinSpeed = Math.abs(state.revolver.spinVelocity)
        const whirr = Math.max(0, Math.min(1, (spinSpeed - 2.0) / 34.0))
        this.spinnerNoiseGain.gain.setTargetAtTime(0.24 * whirr, now, 0.04)
        this.spinnerFilter.frequency.setTargetAtTime(1900 + whirr * 3600, now, 0.04)
        this.spinnerToneGain.gain.setTargetAtTime(0.045 * whirr * whirr, now, 0.04)
        this.spinnerToneOsc.frequency.setTargetAtTime(980 + whirr * 1650, now, 0.04)
      }
    }

    if (this.muted) return

    // Continuous reactor/turbine hum modulated by engineRpm (so shifting gears pitches sound!)
    if (this.humOsc && this.humSubOsc && this.humFilter && this.humGain) {
      let targetGain = 0
      let targetFreq = 44
      let targetFilter = 95
      const rpmRatio = Math.max(0, Math.min(1, state.gearbox.engineRpm / 9000))
      if (state.powerState === 'ACTIVE') {
        targetGain = 0.06 + rpmRatio * 0.085
        targetFreq = 44 + rpmRatio * 88
        targetFilter = 115 + rpmRatio * 480
      } else if (state.powerState === 'OVERDRIVE') {
        targetGain = 0.145
        targetFreq = 118 + Math.sin(now * 28) * 6
        targetFilter = 640
      } else if (state.powerState === 'READY') {
        targetGain = 0.036
        targetFreq = 52
        targetFilter = 135
      } else if (state.powerState === 'STANDBY') {
        targetGain = 0.022
        targetFreq = 42
        targetFilter = 100
      } else if (state.powerState === 'AUX') {
        targetGain = 0.012
        targetFreq = 38
        targetFilter = 85
      }

      this.humGain.gain.setTargetAtTime(targetGain, now, 0.08)
      this.humOsc.frequency.setTargetAtTime(targetFreq, now, 0.08)
      this.humSubOsc.frequency.setTargetAtTime(targetFreq * 0.5, now, 0.08)
      this.humFilter.frequency.setTargetAtTime(targetFilter, now, 0.08)
    }

    // Belt-style standby rhythm loop (original rhythmic arpeggio per core)
    if (
      state.coreSlot.insertedCoreId &&
      state.coreSlot.locked &&
      (state.powerState === 'STANDBY' || state.powerState === 'READY')
    ) {
      this.standbyStep = Math.floor(state.coreSlot.standbyBeat * 2)
      if (this.standbyStep !== this.lastStandbyStep) {
        this.lastStandbyStep = this.standbyStep
        const core = CORES[state.coreSlot.insertedCoreId]
        const note = core.standbyNotes[this.standbyStep % core.standbyNotes.length]
        const isAccent = this.standbyStep % 4 === 0
        if (core.taste === 'industrial') {
          this.tone(note, note * 0.96, 0.11, 'sawtooth', isAccent ? 0.065 : 0.04)
          if (isAccent) this.tone(68, 42, 0.12, 'sine', 0.09)
        } else if (core.taste === 'optical') {
          this.tone(note * 2, note * 2.02, 0.09, 'sine', isAccent ? 0.075 : 0.045)
          if (this.standbyStep % 2 === 0) this.tone(note, note, 0.07, 'triangle', 0.045)
        } else {
          this.tone(note, note, 0.08, 'square', isAccent ? 0.042 : 0.025)
          if (isAccent) this.noise(0.03, 'bandpass', 1800, 900, 3, 0.07)
        }
      }
    } else {
      this.lastStandbyStep = -1
    }

    // Overdrive / Fault periodic klaxon pulse
    if (state.powerState === 'OVERDRIVE' || state.powerState === 'FAULT') {
      this.klaxonAccum += dt
      const period = state.powerState === 'OVERDRIVE' ? 0.92 : 1.55
      if (this.klaxonAccum >= period) {
        this.klaxonAccum = 0
        if (state.powerState === 'OVERDRIVE') {
          this.tone(560, 420, 0.18, 'triangle', 0.045)
        } else {
          this.tone(360, 290, 0.16, 'square', 0.03)
        }
      }
    } else {
      this.klaxonAccum = 0.6
    }
  }
}
