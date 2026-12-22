import { useState } from 'react'
import type { DraftEvent } from '../domain/events'
import { startingMilk } from '../domain/feedChips'
import { MIN_FEED } from '../domain/feedGuidance'
import { useFeedMax } from './feedMaxContext'
import {
  ACTIVITY_GOOD_MS,
  ACTIVITY_WARN_MS,
  DIAPER_GOOD_MS,
  DIAPER_WARN_MS,
  FEED_GOOD_MS,
  FEED_WARN_MS,
  metricClass,
  recencyTone,
  sleepTone,
} from '../domain/metricTone'
import { useChoices } from './choicesContext'
import { Badge } from './controls'
import { BottleIcon, BreastIcon, DiaperIcon, FaceIcon, MoonIcon, PillIcon, PumpIcon } from './icons'
import { millilitres } from './logDrafts'
import { NextNap } from './NextNap'
import { useSection } from './themeContext'
import { ago } from './time'
import type { ConfiguredLastCardProps, LastCardKey, LastCardSpec, TodayProps } from './today.model'
import { lastActivityText, lastDiaperText, lastFeedText, lastMedText, lastPumpText, lastSleepText, sleepAction, sleepBadge } from './todayRules'
import { TodayCard } from './TodayCard'

const DEFAULT_MILK = 'formula'
/** The switch in Profile > Features that turns the next nap prediction off. */
const NAP_FEATURE = 'napForecast'

function FeedQuickChips({ today }: Readonly<{ today: TodayProps }>) {
  const { lastMilk = DEFAULT_MILK, unit, now, bottleAmounts = [], onQuickLog, feedMilk = 'last', feedMilkButton = true } = today
  const feedMax = useFeedMax()
  const [picked, setPicked] = useState<'formula' | 'breastmilk'>()
  const milk = picked ?? startingMilk(feedMilk, lastMilk)
  const validAmounts = bottleAmounts.filter((amt) => {
    const n = Number(amt)
    return Number.isFinite(n) && n >= MIN_FEED[unit] && n <= feedMax[unit]
  })
  if (!onQuickLog || validAmounts.length === 0) return null
  return (
    <div className="quick-inline">
      {feedMilkButton && (
        <button
          type="button"
          className="chip quick-chip on"
          aria-label={`Milk type: ${milk === 'formula' ? 'Formula' : 'Breastmilk'}, tap to switch`}
          onClick={() => setPicked(milk === 'formula' ? 'breastmilk' : 'formula')}
        >
          {milk === 'formula' ? 'Formula' : 'Breastmilk'}
        </button>
      )}
      {validAmounts.map((amt) => (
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
  )
}

function DiaperQuickChips({ today }: Readonly<{ today: TodayProps }>) {
  const { now, onQuickLog } = today
  const contents = useChoices('diaperContents')
  if (!onQuickLog) return null
  return (
    <div className="quick-inline">
      {contents.map((d) => (
        <button
          key={d.value}
          type="button"
          className="chip quick-chip"
          onClick={() => onQuickLog({ kind: 'diaper', at: now, contents: d.value as Extract<DraftEvent, { kind: 'diaper' }>['contents'] })}
        >
          {d.label}
        </button>
      ))}
    </div>
  )
}

const BOTH_FEED_TABS = ['feed', 'breast'] as const
const FEED_BUTTON_LABEL = { feed: 'Bottle', breast: 'Breast' } as const

const LAST_CARD_SPECS: Record<LastCardKey, LastCardSpec> = {
  feed: {
    tone: 'feed',
    title: 'Last Feed',
    icon: (p) => (p.lastFeed?.kind === 'feed' && p.lastFeed.method === 'breast' ? <BreastIcon /> : <BottleIcon />),
    badge: (p) => (p.lastFeed ? <Badge>{ago(p.now - p.lastFeed.at)}</Badge> : null),
    text: (p) => lastFeedText(p.lastFeed, p.unit),
    valueTone: (p) => recencyTone(p.lastFeed ? p.now - p.lastFeed.at : undefined, FEED_GOOD_MS, FEED_WARN_MS),
    actions: (p) => (p.feedTabs ?? BOTH_FEED_TABS).map((tab) => ({ label: FEED_BUTTON_LABEL[tab], onClick: () => p.onQuick(tab) })),
    extra: (p) => <FeedQuickChips today={p} />,
  },
  diaper: {
    tone: 'diaper',
    title: 'Last Diaper',
    icon: () => <DiaperIcon />,
    badge: (p) => (p.lastDiaper ? <Badge tone="sage">{ago(p.now - p.lastDiaper.at)}</Badge> : null),
    text: (p) => lastDiaperText(p.lastDiaper, p.unit),
    valueTone: (p) => recencyTone(p.lastDiaper ? p.now - p.lastDiaper.at : undefined, DIAPER_GOOD_MS, DIAPER_WARN_MS),
    actions: (p) => [{ label: 'Log diaper', onClick: () => p.onQuick('diaper') }],
    extra: (p) => <DiaperQuickChips today={p} />,
  },
  sleep: {
    tone: 'sleep',
    title: 'Sleep',
    icon: () => <MoonIcon />,
    badge: (p) => {
      const b = sleepBadge(p.asleep, p.lastDone, p.now)
      return b ? <Badge tone={b.tone}>{b.text}</Badge> : null
    },
    text: (p) => lastSleepText(p.asleep, p.current, p.lastDone, p.now),
    valueTone: (p) => sleepTone(p.asleep, p.forecast, p.now),
    actions: (p) => [sleepAction(p.asleep, p.onToggleSleep)],
    extra: (p) => (p.on(NAP_FEATURE) && !(p.asleep && p.current) ? <NextNap {...p} /> : null),
  },
  med: {
    tone: 'med',
    title: 'Last Medicine',
    icon: () => <PillIcon />,
    badge: (p) => (p.lastMed ? <Badge>{ago(p.now - p.lastMed.at)}</Badge> : null),
    text: (p) => lastMedText(p.lastMed, p.unit),
    actions: (p) => [{ label: 'Log medicine', onClick: () => p.onQuick('med') }],
  },
  activity: {
    tone: 'sage',
    title: 'Last Activity',
    icon: () => <FaceIcon />,
    badge: (p) => (p.lastActivity ? <Badge tone="sage">{ago(p.now - p.lastActivity.at)}</Badge> : null),
    text: (p) => lastActivityText(p.lastActivity, p.activityTypes),
    valueTone: (p) => recencyTone(p.lastActivity ? p.now - p.lastActivity.at : undefined, ACTIVITY_GOOD_MS, ACTIVITY_WARN_MS),
    actions: (p) => [{ label: 'Log activity', onClick: () => p.onQuick('activity') }],
  },
  pump: {
    tone: 'med',
    title: 'Last Pump',
    icon: () => <PumpIcon />,
    badge: (p) => (p.lastPump ? <Badge>{ago(p.now - p.lastPump.at)}</Badge> : null),
    text: (p) => lastPumpText(p.lastPump, p.unit),
    actions: (p) => [{ label: 'Log pump', onClick: () => p.onQuick('pump') }],
  },
}

/** Renders any configured "Last ..." dashboard card by its key from `LAST_CARD_SPECS`. */
export function ConfiguredLastCard({ id, today }: Readonly<ConfiguredLastCardProps>) {
  const sec = useSection('last')
  const spec = LAST_CARD_SPECS[id]
  const { value, detail } = spec.text(today)
  const toneProp = spec.tone === 'med' ? 'lilac' : spec.tone
  return (
    <TodayCard
      tone={toneProp}
      icon={spec.icon(today)}
      title={spec.title}
      badge={spec.badge(today)}
      actions={spec.actions(today)}
      className={`last ${spec.tone}`}
      section={sec}
    >
      <div className="last-body">
        <strong className={metricClass(spec.valueTone?.(today))}>{value}</strong>
        <span className="last-detail">{detail}</span>
        {spec.extra?.(today)}
      </div>
    </TodayCard>
  )
}
