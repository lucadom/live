export type FadeDirection = 'in' | 'out' | null

type AudioEntry = {
  element: HTMLAudioElement
  gain: GainNode
}

type VolumeTransition = {
  start: number
  end: number
  from: number
  target: number
  fade: FadeDirection
}

export class AudioEngine {
  private context?: AudioContext
  private masterGain?: GainNode
  private entries = new Map<string, AudioEntry>()
  private masterVolume = 1
  private transitions = new WeakMap<AudioParam, VolumeTransition>()

  private ensureContext() {
    if (!this.context) {
      this.context = new AudioContext()
      this.masterGain = this.context.createGain()
      this.masterGain.gain.value = this.masterVolume
      this.masterGain.connect(this.context.destination)
    }
    return this.context
  }

  register(id: string, blob: Blob, volume = 100) {
    if (this.entries.has(id)) return
    const context = this.ensureContext()
    const url = URL.createObjectURL(blob)
    try {
      const element = new Audio(url)
      const gain = context.createGain()
      gain.gain.value = volume / 100
      gain.connect(this.masterGain!)
      context.createMediaElementSource(element).connect(gain)
      this.entries.set(id, { element, gain })
    } catch (error) {
      URL.revokeObjectURL(url)
      throw error
    }
  }

  async play(id: string) {
    const entry = this.entries.get(id)
    if (!entry) throw new Error(`Track unavailable: ${id}`)
    const context = this.ensureContext()
    const resumed = context.state === 'running' ? Promise.resolve() : context.resume()
    const playing = entry.element.play()
    try {
      await Promise.all([resumed, playing])
    } catch (error) {
      entry.element.pause()
      throw error
    }
  }

  pause(id: string) {
    this.entries.get(id)?.element.pause()
  }

  stop(id: string) {
    const entry = this.entries.get(id)
    if (!entry) return
    entry.element.pause()
    entry.element.currentTime = 0
  }

  stopAll() {
    for (const entry of this.entries.values()) {
      entry.element.pause()
      entry.element.currentTime = 0
    }
  }

  setVolume(id: string, volume: number) {
    const entry = this.entries.get(id)
    if (!entry || !this.context) return
    this.transitionVolume(entry.gain.gain, volume / 100, this.context.state === 'running' ? 0.01 : 0, null)
  }

  setMasterVolume(volume: number) {
    this.masterVolume = volume / 100
    if (!this.context || !this.masterGain) return
    this.transitionVolume(this.masterGain.gain, this.masterVolume, this.context.state === 'running' ? 0.01 : 0, null)
  }

  async fade(id: string, targetPercent: number, seconds: number) {
    const entry = this.entries.get(id)
    if (!entry || !this.context) return
    if (this.context.state !== 'running') await this.context.resume()
    this.toggleFade(entry.gain.gain, targetPercent / 100, seconds)
  }

  async fadeMaster(targetPercent: number, seconds: number) {
    const context = this.ensureContext()
    if (context.state !== 'running') await context.resume()
    this.toggleFade(this.masterGain!.gain, targetPercent / 100, seconds)
  }

  private toggleFade(param: AudioParam, target: number, seconds: number) {
    const now = this.context!.currentTime
    const transition = this.transitions.get(param)
    if (transition?.fade && transition.target === target && now < transition.end) {
      this.holdVolume(param)
      return
    }
    const volume = this.getVolume(param, now)
    this.transitionVolume(param, target, seconds * Math.abs(target - volume), target === 0 ? 'out' : 'in')
  }

  cancelFade(id: string) {
    const entry = this.entries.get(id)
    if (!entry || !this.context) return
    this.holdVolume(entry.gain.gain)
  }

  cancelMasterFade() {
    if (!this.context || !this.masterGain) return
    this.holdVolume(this.masterGain.gain)
  }

  private getVolume(param: AudioParam, now: number) {
    const transition = this.transitions.get(param)
    if (!transition) return param.value
    if (now >= transition.end) return transition.target
    const progress = Math.max(0, (now - transition.start) / (transition.end - transition.start))
    return transition.from + (transition.target - transition.from) * progress
  }

  private holdVolume(param: AudioParam) {
    const now = this.context!.currentTime
    const value = this.getVolume(param, now)
    param.cancelScheduledValues(now)
    param.setValueAtTime(value, now)
    this.transitions.set(param, { start: now, end: now, from: value, target: value, fade: null })
    return value
  }

  private transitionVolume(param: AudioParam, target: number, duration: number, fade: FadeDirection) {
    const now = this.context!.currentTime
    const from = this.holdVolume(param)
    if (from === target || duration <= 0) {
      param.setValueAtTime(target, now)
      this.transitions.set(param, { start: now, end: now, from: target, target, fade: null })
      return
    }
    const end = now + duration
    param.linearRampToValueAtTime(target, end)
    this.transitions.set(param, { start: now, end, from, target, fade })
  }

  getSnapshot() {
    return {
      masterVolume: (this.masterGain ? this.getVolume(this.masterGain.gain, this.context!.currentTime) : this.masterVolume) * 100,
      masterFade: this.getFadeDirection(this.masterGain?.gain),
      tracks: Array.from(this.entries, ([id, entry]) => ({
        id,
        volume: this.getVolume(entry.gain.gain, this.context!.currentTime) * 100,
        fade: this.getFadeDirection(entry.gain.gain),
        currentTime: entry.element.currentTime,
        duration: entry.element.duration,
        playing: !entry.element.paused && !entry.element.ended,
      })),
    }
  }

  private getFadeDirection(param?: AudioParam): FadeDirection {
    const transition = param && this.transitions.get(param)
    if (!transition || this.context!.currentTime >= transition.end) return null
    return transition.fade
  }

  setLoop(id: string, loop: boolean) {
    const entry = this.entries.get(id)
    if (entry) entry.element.loop = loop
  }

  seek(id: string, fraction: number) {
    const entry = this.entries.get(id)
    if (!entry || !Number.isFinite(entry.element.duration)) return
    entry.element.currentTime = entry.element.duration * fraction
  }

  getEntry(id: string) {
    return this.entries.get(id)
  }

  unregisterSet() {
    for (const entry of this.entries.values()) {
      entry.element.pause()
      URL.revokeObjectURL(entry.element.src)
    }
    this.entries.clear()
  }
}
