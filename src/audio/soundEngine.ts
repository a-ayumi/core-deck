import { CORES } from '../core/constants.ts'
import type { CockpitEvent, CockpitState } from '../core/types.ts'

export class SoundEngine {
  private ctx: AudioContext | null = null
  private noiseBuffer: AudioBuffer | null = null
  private humOsc: OscillatorNode | null = null
  private humSubOsc: OscillatorNode | null = null
  private humGain: GainNode | null = null
  private humFilter: BiquadFilterNode | null = null
  private muted = false
  private standbyStep = 0
  private lastStandbyStep = -1
  private klaxonAccum = 0

  unlock(): void {
    if (typeof window === 'undefined') return
    if (!this.ctx) {
      const AC =
        window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
      if (!AC) return
      try {
        this.ctx = new AC()
        this.buildNoiseBuffer()
        this.buildHumChain()
      } catch {
        this.ctx = null
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {})
    }
  }

  setMuted(muted: boolean): void {
    this.muted = muted
    if (this.humGain && this.ctx) {
      this.humGain.gain.setTargetAtTime(muted ? 0 : 0.04, this.ctx.currentTime, 0.05)
    }
  }

  private vibrate(pattern: number | number[]): void {
    if (this.muted) return
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        navigator.vibrate(pattern)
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
    if (!this.ctx) return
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
    gain.connect(this.ctx.destination)

    osc.start()
    sub.start()

    this.humOsc = osc
    this.humSubOsc = sub
    this.humFilter = filter
    this.humGain = gain
  }

  private tone(
    freq: number,
    endFreq: number,
    duration: number,
    type: OscillatorType,
    volume: number,
    delay = 0,
  ): void {
    if (this.muted || !this.ctx || this.ctx.state !== 'running') return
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
    g.connect(this.ctx.destination)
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
    if (this.muted || !this.ctx || !this.noiseBuffer || this.ctx.state !== 'running') return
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
    g.connect(this.ctx.destination)
    src.start(now)
    src.stop(now + duration + 0.02)
  }

  handleEvent(event: CockpitEvent, state: Readonly<CockpitState>): void {
    if (this.muted) return
    switch (event.type) {
      case 'TOGGLE':
        this.noise(0.032, 'bandpass', event.value ? 2600 : 1900, 1200, 4, 0.22)
        this.tone(event.value ? 520 : 340, event.value ? 780 : 210, 0.045, 'square', 0.06)
        this.vibrate(18)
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
          this.noise(0.07, 'lowpass', 950, 260, 3, 0.34)
          this.tone(130, 52, 0.16, 'sawtooth', 0.16)
          if (core) {
            this.tone(core.standbyNotes[0] * 2, core.standbyNotes[2] * 2, 0.18, 'triangle', 0.13, 0.06)
            this.tone(core.standbyNotes[3] * 2, core.standbyNotes[3] * 2, 0.24, 'sine', 0.1, 0.16)
          }
          this.lastStandbyStep = -1
          this.vibrate([45, 25, 45])
        } else {
          this.noise(0.06, 'bandpass', 1200, 600, 3, 0.22)
          this.tone(240, 120, 0.1, 'triangle', 0.12)
          this.vibrate(24)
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
    }
  }

  update(dt: number, state: Readonly<CockpitState>): void {
    if (this.muted || !this.ctx || this.ctx.state !== 'running') return
    const now = this.ctx.currentTime

    // Continuous reactor/turbine hum
    if (this.humOsc && this.humSubOsc && this.humFilter && this.humGain) {
      let targetGain = 0
      let targetFreq = 44
      let targetFilter = 95
      if (state.powerState === 'ACTIVE') {
        targetGain = 0.065 + (state.rpm / 100) * 0.075
        targetFreq = 48 + state.rpm * 0.72
        targetFilter = 120 + state.rpm * 4.2
      } else if (state.powerState === 'OVERDRIVE') {
        targetGain = 0.145
        targetFreq = 112 + Math.sin(now * 28) * 6
        targetFilter = 620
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
