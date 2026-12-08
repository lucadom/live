import type { FadeDirection } from '../audioEngine'
import { FadeButton } from './FadeButton'

type Props = {
  volume: number
  fadeDownDuration: number
  fadeUpDuration: number
  fade: FadeDirection
  onVolume: (volume: number) => void
  onFade: (target: number, duration: number) => void
}

const scaleValues = Array.from({ length: 21 }, (_, index) => 100 - index * 5)

export function MasterPanel({
  volume, fadeDownDuration, fadeUpDuration, onVolume,
  onFade, fade,
}: Props) {
  return (
    <aside className="master-panel">
      <div className="master-controls">
        <span className="master-label">MASTER</span>
        <div className="master-volume">
          <div className="master-fader">
            <div className="master-scale" aria-hidden="true">
              {scaleValues.map((value) => (
                <div className={`master-scale-step ${value % 10 === 0 ? 'major' : 'minor'}`} key={value}>
                  <span className="master-scale-number">{value % 10 === 0 ? value : ''}</span>
                  <span className="master-scale-tick left" />
                  <span className="master-scale-tick right" />
                </div>
              ))}
            </div>
            <input
              className="master-slider"
              type="range"
              min="0"
              max="100"
              step="any"
              value={volume}
              onChange={(event) => onVolume(Number(event.target.value))}
              aria-label="Master volume"
            />
          </div>
        </div>
        <div className="master-readout">{Math.round(volume)}%</div>
        <div className="master-fades">
          <FadeButton master direction="out" active={fade === 'out'} onClick={() => onFade(0, fadeDownDuration)} />
          <FadeButton master direction="in" active={fade === 'in'} onClick={() => onFade(100, fadeUpDuration)} />
        </div>
      </div>
    </aside>
  )
}
