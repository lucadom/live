import { automationVolumeAt, nextAutomationBoundary, sortMarkers, validateAutomation } from './trackAutomation'
import type { TrackAutomation } from './types'

export type FadeDirection = 'in' | 'out' | null

type AudioEntry = {
  element: HTMLAudioElement
  gain: GainNode
  automation?: TrackAutomation
  automationKey: string | null
  manualUntil: number | null
  previousTime: number
  passes: Map<string, number>
  internalSeek: boolean
  wholeTrackLoop: boolean
  buffering: boolean
  dispose: () => void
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
  private automationTimer?: ReturnType<typeof setInterval>
  onPlaybackError?: (cause: unknown) => void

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
      const entry: AudioEntry = {
        element, gain, automationKey: null, manualUntil: null, previousTime: 0,
        passes: new Map(), internalSeek: false, wholeTrackLoop: false, buffering: false, dispose: () => {},
      }
      const events = new AbortController()
      element.addEventListener('timeupdate', () => this.updateAutomation(entry), { signal: events.signal })
      element.addEventListener('ended', () => this.updateAutomation(entry), { signal: events.signal })
      element.addEventListener('seeking', () => {
        if (!entry.internalSeek) this.resetAutomation(entry)
      }, { signal: events.signal })
      element.addEventListener('seeked', () => {
        entry.internalSeek = false
        this.syncAutomation(entry, true)
      }, { signal: events.signal })
      element.addEventListener('pause', () => this.holdAutomation(entry), { signal: events.signal })
      element.addEventListener('waiting', () => {
        entry.buffering = true
        this.holdAutomation(entry)
      }, { signal: events.signal })
      element.addEventListener('playing', () => {
        entry.buffering = false
        this.syncAutomation(entry, true)
        this.startAutomationTimer()
      }, { signal: events.signal })
      entry.dispose = () => events.abort()
      this.entries.set(id, entry)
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
    this.syncAutomation(entry, true)
    const playing = entry.element.play()
    try {
      await Promise.all([resumed, playing])
      this.syncAutomation(entry, true)
      this.startAutomationTimer()
    } catch (error) {
      entry.element.pause()
      throw error
    }
  }

  pause(id: string) {
    const entry = this.entries.get(id)
    if (!entry) return
    entry.element.pause()
    this.holdAutomation(entry)
    this.stopAutomationTimerIfIdle()
  }

  stop(id: string) {
    const entry = this.entries.get(id)
    if (!entry) return
    entry.element.pause()
    entry.element.currentTime = 0
    this.resetAutomation(entry)
    this.stopAutomationTimerIfIdle()
  }

  stopAll() {
    for (const id of this.entries.keys()) this.stop(id)
  }

  setVolume(id: string, volume: number) {
    const entry = this.entries.get(id)
    if (!entry || !this.context) return
    this.overrideAutomation(entry)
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
    this.overrideAutomation(entry)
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
    this.overrideAutomation(entry)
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
    if (entry) {
      entry.wholeTrackLoop = loop
      this.updateNativeLoop(entry)
    }
  }

  seek(id: string, fraction: number) {
    const entry = this.entries.get(id)
    if (!entry || !Number.isFinite(entry.element.duration)) return
    entry.element.currentTime = entry.element.duration * fraction
    this.resetAutomation(entry)
  }

  configureAutomation(id: string, automation: TrackAutomation) {
    const entry = this.entries.get(id)
    if (!entry) throw new Error(`Track unavailable: ${id}`)
    const error = validateAutomation(automation, entry.element.duration)
    if (error) throw new Error(error)
    this.holdAutomation(entry)
    entry.automation = structuredClone(automation)
    this.updateNativeLoop(entry)
    this.resetAutomation(entry)
    if (!entry.element.paused) this.startAutomationTimer()
  }

  private updateNativeLoop(entry: AudioEntry) {
    const sectionLoops = entry.automation?.enabled && entry.automation.markers.some((marker) => marker.kind === 'loop')
    entry.element.loop = entry.wholeTrackLoop && !sectionLoops
  }

  private resetAutomation(entry: AudioEntry) {
    entry.passes.clear()
    entry.manualUntil = null
    entry.automationKey = null
    entry.previousTime = entry.element.currentTime
    this.syncAutomation(entry, true)
  }

  private overrideAutomation(entry: AudioEntry) {
    if (!entry.automation?.enabled) return
    entry.manualUntil = nextAutomationBoundary(entry.automation, entry.element.currentTime)
    entry.automationKey = null
  }

  private holdAutomation(entry: AudioEntry) {
    if (entry.automation?.enabled && entry.automationKey !== null) {
      this.holdVolume(entry.gain.gain)
      entry.automationKey = null
    }
  }

  private syncAutomation(entry: AudioEntry, force = false) {
    const automation = entry.automation
    if (!automation?.enabled) return
    const time = entry.element.currentTime
    if (entry.manualUntil !== null && time < entry.manualUntil) return
    entry.manualUntil = null
    const state = automationVolumeAt(automation, time)
    if (!force && state.key === entry.automationKey) return
    const playing = !entry.element.paused && !entry.element.ended && !entry.element.seeking && !entry.internalSeek && !entry.buffering
    this.transitionVolume(entry.gain.gain, state.volume / 100, 0, null)
    if (playing && state.end > time) {
      const direction = state.target > state.volume ? 'in' : 'out'
      this.transitionVolume(entry.gain.gain, state.target / 100, state.end - time, direction)
    }
    entry.automationKey = state.key
  }

  private updateAutomation(entry: AudioEntry) {
    if (!entry.automation?.enabled || entry.element.seeking || entry.internalSeek || entry.buffering) return
    const element = entry.element
    if (element.paused && !element.ended) return
    const time = element.currentTime
    if (time < entry.previousTime) this.resetAutomation(entry)
    const loop = sortMarkers(entry.automation.markers).find((marker) =>
      marker.kind === 'loop' && entry.previousTime < marker.end && time >= marker.end)
    if (loop?.kind === 'loop') {
      const pass = entry.passes.get(loop.id) ?? 1
      if (loop.passes === null || pass < loop.passes) {
        entry.passes.set(loop.id, pass + 1)
        this.restartAt(entry, loop.start)
        return
      }
    }
    if (element.ended && entry.wholeTrackLoop) {
      entry.passes.clear()
      this.restartAt(entry, 0)
      return
    }
    entry.previousTime = time
    this.syncAutomation(entry)
    if (element.ended) {
      this.holdAutomation(entry)
      this.stopAutomationTimerIfIdle()
    }
  }

  private restartAt(entry: AudioEntry, time: number) {
    const ended = entry.element.ended
    entry.internalSeek = true
    entry.element.currentTime = time
    entry.previousTime = time
    entry.manualUntil = null
    this.syncAutomation(entry, true)
    if (ended) {
      void entry.element.play().catch((cause: unknown) => {
        console.error('Unable to continue the loop.', cause)
        this.onPlaybackError?.(cause)
      })
    }
  }

  private startAutomationTimer() {
    if (this.automationTimer !== undefined || !Array.from(this.entries.values()).some((entry) => entry.automation?.enabled && !entry.element.paused)) return
    this.automationTimer = setInterval(() => {
      for (const entry of this.entries.values()) this.updateAutomation(entry)
      this.stopAutomationTimerIfIdle()
    }, 25)
  }

  private stopAutomationTimerIfIdle() {
    if (Array.from(this.entries.values()).some((entry) => entry.automation?.enabled && !entry.element.paused && !entry.element.ended)) return
    clearInterval(this.automationTimer)
    this.automationTimer = undefined
  }

  getEntry(id: string) {
    return this.entries.get(id)
  }

  unregisterSet() {
    clearInterval(this.automationTimer)
    this.automationTimer = undefined
    for (const entry of this.entries.values()) {
      entry.dispose()
      entry.element.pause()
      URL.revokeObjectURL(entry.element.src)
    }
    this.entries.clear()
  }
}
