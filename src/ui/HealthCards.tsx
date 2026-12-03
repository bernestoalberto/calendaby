import { ChevronRightIcon, PillIcon, RulerIcon } from './icons'
import type { GrowthCardProps, SleepIssuesProps, VaccineCardProps } from './today.model'
import { shortDate } from './todayRules'

export function SleepIssuesCard({ sleepIssues, onReviewSleep }: Readonly<SleepIssuesProps>) {
  return (
    <section className="card" role="alert" aria-label="Sleep log needs a look">
      <div className="card-head">
        <h3>Sleep log needs a look</h3>
        <button type="button" className="link" onClick={onReviewSleep}>
          Review <ChevronRightIcon width={16} height={16} />
        </button>
      </div>
      {sleepIssues.slice(0, 3).map((i) => (
        <p key={i.key} className="warning">
          {i.message}
        </p>
      ))}
      {sleepIssues.length > 3 && <p className="muted small">and {sleepIssues.length - 3} more</p>}
    </section>
  )
}

export function GrowthSummaryCard({ growth, onGrowth }: Readonly<GrowthCardProps>) {
  return (
    <section className="card growth-card" aria-label="Growth">
      <div className="card-head">
        <h3>
          <RulerIcon width={18} height={18} /> Growth
        </h3>
        <button type="button" className="link" onClick={onGrowth}>
          Growth &amp; milestones <ChevronRightIcon width={16} height={16} />
        </button>
      </div>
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
    </section>
  )
}

export function VaccineSummaryCard({ lastVaccine, onVaccines }: Readonly<VaccineCardProps>) {
  return (
    <section className="card" aria-label="Vaccines">
      <div className="card-head">
        <h3>
          <PillIcon width={18} height={18} /> Vaccines
        </h3>
        <button type="button" className="link" onClick={onVaccines}>
          Vaccination record <ChevronRightIcon width={16} height={16} />
        </button>
      </div>
      {lastVaccine ? (
        <p className="muted small">
          Last recorded: {lastVaccine.label}
          {lastVaccine.dose ? `, dose ${lastVaccine.dose}` : ''}, {new Date(lastVaccine.at).toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' })}.
        </p>
      ) : (
        <p className="muted small">No vaccines recorded yet. Add them from Log &gt; Vaccines.</p>
      )}
    </section>
  )
}
