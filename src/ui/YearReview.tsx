import { useState } from 'react'
import { formatMinutes } from '../domain/summary'
import { availableReviewYears, buildYearReview, formatYearReviewText } from '../domain/yearReview'
import type { YearReview } from '../domain/yearReview.model'
import { Badge, Sheet } from './controls'
import { ShareIcon } from './icons'
import { formatAmount, type Unit } from './time'
import type { ReviewSlide, YearReviewProps } from './yearReview.model'

function optionalPlaySlide(r: YearReview): ReviewSlide | undefined {
  const { totalMinutes, topActivity, milestonesYes, vaccines } = r.activities
  if (totalMinutes === 0 && milestonesYes === 0 && vaccines === 0) return undefined
  const details: string[] = []
  if (topActivity) details.push(`Top activity: ${topActivity.label} (${formatMinutes(topActivity.minutes)})`)
  if (milestonesYes > 0) details.push(`Milestones checked Yes: ${milestonesYes}`)
  if (vaccines > 0) details.push(`Vaccines recorded: ${vaccines}`)
  return {
    id: 'play',
    title: 'Play & milestones',
    stat: totalMinutes > 0 ? formatMinutes(totalMinutes) : `${milestonesYes} milestones`,
    details,
  }
}

function optionalGrowthSlide(r: YearReview): ReviewSlide | undefined {
  if (r.growth.measurements === 0) return undefined
  const details: string[] = []
  if (r.growth.weightDeltaText) details.push(`Weight gained: ${r.growth.weightDeltaText}`)
  if (r.growth.lengthDeltaText) details.push(`Length gained: ${r.growth.lengthDeltaText}`)
  details.push(`${r.growth.measurements} measurement entries in ${r.year}`)
  return {
    id: 'growth',
    title: 'Growth',
    stat: r.growth.weightDeltaText ?? `${r.growth.measurements} check-ins`,
    details,
  }
}

function buildSlides(r: YearReview, baby: string, unit: Unit): ReviewSlide[] {
  const slides: ReviewSlide[] = [
    {
      id: 'overview',
      title: `${r.year} at a glance`,
      stat: `${r.totalEvents} entries`,
      details: [
        `${r.activeDays} active days logged for ${baby}`,
        `Longest streak: ${r.longestStreakDays} days`,
        ...(r.busiestMonth ? [`Busiest month: ${r.busiestMonth.label} (${r.busiestMonth.count} entries)`] : []),
        ...(r.topCaregiver ? [`Top caregiver: ${r.topCaregiver.name} (${r.topCaregiver.count} logs)`] : []),
      ],
    },
    {
      id: 'sleep',
      title: 'Sleep',
      stat: formatMinutes(r.sleep.totalMinutes),
      details: [
        `${r.sleep.naps} daytime naps`,
        ...(r.sleep.longestStretchMin > 0 ? [`Longest stretch: ${formatMinutes(r.sleep.longestStretchMin)}`] : []),
      ],
    },
    {
      id: 'feeding',
      title: 'Feeding & pumping',
      stat: `${r.feeding.feeds} feeds`,
      details: [
        ...(r.feeding.bottleMl > 0 ? [`Bottle total: ${formatAmount(r.feeding.bottleMl, unit)}`] : []),
        ...(r.feeding.nursingMinutes > 0 ? [`Nursing total: ${formatMinutes(r.feeding.nursingMinutes)}`] : []),
        ...(r.feeding.pumpMl > 0 ? [`Pumped milk: ${formatAmount(r.feeding.pumpMl, unit)}`] : []),
      ],
    },
    {
      id: 'diapers',
      title: 'Diapers',
      stat: `${r.diapers.changes} changes`,
      details: [`Wet: ${r.diapers.wet}`, `Dirty: ${r.diapers.dirty}`, `Both: ${r.diapers.both}`],
    },
  ]

  const play = optionalPlaySlide(r)
  if (play) slides.push(play)
  const growth = optionalGrowthSlide(r)
  if (growth) slides.push(growth)
  return slides
}

function ReviewBody({
  year,
  totalEvents,
  slides,
  viewAll,
  index,
  onIndex,
}: Readonly<{
  year: number
  totalEvents: number
  slides: readonly ReviewSlide[]
  viewAll: boolean
  index: number
  onIndex: (next: number) => void
}>) {
  if (totalEvents === 0) {
    return (
      <section className="card">
        <p className="muted">No entries logged in {year} yet. Once you log a few days, your recap will appear here.</p>
      </section>
    )
  }
  if (viewAll) {
    return (
      <>
        {slides.map((s) => (
          <section key={s.id} className="card">
            <div className="card-head">
              <h3>{s.title}</h3>
              <Badge tone="sage">{s.stat}</Badge>
            </div>
            <ul>
              {s.details.map((d) => (
                <li key={d}>{d}</li>
              ))}
            </ul>
          </section>
        ))}
      </>
    )
  }
  const current = slides[index]
  if (!current) return null
  return (
    <section className="card">
      <div className="card-head">
        <h3>{current.title}</h3>
        <Badge tone="lilac">
          {index + 1} / {slides.length}
        </Badge>
      </div>
      <p className="page-title">{current.stat}</p>
      <ul>
        {current.details.map((d) => (
          <li key={d}>{d}</li>
        ))}
      </ul>
      <div className="card-foot">
        <button type="button" className="chip-button" disabled={index === 0} onClick={() => onIndex(index - 1)}>
          Prev
        </button>
        <button type="button" className="pill primary" disabled={index >= slides.length - 1} onClick={() => onIndex(index + 1)}>
          Next
        </button>
      </div>
    </section>
  )
}

export function YearReviewSheet({ baby, now, events, unit, schedule, activityTypes, onShare, onClose }: Readonly<YearReviewProps>) {
  const years = availableReviewYears(events, now)
  const [year, setYear] = useState(years[0])
  const [index, setIndex] = useState(0)
  const [viewAll, setViewAll] = useState(false)

  const review = buildYearReview({ events, year, unit, schedule, activityTypes })
  const slides = buildSlides(review, baby, unit)
  const safeIndex = Math.min(index, Math.max(0, slides.length - 1))

  return (
    <Sheet title={`${baby}'s ${year} Year in Review`} onClose={onClose}>
      <div className="stack">
        <div className="row-field">
          {years.length > 1 ? (
            <label className="field">
              <span className="field-label">Year</span>
              <select
                value={year}
                onChange={(e) => {
                  setYear(Number(e.target.value))
                  setIndex(0)
                }}
              >
                {years.map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <Badge tone="lilac">{year}</Badge>
          )}
          <button type="button" className="chip-button" onClick={() => setViewAll((v) => !v)}>
            {viewAll ? 'Story view' : 'View all'}
          </button>
        </div>

        <ReviewBody
          year={year}
          totalEvents={review.totalEvents}
          slides={slides}
          viewAll={viewAll}
          index={safeIndex}
          onIndex={setIndex}
        />

        {review.totalEvents > 0 && (
          <button type="button" className="pill quiet wide" onClick={() => onShare(formatYearReviewText(review, baby, unit))}>
            <ShareIcon width={18} height={18} /> Share recap
          </button>
        )}
      </div>
    </Sheet>
  )
}
