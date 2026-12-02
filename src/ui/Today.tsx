import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent, type ReactNode } from 'react'
import type { NapForecast } from '../domain/analytics'
import { SMALL_CARDS, type CardId } from '../domain/cardOrder'
import type { BabyEvent } from '../domain/events'
import type { LogGap } from '../domain/logReminder'
import { logGapText } from '../domain/notifications'
import { rangeText, tonightText, type Outlook } from '../domain/outlook'
import type { Checkup } from '../knowledge/checkups'
import type { DaySummary, SleepSession } from '../domain/summary'
import type { GrowthTile } from '../domain/growth'
import type { StoredInsight } from '../domain/store'
import { InsightCards } from './InsightCards'
import type { SleepIssue } from '../domain/sleepIssues'
import { formatMinutes } from '../domain/summary'
import type { HandoffBrief } from '../agents/handoff'
import { checkedLogText, SAY_IT_FORM_TOOL, type AgentSubmitEvent } from '../webmcp'
import { Badge } from './controls'
import { Rearrange } from './Rearrange'
import {
  BottleIcon,
  BreastIcon,
  BulbIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  RulerIcon,
  DiaperIcon,
  FaceIcon,
  MicIcon,
  MoonIcon,
  NoteIcon,
  PillIcon,
  PumpIcon,
  SendIcon,
  ShareIcon,
  SparkIcon,
  SunIcon,
} from './icons'
import { clock, eventDetail } from './kinds'
import { ago, duration, formatAmount, type Unit } from './time'
import { useSection } from './themeContext'

type QuickKind = 'feed' | 'breast' | 'diaper' | 'med' | 'note' | 'pump' | 'activity'

interface Props {
  on: (feature: string) => boolean
  baby: string
  now: number
  unit: Unit
  /** The daily sleep goal in hours; the parent sets it. */
  sleepGoalHours: number
  /** Where the goal came from, e.g. "Set by age, typical 14 to 17 h for this age". */
  sleepGoalNote?: string
  /** Problems found in the sleep log. */
  sleepIssues: SleepIssue[]
  onReviewSleep: () => void
  current?: SleepSession
  asleep: boolean
  lastDone?: SleepSession
  day: DaySummary
  forecast?: NapForecast
  outlook: Outlook
  /** Set when nothing was logged for longer than the parent's reminder allows. */
  logGap?: LogGap
  checkup?: Checkup & { around: number }
  lastFeed?: BabyEvent
  lastDiaper?: BabyEvent
  lastMed?: BabyEvent
  brief: HandoffBrief
  text: string
  onText: (t: string) => void
  onSubmitText: () => void
  /** Logs a sentence an assistant filled in through the declarative WebMCP form and says what happened. */
  onAssistantText: (text: string) => Promise<string>
  /** The order of the cards, as the parent left it. */
  order: CardId[]
  onOrder: (order: CardId[]) => void
  onResetOrder: () => void
  speech: { supported: boolean; listening: boolean; start: () => void; stop: () => void }
  onToggleSleep: () => void
  onQuick: (k: QuickKind) => void
  onFullStats: () => void
  onGrowth: () => void
  onVaccines: () => void
  /** The most recent vaccination recorded, if any. */
  lastVaccine?: Extract<BabyEvent, { kind: 'vaccine' }>
  /** The latest weight, length and head size, read-only. */
  growth: GrowthTile[]
  /** Notes the assistant wrote; shown newest first. */
  insights: StoredInsight[]
  onDismissInsight: (id: string) => void
  onShareHandoff: () => void
  onAsk: (prompt?: string) => void
}

export function Today(p: Props) {
  const sleepGoalMin = p.sleepGoalHours * 60
  const awakeFor = p.lastDone?.end !== undefined ? p.now - p.lastDone.end : undefined
  const quick = useSection('quick')
  const composer = useSection('composer')
  const totals = useSection('totals')
  const handoff = useSection('handoff')
  const [arranging, setArranging] = useState(false)
  const returnFocus = useRef(false)

  const cards: Record<CardId, ReactNode> = {
    sayIt: p.on('freeText') && (
      <form
        className="composer"
        {...composer}
        {...SAY_IT_FORM_TOOL}
        onSubmit={(e: FormEvent<HTMLFormElement>) => {
          e.preventDefault()
          const sent = e.nativeEvent as AgentSubmitEvent
          if (sent.agentInvoked && sent.respondWith) {
            // The parent pressed Log it after the assistant filled the box; the assistant is told what happened.
            const outcome = Promise.resolve(new FormData(e.currentTarget).get('text')).then((text) => checkedLogText({ text })).then(p.onAssistantText)
            sent.respondWith(outcome)
            void outcome.then(() => p.onText(''), () => undefined)
            return
          }
          p.onSubmitText()
        }}
      >
        <SparkIcon width={20} height={20} className="composer-spark" />
        <input name="text" value={p.text} onChange={(e) => p.onText(e.target.value)} placeholder="Say it: fed 4oz, she's down" aria-label="Log in your own words" />
        {p.speech.supported && (
          <button
            type="button"
            className={p.speech.listening ? 'icon-button listening' : 'icon-button'}
            aria-label={p.speech.listening ? 'Stop listening' : 'Speak'}
            onClick={p.speech.listening ? p.speech.stop : p.speech.start}
          >
            <MicIcon />
          </button>
        )}
        <button type="submit" className="icon-button send" aria-label="Log it" disabled={!p.text.trim()}>
          <SendIcon width={20} height={20} />
        </button>
      </form>
    ),
    logGap: p.logGap && <LogGapCard baby={p.baby} gap={p.logGap} now={p.now} onQuick={p.onQuick} />,
    quick: (
      <section {...quick}>
        <QuickRow>
          <button type="button" className="quick feed" onClick={() => p.onQuick('feed')}>
            <span>
              <BottleIcon />
            </span>
            Bottle
          </button>
          <button type="button" className="quick breast" onClick={() => p.onQuick('breast')}>
            <span>
              <BreastIcon />
            </span>
            Breast
          </button>
          <button type="button" className="quick diaper" onClick={() => p.onQuick('diaper')}>
            <span>
              <DiaperIcon />
            </span>
            Diaper
          </button>
          <button type="button" className={p.asleep ? 'quick sleep on' : 'quick sleep'} onClick={p.onToggleSleep}>
            <span>{p.asleep ? <SunIcon /> : <MoonIcon />}</span>
            {p.asleep ? 'Wake' : 'Sleep'}
          </button>
          <button type="button" className="quick med" onClick={() => p.onQuick('med')}>
            <span>
              <PillIcon />
            </span>
            Meds
          </button>
          {p.on('pumping') && (
            <button type="button" className="quick pump" onClick={() => p.onQuick('pump')}>
              <span>
                <PumpIcon />
              </span>
              Pump
            </button>
          )}
          {p.on('activities') && (
            <button type="button" className="quick activity" onClick={() => p.onQuick('activity')}>
              <span>
                <FaceIcon />
              </span>
              Play
            </button>
          )}
          <button type="button" className="quick note" onClick={() => p.onQuick('note')}>
            <span>
              <NoteIcon />
            </span>
            Note
          </button>
        </QuickRow>
      </section>
    ),
    feed: p.on('lastCards') && (
<LastCard
          icon={p.lastFeed?.kind === 'feed' && p.lastFeed.method === 'breast' ? <BreastIcon /> : <BottleIcon />}
          tone="oat"
          badge={p.lastFeed ? <Badge>{ago(p.now - p.lastFeed.at)}</Badge> : null}
          label="Last Feed"
          value={
            p.lastFeed?.kind === 'feed'
              ? p.lastFeed.amountMl
                ? formatAmount(p.lastFeed.amountMl, p.unit)
                : p.lastFeed.durationMin
                  ? `${p.lastFeed.durationMin}m`
                  : p.lastFeed.method === 'breast'
                    ? 'Nursing'
                    : 'Solids'
              : '—'
          }
          detail={p.lastFeed ? `${clock(p.lastFeed.at)} • ${eventDetail(p.lastFeed, p.unit).split(' · ')[0]}` : 'No feed logged'}
        />
    ),
    diaper: p.on('lastCards') && (
<LastCard
          icon={<DiaperIcon />}
          tone="sage"
          badge={p.lastDiaper ? <Badge tone="sage">{ago(p.now - p.lastDiaper.at)}</Badge> : null}
          label="Last Diaper"
          value={p.lastDiaper ? eventDetail(p.lastDiaper, p.unit) : '—'}
          detail={p.lastDiaper ? `${clock(p.lastDiaper.at)}${p.lastDiaper.note ? ` • ${p.lastDiaper.note}` : ''}` : 'No change logged'}
        />
    ),
    sleep: p.on('lastCards') && (
<LastCard
          icon={<MoonIcon />}
          tone="lilac"
          badge={p.asleep ? <Badge tone="sage">Sleeping</Badge> : awakeFor !== undefined ? <Badge tone="lilac">Awake {duration(awakeFor)}</Badge> : null}
          label="Last Sleep"
          value={
            p.asleep && p.current
              ? duration(p.now - p.current.start)
              : p.lastDone?.end !== undefined
                ? duration(p.lastDone.end - p.lastDone.start)
                : '—'
          }
          detail={
            p.asleep && p.current
              ? `Since ${clock(p.current.start)}`
              : p.lastDone?.end !== undefined
                ? `${clock(p.lastDone.start)} – ${clock(p.lastDone.end)}`
                : 'No sleep logged'
          }
        />
    ),
    med: p.on('lastCards') && (
<LastCard
            icon={<PillIcon />}
            tone="lilac"
            badge={p.lastMed ? <Badge>{ago(p.now - p.lastMed.at)}</Badge> : null}
            label="Last Medicine"
            value={p.lastMed?.kind === 'med' ? p.lastMed.name.replace(/\b\w/g, (c) => c.toUpperCase()) : '—'}
            detail={p.lastMed ? `${clock(p.lastMed.at)} • ${eventDetail(p.lastMed, p.unit)}` : 'No medicine logged'}
          />
    ),
    nap: p.on('napForecast') && <NapCard {...p} />,
    insights: p.on('aiInsights') && p.insights.length > 0 && <InsightCards cards={p.insights} limit={2} onDismiss={p.onDismissInsight} />,
    sleepIssues: p.sleepIssues.length > 0 && (
        <section className="card" role="alert" aria-label="Sleep log needs a look">
          <div className="card-head">
            <h3>Sleep log needs a look</h3>
            <button type="button" className="link" onClick={p.onReviewSleep}>
              Review <ChevronRightIcon width={16} height={16} />
            </button>
          </div>
          {p.sleepIssues.slice(0, 3).map((i) => (
            <p key={i.key} className="warning">
              {i.message}
            </p>
          ))}
          {p.sleepIssues.length > 3 && <p className="muted small">and {p.sleepIssues.length - 3} more</p>}
        </section>
    ),
    growth: (p.on('growth') || p.on('milestones')) && (
        <section className="card growth-card" aria-label="Growth">
          <div className="card-head">
            <h3>
              <RulerIcon width={18} height={18} /> Growth
            </h3>
            <button type="button" className="link" onClick={p.onGrowth}>
              Growth &amp; milestones <ChevronRightIcon width={16} height={16} />
            </button>
          </div>
          {p.growth.length > 0 ? (
            <div className="mini-tiles" role="list">
              {p.growth.map((t) => (
                <div key={t.measure} role="listitem">
                  <span className="muted small">{t.label}</span>
                  <b>{t.text}</b>
                  <span className="muted small">{new Date(t.at).toLocaleDateString([], { month: 'short', day: 'numeric' })}</span>
                  {t.rank && <span className="muted small">{t.rank}</span>}
                </div>
              ))}
            </div>
          ) : (
            <p className="muted small">No measurements yet. Add weight, length or head size from Log &gt; Growth.</p>
          )}
        </section>
    ),
    vaccines: p.on('vaccines') && (
        <section className="card" aria-label="Vaccines">
          <div className="card-head">
            <h3>
              <PillIcon width={18} height={18} /> Vaccines
            </h3>
            <button type="button" className="link" onClick={p.onVaccines}>
              Vaccination record <ChevronRightIcon width={16} height={16} />
            </button>
          </div>
          {p.lastVaccine ? (
            <p className="muted small">
              Last recorded: {p.lastVaccine.label}
              {p.lastVaccine.dose ? `, dose ${p.lastVaccine.dose}` : ''}, {new Date(p.lastVaccine.at).toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' })}.
            </p>
          ) : (
            <p className="muted small">No vaccines recorded yet. Add them from Log &gt; Vaccines.</p>
          )}
        </section>
    ),
    totals: p.on('totals') && (
      <section className="card totals" {...totals}>
        <div className="card-head">
          <h3>
            <span className="ring-glyph" aria-hidden="true" />
            Today's Totals
          </h3>
          {p.on('analytics') && (
            <button type="button" className="link" onClick={p.onFullStats}>
              Full stats <ChevronRightIcon width={16} height={16} />
            </button>
          )}
        </div>
        <div className="mini-tiles">
          <div>
            <span className="mini-icon">
              <BottleIcon />
            </span>
            <span>
              <small>Feeds</small>
              <b>{p.day.feedMl ? formatAmount(p.day.feedMl, p.unit) : p.day.feeds}</b>
              {p.day.feedMl ? <small> ({p.day.feeds}x)</small> : null}
            </span>
          </div>
          <div>
            <span className="mini-icon">
              <DiaperIcon />
            </span>
            <span>
              <small>Diapers</small>
              <b>{p.day.changes === 1 ? '1 change' : `${p.day.changes} changes`}</b>
            </span>
          </div>
          {p.on('activities') && p.day.tummyMinutes > 0 && (
            <div>
              <span className="mini-icon">
                <FaceIcon />
              </span>
              <span>
                <small>Tummy time</small>
                <b>{formatMinutes(p.day.tummyMinutes)}</b>
              </span>
            </div>
          )}
          {p.on('pumping') && p.day.pumpMl > 0 && (
            <div>
              <span className="mini-icon">
                <PumpIcon />
              </span>
              <span>
                <small>Pumped</small>
                <b>{formatAmount(p.day.pumpMl, p.unit)}</b>
              </span>
            </div>
          )}
        </div>
        <div className="goal-row">
          <span>
            <MoonIcon width={18} height={18} /> Sleep
          </span>
          <span>
            <b>{formatMinutes(p.day.sleepMinutes)}</b> / {p.sleepGoalHours}h goal
          </span>
        </div>
        {p.sleepGoalNote && <p className="muted small">{p.sleepGoalNote}</p>}
        <div className="progress" role="progressbar" aria-valuemin={0} aria-valuemax={sleepGoalMin} aria-valuenow={p.day.sleepMinutes}>
          <span style={{ width: `${Math.min(100, (p.day.sleepMinutes / sleepGoalMin) * 100)}%` }} />
        </div>
      </section>
    ),
    comingUp: p.on('insights') && hasComingUp(p) && <ComingUp {...p} />,
    handoff: p.on('handoff') && (
      <section className="card tip" {...handoff}>
        <span className="tip-icon">
          <BulbIcon />
        </span>
        <div>
          <p className="eyebrow">Handoff</p>
          <h3>{p.brief.headline}</h3>
          <div className="tip-actions">
            <button type="button" className="link strong" onClick={p.onShareHandoff}>
              <ShareIcon width={16} height={16} /> Share handoff
            </button>
            {p.on('agent') && (
              <button type="button" className="link muted" onClick={() => p.onAsk()}>
                Ask the agent
              </button>
            )}
          </div>
        </div>
      </section>
    ),
  }
  const visible = new Set(p.order.filter((id) => cards[id]))

  if (arranging) {
    return (
      <div className="stack">
        <Rearrange
          order={p.order}
          visible={visible}
          onChange={p.onOrder}
          onReset={p.onResetOrder}
          onDone={() => {
            returnFocus.current = true
            setArranging(false)
          }}
        />
      </div>
    )
  }

  // The cards are moved in the page itself, not with CSS, so Tab and TalkBack follow what is seen.
  return (
    <div className="today-grid">
      {p.order.map(
        (id) =>
          visible.has(id) && (
            <div key={id} data-card={id} className={SMALL_CARDS.has(id) ? 'slot small-card' : 'slot'}>
              {cards[id]}
            </div>
          ),
      )}
      <button
        type="button"
        className="link muted rearrange-open"
        ref={(el) => {
          if (el && returnFocus.current) {
            returnFocus.current = false
            el.focus()
          }
        }}
        onClick={() => setArranging(true)}
      >
        Rearrange cards
      </button>
    </div>
  )
}

/** Swipe on touch, scroll sideways on a trackpad, arrows for a mouse, arrow keys between options. */
function QuickRow({ children }: { children: ReactNode }) {
  const row = useRef<HTMLDivElement>(null)
  const [edges, setEdges] = useState({ prev: false, next: false })

  function measure() {
    const el = row.current
    if (!el) return
    setEdges({ prev: el.scrollLeft > 1, next: el.scrollLeft + el.clientWidth < el.scrollWidth - 1 })
  }

  useEffect(() => {
    const el = row.current
    if (!el) return
    measure()
    const resize = new ResizeObserver(measure)
    resize.observe(el)
    return () => resize.disconnect()
  }, [])

  function page(dir: 1 | -1) {
    const el = row.current
    if (el) el.scrollBy({ left: dir * el.clientWidth * 0.8 })
  }

  function onKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return
    const buttons = [...e.currentTarget.querySelectorAll<HTMLButtonElement>('.quick')]
    const at = buttons.indexOf(document.activeElement as HTMLButtonElement)
    const next = buttons[at + (e.key === 'ArrowRight' ? 1 : -1)]
    if (at === -1 || !next) return
    e.preventDefault()
    next.focus()
  }

  return (
    <div className="quick-carousel">
      <div className="quick-row" ref={row} onScroll={measure} onKeyDown={onKeyDown}>
        {children}
      </div>
      {edges.prev && (
        <button type="button" className="quick-arrow prev" aria-label="Show earlier options" tabIndex={-1} onClick={() => page(-1)}>
          <ChevronLeftIcon width={18} height={18} />
        </button>
      )}
      {edges.next && (
        <button type="button" className="quick-arrow next" aria-label="Show more options" tabIndex={-1} onClick={() => page(1)}>
          <ChevronRightIcon width={18} height={18} />
        </button>
      )}
    </div>
  )
}

function LogGapCard({ baby, gap, now, onQuick }: { baby: string; gap: LogGap; now: number; onQuick: (k: QuickKind) => void }) {
  const { title, body } = logGapText(baby, gap, now)
  return (
    <section className="card tip" role="status">
      <span className="tip-icon">
        <NoteIcon />
      </span>
      <div>
        <p className="eyebrow">Reminder</p>
        <h3>{title}</h3>
        <p className="muted">{body}</p>
        <div className="tip-actions">
          <button type="button" className="link strong" onClick={() => onQuick('feed')}>
            Log a feed
          </button>
          <button type="button" className="link strong" onClick={() => onQuick('diaper')}>
            Log a diaper
          </button>
          <button type="button" className="link muted" onClick={() => onQuick('note')}>
            All quiet
          </button>
        </div>
      </div>
    </section>
  )
}

function LastCard(props: {
  icon: ReactNode
  tone: 'lilac' | 'sage' | 'oat'
  badge: ReactNode
  label: string
  value: string
  detail: string
}) {
  const sec = useSection('last')
  return (
    <div className="card last" {...sec}>
      <div className="last-top">
        <span className={`round-icon ${props.tone}`}>{props.icon}</span>
        {props.badge}
      </div>
      <span className="last-label">{props.label}</span>
      <strong>{props.value}</strong>
      <span className="last-detail">{props.detail}</span>
    </div>
  )
}

function NapCard(p: Pick<Props, 'asleep' | 'baby' | 'current' | 'forecast' | 'now'>) {
  const sec = useSection('nap')
  const f = p.forecast
  if (p.asleep && p.current) {
    return (
      <section className="card nap" {...sec}>
        <div className="nap-head">
          <h3>
            <MoonIcon width={20} height={20} /> Sleeping
          </h3>
          <Badge tone="sage">Resting</Badge>
        </div>
        <p className="nap-label">Asleep since {clock(p.current.start)}</p>
        <p className="nap-time">{duration(p.now - p.current.start)}</p>
        {f && <p className="nap-meta">Usual wake window: {formatMinutes(f.wakeWindowMin)}</p>}
      </section>
    )
  }
  if (!f || f.nextNapAt === undefined || f.awakeSince === undefined) {
    return (
      <section className="card nap" {...sec}>
        <div className="nap-head">
          <h3>
            <SparkIcon width={20} height={20} /> Next Nap
          </h3>
          <Badge tone="lilac">Learning</Badge>
        </div>
        <p className="nap-meta">
          Log a few naps and Calendaby will learn {p.baby}'s wake window and predict the next one. It uses only your own logs.
        </p>
      </section>
    )
  }
  const left = Math.round((f.nextNapAt - p.now) / 60_000)
  if (left < -60) {
    // Long past the estimate usually means a sleep was not logged, not a baby awake for hours.
    return (
      <section className="card nap" {...sec}>
        <div className="nap-head">
          <h3>
            <SparkIcon width={20} height={20} /> Next Nap
          </h3>
          <Badge>Check logs</Badge>
        </div>
        <p className="nap-label">Last sleep ended</p>
        <p className="nap-time">{clock(f.awakeSince)}</p>
        <p className="nap-meta">
          That's {duration(p.now - f.awakeSince)} ago, well past {p.baby}'s usual {formatMinutes(f.wakeWindowMin)} wake window. Log any sleep since then
          and the estimate will update.
        </p>
      </section>
    )
  }
  const progress = Math.min(1, Math.max(0, (p.now - f.awakeSince) / (f.wakeWindowMin * 60_000)))
  const r = 44
  const c = 2 * Math.PI * r
  return (
    <section className="card nap" {...sec}>
      <div className="nap-head">
        <h3>
          <SparkIcon width={20} height={20} /> Next Nap
        </h3>
        <Badge tone={left < 0 ? 'oat' : 'lilac'}>{left < 0 ? 'Due now' : left <= 15 ? 'Soon' : 'On track'}</Badge>
      </div>
      <div className="nap-body">
        <div>
          <p className="nap-label">Predicted nap</p>
          <p className="nap-time">{clock(f.nextNapAt)}</p>
          <p className="nap-meta">Wake window: {formatMinutes(f.wakeWindowMin)}</p>
          <p className="nap-meta">Awake since: {clock(f.awakeSince)}</p>
        </div>
        <svg className="nap-ring" viewBox="0 0 108 108" role="img" aria-label={`${Math.abs(left)} minutes ${left < 0 ? 'over' : 'left'}`}>
          <circle cx="54" cy="54" r={r} className="ring-track" />
          <circle cx="54" cy="54" r={r} className="ring-fill" strokeDasharray={c} strokeDashoffset={c * (1 - progress)} />
          <text x="54" y="54" className="ring-num">
            {Math.abs(left)}
          </text>
          <text x="54" y="72" className="ring-label">
            {left < 0 ? 'MINS OVER' : 'MINS LEFT'}
          </text>
        </svg>
      </div>
    </section>
  )
}

/** The evening line is shown from 4 pm. */
function tonightFor(p: Pick<Props, 'now' | 'outlook'>) {
  return new Date(p.now).getHours() >= 16 ? p.outlook.tonight : undefined
}

function hasComingUp(p: Pick<Props, 'now' | 'outlook' | 'checkup'>) {
  return p.outlook.items.length > 0 || Boolean(tonightFor(p)) || Boolean(p.checkup)
}

// Three items at most and advice behind a tap, so the screen stays calm.
function ComingUp(p: Pick<Props, 'on' | 'baby' | 'now' | 'outlook' | 'checkup' | 'onAsk'>) {
  const [open, setOpen] = useState<string>()
  const sec = useSection('advice')
  const items = p.outlook.items.slice(0, 3)
  const tonight = tonightFor(p)
  const checkup = p.checkup
  return (
    <section className="card insight" {...sec}>
      <div className="card-head">
        <h3>
          <SparkIcon width={20} height={20} /> Coming up
        </h3>
      </div>
      <div className="stack">
        {items.map((item) => (
          <button key={item.id} type="button" className="insight-row" aria-expanded={open === item.id} onClick={() => setOpen(open === item.id ? undefined : item.id)}>
            <span className="card-head">
              <b>{item.title}</b>
              <span className="range">{rangeText(item, clock)}</span>
            </span>
            <small className="muted">{item.note}</small>
            {open === item.id && <p>{item.advice}</p>}
          </button>
        ))}
        {checkup && (
          <button type="button" className="insight-row" aria-expanded={open === 'checkup'} onClick={() => setOpen(open === 'checkup' ? undefined : 'checkup')}>
            <span className="card-head">
              <b>Checkup: {checkup.label}</b>
              <span className="range">{new Date(checkup.around).toLocaleDateString([], { month: 'short', day: 'numeric' })}</span>
            </span>
            <small className="muted">{checkup.vaccines.length > 0 ? `Vaccines: ${checkup.vaccines.join(', ')}` : 'Well-baby visit, no vaccines due'}</small>
            {open === 'checkup' && <p>US schedule (2025 CDC/AAP). Book ahead and confirm the plan with your pediatrician.</p>}
          </button>
        )}
        {tonight && (
          <p className="tonight">
            <MoonIcon width={16} height={16} /> Tonight: {tonightText(tonight, clock)}
          </p>
        )}
      </div>
      {items.some((i) => i.basis !== 'own') && <p className="fine">Typical ranges for age, not medical advice. Confirm with your pediatrician.</p>}
      {p.on('agent') && (
        <div className="tip-actions">
          <button
            type="button"
            className="link muted"
            onClick={() => p.onAsk(`Predict the rest of ${p.baby}'s day and give me advice based on recent sleep, feeding, and diaper logs.`)}
          >
            Ask the coach
          </button>
        </div>
      )}
    </section>
  )
}
