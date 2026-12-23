import type { TemperatureBadgeProps } from './temperatureBadge.model'
import { useTemperatureTint } from './temperatureLimitsContext'

/** The band of a temperature reading, as a colour and a word; nothing for any other tracker. */
export function TemperatureBadge(reading: Readonly<TemperatureBadgeProps>) {
  const tint = useTemperatureTint()(reading)
  if (!tint) return null
  return (
    <span className="badge" data-temp-band={tint.band}>
      {tint.word}
    </span>
  )
}
