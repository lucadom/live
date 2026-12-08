export function waveformPath(channels: readonly Float32Array[], bins = 1000): string {
  const length = channels[0]?.length ?? 0
  if (!length) return ''
  if (!Number.isSafeInteger(bins) || bins < 1) throw new Error('Waveform resolution must be a positive whole number.')
  if (channels.some((channel) => channel.length !== length)) throw new Error('Waveform channels must have equal lengths.')
  const count = Math.min(bins, length)
  const points: string[] = []
  for (let bin = 0; bin < count; bin += 1) {
    const start = Math.floor(bin * length / count)
    const end = Math.floor((bin + 1) * length / count)
    let low = 0
    let high = 0
    for (const channel of channels) {
      for (let index = start; index < end; index += 1) {
        low = Math.min(low, channel[index])
        high = Math.max(high, channel[index])
      }
    }
    const x = (bin + 0.5) * 1000 / count
    points.push(`M${x.toFixed(2)},${(50 - Math.min(1, high) * 46).toFixed(2)}V${(50 - Math.max(-1, low) * 46).toFixed(2)}`)
  }
  return points.join('')
}
