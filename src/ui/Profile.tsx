import { useEffect, useId, useRef, useState } from 'react'
import type { ChildProfile, NewChildInput } from '../domain/children.model'
import type { FeedMax } from '../domain/feedMax.model'
import type { FeatureRow } from '../domain/features'
import { parseSchedule, type WakeWindows } from '../domain/schedule'
import { blurName, changedNapLength, changedWakeWindows, hoursError, hoursMessage, syncDraft } from './scheduleDrafts'
import type { Theme } from '../domain/theme'
import type { BackgroundPhoto } from '../state/backgroundPhoto.model'
import type { NotificationAccess } from '../notifications.model'
import type { LockScreenChoiceProps } from './LockScreenChoice.model'
import { LockScreenChoice } from './LockScreenChoice'
import { Reminders } from './Reminders'
import type { ReminderSource } from './reminderDrafts.model'
import { Account } from './Account'
import { clerkPublishableKey, useAccount } from './accountContext'
import { AddWidgetSection } from './AddWidgetSection'
import { Appearance } from './Appearance'
import { Customize } from './Customize'
import { DashboardCardsConfig } from './DashboardCardsConfig'
import type { DashboardCardsConfigProps } from './dashboardCardsConfig.model'
import type { BackupImportResult } from '../domain/backup.model'
import { BackupData } from './BackupData'
import { DeleteData } from './DeleteData'
import { ProfileSection } from './ProfileSection'
import { DEFAULT_SETTINGS, type ListId } from '../domain/options'
import type { LogGapSetting } from '../domain/logReminder'
import { Badge, Segmented } from './controls'
import { analyticsAvailable } from '../analytics'
import { isAndroidNative } from '../platform'
import { FeedbackForm } from './FeedbackForm'
import { Family } from './Family'
import type { SyncStatus } from '../domain/sync.model'
import { GEMINI_ID, geminiVisible } from './geminiGuide'
import { GeminiSection } from './GeminiSection'
import { FaceIcon, MoonIcon, ShareIcon } from './icons'
import { PRIVACY_URL, TERMS_URL } from './legalLinks'
import { PhotoPicker } from './PhotoPicker'
import { SEX_CHOICES } from '../domain/growth'
import { babyAge, localDay, type Unit } from './time'

interface Props {
  features: FeatureRow[]
  dashboardCards?: DashboardCardsConfigProps
  /** A section to open and scroll to on arrival, e.g. 'dashboard'. */
  openSection?: string
  /** The parent's own reminders; left out in tests that do not need them. */
  reminderSource?: ReminderSource
  handoffOn: boolean
  onToggleFeature: (id: string, enabled: boolean) => void
  now: number
  baby: string
  babyPhoto: string
  kids?: readonly ChildProfile[]
  activeChildId?: string
  onSelectChild?: (id: string) => void
  onAddChild?: (input: NewChildInput) => void
  onRemoveChild?: (id: string) => void
  birth: string
  /** 'girl', 'boy' or '' when not set; only used to show WHO growth percentiles. */
  sex: string
  dayStart: string
  nightStart: string
  wakeWindows: string
  napLength: string
  caregiver: string
  caregiverPhoto: string
  onPhoto: (key: 'babyPhoto' | 'caregiverPhoto', value: string) => void
  unit: Unit
  lists: Record<ListId, string[]>
  sleepGoalHours: number
  sleepAuto: boolean
  onSleepAuto: (auto: boolean) => void
  onSleepGoal: (hours: number) => void
  sleepLimitH: number
  onSleepLimit: (hours: number) => void
  feedMax: FeedMax
  countFrom: string
  onCountFrom: (value: string) => void
  onFeedMax: (unit: Unit, value: number) => void
  logGap: LogGapSetting
  onLogGap: (next: LogGapSetting) => void
  onAddOption: (list: ListId, value: string) => Promise<string | undefined>
  onRemoveOption: (list: ListId, value: string) => void
  onRestoreOptions: (list: ListId) => void
  onOpenWhatsNew?: () => void
  syncStatus: SyncStatus
  onSyncNow: () => void
  onMembership: () => void
  /** An invite code from a link, filled into the join box. */
  joinCode?: string
  theme: Theme
  onTheme: (t: Theme) => void
  backgroundPhoto?: BackgroundPhoto
  persistent: boolean
  reminders: boolean
  briefingTime: string
  nightBriefingTime?: string
  notifAccess: NotificationAccess
  /** Record the night's sleep on its own between night start and day start. */
  autoNight?: boolean
  onAutoNight?: (on: boolean) => void
  onSetting: (
    key: 'baby' | 'birth' | 'babySex' | 'dayStart' | 'nightStart' | 'wakeWindows' | 'napLength' | 'caregiver' | 'briefingTime' | 'nightBriefingTime',
    value: string,
  ) => void
  onUnit: (u: Unit) => void
  analytics: boolean
  onToggleAnalytics: () => void
  onToggleReminders: () => void
  onTestReminder: () => void
  /** The lock screen control; its choices are empty off Android, which hides it. */
  lockScreen: LockScreenChoiceProps
  onHandoff: () => void
  onExportBackup?: () => Promise<string>
  onImportBackup?: (file: File) => Promise<BackupImportResult>
  onDeleteAll: () => Promise<void>
}

function reminderStatusLabel(reminders: boolean, access: NotificationAccess): string {
  if (access === 'unsupported') return 'Unavailable'
  if (access === 'denied') return 'Blocked'
  return reminders ? 'On' : 'Off'
}

function visibleSectionIds(showAccount: boolean, showFamily: boolean, showGemini: boolean, hasDashboard: boolean, hasWhatsNew: boolean, hasWidget: boolean): string[] {
  return [
    'baby',
    'sleep',
    ...(showAccount ? ['account'] : []),
    ...(showFamily ? ['family'] : []),
    ...(showGemini ? [GEMINI_ID] : []),
    'caregiver',
    'analytics',
    'reminders',
    ...(hasDashboard ? ['dashboard'] : []),
    'features',
    'appearance',
    'customize',
    'units',
    ...(hasWidget ? ['widget'] : []),
    ...(hasWhatsNew ? ['whatsNew'] : []),
    'data',
  ]
}

/** The widget is Android code; a browser cannot place one, so the section is left out there. */
const widgetAvailable = isAndroidNative()

export function Profile(p: Readonly<Props>) {
  const { signedIn, householdReady, signIn } = useAccount()
  const [openSections, setOpenSections] = useState<Record<string, boolean>>(() => ({ family: Boolean(p.joinCode), ...(p.openSection ? { [p.openSection]: true } : {}) }))
  useEffect(() => {
    const target = p.openSection
    if (!target) return
    // Open it first, then scroll on the next frame so the layout has settled with the section expanded.
    void Promise.resolve().then(() => setOpenSections((prev) => (prev[target] ? prev : { ...prev, [target]: true })))
    const frame = requestAnimationFrame(() => document.getElementById(`profile-${target}`)?.scrollIntoView({ block: 'start' }))
    return () => cancelAnimationFrame(frame)
  }, [p.openSection])
  const showAccount = Boolean(clerkPublishableKey() || signedIn || signIn)
  const showFamily = Boolean(householdReady || signedIn)
  const showGemini = geminiVisible(signedIn, p.features)
  const sectionIds = visibleSectionIds(showAccount, showFamily, showGemini, Boolean(p.dashboardCards), Boolean(p.onOpenWhatsNew), widgetAvailable)
  const allOpen = sectionIds.every((id) => Boolean(openSections[id]))
  const isOpen = (id: string) => Boolean(openSections[id])
  const toggleSection = (id: string, open: boolean) => setOpenSections((prev) => ({ ...prev, [id]: open }))
  const toggleAll = () => {
    const nextOpen = !allOpen
    setOpenSections(Object.fromEntries(sectionIds.map((id) => [id, nextOpen])))
  }
  const age = p.birth ? babyAge(p.birth, p.now) : undefined
  const screens = p.features.filter((f) => f.group !== 'Notifications')

  return (
    <div className="stack">
      <div className="page-head">
        <span className="round-icon lilac big">
          <FaceIcon />
        </span>
        <div>
          <h2 className="page-title">{p.baby}</h2>
          <p className="muted">{age ? `${age} old` : 'Add a birth date to see age'}</p>
        </div>
      </div>

      <div className="profile-toolbar">
        <button type="button" className="chip-button" aria-expanded={allOpen} onClick={toggleAll}>
          {allOpen ? 'Collapse all' : 'Expand all'}
        </button>
      </div>

      <BabySection profile={p} open={isOpen('baby')} sleepOpen={isOpen('sleep')} onToggle={toggleSection} />

      {showAccount ? (
        <ProfileSection id="account" title="Account" open={isOpen('account')} onToggle={toggleSection}>
          <Account />
        </ProfileSection>
      ) : null}

      {showFamily ? (
        <ProfileSection id="family" title="Family" open={isOpen('family')} onToggle={toggleSection} dataTour="family-sharing">
          <Family caregiver={p.caregiver} status={p.syncStatus} onSyncNow={p.onSyncNow} onMembership={p.onMembership} joinCode={p.joinCode} />
        </ProfileSection>
      ) : null}

      <GeminiSection visible={showGemini} open={isOpen(GEMINI_ID)} onToggle={toggleSection} />

      <ProfileSection id="caregiver" title="Caregiver on this phone" open={isOpen('caregiver')} onToggle={toggleSection}>
        <PhotoPicker
          label="Caregiver photo"
          value={p.caregiverPhoto}
          fallbackText={p.caregiver.slice(0, 1).toUpperCase() || 'C'}
          onChange={(v) => p.onPhoto('caregiverPhoto', v)}
        />
        <label className="field">
          <span className="field-label">Your name (shown on each log)</span>
          <input defaultValue={p.caregiver} onBlur={(e) => e.target.value.trim() && p.onSetting('caregiver', e.target.value.trim())} />
        </label>
        {p.handoffOn && (
          <button type="button" className="pill quiet wide" onClick={p.onHandoff}>
            <ShareIcon width={18} height={18} /> Hand off to the next caregiver
          </button>
        )}
      </ProfileSection>

      <ProfileSection
        id="analytics"
        title="Help improve Calendaby"
        dataTour="feedback"
        badge={analyticsAvailable ? <Badge tone={p.analytics ? 'sage' : 'oat'}>{p.analytics ? 'On' : 'Off'}</Badge> : undefined}
        open={isOpen('analytics')}
        onToggle={toggleSection}
      >
        {analyticsAvailable && (
          <>
            <p className="muted">
              Share which screens are opened and what kinds of entries are logged, so we know what to improve. Nothing about {p.baby} or
              your family is sent: no names, dates, amounts, notes or invite codes. Uses Google Tag Manager and Analytics, and you can
              turn it off at any time.
            </p>
            <div className="card-foot">
              <button type="button" className={p.analytics ? 'pill quiet' : 'pill primary'} onClick={p.onToggleAnalytics}>
                {p.analytics ? 'Turn off sharing' : 'Share anonymous usage'}
              </button>
            </div>
          </>
        )}
        <FeedbackForm signedIn={Boolean(signedIn)} />
      </ProfileSection>

      <RemindersSection profile={p} open={isOpen('reminders')} onToggle={toggleSection} />

      {p.dashboardCards && (
        <ProfileSection id="dashboard" title="Dashboard cards" open={isOpen('dashboard')} onToggle={toggleSection} dataTour="timer-alerts">
          <DashboardCardsConfig {...p.dashboardCards} />
        </ProfileSection>
      )}

      <ProfileSection id="features" title="Features" open={isOpen('features')} onToggle={toggleSection}>
        <p className="muted">Turn off anything you do not use. Your logs are kept either way.</p>
        {[...new Set(screens.map((f) => f.group))].map((group) => (
          <FeatureGroup key={group} rows={screens.filter((f) => f.group === group)} onToggle={p.onToggleFeature} />
        ))}
      </ProfileSection>

      <ProfileSection id="appearance" title="Look & feel" open={isOpen('appearance')} onToggle={toggleSection}>
        <Appearance theme={p.theme} swatches={p.lists.swatches} photo={p.backgroundPhoto} onTheme={p.onTheme} />
      </ProfileSection>

      <ProfileSection id="customize" title="Quick picks & goals" open={isOpen('customize')} onToggle={toggleSection}>
        <Customize
          lists={p.lists}
          sleepGoalHours={p.sleepGoalHours}
          onSleepGoal={p.onSleepGoal}
          sleepLimitH={p.sleepLimitH}
          onSleepLimit={p.onSleepLimit}
          feedMax={p.feedMax}
          countFrom={p.countFrom}
          onCountFrom={p.onCountFrom}
          onFeedMax={p.onFeedMax}
          sleepAuto={p.sleepAuto}
          onSleepAuto={p.onSleepAuto}
          logGap={p.logGap}
          onLogGap={p.onLogGap}
          onAdd={p.onAddOption}
          onRemove={p.onRemoveOption}
          onRestore={p.onRestoreOptions}
        />
      </ProfileSection>

      <ProfileSection
        id="units"
        title="Units"
        badge={<Badge tone="oat">{p.unit === 'ml' ? 'mL' : 'oz'}</Badge>}
        open={isOpen('units')}
        onToggle={toggleSection}
      >
        <div className="card-head">
          <p className="muted">Choose oz or mL for bottle amounts and growth units.</p>
          <Segmented
            variant="mini"
            value={p.unit}
            onChange={p.onUnit}
            options={[
              { value: 'oz', label: 'oz' },
              { value: 'ml', label: 'mL' },
            ]}
          />
        </div>
      </ProfileSection>

      {widgetAvailable && (
        <ProfileSection id="widget" title="Home screen widget" open={isOpen('widget')} onToggle={toggleSection}>
          <AddWidgetSection />
        </ProfileSection>
      )}

      {p.onOpenWhatsNew && (
        <ProfileSection id="whatsNew" title="What's new" open={isOpen('whatsNew')} onToggle={toggleSection}>
          <p className="muted">See recent Calendaby updates and shortcuts.</p>
          <div className="card-foot">
            <button type="button" className="chip-button" onClick={p.onOpenWhatsNew}>
              Take a quick look
            </button>
          </div>
        </ProfileSection>
      )}

      <ProfileSection id="data" title="Data" open={isOpen('data')} onToggle={toggleSection}>
        <p className="muted">
          {p.persistent
            ? 'Everything is stored in a private database on this device. Nothing leaves it unless you share it.'
            : 'This browser could not open persistent storage, so logs disappear when the tab closes. Open the app over https or localhost to keep them.'}
        </p>
        <p>
          <a href={PRIVACY_URL} target="_blank" rel="noopener noreferrer">
            Privacy policy
          </a>
          {' · '}
          <a href={TERMS_URL} target="_blank" rel="noopener noreferrer">
            Terms of service
          </a>
        </p>
        {p.onExportBackup && p.onImportBackup && <BackupData onExport={p.onExportBackup} onImport={p.onImportBackup} />}
        <DeleteData onDelete={p.onDeleteAll} />
      </ProfileSection>
    </div>
  )
}

function RemindersSection({
  profile: p,
  open,
  onToggle,
}: Readonly<{ profile: Props; open: boolean; onToggle: (id: string, open: boolean) => void }>) {
  const alerts = p.features.filter((f) => f.group === 'Notifications')
  return (
    <ProfileSection
      id="reminders"
      title="Smart Reminders"
      icon={<MoonIcon width={18} height={18} />}
      badge={
        <Badge tone={p.reminders && p.notifAccess === 'granted' ? 'sage' : 'oat'}>
          {reminderStatusLabel(p.reminders, p.notifAccess)}
        </Badge>
      }
      open={open}
      onToggle={onToggle}
      dataTour="smart-reminders"
    >
      <p className="muted">
        A wind-down note before {p.baby}'s nap and one morning briefing. Add more below if you want them.
        {p.notifAccess === 'denied' ? ' Allow notifications in your device or browser settings to turn this on.' : ''}
      </p>
      <div className="card-foot">
        <button
          type="button"
          className={p.reminders ? 'pill quiet' : 'pill primary'}
          disabled={p.notifAccess === 'unsupported'}
          onClick={p.onToggleReminders}
        >
          {p.reminders ? 'Turn off reminders' : 'Enable smart reminders'}
        </button>
        {p.reminders && p.notifAccess === 'granted' && (
          <button type="button" className="link strong" onClick={p.onTestReminder}>
            Test alert
          </button>
        )}
      </div>
      {p.reminderSource && (
        <Reminders {...p.reminderSource} now={p.now} masterOn={p.reminders} accessDenied={p.notifAccess === 'denied'} />
      )}
      <LockScreenChoice {...p.lockScreen} />
      {p.reminders && (
        <>
          <FeatureGroup rows={alerts} onToggle={p.onToggleFeature} />
          <label className="field">
            <span className="field-label">Morning briefing at</span>
            <input type="time" defaultValue={p.briefingTime} onChange={(e) => e.target.value && p.onSetting('briefingTime', e.target.value)} />
          </label>
          <label className="field">
            <span className="field-label">Night briefing at</span>
            <input
              type="time"
              defaultValue={p.nightBriefingTime ?? DEFAULT_SETTINGS.nightBriefingTime}
              onChange={(e) => e.target.value && p.onSetting('nightBriefingTime', e.target.value)}
            />
          </label>
        </>
      )}
    </ProfileSection>
  )
}

function BabySection({
  profile: p,
  open,
  sleepOpen,
  onToggle,
}: Readonly<{ profile: Props; open: boolean; sleepOpen: boolean; onToggle: (id: string, open: boolean) => void }>) {
  const [addingChild, setAddingChild] = useState(false)
  const [newChildName, setNewChildName] = useState('')
  const [newChildBirth, setNewChildBirth] = useState('')
  const [nameState, setNameState] = useState(() => ({ base: p.baby, draft: p.baby }))
  const name = syncDraft(nameState, p.baby)
  if (name !== nameState) setNameState(name)
  // Not controlled: writing .value while a date is half typed from the keyboard could wipe it.
  const birthRef = useRef<HTMLInputElement>(null)
  // Frozen: a changing defaultValue would let React rewrite the field while it has focus.
  const [initialBirth] = useState(p.birth)
  useEffect(() => {
    const input = birthRef.current
    if (input && input !== document.activeElement && input.value !== p.birth) input.value = p.birth
  }, [p.birth])

  function commitName() {
    const { state, save } = blurName(p.baby, name.draft)
    setNameState(state)
    if (save !== undefined) p.onSetting('baby', save)
  }

  return (
    <>
    <ProfileSection id="baby" title="Baby" open={open} onToggle={onToggle}>
      {p.kids && p.kids.length > 1 && p.onSelectChild && (
        <label className="field">
          <span className="field-label">Selected child</span>
          <select className="kid-switch" value={p.activeChildId} onChange={(e) => p.onSelectChild?.(e.target.value)}>
            {p.kids.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
      )}
      <PhotoPicker label="Baby photo" value={p.babyPhoto} fallbackText={p.baby.slice(0, 1).toUpperCase() || 'B'} onChange={(v) => p.onPhoto('babyPhoto', v)} />
      <label className="field">
        <span className="field-label">Name</span>
        <input value={name.draft} onChange={(e) => setNameState({ base: p.baby, draft: e.target.value })} onBlur={commitName} />
      </label>
      <label className="field">
        <span className="field-label">Birth date</span>
        <input
          ref={birthRef}
          type="date"
          defaultValue={initialBirth}
          max={localDay(p.now)}
          onChange={(e) => p.onSetting('birth', e.target.value)}
          onBlur={(e) => {
            e.target.value = p.birth
          }}
        />
      </label>
      <label className="field">
        <span className="field-label">Sex (for growth charts, optional)</span>
        <select value={p.sex} onChange={(e) => p.onSetting('babySex', e.target.value)}>
          <option value="">Not set</option>
          {SEX_CHOICES.map((c) => (
            <option key={c.value} value={c.value}>
              {c.label}
            </option>
          ))}
        </select>
      </label>
      {p.onAddChild && (
        <div className="child-manage">
          {addingChild ? (
            <div className="child-add-form">
              <label className="field">
                <span className="field-label">Child's name</span>
                <input value={newChildName} onChange={(e) => setNewChildName(e.target.value)} placeholder="Leo" />
              </label>
              <label className="field">
                <span className="field-label">Birth date (optional)</span>
                <input type="date" max={localDay(p.now)} value={newChildBirth} onChange={(e) => setNewChildBirth(e.target.value)} />
              </label>
              <div className="photo-actions">
                <button
                  type="button"
                  className="pill primary"
                  disabled={!newChildName.trim()}
                  onClick={() => {
                    p.onAddChild?.({ name: newChildName.trim(), birth: newChildBirth })
                    setNewChildName('')
                    setNewChildBirth('')
                    setAddingChild(false)
                  }}
                >
                  Add child
                </button>
                <button type="button" className="link muted" onClick={() => setAddingChild(false)}>
                  Cancel
                </button>
              </div>
            </div>
          ) : (
            <div className="photo-actions">
              <button type="button" className="pill quiet" onClick={() => setAddingChild(true)}>
                + Add another child
              </button>
              {p.activeChildId && p.activeChildId !== 'default' && p.onRemoveChild && (
                <button type="button" className="link muted" onClick={() => p.onRemoveChild?.(p.activeChildId ?? 'default')}>
                  Remove {p.baby}
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </ProfileSection>
    <ProfileSection id="sleep" title="Sleep schedule" open={sleepOpen} onToggle={onToggle}>
      <ScheduleFields
        dayStart={p.dayStart}
        nightStart={p.nightStart}
        wakeWindows={p.wakeWindows}
        napLength={p.napLength}
        autoNight={p.autoNight}
        onAutoNight={p.onAutoNight}
        onSetting={p.onSetting}
      />
    </ProfileSection>
    </>
  )
}

function FeatureGroup(p: Readonly<{ rows: FeatureRow[]; onToggle: (id: string, enabled: boolean) => void }>) {
  return (
    <fieldset className="feature-group">
      <legend className="field-label">{p.rows[0]?.group}</legend>
      {p.rows.map((f) => {
        // Held in a variable so the label rule (S6853) can see the text; it only looks two levels deep.
        const text = (
          <>
            <b>{f.label}</b>
            <small className="muted">{f.hint}</small>
          </>
        )
        return (
          <label key={f.id} className="feature-row">
            <span>{text}</span>
            <input type="checkbox" role="switch" checked={f.enabled} onChange={() => p.onToggle(f.id, !f.enabled)} />
          </label>
        )
      })}
    </fieldset>
  )
}

const INT_RE = /^[1-9]\d{1,2}$/
const WAKE_LABELS = ['Nap 1 (min, blank = auto)', 'Nap 2 (min, blank = auto)', 'Nap 3 (min, blank = auto)', 'Bedtime (min, blank = auto)'] as const

function splitWakeDraft(raw: string): [string, string, string, string] {
  const w = parseSchedule({ wakeWindows: raw }).wakeWindows
  return [
    w[0] === null ? '' : String(w[0]),
    w[1] === null ? '' : String(w[1]),
    w[2] === null ? '' : String(w[2]),
    w[3] === null ? '' : String(w[3]),
  ]
}

function parseOptionalMinutes(raw: string, min: number, max: number, badInput: boolean): { ok: true; value: number | null } | { ok: false; error: string } {
  if (badInput) return { ok: false, error: `Enter a whole number from ${min} to ${max} minutes, or leave blank for auto.` }
  const s = raw.trim()
  if (s === '') return { ok: true, value: null }
  if (!INT_RE.test(s)) return { ok: false, error: `Enter a whole number from ${min} to ${max} minutes (no decimals or leading zeros), or leave blank for auto.` }
  const n = Number(s)
  if (n < min || n > max) return { ok: false, error: `Enter a whole number from ${min} to ${max} minutes, or leave blank for auto.` }
  return { ok: true, value: n }
}

interface ScheduleFieldsProps {
  dayStart: string
  nightStart: string
  wakeWindows: string
  napLength: string
  autoNight?: boolean
  onAutoNight?: (on: boolean) => void
  onSetting: (key: 'dayStart' | 'nightStart' | 'wakeWindows' | 'napLength', value: string) => void
}

function ScheduleFields({ dayStart, nightStart, wakeWindows, napLength, autoNight, onAutoNight, onSetting }: Readonly<ScheduleFieldsProps>) {
  const id = useId()
  const dayId = `${id}-day`
  const nightId = `${id}-night`
  const hoursErrId = `${id}-hours-err`
  const wakeErrId = `${id}-wake-err`
  const napId = `${id}-nap`
  const napErrId = `${id}-nap-err`

  const hoursBase = `${dayStart}|${nightStart}`
  const [hoursState, setHoursState] = useState<{ base: string; day: string; night: string; err?: string }>(() => ({
    base: hoursBase,
    day: dayStart,
    night: nightStart,
  }))
  const dayDraft = hoursState.base === hoursBase ? hoursState.day : dayStart
  const nightDraft = hoursState.base === hoursBase ? hoursState.night : nightStart
  const draftErr = hoursState.base === hoursBase ? hoursState.err : undefined
  const hoursErr = hoursMessage(draftErr, dayStart, nightStart)

  const [wakeState, setWakeState] = useState<{ base: string; draft: [string, string, string, string]; err?: { index: number; message: string } }>(() => ({
    base: wakeWindows,
    draft: splitWakeDraft(wakeWindows),
  }))
  const wakeDraft = wakeState.base === wakeWindows ? wakeState.draft : splitWakeDraft(wakeWindows)
  const wakeErr = wakeState.base === wakeWindows ? wakeState.err : undefined

  const [napState, setNapState] = useState<{ base: string; draft: string; err?: string }>(() => ({
    base: napLength,
    draft: napLength,
  }))
  const napDraft = napState.base === napLength ? napState.draft : napLength
  const napErr = napState.base === napLength ? napState.err : undefined

  function updateHours(nextDay: string, nextNight: string) {
    const err = hoursError(nextDay, nextNight)
    if (err) {
      setHoursState({ base: hoursBase, day: nextDay, night: nextNight, err })
      return
    }
    setHoursState({ base: hoursBase, day: nextDay, night: nextNight })
    if (nextDay !== dayStart) onSetting('dayStart', nextDay)
    if (nextNight !== nightStart) onSetting('nightStart', nextNight)
  }

  function commitWake(index: number, raw: string, badInput: boolean) {
    const nextDraft: [string, string, string, string] = [...wakeDraft]
    nextDraft[index] = raw
    const check = parseOptionalMinutes(raw, 15, 720, badInput)
    if (!check.ok) {
      setWakeState({ base: wakeWindows, draft: nextDraft, err: { index, message: check.error } })
      return
    }
    const parsed: WakeWindows = [null, null, null, null]
    for (let i = 0; i < 4; i++) {
      const slot = i === index ? check : parseOptionalMinutes(nextDraft[i], 15, 720, false)
      if (!slot.ok) {
        setWakeState({ base: wakeWindows, draft: nextDraft, err: { index: i, message: slot.error } })
        return
      }
      parsed[i] = slot.value
    }
    setWakeState({ base: wakeWindows, draft: nextDraft })
    const value = changedWakeWindows(wakeWindows, parsed)
    if (value !== undefined) onSetting('wakeWindows', value)
  }

  function changeWake(index: number, raw: string, badInput: boolean) {
    const nextDraft: [string, string, string, string] = [...wakeDraft]
    nextDraft[index] = raw
    const nextErr = wakeErr?.index === index && parseOptionalMinutes(raw, 15, 720, badInput).ok ? undefined : wakeErr
    setWakeState({ base: wakeWindows, draft: nextDraft, err: nextErr })
  }

  function commitNap(raw: string, badInput: boolean) {
    const check = parseOptionalMinutes(raw, 10, 240, badInput)
    if (!check.ok) {
      setNapState({ base: napLength, draft: raw, err: check.error })
      return
    }
    setNapState({ base: napLength, draft: raw })
    const value = changedNapLength(napLength, check.value)
    if (value !== undefined) onSetting('napLength', value)
  }

  function changeNap(raw: string, badInput: boolean) {
    const nextErr = napErr && parseOptionalMinutes(raw, 10, 240, badInput).ok ? undefined : napErr
    setNapState({ base: napLength, draft: raw, err: nextErr })
  }

  return (
    <fieldset className="feature-group">
      <legend className="field-label">Day, night &amp; wake windows</legend>
      <div className="field">
        <label htmlFor={dayId} className="field-label">
          Day starts
        </label>
        <input
          id={dayId}
          type="time"
          value={dayDraft}
          aria-invalid={hoursErr ? true : undefined}
          aria-describedby={hoursErr ? hoursErrId : undefined}
          onChange={(e) => updateHours(e.target.value, nightDraft)}
        />
      </div>
      <div className="field">
        <label htmlFor={nightId} className="field-label">
          Night starts
        </label>
        <input
          id={nightId}
          type="time"
          value={nightDraft}
          aria-invalid={hoursErr ? true : undefined}
          aria-describedby={hoursErr ? hoursErrId : undefined}
          onChange={(e) => updateHours(dayDraft, e.target.value)}
        />
      </div>
      {onAutoNight && (
        <label className="field">
          <span>
            <input type="checkbox" checked={autoNight ?? true} onChange={(e) => onAutoNight(e.target.checked)} /> Record night sleep for me
          </span>
          <small className="muted">
            Adds the night's sleep to the Timeline from night start to day start. Anything you log yourself is kept as it is.
          </small>
        </label>
      )}
      {/* Keyed so a typing error mounts as a new alert, not an old node gaining the role. */}
      {hoursErr && (
        <p key={hoursErr.typed ? 'typed' : 'saved'} id={hoursErrId} role={hoursErr.typed ? 'alert' : undefined} className="warning">
          {hoursErr.text}
        </p>
      )}

      <fieldset className="feature-group">
        <legend className="field-label">Wake windows (min, blank = auto)</legend>
        {WAKE_LABELS.map((label, i) => {
          const slotId = `${id}-wake-${i}`
          const invalid = wakeErr?.index === i
          return (
            <div key={label} className="field">
              <label htmlFor={slotId} className="field-label">
                {label}
              </label>
              <input
                id={slotId}
                type="number"
                inputMode="numeric"
                min={15}
                max={720}
                step={1}
                placeholder="Auto"
                value={wakeDraft[i]}
                aria-invalid={invalid ? true : undefined}
                aria-describedby={invalid ? wakeErrId : undefined}
                onChange={(e) => changeWake(i, e.target.value, e.target.validity.badInput)}
                onBlur={(e) => commitWake(i, e.target.value, e.target.validity.badInput)}
              />
            </div>
          )
        })}
        {wakeErr && (
          <p id={wakeErrId} role="alert" className="warning">
            {wakeErr.message}
          </p>
        )}
      </fieldset>

      <div className="field">
        <label htmlFor={napId} className="field-label">
          Usual nap length (min, blank = auto)
        </label>
        <input
          id={napId}
          type="number"
          inputMode="numeric"
          min={10}
          max={240}
          step={1}
          placeholder="Auto"
          value={napDraft}
          aria-invalid={napErr ? true : undefined}
          aria-describedby={napErr ? napErrId : undefined}
          onChange={(e) => changeNap(e.target.value, e.target.validity.badInput)}
          onBlur={(e) => commitNap(e.target.value, e.target.validity.badInput)}
        />
      </div>
      {napErr && (
        <p id={napErrId} role="alert" className="warning">
          {napErr}
        </p>
      )}
    </fieldset>
  )
}
