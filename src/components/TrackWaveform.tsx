import { useEffect, useState, type ReactNode } from 'react'
import { db } from '../db'
import { waveformPath } from '../waveform'
import type { TimelineViewport } from '../timelineViewport'

type Props = {
  fileId: string
  progress: number
  children: ReactNode
  viewport: TimelineViewport
}

export function TrackWaveform({ fileId, progress, children, viewport }: Props) {
  const [result, setResult] = useState<{ fileId: string; path?: string; error?: string } | null>(null)

  useEffect(() => {
    let cancelled = false
    async function load() {
      try {
        const stored = await db.audio.get(fileId)
        if (!stored) throw new Error('The saved audio file is unavailable.')
        const data = await stored.blob.arrayBuffer()
        if (cancelled) return
        const context = new OfflineAudioContext(1, 1, 16000)
        const buffer = await context.decodeAudioData(data)
        if (cancelled) return
        const channels = Array.from({ length: buffer.numberOfChannels }, (_, index) => buffer.getChannelData(index))
        const path = waveformPath(channels, 16000)
        if (!path) throw new Error('The audio file contains no samples.')
        setResult({ fileId, path })
      } catch (cause) {
        if (cancelled) return
        console.error('Unable to generate track waveform.', cause)
        setResult({ fileId, error: 'Unable to display the waveform. You can still seek using the position slider.' })
      }
    }
    void load()
    return () => { cancelled = true }
  }, [fileId])

  const current = result?.fileId === fileId ? result : null
  if (current?.error) {
    return <>{children}<p className="waveform-error" role="alert">{current.error}</p></>
  }

  return (
    <>
      <div className="track-waveform">
        <svg viewBox={`${viewport.start * 1000} 0 ${(viewport.end - viewport.start) * 1000} 100`} preserveAspectRatio="none" aria-hidden="true">
          <line className="waveform-center" x1="0" x2="1000" y1="50" y2="50" />
          {current?.path && <path className="waveform-peaks" d={current.path} />}
          <rect className="waveform-elapsed" width={progress * 1000} height="100" />
          <line className="waveform-cursor" x1={progress * 1000} x2={progress * 1000} y1="0" y2="100" />
        </svg>
        {children}
      </div>
      {!current && <p className="timeline-pending-label" role="status">Generating waveform...</p>}
    </>
  )
}
