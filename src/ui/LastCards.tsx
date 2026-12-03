import { Badge } from './controls'
import { BottleIcon, BreastIcon, DiaperIcon, MoonIcon, PillIcon } from './icons'
import { useSection } from './themeContext'
import { ago } from './time'
import type { DiaperCardProps, FeedCardProps, LastCardProps, MedCardProps, SleepCardProps } from './today.model'
import { lastDiaperText, lastFeedText, lastMedText, lastSleepText, sleepBadge } from './todayRules'

export function LastFeedCard({ lastFeed, unit, now }: Readonly<FeedCardProps>) {
  const nursed = lastFeed?.kind === 'feed' && lastFeed.method === 'breast'
  return (
    <LastCard
      icon={nursed ? <BreastIcon /> : <BottleIcon />}
      tone="feed"
      badge={lastFeed ? <Badge>{ago(now - lastFeed.at)}</Badge> : null}
      label="Last Feed"
      {...lastFeedText(lastFeed, unit)}
    />
  )
}

export function LastDiaperCard({ lastDiaper, unit, now }: Readonly<DiaperCardProps>) {
  return (
    <LastCard
      icon={<DiaperIcon />}
      tone="diaper"
      badge={lastDiaper ? <Badge tone="sage">{ago(now - lastDiaper.at)}</Badge> : null}
      label="Last Diaper"
      {...lastDiaperText(lastDiaper, unit)}
    />
  )
}

export function LastSleepCard({ asleep, current, lastDone, now }: Readonly<SleepCardProps>) {
  const badge = sleepBadge(asleep, lastDone, now)
  return (
    <LastCard
      icon={<MoonIcon />}
      tone="sleep"
      badge={badge ? <Badge tone={badge.tone}>{badge.text}</Badge> : null}
      label="Last Sleep"
      {...lastSleepText(asleep, current, lastDone, now)}
    />
  )
}

export function LastMedCard({ lastMed, unit, now }: Readonly<MedCardProps>) {
  return (
    <LastCard
      icon={<PillIcon />}
      tone="med"
      badge={lastMed ? <Badge>{ago(now - lastMed.at)}</Badge> : null}
      label="Last Medicine"
      {...lastMedText(lastMed, unit)}
    />
  )
}

function LastCard({ icon, tone, badge, label, value, detail }: Readonly<LastCardProps>) {
  const sec = useSection('last')
  return (
    <div className={`card last ${tone}`} {...sec}>
      <div className="last-top">
        <span className={`round-icon ${tone === 'med' ? 'lilac' : tone}`}>{icon}</span>
        {badge}
      </div>
      <span className="last-label">{label}</span>
      <strong>{value}</strong>
      <span className="last-detail">{detail}</span>
    </div>
  )
}
