import type { CoParentDuplicate } from '../domain/duplicateEvents.model'
import { MoonIcon, PillIcon, RulerIcon } from './icons'
import type { GrowthCardProps, SleepIssuesProps, VaccineCardProps } from './today.model'
import { shortDate } from './todayRules'
import { TodayCard } from './TodayCard'

export function SleepIssuesCard({ sleepIssues, onReviewSleep }: Readonly<SleepIssuesProps>) {
  return (
    <TodayCard role="alert" tone="oat" icon={<MoonIcon />} title="Sleep log needs a look" actions={[{ label: 'Review', onClick: onReviewSleep }]}>
      <div>
        {sleepIssues.slice(0, 3).map((i) => (
          <p key={i.key} className="warning">
            {i.message}
          </p>
        ))}
        {sleepIssues.length > 3 && <p className="muted small">and {sleepIssues.length - 3} more</p>}
      </div>
    </TodayCard>
  )
}

export function DuplicateWarningsCard({
  duplicateWarnings,
  onReview,
}: Readonly<{ duplicateWarnings: readonly CoParentDuplicate[]; onReview: () => void }>) {
  return (
    <TodayCard role="alert" tone="oat" icon={<MoonIcon />} title="Possible duplicate entries" actions={[{ label: 'Review', onClick: onReview }]}>
      <div>
        {duplicateWarnings.slice(0, 3).map((d) => (
          <p key={d.key} className="warning">
            {d.message}
          </p>
        ))}
        {duplicateWarnings.length > 3 && <p className="muted small">and {duplicateWarnings.length - 3} more</p>}
      </div>
    </TodayCard>
  )
}

export function GrowthSummaryCard({ growth, onGrowth }: Readonly<GrowthCardProps>) {
  return (
    <TodayCard tone="lilac" icon={<RulerIcon />} title="Growth" actions={[{ label: 'Growth & milestones', onClick: onGrowth }]}>
      {growth.length > 0 ? (
        <ul className="mini-tiles">
          {growth.map((t) => (
            <li key={t.measure}>
              <span className="muted small">{t.label}</span>
              <b>{t.text}</b>
              <span className="muted small">{shortDate(t.at)}</span>
              {t.rank && <span className="muted small">{t.rank}</span>}
            </li>
          ))}
        </ul>
      ) : (
        <p className="muted small">No measurements yet. Add weight, length or head size from Log &gt; Growth.</p>
      )}
    </TodayCard>
  )
}

export function VaccineSummaryCard({ lastVaccine, onVaccines }: Readonly<VaccineCardProps>) {
  return (
    <TodayCard tone="lilac" icon={<PillIcon />} title="Vaccines" actions={[{ label: 'Vaccination record', onClick: onVaccines }]}>
      {lastVaccine ? (
        <p className="muted small">
          Last recorded: {lastVaccine.label}
          {lastVaccine.dose ? `, dose ${lastVaccine.dose}` : ''}, {new Date(lastVaccine.at).toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' })}.
        </p>
      ) : (
        <p className="muted small">No vaccines recorded yet. Add them from Log &gt; Vaccines.</p>
      )}
    </TodayCard>
  )
}
