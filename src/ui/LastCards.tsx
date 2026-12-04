import { useState, type ReactNode } from 'react'
import { Badge } from './controls'
import { BottleIcon, BreastIcon, DiaperIcon, MoonIcon, PillIcon } from './icons'
import { millilitres } from './logDrafts'
import { useSection } from './themeContext'
import { ago } from './time'
import type { DiaperCardProps, FeedCardProps, LastCardProps, MedCardProps, SleepCardProps } from './today.model'
import { lastDiaperText, lastFeedText, lastMedText, lastSleepText, sleepAction, sleepBadge } from './todayRules'
import { TodayCard } from './TodayCard'

const DIAPER_QUICK = [
  { contents: 'wet', label: 'Wet' },
  { contents: 'dirty', label: 'Dirty' },
  { contents: 'both', label: 'Both' },
] as const

export function LastFeedCard({ lastFeed, unit, now, onQuick, bottleAmounts = [], onQuickLog }: Readonly<FeedCardProps>) {
  const nursed = lastFeed?.kind === 'feed' && lastFeed.method === 'breast'
  const lastMilk = lastFeed?.kind === 'feed' && lastFeed.milk ? lastFeed.milk : 'formula'
  const [milk, setMilk] = useState<'formula' | 'breastmilk'>(lastMilk)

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
      extra={
        onQuickLog && bottleAmounts.length > 0 ? (
          <div className="quick-inline">
            <button
              type="button"
              className="chip quick-chip on"
              aria-label={`Milk type: ${milk === 'formula' ? 'Formula' : 'Breastmilk'}, tap to switch`}
              onClick={() => setMilk((m) => (m === 'formula' ? 'breastmilk' : 'formula'))}
            >
              {milk === 'formula' ? 'Formula' : 'Breastmilk'}
            </button>
            {bottleAmounts.map((amt) => (
              <button
                key={amt}
                type="button"
                className="chip quick-chip"
                onClick={() =>
                  onQuickLog({
                    kind: 'feed',
                    at: now,
                    method: 'bottle',
                    amountMl: millilitres(Number(amt), unit),
                    milk,
                  })
                }
              >
                {amt} {unit}
              </button>
            ))}
          </div>
        ) : undefined
      }
    />
  )
}

export function LastDiaperCard({ lastDiaper, unit, now, onQuick, onQuickLog }: Readonly<DiaperCardProps>) {
  return (
    <LastCard
      icon={<DiaperIcon />}
      tone="diaper"
      badge={lastDiaper ? <Badge tone="sage">{ago(now - lastDiaper.at)}</Badge> : null}
      title="Last Diaper"
      actions={[{ label: 'Log diaper', onClick: () => onQuick('diaper') }]}
      {...lastDiaperText(lastDiaper, unit)}
      extra={
        onQuickLog ? (
          <div className="quick-inline">
            {DIAPER_QUICK.map((d) => (
              <button
                key={d.contents}
                type="button"
                className="chip quick-chip"
                onClick={() => onQuickLog({ kind: 'diaper', at: now, contents: d.contents })}
              >
                {d.label}
              </button>
            ))}
          </div>
        ) : undefined
      }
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

function LastCard({ tone, value, detail, extra, ...card }: Readonly<LastCardProps & { extra?: ReactNode }>) {
  const sec = useSection('last')
  return (
    <TodayCard {...card} tone={tone === 'med' ? 'lilac' : tone} className={`last ${tone}`} section={sec}>
      <div className="last-body">
        <strong>{value}</strong>
        <span className="last-detail">{detail}</span>
        {extra}
      </div>
    </TodayCard>
  )
}
