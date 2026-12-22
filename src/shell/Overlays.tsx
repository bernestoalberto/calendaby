import { handoffText } from '../agents/handoff'
import { speakable } from '../domain/replyBlocks'
import { Sheet } from '../ui/controls'
import { CourseConfirm } from '../ui/CourseConfirm'
import { EditSheet } from '../ui/EditSheet'
import { ShareIcon } from '../ui/icons'
import { Listen } from '../ui/Listen'
import { SleepWhen } from '../ui/SleepWhen'
import { TourSpotlight, WhatsNewSheet } from '../ui/WhatsNew'
import { TrackersSheet } from '../ui/Trackers'
import { YearReviewSheet } from '../ui/YearReview'
import type { OverlaysProps } from './shell.model'

export function Overlays({
  toast,
  onUndo,
  sleepPrompt,
  baby,
  now,
  currentSleepStart,
  sleepAgoChoices,
  sleepLimitH,
  onPickSleepTime,
  onCloseSleepPrompt,
  courseRequest,
  reminding,
  onStartCourseRequest,
  onCloseCourseRequest,
  editing,
  unit,
  activityTypes,
  editPartner,
  editRunning,
  onSaveEdit,
  onCloseEdit,
  sheet,
  onCloseSheet,
  caregiver,
  brief,
  onShareHandoff,
  whatsNewItems = [],
  onVisitWhatsNew = () => undefined,
  onMarkWhatsNewSeen = () => undefined,
  spotlight = null,
  onDismissSpotlight = () => undefined,
  trackers = [],
  trackerIcons = [],
  trackerColors = [],
  measureTypes = [],
  onCreateTracker = async () => undefined,
  onUpdateTracker = async () => undefined,
  onPinTracker = async () => undefined,
  yearReviewEvents = [],
  yearReviewSchedule,
  onShareYearReview = () => undefined,
}: Readonly<OverlaysProps>) {
  return (
    <>
      {toast && (
        <output className="toast">
          <span>{toast.text}</span>
          {toast.undo && (
            <button type="button" onClick={() => onUndo(toast.undo ?? [])}>
              Undo
            </button>
          )}
        </output>
      )}

      {sleepPrompt && (
        <SleepWhen
          phase={sleepPrompt}
          baby={baby}
          now={now}
          startedAt={currentSleepStart}
          agoChoices={sleepAgoChoices}
          limitH={sleepLimitH}
          onPick={onPickSleepTime}
          onClose={onCloseSleepPrompt}
        />
      )}

      {courseRequest.length > 0 && (
        <CourseConfirm courses={courseRequest} baby={baby} reminding={reminding} onStart={onStartCourseRequest} onClose={onCloseCourseRequest} />
      )}

      {editing && (
        <EditSheet
          events={editing}
          now={now}
          unit={unit}
          types={activityTypes}
          trackers={trackers}
          partner={editPartner}
          running={editRunning}
          limitH={sleepLimitH}
          onSave={onSaveEdit}
          onClose={onCloseEdit}
        />
      )}

      {sheet === 'handoff' && (
        <Sheet
          title="Handoff"
          onClose={onCloseSheet}
          footer={
            <button type="button" className="pill primary wide tall" onClick={onShareHandoff}>
              <ShareIcon width={20} height={20} /> Share handoff
            </button>
          }
        >
          <section className="card handoff">
            <p className="eyebrow">Handing over from {caregiver}</p>
            <h2>{brief.headline}</h2>
            <Listen text={speakable(handoffText(brief))} />
            <ul>
              {brief.lines.map((l) => (
                <li key={l}>{l}</li>
              ))}
            </ul>
          </section>
        </Sheet>
      )}
      {sheet === 'whatsNew' && whatsNewItems.length > 0 && (
        <WhatsNewSheet
          items={whatsNewItems}
          onVisitTab={onVisitWhatsNew}
          onMarkSeen={onMarkWhatsNewSeen}
          onClose={onCloseSheet}
        />
      )}
      {sheet === 'trackers' && (
        <TrackersSheet
          trackers={trackers}
          icons={trackerIcons}
          colors={trackerColors}
          measures={measureTypes}
          onCreate={onCreateTracker}
          onUpdate={onUpdateTracker}
          onPin={onPinTracker}
          onClose={onCloseSheet}
        />
      )}
      {sheet === 'yearReview' && yearReviewSchedule && (
        <YearReviewSheet
          baby={baby}
          now={now}
          events={yearReviewEvents}
          unit={unit}
          schedule={yearReviewSchedule}
          activityTypes={activityTypes}
          onShare={onShareYearReview}
          onClose={onCloseSheet}
        />
      )}
      {spotlight && <TourSpotlight item={spotlight} onDone={onDismissSpotlight} />}
    </>
  )
}
