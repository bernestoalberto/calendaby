import { Badge } from './controls'
import { BottleIcon, BreastIcon, DiaperIcon, MoonIcon, PillIcon } from './icons'
import { useSection } from './themeContext'
import { ago } from './time'
import type { DiaperCardProps, FeedCardProps, LastCardProps, MedCardProps, SleepCardProps } from './today.model'
import { lastDiaperText, lastFeedText, lastMedText, lastSleepText, sleepAction, sleepBadge } from './todayRules'
import { TodayCard } from './TodayCard'

export function LastFeedCard({ lastFeed, unit, now, onQuick }: Readonly<FeedCardProps>) {
  const nursed = lastFeed?.kind === 'feed' && lastFeed.method === 'breast'
  return (
    <LastCard
      icon={nursed ? <BreastIcon /> : <BottleIcon />}
      tone="feed"
      badge={lastFeed ? <Badge>{ago(now - lastFeed.at)}</Badge> : null}
      title="Last Feed"
      actions={[
        { label: 'Bottle', onClick: () => onQuick('feed') },
        { label: 'Breast', onClick: () => onQuick('breast') },
      ]}
      {...lastFeedText(lastFeed, unit)}
    />
  )
}

export function LastDiaperCard({ lastDiaper, unit, now, onQuick }: Readonly<DiaperCardProps>) {
  return (
    <LastCard
      icon={<DiaperIcon />}
      tone="diaper"
      badge={lastDiaper ? <Badge tone="sage">{ago(now - lastDiaper.at)}</Badge> : null}
      title="Last Diaper"
      actions={[{ label: 'Log diaper', onClick: () => onQuick('diaper') }]}
      {...lastDiaperText(lastDiaper, unit)}
    />
  )
}

export function LastSleepCard({ asleep, current, lastDone, now, onToggleSleep }: Readonly<SleepCardProps>) {
  const badge = sleepBadge(asleep, lastDone, now)
  return (
    <LastCard
      icon={<MoonIcon />}
      tone="sleep"
      badge={badge ? <Badge tone={badge.tone}>{badge.text}</Badge> : null}
      title="Last Sleep"
      actions={[sleepAction(asleep, onToggleSleep, 'last sleep')]}
      {...lastSleepText(asleep, current, lastDone, now)}
    />
  )
}

export function LastMedCard({ lastMed, unit, now, onQuick }: Readonly<MedCardProps>) {
  return (
    <LastCard
      icon={<PillIcon />}
      tone="med"
      badge={lastMed ? <Badge>{ago(now - lastMed.at)}</Badge> : null}
      title="Last Medicine"
      actions={[{ label: 'Log medicine', onClick: () => onQuick('med') }]}
      {...lastMedText(lastMed, unit)}
    />
  )
}

function LastCard({ tone, value, detail, ...card }: Readonly<LastCardProps>) {
  const sec = useSection('last')
  return (
    <TodayCard {...card} tone={tone === 'med' ? 'lilac' : tone} className={`last ${tone}`} section={sec}>
      <div className="last-body">
        <strong>{value}</strong>
        <span className="last-detail">{detail}</span>
      </div>
    </TodayCard>
  )
}
