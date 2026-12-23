import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Capacitor } from '@capacitor/core'
import type { DoseRing } from './ui/courseConfirm.model'
import { setAnalytics, track } from './analytics'
import { parseLog } from './agents/capture'
import { mainProps } from './ui/focusMain'
import { buildHandoff, handoffText } from './agents/handoff'
import { routeOfflineAgent } from './agents/semanticRouter'
import { callAgent, callBackend, HybridCaptureAgent, isoWithOffset, requestFollowUps, toAgentTrackers } from './agents/remote'
import { openDriver } from './db/open'
import { deleteMyData } from './deleteMyData'
import { takeGoogleReturn, watchNativeGoogleOAuth } from './googleConnect'
import type { GoogleReturn } from './googleConnect.model'
import { exportBackupFile, parseBackupJson } from './domain/backup'
import type { BackupImportResult } from './domain/backup.model'
import type { Appointment } from './domain/appointments'
import { buildAgenda, splitVisits } from './domain/calendar'
import type { CalendarEvent } from './domain/calendar.model'
import { dailyStats, napOutlook } from './domain/analytics'
import {
  DEFAULT_CHILD_ID,
  eventsForChild,
  resolveActiveChild,
} from './domain/children'
import type { ChildProfile, NewChildInput } from './domain/children.model'
import type { ChildProfilePatch } from './domain/childStore.model'
import { useChildList } from './state/useChildList'
import { findCoParentDuplicates } from './domain/duplicateEvents'
import { checkLogRule } from './domain/logRules'
import { parseTimingConfig } from './domain/timingConfig'
import { COUNT_FROM_KEY, DEFAULT_COUNT_FROM } from './domain/schedule'
import { FEED_MAX_KEYS, parseFeedMax } from './domain/feedMax'
import { wakeForFeed } from './domain/feedWake'
import { feedChipAmounts, FEED_CHIP_KEYS, parseFeedChips } from './domain/feedChips'
import type { FeedChipConfig } from './domain/feedChips.model'
import { parseNightSleepConfig, NIGHT_SLEEP_NOTE, planNightSleep, unwrittenNightSleep } from './domain/nightSleep'
import { parseIdList } from './domain/idList'
import { useTrackerSchedule } from './state/useTrackerSchedule'
import type { WhatsNewItem } from './domain/whatsNew.model'
import { goalNote, needFor, smartSleepGoal, type SleepNeed } from './domain/sleepGoal'
import { SLEEP_NOTIFIED_KEY, deliverSleepAnnouncement, sleepAnnouncement } from './domain/sleepAnnounce'
import { sleepIssues } from './domain/sleepIssues'
import type { ActivityType } from './domain/activities'
import type { NewTrackerInput, TrackerDef } from './domain/trackerStore.model'
import type { TrackerField } from './domain/trackerSync.model'
import { DEFAULT_SETTINGS, type ListId } from './domain/options'
import { featureFlags, type FeatureRow } from './domain/features'
import { allowedLogTab, feedButtons, feedingShown, feedingTimers, startingLogTab } from './domain/feedingButtons'
import { DraftEventSchema, type BabyEvent, type DraftEvent } from './domain/events'
import { isOverdue, logGap, parseLogGap, type LogGapSetting } from './domain/logReminder'
import { visitPrep, type VisitPrep } from './domain/visitPrep'
import { buildDayPlan, formatDayPlan } from './domain/dayPlan'
import { dayKey } from './domain/dayKey'
import { outlook } from './domain/outlook'
import { normFor, type AgeNorm } from './domain/ageNorms'
import type { FeedAgeBand } from './domain/feedGuidance.model'
import { nextCheckups, weeksOld } from './knowledge/index'
import type { CheckupSchedule } from './knowledge/checkups.model'
import type { Guide } from './knowledge/guidance.model'
import { EMPTY_TIMER, type NursingTimer } from './domain/nursing'
import {
  cancelTrackerTimer,
  clearTrackerTimersForTracker,
  dueTrackerTimers,
  hasRunningTrackerTimer,
  parseTrackerTimers,
  startTrackerTimer,
  stopTrackerTimer,
  trackerTimerKey,
} from './domain/trackerTimers'
import type { TrackerTimerMap } from './domain/trackerTimers.model'
import type { LogTimerKind } from './domain/logTimers.model'
import { activeCourseViews, addCourses, COURSE_SETTING, courseDoseDraft, parseCourses } from './domain/medCourse'
import type { MedCourse, MedCourseInput } from './domain/medCourse.model'
import { randomId } from './domain/randomId'
import { feverNote } from './domain/temperature'
import { LOG_TIMERS_SETTING, logTimerKey, parseLogTimers } from './domain/logTimers'
import { diaperForecast, feedForecast, sleepForecast } from './domain/predictions'
import { parseSchedule } from './domain/schedule'
import { DEFAULT_DAY_START, DEFAULT_NIGHT_START, isSharedKey } from './domain/sharedSettings'
import { DuplicateEventError, SqliteEventStore, type StoredInsight } from './domain/store'
import { shouldWelcomeWithTour } from './domain/whatsNewStore'
import { sleepSessions, summarizeDay } from './domain/summary'
import { sleepContext } from './ui/editDrafts'
import { parseCardOrder } from './domain/cardOrder'
import type { CardId } from './domain/cardOrder.model'
import { applyDashboardSelection, DASHBOARD_CARD_IDS, DEFAULT_DASHBOARD_CARDS, selectedDashboardCards } from './domain/dashboardCards'
import { DEFAULT_THEME, parseTheme, type Theme } from './domain/theme'
import { createBackgroundPhoto } from './state/backgroundPhoto'
import {
  notificationAccess,
  notifyNow,
  requestNotificationAccess,
  sendTestNotification,
  rescheduleForLockScreen,
  cancelReminderIds,
  triggerHaptic,
  vibratePhone,
} from './notifications'
import { createReminderActions } from './state/reminders'
import { bindNotificationPrivacy, shownLockScreenChoices } from './notificationPrivacy'
import { hydrateLockScreen, saveLockScreenChoice } from './state/lockScreen'
import { AccountContext, useAccount } from './ui/accountContext'
import type { Chat } from './ui/Agent'
import type { EventEdit } from './ui/EditSheet'
import { DEFAULT_SLEEP_LIMIT_HOURS } from './domain/sleepWhen'
import { eventTitle } from './ui/kinds'
import type { GrowthRef, Sex } from './domain/growthReference'
import { bodyUnits, growthTiles } from './domain/growth'
import { vaccineProblem, type VaccineType } from './domain/vaccines'
import { vaccineReport, vaccineWithoutDetails } from './domain/vaccineReport'
import { forAgent } from './domain/visitNotes'
import { listVisitNotes } from './ui/visitNoteDraft'
import type { NoteDraftEvent } from './ui/visitNoteDraft.model'
import { Growth } from './ui/Growth'
import { Vaccines } from './ui/Vaccines'
import { InsightCards } from './ui/InsightCards'
import { insightSignature } from './domain/insights'
import { Milestones } from './ui/Milestones'
import { milestoneReport, wholeMonths, type MilestoneState } from './domain/milestones'
import {
  HEAD_CONTROL_MILESTONE_ID,
  hasHeadControl,
  lastMilk,
  parseSolidsConfig,
  solidsAdvice,
  solidsTipShown,
} from './domain/solids'
import type { Milestone } from './knowledge/milestones'
import type { RedFlag } from './knowledge/red-flags.model'
import type { Tab } from './app.model'
import type { LogTab } from './ui/Logger'
import { applyTheme, ThemeContext } from './ui/themeContext'
import { ChoicesContext, storeChoicesReader } from './ui/choicesContext'
import { NotePhotoContext } from './ui/notePhotoContext'
import { FeedMaxContext } from './ui/feedMaxContext'
import { babyAge, localDay, type Unit } from './ui/time'
import { useSync } from './ui/useSync'
import { useWidgetPrompt } from './ui/useWidgetPrompt'
import { BottomNav } from './shell/BottomNav'
import { Overlays } from './shell/Overlays'
import { TopBar } from './shell/TopBar'
import { useAlertSync } from './state/useAlertSync'
import { loadAlertSettings, readStoredAppointments, waitMs } from './state/alertSettingsLoad'
import { canSync, createAppStateStore } from './state/appStateStore'
import type { AppStateStore } from './state/appState.model'
import type { LockScreenChoiceProps } from './ui/LockScreenChoice.model'
import { evaluateAppointmentAnnounce, evaluateInsightsAnnounce, shouldFetchInsights } from './state/backgroundGates'
import { useAppSelector } from './state/useAppState'
import { Today } from './ui/Today'
import { forgetPendingJoin, peekPendingJoin } from './pendingJoin'
import { shareText } from './share'
import { describeDay, describeGrowth, describeInsights, describeMedCourses, describeMilestones, describeTemperatures, describeUpcoming, describeVaccines, registerWebMcpTools, type MeasurementInput, type WebMcpHandlers } from './webmcp'
import { widgetCards } from './domain/widgetTiles'
import { buildWidgetSnapshot, type WidgetAction } from './domain/widgetSnapshot'
import { useSpeech } from './useSpeech'
import { consumeWidgetAction, onWidgetAction, updateWidget } from './widget'
import { deviceTimeZone, shareTimeZone } from './domain/timeZone'
import './App.css'

// Today loads with the app; the other screens load the first time they are opened, so the first paint stays small.
const Activity = lazy(() => import('./ui/Activity').then((m) => ({ default: m.Activity })))
const Analytics = lazy(() => import('./ui/Analytics').then((m) => ({ default: m.Analytics })))
const Agent = lazy(() => import('./ui/Agent').then((m) => ({ default: m.Agent })))
const Calendar = lazy(() => import('./ui/Calendar').then((m) => ({ default: m.Calendar })))
const Logger = lazy(() => import('./ui/Logger').then((m) => ({ default: m.Logger })))
const Profile = lazy(() => import('./ui/Profile').then((m) => ({ default: m.Profile })))
const Timeline = lazy(() => import('./ui/Timeline').then((m) => ({ default: m.Timeline })))

/** A stored number, or the seed value when what is stored is missing or unreadable. */
function numberSetting(stored: string | undefined, fallback: string, min: number): number {
  const n = Number(stored)
  return stored !== undefined && Number.isFinite(n) && n >= min ? n : Number(fallback)
}

const capture = new HybridCaptureAgent()
// Kept out of render so components stay pure.
const nowMs = () => Date.now()
const TWO_WEEKS = 14 * 24 * 3_600_000
const GMAIL_CHECK_MS = 30 * 60_000

/** Settings whose child profile field has another name; every other setting key is the field name itself. */
const CHILD_FIELD_BY_SETTING: Readonly<Partial<Record<string, keyof ChildProfile>>> = { baby: 'name', babySex: 'sex' }

/** The Profile's lock screen control: Android choices, the state it reads, and its save handler. */
function lockScreenProps(store: SqliteEventStore, state: AppStateStore): LockScreenChoiceProps {
  return {
    choices: shownLockScreenChoices(store),
    state,
    onSave: (choice) => void saveLockScreenChoice(choice, { store, state, reschedule: rescheduleForLockScreen }),
  }
}

/** The child profile field a setting key writes to. */
const childFieldOf = (key: string): string => CHILD_FIELD_BY_SETTING[key] ?? key

let opened: Promise<SqliteEventStore> | undefined
function storeOpen(): Promise<SqliteEventStore> {
  // The privacy rule is bound before the store reaches React, so no notification is ever built without it.
  opened ??= openDriver()
    .then((driver) => SqliteEventStore.open(driver, localStorage))
    .then(async (store) => {
      bindNotificationPrivacy(store)
      await shareTimeZone(store, deviceTimeZone())
      return store
    })
  return opened
}

function startTab(joining: boolean, googleReturn: GoogleReturn | undefined): Tab {
  if (joining || googleReturn === 'account') return 'profile'
  return googleReturn === 'calendar' ? 'calendar' : 'today'
}

export default function App() {
  const [store, setStore] = useState<SqliteEventStore | null>(null)
  const [failed, setFailed] = useState<string | null>(null)

  useEffect(() => {
    storeOpen().then(setStore, (err: unknown) => setFailed(err instanceof Error ? err.message : String(err)))
  }, [])

  if (failed) return <main className="center">{failed}</main>
  if (!store) return <main className="center">Opening…</main>
  return <Tracker store={store} />
}

/** One write after another, because each must see the one before it (the duplicate guard does). A failure stops the rest. */
function inOrder<T>(items: readonly T[], run: (item: T) => Promise<unknown>): Promise<unknown> {
  return items.reduce<Promise<unknown>>((before, item) => before.then(() => run(item)), Promise.resolve())
}

const NIGHT_DONE_KEY = 'autoNightDone'

/** A web page can only ring while it is open. */
function doseRing(on: boolean): DoseRing {
  if (!on) return 'off'
  return Capacitor.isNativePlatform() ? 'always' : 'open'
}
const NIGHT_DONE_KEEP = 60
const NIGHT_LOGGED_BY = 'Automatic'

function onOff(v: boolean | undefined): string | undefined {
  if (v === undefined) return undefined
  return v ? 'on' : 'off'
}

const toSex = (v: string | undefined): Sex | undefined => (v === 'girl' || v === 'boy' ? v : undefined)

function Tracker({ store }: { readonly store: SqliteEventStore }) {
  const account = useAccount()
  const [events, setEvents] = useState(() => store.list())
  // Starting values come from the database (seeded on a fresh install), so nothing flashes a default first.
  const [caregiver, setCaregiver] = useState(() => store.setting('caregiver') ?? account.name ?? store.setting('caregiverFallback') ?? '')
  const [caregiverPhoto, setCaregiverPhoto] = useState(() => store.setting('caregiverPhoto') ?? '')
  const [baby, setBaby] = useState(() => store.setting('baby') ?? '')
  const [solidsConfig] = useState(() => parseSolidsConfig((key) => store.setting(key)))
  const [babyPhoto, setBabyPhoto] = useState(() => store.setting('babyPhoto') ?? '')
  const [activeChildId, setActiveChildId] = useState(() => store.setting('activeChildId') ?? DEFAULT_CHILD_ID)
  const [birth, setBirth] = useState(() => store.setting('birth') ?? '')
  const [babySex, setBabySex] = useState<Sex | undefined>(() => toSex(store.setting('babySex')))
  const [dayStart, setDayStart] = useState(() => store.setting('dayStart') ?? DEFAULT_DAY_START)
  const [nightStart, setNightStart] = useState(() => store.setting('nightStart') ?? DEFAULT_NIGHT_START)
  const [wakeWindows, setWakeWindows] = useState(() => store.setting('wakeWindows') ?? '')
  const [napLength, setNapLength] = useState(() => store.setting('napLength') ?? '')
  const [growthRef, setGrowthRef] = useState<GrowthRef[]>([])
  const [milestones, setMilestones] = useState<Milestone[]>([])
  const [redFlags, setRedFlags] = useState<RedFlag[]>([])
  const [guides, setGuides] = useState<Guide[]>([])
  const [stopWords, setStopWords] = useState<string[]>([])
  const [checkupSchedule, setCheckupSchedule] = useState<CheckupSchedule | undefined>(undefined)
  const [insights, setInsights] = useState<StoredInsight[]>([])
  const [unit, setUnit] = useState<Unit>(() => (store.setting('unit') === 'ml' ? 'ml' : 'oz'))
  const [lists, setLists] = useState(() => store.allOptions())
  const [countFrom, setCountFrom] = useState(() => store.setting(COUNT_FROM_KEY) ?? DEFAULT_COUNT_FROM)
  const [feedMax, setFeedMax] = useState(() => parseFeedMax((key) => store.setting(key)))
  const [feedChips, setFeedChips] = useState(() => parseFeedChips((key) => store.setting(key), feedMax))
  const [nightAuto, setNightAuto] = useState(() => store.setting('autoNightSleep') !== 'off')
  const [sleepGoalHours, setSleepGoalHours] = useState(() => numberSetting(store.setting('sleepGoalHours'), DEFAULT_SETTINGS.sleepGoalHours, 1))
  const [sleepLimitH, setSleepLimitH] = useState(() => numberSetting(store.setting('longestSleepHours'), DEFAULT_SLEEP_LIMIT_HOURS, 1))
  const [featureRows, setFeatureRows] = useState<FeatureRow[]>([])
  const [activityTypes, setActivityTypes] = useState<ActivityType[]>([])
  const [trackers, setTrackers] = useState<TrackerDef[]>([])
  const [vaccineTypes, setVaccineTypes] = useState<VaccineType[]>([])
  const [tummyGoal, setTummyGoal] = useState(() => numberSetting(store.setting('tummyGoal'), DEFAULT_SETTINGS.tummyGoal, 0))
  const [theme, setTheme] = useState<Theme>(DEFAULT_THEME)
  const backgroundPhoto = useMemo(() => createBackgroundPhoto(store, document.documentElement), [store])
  const [todayCards, setTodayCards] = useState(() => store.todayCards())
  const [whatsNewItems, setWhatsNewItems] = useState(() => store.whatsNew())
  const unseenWhatsNew = useMemo(() => whatsNewItems.filter((i) => !i.seen), [whatsNewItems])
  const [whatsNewScope, setWhatsNewScope] = useState<'unseen' | 'all'>('unseen')
  const [spotlight, setSpotlight] = useState<WhatsNewItem | null>(null)
  const choicesReader = useMemo(() => storeChoicesReader(store), [store])
  const trackerColors = useMemo(() => store.trackerColors(), [store])
  const tableOrder = todayCards.map((c) => c.id)
  const [todayOrder, setTodayOrder] = useState(() => parseCardOrder(store.setting('todayOrder'), tableOrder))
  const [joinCode, setJoinCode] = useState(peekPendingJoin)
  const [welcomeTour] = useState(() =>
    shouldWelcomeWithTour({
      eventCount: events.length,
      tourDone: store.setting('welcomeTourDone'),
      unseenCount: unseenWhatsNew.length,
      hasJoinCode: Boolean(joinCode),
    }),
  )
  const [googleReturn] = useState(takeGoogleReturn)
  const [appState] = useState(() => createAppStateStore(startTab(Boolean(joinCode), googleReturn), welcomeTour ? 'whatsNew' : null))
  useEffect(() => {
    if (welcomeTour) void store.setSetting('welcomeTourDone', 'yes')
  }, [welcomeTour, store])
  // Built once per store: each instance owns the serial queue that orders reminder writes.
  const reminderSource = useMemo(
    () => ({ state: appState, actions: createReminderActions({ state: appState, store, cancelReminderIds, now: Date.now }) }),
    [appState, store],
  )
  const tab = useAppSelector(appState, (s) => s.tab)
  const deleting = useAppSelector(appState, (s) => s.deleting)
  const toast = useAppSelector(appState, (s) => s.toast)
  const sheet = useAppSelector(appState, (s) => s.sheet)
  const sleepPrompt = useAppSelector(appState, (s) => s.sleepPrompt)
  const editing = useAppSelector(appState, (s) => s.editing)
  const reminders = useAppSelector(appState, (s) => s.reminders)
  const notifAccess = useAppSelector(appState, (s) => s.notifAccess)
  const alertSettingsLoaded = useAppSelector(appState, (s) => s.alertSettingsLoaded)
  const setTab = appState.setTab
  const setToast = appState.setToast
  const setSheet = appState.setSheet
  const setSleepPrompt = appState.setSleepPrompt
  const setEditing = appState.setEditing
  const setReminders = appState.setReminders
  const setNotifAccess = appState.setNotifAccess
  const [sleepNeeds, setSleepNeeds] = useState<SleepNeed[]>([])
  const [sleepAuto, setSleepAuto] = useState(() => store.setting('sleepGoalAuto') === 'on')
  // Off until a parent turns it on; the choice is kept on the phone like the reminders switch.
  const [shareUsage, setShareUsage] = useState(false)
  const [briefingTime, setBriefingTime] = useState(() => store.setting('briefingTime') ?? DEFAULT_SETTINGS.briefingTime)
  const [nightBriefingTime, setNightBriefingTime] = useState(() => store.setting('nightBriefingTime') ?? DEFAULT_SETTINGS.nightBriefingTime)
  const [logGapSetting, setLogGapSetting] = useState<LogGapSetting>(() => parseLogGap(store.setting('logGapHours')))
  const [ageNorms, setAgeNorms] = useState<AgeNorm[]>([])
  const [feedBands, setFeedBands] = useState<FeedAgeBand[]>([])
  const [timer, setTimer] = useState<NursingTimer>(EMPTY_TIMER)
  const [trackerTimers, setTrackerTimers] = useState<TrackerTimerMap>(() => parseTrackerTimers(store.setting('trackerTimers')))
  /** Courses understood from "Say it", shown for the parent to confirm before anything starts. */
  const [courseRequest, setCourseRequest] = useState<readonly MedCourseInput[]>([])
  /** A sentence that only asked for a course, put back if the parent does not start it. */
  const [courseSentence, setCourseSentence] = useState('')
  const [courses, setCourses] = useState<MedCourse[]>(() => parseCourses(store.setting(COURSE_SETTING)))
  const [logTimerMap, setLogTimerMap] = useState<TrackerTimerMap>(() => parseLogTimers(store.setting(LOG_TIMERS_SETTING)))
  // Only the name of the screen, and only once a parent has turned sharing on (track does nothing otherwise).
  useEffect(() => track('screen_opened', { screen: tab }), [tab])
  useEffect(() => {
    if (tab === 'profile' || joinCode === undefined) return
    forgetPendingJoin()
    void Promise.resolve().then(() => setJoinCode(undefined))
  }, [tab, joinCode])
  const [profileSection, setProfileSection] = useState(googleReturn === 'account' ? 'account' : undefined)
  useEffect(() => {
    if (tab !== 'profile') void Promise.resolve().then(() => setProfileSection(undefined))
  }, [tab])
  const openDashboardSettings = () => {
    setProfileSection('dashboard')
    setTab('profile')
  }
  const [text, setText] = useState('')
  const [chat, setChat] = useState<Chat[]>([])
  const [asking, setAsking] = useState(false)
  const [online, setOnline] = useState<boolean>()
  const [now, setNow] = useState(nowMs)
  const [appointments, setAppointments] = useState<Appointment[]>([])
  const [calEvents, setCalEvents] = useState<CalendarEvent[]>([])
  const [calBusy, setCalBusy] = useState(false)
  const [calError, setCalError] = useState<string>()
  const [googleConnected, setGoogleConnected] = useState(false)
  const [googleEmail, setGoogleEmail] = useState<string>()
  const [connectError, setConnectError] = useState<string>()
  const [connecting, setConnecting] = useState(false)
  const isGoogleConnected = Boolean(account.hasGmail || googleConnected)
  const canUseCalendar = Boolean(account.signedIn || account.householdReady)
  /** Appointment ids this phone has already shown, so only new email finds trigger a notification. */
  const seenAppointments = useRef<Set<string>>(undefined)
  const lastGmailCheck = useRef(0)
  /** The settings the whole family shares; another caregiver may have changed them. */
  const loadShared = useCallback(async () => {
    const [name, born, goal, sex, day, night, windows, nap] = await Promise.all([
      store.getSetting('baby'),
      store.getSetting('birth'),
      store.getSetting('tummyGoal'),
      store.getSetting('babySex'),
      store.getSetting('dayStart'),
      store.getSetting('nightStart'),
      store.getSetting('wakeWindows'),
      store.getSetting('napLength'),
    ])
    if (name) setBaby(name)
    setBirth(born ?? '')
    setBabySex(toSex(sex))
    const minutes = Number(goal)
    if (goal && Number.isFinite(minutes) && minutes >= 0) setTummyGoal(minutes)
    setDayStart(day ?? DEFAULT_DAY_START)
    setNightStart(night ?? DEFAULT_NIGHT_START)
    setWakeWindows(windows ?? '')
    setNapLength(nap ?? '')
  }, [store])
  /** Unit, sleep goal and quick-pick lists are shared too, so a sync can change them. */
  const loadSharedChoices = useCallback(async () => {
    const [u, goalHours, auto, photo] = await Promise.all([
      store.getSetting('unit'),
      store.getSetting('sleepGoalHours'),
      store.getSetting('sleepGoalAuto'),
      store.getSetting('babyPhoto'),
    ])
    setUnit(u === 'ml' ? 'ml' : 'oz')
    setSleepGoalHours(numberSetting(goalHours, DEFAULT_SETTINGS.sleepGoalHours, 1))
    setSleepAuto(auto === 'on')
    setBabyPhoto(photo ?? '')
    setLists(store.allOptions())
  }, [store])

  const canShare = Boolean(account.householdReady || account.signedIn)
  const sync = useSync(store, canSync({ deleting }, canShare), onSynced)
  const widgetOffer = useWidgetPrompt(store)
  const speech = useSpeech(
    (heard) => setText((t) => (t ? `${t}, ${heard}` : heard)),
    (message) => setToast({ text: message }),
  )

  const fastTick = tab === 'log' || timer.running !== undefined || ((tab === 'today' || tab === 'activity') && hasRunningTrackerTimer(trackerTimers))
  useEffect(() => {
    const id = setInterval(() => setNow(nowMs()), fastTick ? 1000 : 30_000)
    return () => clearInterval(id)
  }, [fastTick])

  useEffect(() => {
    void store.getSetting('caregiver').then((v) => {
      if (v) setCaregiver(v)
      else if (account.name) {
        setCaregiver(account.name)
        void store.setSetting('caregiver', account.name)
      }
    })
    void store.getSetting('caregiverPhoto').then((v) => setCaregiverPhoto(v ?? ''))
    void Promise.resolve().then(() => loadShared())
    void Promise.resolve().then(() => loadSharedChoices())
    const featuresRead = store.listFeatures().then(setFeatureRows)
    void store.getSetting('theme').then((v) => setTheme(parseTheme(v)))
    void backgroundPhoto.load()
    void store.listActivityTypes().then(setActivityTypes)
    void store.listTrackers().then(setTrackers)
    void store.listVaccineTypes().then(setVaccineTypes)
    hydrateLockScreen(store, appState)
    const remindersRead = () => store.getSetting('reminders').then((v) => setReminders(v === 'on'))
    void store.getSetting('analytics').then((v) => {
      setShareUsage(v === 'on')
      setAnalytics(v === 'on')
    })
    void store.listAgeNorms().then(setAgeNorms)
    void store.listFeedAgeBands().then(setFeedBands)
    void store.listGrowthReference().then(setGrowthRef)
    void store.listSleepNeeds().then(setSleepNeeds)
    void store.listMilestones().then(setMilestones)
    void store.listRedFlags().then(setRedFlags)
    void store.listGuidance().then(setGuides)
    void store.listStopWords().then(setStopWords)
    void store.listCheckupSchedule().then(setCheckupSchedule)
    void store.listInsights().then(setInsights)
    // A rejected read still retries; a saved value that cannot be used is read as an empty cache.
    const appointmentsRead = () => store.getSetting('appointments').then((v) => {
      const { list, saved } = readStoredAppointments(v)
      setAppointments(list)
      // With no usable saved list this is a first run: the first list fetched becomes the starting point, so nothing old is announced.
      if (saved) seenAppointments.current = new Set(list.map((a) => a.id))
    })
    void store.getSetting('nursing').then((v) => v && setTimer(JSON.parse(v) as NursingTimer))
    const accessRead = () => notificationAccess().then(setNotifAccess)
    const requiredReads = { reminders: remindersRead, access: accessRead, appointments: appointmentsRead }
    void loadAlertSettings({ state: appState, softReads: { features: featuresRead }, requiredReads, listReminders: () => store.listReminders(), wait: waitMs })
  }, [store, backgroundPhoto, account.name, loadShared, loadSharedChoices, appState, setReminders, setNotifAccess])

  useEffect(() => applyTheme(document.documentElement, theme), [theme])

  useEffect(() => {
    if (!toast) return
    const id = setTimeout(() => setToast(null), 5000)
    return () => clearTimeout(id)
  }, [toast, setToast])

  const primaryChild = useMemo<ChildProfile>(
    () => ({
      id: DEFAULT_CHILD_ID,
      name: baby,
      birth,
      sex: babySex ?? '',
      dayStart,
      nightStart,
      wakeWindows,
      napLength,
      tummyGoal: String(tummyGoal),
      photo: babyPhoto,
    }),
    [baby, birth, babySex, dayStart, nightStart, wakeWindows, napLength, tummyGoal, babyPhoto],
  )
  const childList = useChildList(store, primaryChild, { onError: (text) => setToast({ text }), requestSync: () => sync.soon() })
  const children = childList.children
  const activeChild = useMemo(
    () => resolveActiveChild(children, activeChildId, childList.loaded),
    [children, activeChildId, childList.loaded],
  )
  const curBaby = activeChild.name
  const curBirth = activeChild.birth
  const curSex = toSex(activeChild.sex)
  const curDayStart = activeChild.dayStart || DEFAULT_DAY_START
  const curNightStart = activeChild.nightStart || DEFAULT_NIGHT_START
  const curWakeWindows = activeChild.wakeWindows
  const curNapLength = activeChild.napLength
  const curTummyGoal = numberSetting(activeChild.tummyGoal, DEFAULT_SETTINGS.tummyGoal, 0)
  const curPhoto = activeChild.photo
  const childEvents = useMemo(() => eventsForChild(events, activeChild.id), [events, activeChild.id])
  const settingsPort = useMemo(() => ({ read: (k: string) => store.setting(k), write: (k: string, v: string) => store.setSetting(k, v) }), [store])
  const trackerSchedule = useTrackerSchedule({ port: settingsPort, trackers, events: childEvents, childId: activeChild.id, now })
  const { skip: skipSchedule } = trackerSchedule
  const skipScheduled = useCallback(
    (key: string) => {
      skipSchedule(key).catch((err: unknown) => {
        console.warn('Could not save the skipped time', err)
        setToast({ text: 'Could not skip that time. Try again.' })
      })
    },
    [skipSchedule, setToast],
  )
  const visitNotes = useMemo(() => listVisitNotes(childEvents), [childEvents])
  const reminderRing = useMemo(() => ({ masterOn: reminders, accessDenied: notifAccess === 'denied' }), [reminders, notifAccess])

  const schedule = useMemo(
    () => parseSchedule({ dayStart: curDayStart, nightStart: curNightStart, wakeWindows: curWakeWindows, napLength: curNapLength, countFrom }),
    [curDayStart, curNightStart, curWakeWindows, curNapLength, countFrom],
  )
  const on = useMemo(() => featureFlags(featureRows), [featureRows])
  const brief = useMemo(() => buildHandoff(childEvents, new Date(now), undefined, schedule), [childEvents, now, schedule])
  const day = useMemo(() => summarizeDay(childEvents, new Date(now), schedule), [childEvents, now, schedule])
  const sessions = useMemo(() => sleepSessions(childEvents), [childEvents])
  const { forecast, napDropped } = useMemo(() => napOutlook(childEvents, now, schedule), [childEvents, now, schedule])
  const weeks = weeksOld(curBirth, now)
  const timing = useMemo(() => parseTimingConfig((key) => store.setting(key)), [store])
  const lastVaccine = useMemo(() => childEvents.findLast((e): e is Extract<BabyEvent, { kind: 'vaccine' }> => e.kind === 'vaccine'), [childEvents])
  const checkup = weeks === undefined ? undefined : nextCheckups(weeks, 'us', 1, checkupSchedule)[0]
  const view = outlook(childEvents, normFor(ageNorms, weeks), weeks, now, schedule, timing)
  const agenda = useMemo(
    () => buildAgenda(appointments, calEvents, sleepForecast(childEvents, now, schedule, timing), feedForecast(childEvents, now), now, timing),
    [appointments, calEvents, childEvents, now, schedule, timing],
  )
  const visits = useMemo(() => splitVisits(appointments, agenda), [appointments, agenda])
  const current = sessions.at(-1)
  const asleep = current !== undefined && current.end === undefined
  // Editing one half of a sleep: the other half, and whether it is the one still running.
  const editContext = sleepContext(childEvents, editing?.length === 1 ? editing[0] : undefined)
  const lastDone = [...sessions].reverse().find((s) => s.end !== undefined)
  const lastOf = (kind: BabyEvent['kind']) => [...childEvents].reverse().find((e) => e.kind === kind)
  const age = curBirth ? babyAge(curBirth, now) : undefined
  const sleepGoal = smartSleepGoal({
    auto: sleepAuto,
    setHours: sleepGoalHours,
    need: needFor(sleepNeeds, weeks),
    days: dailyStats(childEvents, 8, now, schedule).slice(0, -1),
  })
  const sleepProblems = useMemo(() => sleepIssues(childEvents, now, sleepLimitH, schedule, timing), [childEvents, now, sleepLimitH, schedule, timing])
  const coParentDuplicates = useMemo(
    () => findCoParentDuplicates(childEvents, timing.duplicateWindowSec * 1000),
    [childEvents, timing.duplicateWindowSec],
  )
  const seenDuplicates = useRef(new Set(coParentDuplicates.map((d) => d.key)))
  /** Problems already announced, so a notification is sent once per problem and not every time the app opens. */
  const announcedSleep = useRef<Set<string>>(new Set(JSON.parse(store.setting(SLEEP_NOTIFIED_KEY) ?? '[]') as string[]))
  const quiet = useMemo(() => logGap(childEvents, logGapSetting, now, schedule), [childEvents, logGapSetting, now, schedule])

  const babyNames = useMemo(() => Object.fromEntries(children.map((c) => [c.id, c.name || curBaby])), [children, curBaby])
  const courseViews = useMemo(() => activeCourseViews(courses, activeChild.id, now), [courses, activeChild.id, now])

  useAlertSync(appState, {
    baby: curBaby,
    events: childEvents,
    appointments,
    schedule,
    on,
    briefingTime,
    nightBriefingTime,
    todaySummary: day,
    tonight: view.tonight,
    logGapSetting,
    timing,
    trackers,
    trackerTimers,
    courses,
    babyNames,
  })

  const vibratedTimers = useRef<Set<string>>(new Set())
  useEffect(() => {
    const due = dueTrackerTimers(trackerTimers, trackers, now)
    for (const id of vibratedTimers.current) {
      const key = id.slice(0, id.lastIndexOf(':'))
      if (!trackerTimers[key]) vibratedTimers.current.delete(id)
    }
    const fresh = due.filter((item) => !vibratedTimers.current.has(item.id))
    if (fresh.length === 0) return
    for (const item of fresh) vibratedTimers.current.add(item.id)
    const first = fresh[0]
    vibratePhone(first.vibrate, first.haptic === 'custom' ? first.hapticPattern : undefined)
    void triggerHaptic(first.haptic, first.hapticPattern)
  }, [trackerTimers, trackers, now])

  useEffect(() => {
    const next = sleepAnnouncement({
      loaded: alertSettingsLoaded,
      problems: sleepProblems,
      announced: announcedSleep.current,
      reminders,
      access: notifAccess,
      featureOn: on('alertSleepCheck'),
    })
    if (!next) return
    // Marked before anything async, so a second run of this effect does not announce the same problem again.
    announcedSleep.current = new Set(next.announced)
    void deliverSleepAnnouncement(next, {
      save: (keys) => store.setSetting(SLEEP_NOTIFIED_KEY, JSON.stringify(keys)),
      notify: (message) => notifyNow(`${curBaby}: check the sleep log`, message),
    })
  }, [alertSettingsLoaded, sleepProblems, reminders, notifAccess, on, curBaby, store])

  const prep = useMemo(() => {
    const out: Record<string, VisitPrep> = {}
    for (const a of appointments) if (a.status !== 'dismissed') out[a.id] = visitPrep(a, curBaby, curBirth || undefined, childEvents, now, redFlags, timing, checkupSchedule)
    return out
  }, [appointments, curBaby, curBirth, childEvents, now, redFlags, timing, checkupSchedule])

  /** The newest values for code that runs later (timers, listeners), which would otherwise see old ones. */
  const latest = useRef({ reminders, notifAccess, baby: curBaby })
  useEffect(() => {
    latest.current = { reminders, notifAccess, baby: curBaby }
  })

  /** Stores a fresh appointment list; when the email check found new ones and nobody is looking at the list, says so. */
  function receiveAppointments(list: Appointment[], announce: boolean) {
    const { reminders: remind, notifAccess: access, baby: name } = latest.current
    const decision = evaluateAppointmentAnnounce({
      loaded: alertSettingsLoaded,
      seen: seenAppointments.current,
      list,
      announce,
      reminders: remind,
      access,
      baby: name,
    })
    setAppointments(list)
    void store.setSetting('appointments', JSON.stringify(list))
    if (!decision) return
    seenAppointments.current = decision.nextSeen
    if (decision.notification) void notifyNow(decision.notification.title, decision.notification.body)
  }

  async function loadCalendar() {
    const from = nowMs()
    await Promise.all([
      callBackend<Appointment[]>('listAppointments', {}).then((list) => receiveAppointments(list, false)),
      callBackend<CalendarEvent[]>('listCalendar', { from, to: from + TWO_WEEKS }).then(setCalEvents),
    ]).then(
      () => setCalError(undefined),
      (err) => setCalError(err instanceof Error ? `Couldn't load your calendar (${err.message}).` : "Couldn't load your calendar."),
    )
  }

  async function syncGmail() {
    setCalBusy(true)
    try {
      await callBackend('importAppointments', { now: isoWithOffset(new Date(nowMs())) })
      await loadCalendar()
    } catch (err) {
      setCalError(err instanceof Error ? `Couldn't read Gmail (${err.message}).` : "Couldn't read Gmail.")
    } finally {
      setCalBusy(false)
    }
  }

  async function connectGmail(returnTo: GoogleReturn = 'calendar') {
    if (!account.connectGoogle) return
    setConnecting(true)
    setConnectError(undefined)
    try {
      await account.connectGoogle(returnTo)
    } catch (err) {
      setConnectError(err instanceof Error ? err.message : 'Could not connect Gmail.')
    } finally {
      setConnecting(false)
    }
  }

  async function decide(id: string, status: 'confirmed' | 'dismissed') {
    await callBackend('setAppointmentStatus', { id, status }).catch(() => undefined)
    await loadCalendar()
  }

  useEffect(() => {
    if (!canUseCalendar) return
    let current = true
    void callBackend<{ connected: boolean; email?: string }>('googleStatus', {})
      .then((res) => {
        if (!current || !res.connected) return
        setGoogleConnected(true)
        setGoogleEmail(res.email)
      })
      .catch(() => undefined)
    // Another account, or none: what is known about this one's Gmail must not carry over.
    return () => {
      current = false
      setGoogleConnected(false)
      setGoogleEmail(undefined)
      lastGmailCheck.current = 0
    }
  }, [account.email, canUseCalendar])

  useEffect(() => {
    return watchNativeGoogleOAuth(
      (res) => {
        setGoogleConnected(res.connected)
        setGoogleEmail(res.email)
        setConnectError(undefined)
        setCalError(undefined)
        if (res.connected) void syncGmail()
      },
      (err) => {
        setConnectError(err instanceof Error ? err.message : 'Could not connect Gmail.')
      },
    )
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    if (!alertSettingsLoaded || !canUseCalendar) return
    if (isGoogleConnected && tab === 'calendar') void loadCalendar()
    else void callBackend<Appointment[]>('listAppointments', {}).then(
      (list) => receiveAppointments(list, true),
      () => undefined,
    )
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canUseCalendar, isGoogleConnected, tab, alertSettingsLoaded])

  /** Reads Gmail without a tap: when the app opens or returns to the front, at most every 30 minutes. */
  async function checkGmailQuietly() {
    if (Date.now() - lastGmailCheck.current < GMAIL_CHECK_MS) return
    lastGmailCheck.current = Date.now()
    try {
      await callBackend('importAppointments', { now: isoWithOffset(new Date(nowMs())) })
      receiveAppointments(await callBackend<Appointment[]>('listAppointments', {}), tab !== 'calendar')
    } catch (err) {
      // Not worth interrupting anyone: the Sync Gmail button on the Visits tab shows the same error when it matters.
      console.warn('Gmail check failed', err)
    }
  }
  const quietCheck = useRef(checkGmailQuietly)
  useEffect(() => {
    quietCheck.current = checkGmailQuietly
  })

  useEffect(() => {
    if (!alertSettingsLoaded || !canUseCalendar || !isGoogleConnected || !on('calendar')) return
    const go = () => void quietCheck.current()
    go()
    const onVisible = () => document.visibilityState === 'visible' && go()
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [account.email, alertSettingsLoaded, canUseCalendar, isGoogleConnected, on])

  /**
   * Asks the assistant for new insight cards when something about the baby changed (a measurement, a milestone answer, a
   * new checklist) or a day has passed, and says so in a notification. Needs the assistant to be reachable; logging never
   * waits for it. The try is recorded even when it fails, so a server that is down is asked once per minimum gap.
   */
  async function maybeAskInsights() {
    const months = wholeMonths(curBirth || undefined, nowMs())
    const signature = insightSignature(childEvents, months)
    const lastRun = Number(store.setting('insightsLastRun')) || undefined
    const due = shouldFetchInsights({
      loaded: alertSettingsLoaded,
      busy: insightsBusy.current,
      enabled: on('aiInsights'),
      online: online !== false && navigator.onLine,
      hasBirth: curBirth !== '',
      signature,
      lastSignature: store.setting('insightsSignature'),
      lastRun,
      now: nowMs(),
      timing,
    })
    if (!due) return
    insightsBusy.current = true
    const at = nowMs()
    try {
      const res = await callAgent({
        mode: 'insights',
        prompt: 'insights',
        now: isoWithOffset(new Date(at)),
        birth: curBirth || undefined,
        sex: curSex,
        schedule: { dayStart: curDayStart || undefined, nightStart: curNightStart || undefined, wakeWindows: curWakeWindows, napLength: curNapLength },
        events: forAgent(childEvents),
        measures: childEvents.filter((e) => e.kind === 'measure').slice(-200),
        marks: childEvents.filter((e) => e.kind === 'milestone').slice(-400),
        trackers: toAgentTrackers(trackers),
      })
      const cards = res.insights ?? []
      if (cards.length > 0) {
        await store.addInsights(cards, at)
        setInsights(await store.listInsights())
        const { reminders: remind, notifAccess: access, baby: name } = latest.current
        const message = evaluateInsightsAnnounce({ cards, reminders: remind, access, featureOn: on('alertInsights'), baby: name })
        if (message) void notifyNow(message.title, message.body)
      }
    } catch (err) {
      console.warn('Could not get new insights', err)
    } finally {
      await store.setSetting('insightsLastRun', String(at))
      await store.setSetting('insightsSignature', signature)
      insightsBusy.current = false
    }
  }
  const insightsBusy = useRef(false)
  const askInsights = useRef(maybeAskInsights)
  useEffect(() => {
    askInsights.current = maybeAskInsights
  })
  const insightSig = insightSignature(childEvents, wholeMonths(curBirth || undefined, now))

  useEffect(() => {
    if (!alertSettingsLoaded) return
    void askInsights.current()
    const onVisible = () => document.visibilityState === 'visible' && void askInsights.current()
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [alertSettingsLoaded, insightSig, curBirth, online, on])

  async function dismissInsight(id: string) {
    await store.dismissInsight(id)
    setInsights(await store.listInsights())
  }

  function reload() {
    setEvents(store.list())
    setNow(nowMs())
  }

  function onSynced() {
    const nextEvents = eventsForChild(store.list(), activeChild.id)
    const nextDups = findCoParentDuplicates(nextEvents, timing.duplicateWindowSec * 1000)
    const freshDup = nextDups.find((d) => !seenDuplicates.current.has(d.key))
    seenDuplicates.current = new Set(nextDups.map((d) => d.key))
    if (freshDup) {
      setToast({ text: `${freshDup.caregivers[0]} and ${freshDup.caregivers[1]} both logged a ${freshDup.kind} — check Timeline` })
    }
    reload()
    void loadShared()
    void loadSharedChoices()
    void store.listActivityTypes().then(setActivityTypes)
    void store.listTrackers().then(setTrackers)
    void childList.reload()
  }

  async function reloadTrackers() {
    setActivityTypes(await store.listActivityTypes())
    setTrackers(await store.listTrackers())
  }

  async function createTracker(input: NewTrackerInput): Promise<TrackerDef | undefined> {
    const created = await store.createTracker(input)
    await reloadTrackers()
    sync.soon()
    return created
  }

  function saveTrackerTimers(next: TrackerTimerMap) {
    setTrackerTimers(next)
    void store.setSetting('trackerTimers', JSON.stringify(next))
  }

  function saveCourses(next: MedCourse[]) {
    setCourses(next)
    void store.setSetting(COURSE_SETTING, JSON.stringify(next))
  }

  /** Starts courses and logs each first dose now. */
  function startCourses(inputs: readonly MedCourseInput[]) {
    const { courses: next, added, problem } = addCourses(courses, inputs, activeChild.id, nowMs(), randomId)
    if (problem) setToast({ text: problem })
    if (added.length === 0) return
    saveCourses(next)
    void quickLog(...added.map((c) => courseDoseDraft(c, c.startedAt)))
  }

  function giveCourseDose(courseId: string) {
    const course = courses.find((c) => c.id === courseId)
    if (course) void quickLog(courseDoseDraft(course, nowMs()))
  }

  function stopCourse(courseId: string) {
    saveCourses(courses.filter((c) => c.id !== courseId))
  }

  function changeLogTimer(kind: LogTimerKind, action: 'start' | 'cancel') {
    const key = logTimerKey(activeChild.id, kind)
    const next = action === 'start' ? startTrackerTimer(logTimerMap, key, nowMs()) : cancelTrackerTimer(logTimerMap, key)
    setLogTimerMap(next)
    void store.setSetting(LOG_TIMERS_SETTING, JSON.stringify(next))
  }

  const runningLogTimers: Partial<Record<LogTimerKind, number>> = {
    pump: logTimerMap[logTimerKey(activeChild.id, 'pump')]?.startedAt,
    activity: logTimerMap[logTimerKey(activeChild.id, 'activity')]?.startedAt,
  }

  const feedingOn = { nursing: on('nursing'), pumping: on('pumping') }
  const timersNow = feedingTimers(timer, runningLogTimers)
  const feedingVisible = feedingShown(feedingOn, timersNow)
  // Null until Log is first shown: until then it follows the last feed, then it stays where the parent leaves it.
  const [pickedLogTab, setLogTab] = useState<LogTab | null>(null)
  const logTab = pickedLogTab ?? startingLogTab(childEvents, feedingVisible, timersNow)
  if (tab === 'log' && pickedLogTab === null) setLogTab(logTab)
  /** `on`, except that a method with an unsaved stopwatch stays on the Log screen. */
  const onLogScreen = (id: string) => (id === 'nursing' || id === 'pumping' ? feedingVisible[id] : on(id))

  function startCustomTimer(trackerId: string) {
    const key = trackerTimerKey(activeChild.id, trackerId)
    saveTrackerTimers(startTrackerTimer(trackerTimers, key, nowMs()))
  }

  function stopCustomTimer(tracker: TrackerDef) {
    const key = trackerTimerKey(activeChild.id, tracker.id)
    const { next, draft } = stopTrackerTimer(trackerTimers, tracker, key, nowMs())
    saveTrackerTimers(next)
    if (draft) void quickLog(draft)
  }

  function cancelCustomTimer(trackerId: string) {
    const key = trackerTimerKey(activeChild.id, trackerId)
    saveTrackerTimers(cancelTrackerTimer(trackerTimers, key))
  }

  async function updateTracker(trackerId: string, field: TrackerField, value: string) {
    await store.updateTrackerField(trackerId, field, value)
    if (field === 'state' && value === 'hidden') saveTrackerTimers(clearTrackerTimersForTracker(trackerTimers, trackerId))
    await reloadTrackers()
    sync.soon()
  }

  async function pinTracker(trackerId: string, pinned: boolean) {
    await store.setTrackerPinned(trackerId, pinned)
    await reloadTrackers()
  }

  // Every local change goes up shortly after it is saved.
  function refresh() {
    reload()
    sync.soon()
  }

  async function logAll(drafts: DraftEvent[]): Promise<{ added: BabyEvent[]; problems: string[] }> {
    const added: BabyEvent[] = []
    const problems: string[] = []
    let runningEvents = childEvents
    await inOrder(drafts, async (d) => {
      const now = nowMs()
      const why = vaccineProblem(d, now)
      if (why) {
        problems.push(why)
        return
      }
      const advice = checkLogRule(d, runningEvents, now)
      if (advice?.severity === 'error') {
        problems.push([advice.message, advice.suggestion].filter(Boolean).join(' '))
        return
      }
      try {
        const scoped = activeChild.id === DEFAULT_CHILD_ID ? d : { ...d, childId: activeChild.id }
        const saved = await store.append(scoped, caregiver)
        added.push(saved)
        runningEvents = [...runningEvents, saved]
        track('log_entry', { kind: d.kind })
      } catch (err) {
        problems.push(err instanceof DuplicateEventError ? err.message : `Couldn't save a ${d.kind}`)
      }
    })
    refresh()
    return { added, problems }
  }

  const nightBusy = useRef(false)
  const nightConfig = useMemo(() => ({ ...parseNightSleepConfig((key) => store.setting(key)), enabled: nightAuto }), [store, nightAuto])
  useEffect(() => {
    if (nightBusy.current) return
    const done = new Set<string>(parseIdList(store.setting(NIGHT_DONE_KEY)))
    const planned = unwrittenNightSleep(planNightSleep(childEvents, schedule, now, activeChild.id, nightConfig), done)
    if (planned.length === 0) return
    nightBusy.current = true
    void (async () => {
      try {
        await inOrder(planned, async (p) => {
          // Marked first, so a failing entry is not retried on every render.
          done.add(p.id)
          const scoped = activeChild.id === DEFAULT_CHILD_ID ? {} : { childId: activeChild.id }
          await store.appendWithId({ kind: 'sleep', phase: p.phase, at: p.at, note: NIGHT_SLEEP_NOTE, ...scoped }, p.id, NIGHT_LOGGED_BY)
        })
      } catch (err) {
        console.error('Could not record the night sleep', err)
      } finally {
        // Remembered even when the parent later deletes the entry, so it is not made again.
        await store.setSetting(NIGHT_DONE_KEY, JSON.stringify([...done].slice(-NIGHT_DONE_KEEP)))
        nightBusy.current = false
        setEvents(store.list())
        setNow(nowMs())
        sync.soon()
      }
    })()
  }, [childEvents, schedule, now, activeChild.id, nightConfig, store, sync])

  function saveFeedChips(patch: Partial<FeedChipConfig>) {
    setFeedChips((c) => ({ ...c, ...patch }))
    const stored: Record<keyof FeedChipConfig, string | undefined> = {
      show: onOff(patch.show),
      customOz: patch.customOz?.join(','),
      customMl: patch.customMl?.join(','),
      defaultCount: patch.defaultCount === undefined ? undefined : String(patch.defaultCount),
      milk: patch.milk,
      showMilkButton: onOff(patch.showMilkButton),
    }
    for (const field of Object.keys(stored) as (keyof FeedChipConfig)[]) {
      const value = stored[field]
      if (value !== undefined) void store.setSetting(FEED_CHIP_KEYS[field], value)
    }
  }

  function changeNightAuto(on: boolean) {
    setNightAuto(on)
    void store.setSetting('autoNightSleep', on ? 'on' : 'off')
  }

  async function quickLog(...drafts: DraftEvent[]) {
    // A feed given in the day ends the sleep in progress; the toast names the wake-up and Undo takes both back.
    const wake = wakeForFeed({ drafts, asleepSince: asleep ? current?.start : undefined, now: nowMs(), schedule })
    const { added, problems } = await logAll([...drafts, ...wake])
    const fever = drafts.map((d) => feverNote(d, weeks, redFlags)).find(Boolean)
    setToast(
      added.length
        ? {
            text: `Logged: ${added.map((e) => eventTitle(e, unit, activityTypes, trackers)).join(', ')}${fever ? `. ${fever.say}` : ''}`,
            undo: added,
          }
        : { text: problems[0] ?? 'Nothing to log' },
    )
  }

  /** Sleep and Wake ask for the time first: most sleep is logged after the baby is already down. */
  function toggleSleep() {
    setSleepPrompt(asleep ? 'end' : 'start')
  }

  function saveSleepTime(at: number) {
    const phase = sleepPrompt
    setSleepPrompt(null)
    if (phase) void quickLog({ kind: 'sleep', at, phase })
  }

  /** What was logged, what could not be saved and what was not understood, as one line. */
  function logOutcome(added: BabyEvent[], problems: string[], unsure: string[]): string {
    const parts = [
      added.length ? `Logged ${added.map((e) => eventTitle(e, unit, activityTypes, trackers)).join(', ')}` : '',
      ...problems,
      ...unsure.map((u) => `Not logged: "${u}"`),
    ].filter(Boolean)
    return parts.join('. ') || 'Nothing to log'
  }

  async function logText() {
    if (!text.trim()) return
    const { drafts, unsure, courses: started } = await capture.capture(text, new Date(nowMs()), trackers)
    const { added, problems } = await logAll(drafts)
    if (started) {
      setCourseRequest(started)
      setCourseSentence(drafts.length + unsure.length === 0 ? text : '')
    }
    const fever = drafts.map((d) => feverNote(d, weeks, redFlags)).find(Boolean)
    // A sentence that only starts a course is answered by its confirm sheet.
    if (!started || drafts.length + unsure.length > 0) {
      setToast({ text: [logOutcome(added, problems, unsure), fever?.say].filter(Boolean).join('. '), undo: added.length ? added : undefined })
    }
    setText(unsure.join(', '))
  }

  /** The browser's own assistant (WebMCP) may log with the offline rules only; the parent sees it and can undo it. */
  async function logForAssistant(said: string): Promise<string> {
    const { drafts, unsure, courses: started } = parseLog(said, new Date(nowMs()))
    const { added, problems } = await logAll(drafts)
    // Only the parent starts a prescription course.
    const skipped = (started ?? []).map((c) => `Not started: the ${c.name} course is for the parent to start`)
    const outcome = [logOutcome(added, problems, unsure), ...skipped].filter((t) => t !== 'Nothing to log').join('. ') || 'Nothing to log'
    setToast({ text: `Assistant: ${outcome}`, undo: added.length ? added : undefined })
    return outcome
  }

  /** A measurement an assistant read out. Checked like a typed one, shown to the parent and undoable. */
  async function logMeasurementForAssistant(input: MeasurementInput): Promise<string> {
    const at = input.when ? Date.parse(input.when) : nowMs()
    if (at > nowMs() + 60_000) return 'Not logged: a measurement cannot be in the future'
    const draft = DraftEventSchema.safeParse({
      kind: 'measure',
      at,
      weightG: input.weightKg === undefined ? undefined : Math.round(input.weightKg * 1000),
      lengthMm: input.lengthCm === undefined ? undefined : Math.round(input.lengthCm * 10),
      headMm: input.headCm === undefined ? undefined : Math.round(input.headCm * 10),
    })
    if (!draft.success) return `Not logged: ${draft.error.issues[0]?.message ?? 'those values are not possible'}`
    const { added, problems } = await logAll([draft.data])
    const outcome = logOutcome(added, problems, [])
    setToast({ text: `Assistant: ${outcome}`, undo: added.length ? added : undefined })
    return outcome
  }

  const assistant = useRef<WebMcpHandlers>(null)
  useEffect(() => {
    assistant.current = {
      logText: logForAssistant,
      handoff: () => handoffText(brief),
      today: () => describeDay(day, curBaby),
      upcoming: () =>
        describeUpcoming(feedForecast(childEvents, nowMs()), sleepForecast(childEvents, nowMs(), schedule, timing), diaperForecast(childEvents, nowMs()), curBaby),
      logMeasurement: logMeasurementForAssistant,
      growth: () => describeGrowth(growthTiles(childEvents, bodyUnits('ml'), curSex, curBirth || undefined, growthRef), curBaby),
      milestones: () => describeMilestones(milestoneReport(milestones, childEvents, wholeMonths(curBirth || undefined, nowMs())), curBaby),
      vaccines: () => describeVaccines(vaccineReport(childEvents.filter((e) => e.kind === 'vaccine'), weeksOld(curBirth || undefined, nowMs()), localDay, checkupSchedule), curBaby),
      insights: () => describeInsights(insights, curBaby),
      temperatures: () => describeTemperatures(childEvents, curBaby),
      medCourses: () => describeMedCourses(courseViews, curBaby),
    }
  })
  useEffect(
    () =>
      registerWebMcpTools({
        logText: (said) => assistant.current?.logText(said) ?? Promise.resolve('The app is not ready'),
        handoff: () => assistant.current?.handoff() ?? '',
        today: () => assistant.current?.today() ?? '',
        upcoming: () => assistant.current?.upcoming() ?? '',
        logMeasurement: (input) => assistant.current?.logMeasurement(input) ?? Promise.resolve('The app is not ready'),
        growth: () => assistant.current?.growth() ?? '',
        milestones: () => assistant.current?.milestones() ?? '',
        vaccines: () => assistant.current?.vaccines() ?? '',
        insights: () => assistant.current?.insights() ?? '',
        temperatures: () => assistant.current?.temperatures() ?? '',
        medCourses: () => assistant.current?.medCourses() ?? '',
      }),
    [],
  )

  async function undo(list: BabyEvent[]) {
    await inOrder(list, (e) => store.remove(e.id))
    refresh()
    setToast({ text: 'Undone' })
  }

  async function toggleFeature(id: string, enabled: boolean) {
    await store.setFeature(id, enabled)
    setFeatureRows(await store.listFeatures())
    // Do not leave the user on a tab they just turned off.
    if (!enabled && (id === tab || (id === 'activities' && tab === 'activity'))) setTab('today')
  }

  /** Returns a message to show in the sheet when the save fails, otherwise closes it. */
  async function saveEdit(edits: EventEdit[]): Promise<string | undefined> {
    const why = edits.map((e) => vaccineProblem(e.draft, nowMs())).find(Boolean)
    if (why) return why
    try {
      await inOrder(edits, (e) => store.update(e.id, e.draft))
    } catch {
      return "Couldn't save those changes"
    }
    refresh()
    setEditing(null)
    setToast({ text: 'Entry updated' })
    return undefined
  }

  /** Visit notes are ordinary note events, so they sync and edit like any entry. */
  async function saveVisitNote(draft: NoteDraftEvent, id?: string): Promise<string | undefined> {
    if (id) return saveEdit([{ id, draft }])
    const { added, problems } = await logAll([draft])
    if (added.length === 0) return problems[0] ?? "Couldn't save the note"
    setToast({ text: 'Note saved' })
    return undefined
  }

  async function remove(list: BabyEvent[]) {
    await inOrder(list, (e) => store.remove(e.id))
    refresh()
    setToast({
      text: list.length > 1 ? 'Deleted sleep' : `Deleted ${eventTitle(list[0], unit, activityTypes, trackers)}`,
    })
  }

  async function ask(q: string) {
    setChat((c) => [...c, { role: 'you', text: q }])
    setAsking(true)
    async function replyLocally(apiError?: string) {
      const localNow = nowMs()
      const offline = await routeOfflineAgent(
        q,
        {
          corpus: { guides, redFlags, milestones, checkupSchedule, stopWords },
          ageWeeks: weeksOld(curBirth || undefined, localNow),
          ageMonths: wholeMonths(curBirth || undefined, localNow),
          now: localNow,
          baby: curBaby,
          unit,
          day,
          forecast,
          outlook: view,
          brief,
          growth: growthTiles(childEvents, bodyUnits(unit), curSex, curBirth || undefined, growthRef),
          lastVaccine,
          checkup: checkup && { ...checkup, around: new Date(`${curBirth}T00:00`).getTime() + checkup.at * 7 * 86_400_000 },
          trackers,
        },
        apiError,
      )
      const { added } = offline.drafts.length > 0 ? await logAll(offline.drafts) : { added: [] }
      setChat((c) => [
        ...c,
        {
          role: 'agent',
          text: offline.text,
          logged: added.length > 0 ? added.map((e) => eventTitle(e, unit, activityTypes, trackers)) : undefined,
        },
      ])
    }

    try {
      if (navigator.onLine === false) {
        setOnline(false)
        await replyLocally('offline')
        return
      }
      // The API accepts at most 500 events; the latest matter most.
      const res = await callAgent({
        mode: 'chat',
        prompt: q,
        now: isoWithOffset(new Date(nowMs())),
        birth: curBirth || undefined,
        sex: curSex,
        schedule: { dayStart: curDayStart || undefined, nightStart: curNightStart || undefined, wakeWindows: curWakeWindows, napLength: curNapLength },
        measures: childEvents.filter((e) => e.kind === 'measure').slice(-200),
        // Only the vaccine, dose and date leave the phone: where it was given, the lot number and notes stay on it.
        vaccines: childEvents.filter((e) => e.kind === 'vaccine').map(vaccineWithoutDetails).slice(-200),
        // Visit notes never leave the phone for the assistant.
        events: forAgent(childEvents),
        trackers: toAgentTrackers(trackers),
        courses: courseViews.map(({ name, dayText, nextAt, note }) => ({ name, dayText, nextAt, note })),
      })
      const { added } = await logAll(res.drafts)
      setOnline(true)
      if (res.open?.tab) setTab(res.open.tab)
      if (res.open?.sheet) {
        if (res.open.sheet === 'whatsNew') openWhatsNew('all')
        else setSheet(res.open.sheet)
      }
      setChat((c) => [
        ...c,
        {
          role: 'agent',
          text: res.reply,
          logged: added.map((e) => eventTitle(e, unit, activityTypes, trackers)),
        },
      ])
    } catch (err) {
      setOnline(false)
      await replyLocally(err instanceof Error ? err.message : 'network error')
    } finally {
      setAsking(false)
    }
  }

  async function share(title: string, body: string) {
    if ((await shareText(title, body)) === 'copied') setToast({ text: 'Copied to clipboard' })
  }

  function selectChild(id: string) {
    setActiveChildId(id)
    void store.setSetting('activeChildId', id)
  }

  async function addChild(input: NewChildInput) {
    const created = await childList.add(input)
    if (created) selectChild(created.id)
  }

  async function removeChild(id: string) {
    if ((await childList.remove(id)) && activeChildId === id) selectChild(DEFAULT_CHILD_ID)
  }

  function patchActiveChild(patch: ChildProfilePatch) {
    void childList.update(activeChild.id, patch)
  }

  function setSetting(
    key: 'baby' | 'birth' | 'babySex' | 'dayStart' | 'nightStart' | 'wakeWindows' | 'napLength' | 'caregiver' | 'briefingTime' | 'nightBriefingTime',
    value: string,
  ) {
    if (key === 'caregiver') {
      setCaregiver(value)
      void store.setSetting(key, value)
      return
    }
    if (key === 'briefingTime') {
      setBriefingTime(value)
      void store.setSetting(key, value)
      return
    }
    if (key === 'nightBriefingTime') {
      setNightBriefingTime(value)
      void store.setSetting(key, value)
      return
    }
    if (activeChild.id !== DEFAULT_CHILD_ID) {
      const field = childFieldOf(key)
      patchActiveChild({ [field]: value })
      return
    }
    if (key === 'baby') setBaby(value)
    if (key === 'babySex') setBabySex(toSex(value))
    if (key === 'birth') setBirth(value)
    if (key === 'dayStart') setDayStart(value)
    if (key === 'nightStart') setNightStart(value)
    if (key === 'wakeWindows') setWakeWindows(value)
    if (key === 'napLength') setNapLength(value)
    void store.setSetting(key, value).then(() => isSharedKey(key) && sync.soon())
  }

  function changePhoto(key: 'babyPhoto' | 'caregiverPhoto', value: string) {
    if (key === 'caregiverPhoto') {
      setCaregiverPhoto(value)
      void store.setSetting(key, value)
      return
    }
    if (activeChild.id !== DEFAULT_CHILD_ID) {
      patchActiveChild({ photo: value })
      return
    }
    setBabyPhoto(value)
    void store.setSetting(key, value).then(() => sync.soon())
  }

  function changeTheme(next: Theme) {
    setTheme(next)
    void store.setSetting('theme', JSON.stringify(next))
  }

  function changeTodayOrder(next: CardId[]) {
    setTodayOrder(next)
    void store.setSetting('todayOrder', JSON.stringify(next))
  }

  function markWhatsNewSeen(ids?: readonly string[]) {
    void store.markWhatsNewSeen(ids).then(() => setWhatsNewItems(store.whatsNew()))
  }

  function openWhatsNew(scope: 'unseen' | 'all') {
    setWhatsNewScope(scope)
    setSheet('whatsNew')
  }

  function resetTodayOrder() {
    setTodayOrder(parseCardOrder(undefined, tableOrder))
    // Nothing stored means the default, so a card added in a later version lands where it was meant to.
    void store.setSetting('todayOrder', '')
  }

  function saveDashboardCards(selected: CardId[]) {
    const enabledMap = new Map<CardId, boolean>(DASHBOARD_CARD_IDS.map((id) => [id, selected.includes(id)]))
    setTodayCards((prev) => prev.map((c) => (enabledMap.has(c.id) ? { ...c, enabled: Boolean(enabledMap.get(c.id)) } : c)))
    changeTodayOrder(applyDashboardSelection(todayOrder, selected))
    void store.setTodayCardsEnabled(enabledMap).then(setTodayCards)
  }

  function resetDashboardCards() {
    saveDashboardCards([...DEFAULT_DASHBOARD_CARDS])
  }

  const dashboardCardsProps = {
    cards: todayCards,
    order: todayOrder,
    featureOn: on,
    onSave: saveDashboardCards,
    onReset: resetDashboardCards,
    onManageTrackers: on('activities') ? () => setSheet('trackers') : undefined,
    trackers,
    onUpdateTracker: updateTracker,
    feedChips: {
      config: feedChips,
      unit,
      quickPicks: unit === 'ml' ? lists.amountsMl : lists.amountsOz,
      onChange: saveFeedChips,
    },
  }

  function changeUnit(u: Unit) {
    setUnit(u)
    void store.setSetting('unit', u).then(sync.soon)
  }

  async function toggleAnalytics() {
    const next = !shareUsage
    setAnalytics(next)
    setShareUsage(next)
    await store.setSetting('analytics', next ? 'on' : 'off')
    setToast({ text: next ? 'Thanks. Anonymous usage is shared.' : 'Usage sharing turned off' })
  }

  async function toggleReminders() {
    if (reminders) {
      setReminders(false)
      await store.setSetting('reminders', 'off')
      setToast({ text: 'Nap reminders turned off' })
      return
    }
    const access = await requestNotificationAccess()
    setNotifAccess(access)
    if (access !== 'granted') {
      setToast({ text: 'Allow notifications in your device or browser settings first' })
      return
    }
    setReminders(true)
    await store.setSetting('reminders', 'on')
    setToast({ text: `Nap reminders enabled for ${baby}` })
  }

  async function testReminder() {
    const ok = await sendTestNotification(baby)
    setToast({ text: ok ? 'Test notification sent' : 'Notifications are not allowed' })
  }

  async function exportBackup(): Promise<string> {
    const payload = await store.exportBackup(nowMs())
    const outcome = await exportBackupFile(payload, curBaby, nowMs())
    if (outcome === 'cancelled') return 'Backup cancelled.'
    if (outcome === 'copied') return `Backup copied (${payload.events.length} entries).`
    return `Backup saved (${payload.events.length} entries).`
  }

  async function importBackup(file: File): Promise<BackupImportResult> {
    const raw = parseBackupJson(await file.text())
    const result = await store.importBackup(raw)
    reload()
    void childList.reload()
    void loadShared()
    void loadSharedChoices()
    void reloadTrackers()
    sync.soon()
    return result
  }

  async function deleteAll() {
    appState.beginDelete()
    try {
      await deleteMyData(store, canShare)
    } catch (err) {
      appState.endDelete()
      throw err
    }
    // A reload opens the emptied database exactly as a first launch would.
    location.reload()
  }

  function changeTimer(t: NursingTimer) {
    setTimer(t)
    setNow(nowMs())
    void store.setSetting('nursing', JSON.stringify(t))
  }

  async function addActivityType(label: string): Promise<ActivityType | undefined> {
    try {
      const added = await store.addActivityType(label)
      setActivityTypes(await store.listActivityTypes())
      return added
    } catch (err) {
      setToast({ text: err instanceof Error ? err.message : "Couldn't add that activity" })
      return undefined
    }
  }

  async function addVaccineType(label: string): Promise<VaccineType | undefined> {
    try {
      const added = await store.addVaccineType(label)
      setVaccineTypes(await store.listVaccineTypes())
      return added
    } catch (err) {
      setToast({ text: err instanceof Error ? err.message : "Couldn't add that vaccine" })
      return undefined
    }
  }

  /** A parent's answer about one milestone; the latest answer for an item counts. */
  async function markMilestone(m: Milestone, state: MilestoneState) {
    const { problems } = await logAll([{ kind: 'milestone', at: nowMs(), milestoneId: m.id, state, text: m.text }])
    if (problems.length > 0) setToast({ text: problems[0] })
  }

  function changeSleepAuto(auto: boolean) {
    setSleepAuto(auto)
    void store.setSetting('sleepGoalAuto', auto ? 'on' : 'off').then(sync.soon)
  }

  function changeLogGap(next: LogGapSetting) {
    setLogGapSetting(next)
    void store.setSetting('logGapHours', String(next))
  }

  function changeSleepGoal(hours: number) {
    setSleepGoalHours(hours)
    void store.setSetting('sleepGoalHours', String(hours)).then(sync.soon)
  }

  const notePhotos = useMemo(
    () => ({ load: (id: string) => store.getNotePhoto(id), save: (id: string, photo: string) => store.saveNotePhoto(id, photo) }),
    [store],
  )

  function changeCountFrom(value: string) {
    setCountFrom(value)
    void store.setSetting(COUNT_FROM_KEY, value)
  }

  function changeFeedMax(forUnit: Unit, value: number) {
    const next = { ...feedMax, [forUnit]: value }
    setFeedMax(next)
    setFeedChips(parseFeedChips((key) => store.setting(key), next))
    void store.setSetting(FEED_MAX_KEYS[forUnit], String(value))
  }

  function changeSleepLimit(hours: number) {
    setSleepLimitH(hours)
    void store.setSetting('longestSleepHours', String(hours))
  }

  /** Returns why a value was refused, or nothing when it was added. */
  async function addOption(list: ListId, value: string): Promise<string | undefined> {
    try {
      await store.addOption(list, value)
    } catch (err) {
      return err instanceof Error ? err.message : "Couldn't add that"
    }
    setLists(store.allOptions())
    sync.soon()
    return undefined
  }

  async function removeOption(list: ListId, value: string) {
    await store.removeOption(list, value)
    setLists(store.allOptions())
    sync.soon()
  }

  async function restoreOptions(list: ListId) {
    await store.restoreOptions(list)
    setLists(store.allOptions())
    sync.soon()
  }

  function changeTummyGoal(minutes: number) {
    if (activeChild.id !== DEFAULT_CHILD_ID) {
      patchActiveChild({ tummyGoal: String(minutes) })
      return
    }
    setTummyGoal(minutes)
    void store.setSetting('tummyGoal', String(minutes)).then(sync.soon)
  }

  const babyMonths = wholeMonths(curBirth || undefined, now)
  const currentSolidsAdvice = solidsAdvice(babyMonths, hasHeadControl(childEvents), solidsConfig)

  function openLog(t: LogTab) {
    setLogTab(t)
    setTab('log')
  }

  function handleWidgetAction(action: WidgetAction) {
    setEditing(null)
    setSheet(null)
    if (action === 'sleep') {
      setTab('today')
      setSleepPrompt(asleep ? 'end' : 'start')
      return
    }
    setSleepPrompt(null)
    openLog(action === 'feed' ? feedButtons(childEvents, on('nursing'))[0] : 'diaper')
  }
  const onWidget = useRef(handleWidgetAction)
  useEffect(() => {
    onWidget.current = handleWidgetAction
  })

  /** Changes once a local day, so the widget is pushed again after midnight. */
  const widgetDay = dayKey(new Date(now))
  useEffect(() => {
    const labels = Object.fromEntries(todayCards.map((c) => [c.id, c.label]))
    const cards = widgetCards(selectedDashboardCards(todayCards, todayOrder), on('napForecast'))
    void updateWidget(buildWidgetSnapshot(childEvents, nowMs(), { cards, labels, schedule, trackers, tummyGoalMin: curTummyGoal }))
  }, [childEvents, todayCards, todayOrder, schedule, trackers, curTummyGoal, widgetDay, on])

  useEffect(() => {
    const check = () => {
      void consumeWidgetAction().then((action) => {
        if (action) onWidget.current(action)
      })
    }
    check()
    const onVisible = () => document.visibilityState === 'visible' && check()
    document.addEventListener('visibilitychange', onVisible)
    const off = onWidgetAction((action) => onWidget.current(action))
    return () => {
      document.removeEventListener('visibilitychange', onVisible)
      off()
    }
  }, [])

  const accountView = {
    ...account,
    hasGmail: isGoogleConnected,
    gmailEmail: googleEmail,
    gmailError: connectError,
    gmailBusy: connecting,
    ...(account.connectGoogle ? { connectGoogle: connectGmail } : {}),
  }
  return (
    <AccountContext value={accountView}>
    <ThemeContext.Provider value={theme}>
    <ChoicesContext value={choicesReader}>
    <NotePhotoContext value={notePhotos}>
    <FeedMaxContext value={feedMax}>
    <div className="app">
      <a className="skip-link" href="#main">
        Skip to main content
      </a>
      <TopBar
        theme={theme}
        baby={curBaby}
        babyPhoto={curPhoto}
        kids={children}
        activeChildId={activeChild.id}
        onSelectChild={selectChild}
        age={age}
        caregiver={caregiver}
        caregiverPhoto={caregiverPhoto}
        tab={tab}
        onOpenProfile={() => setTab('profile')}
        onOpenLog={() => setTab('log')}
      />
      {!store.persistent && <p className="warning">Not saved: entries are kept only when the app is opened over https or localhost.</p>}

      <main {...mainProps}>
        <Suspense fallback={<p className="muted">Loading…</p>}>
        {tab === 'today' && (
          <Today
            {...widgetOffer}
            on={on}
            baby={curBaby}
            now={now}
            schedule={schedule}
            unit={unit}
            sleepGoalHours={sleepGoal.hours}
            sleepGoalNote={goalNote(sleepGoal)}
            sleepIssues={sleepProblems}
            duplicateWarnings={coParentDuplicates}
            onReviewSleep={() => setTab('timeline')}
            current={current}
            asleep={asleep}
            lastDone={lastDone}
            day={day}
            forecast={forecast}
            napDropped={napDropped}
            outlook={view}
            logGap={on('logNudge') && isOverdue(quiet, now, schedule) ? quiet : undefined}
            scheduledRows={trackerSchedule.card.rows}
            scheduledMoreMissed={trackerSchedule.card.moreMissed}
            onSkipScheduled={skipScheduled}
            solidsTip={solidsTipShown(babyMonths, childEvents, solidsConfig) ? { advice: currentSolidsAdvice?.text } : undefined}
            checkup={checkup && { ...checkup, around: new Date(`${curBirth}T00:00`).getTime() + checkup.at * 7 * 86_400_000 }}
            lastFeed={lastOf('feed')}
            feedTabs={feedButtons(childEvents, on('nursing'))}
            lastMilk={lastMilk(childEvents)}
            lastDiaper={lastOf('diaper')}
            lastMed={lastOf('med')}
            lastActivity={lastOf('activity')}
            lastPump={lastOf('pump')}
            courses={courseViews}
            onCourseDose={giveCourseDose}
            onCourseStop={stopCourse}
            activityTypes={activityTypes}
            brief={brief}
            text={text}
            onText={setText}
            onSubmitText={() => void logText()}
            onAssistantText={logForAssistant}
            speech={speech}
            onToggleSleep={toggleSleep}
            cards={todayCards}
            order={todayOrder}
            onOrder={changeTodayOrder}
            onResetOrder={resetTodayOrder}
            onQuick={openLog}
            onDashboardSettings={openDashboardSettings}
            trackers={trackers}
            trackerTimers={trackerTimers}
            activeChildId={activeChild.id}
            onStartTrackerTimer={startCustomTimer}
            onStopTrackerTimer={stopCustomTimer}
            onCancelTrackerTimer={cancelCustomTimer}
            events={childEvents}
            tummyGoalMin={curTummyGoal}
            onOpenActivity={() => setTab('activity')}
            bottleAmounts={feedChipAmounts(feedChips, unit, unit === 'ml' ? lists.amountsMl : lists.amountsOz, feedMax)}
            feedMilk={feedChips.milk}
            feedMilkButton={feedChips.showMilkButton}
            onQuickLog={(draft) => void quickLog(draft)}
            unseenWhatsNewCount={unseenWhatsNew.length}
            onOpenWhatsNew={() => openWhatsNew('unseen')}
            onDismissWhatsNew={() => markWhatsNewSeen(unseenWhatsNew.map((i) => i.id))}
            onFullStats={() => setTab('analytics')}
            onGrowth={() => setTab('growth')}
            onVaccines={() => setTab('vaccines')}
            lastVaccine={lastVaccine}
            insights={insights}
            onDismissInsight={(id) => void dismissInsight(id)}
            growth={growthTiles(childEvents, bodyUnits(unit), curSex, curBirth || undefined, growthRef)}
            onShareHandoff={() => setSheet('handoff')}
            onSharePlan={() => {
              const plan = buildDayPlan(childEvents, normFor(ageNorms, weeks), weeks, nowMs(), schedule, timing)
              const clock = (ms: number) => new Date(ms).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
              void share(`${curBaby}'s Plan`, formatDayPlan(plan, clock))
            }}
            onAsk={(prompt) => {
              setTab('agent')
              if (prompt) void ask(prompt)
            }}
          />
        )}
        {tab === 'log' && (
          <Logger
            onStartCourse={(input) => startCourses([input])}
            logTimers={runningLogTimers}
            onLogTimer={changeLogTimer}
            limits={timing}
            limitH={sleepLimitH}
            baby={curBaby}
            now={now}
            unit={unit}
            ageWeeks={weeks}
            feedBands={feedBands}
            events={childEvents}
            activityTypes={activityTypes}
            vaccineTypes={vaccineTypes}
            trackers={trackers}
            lists={lists}
            on={onLogScreen}
            onAddActivityType={addActivityType}
            onCreateTracker={async (input) => {
          await createTracker(input)
        }}
            onAddVaccineType={addVaccineType}
            tab={allowedLogTab(logTab, feedingVisible)}
            onTab={setLogTab}
            onUnit={changeUnit}
            asleep={asleep}
            current={current}
            awakeSince={asleep ? undefined : lastDone?.end}
            timer={timer}
            onTimer={changeTimer}
            onSave={(drafts) => void quickLog(...drafts)}
            onToggleSleep={toggleSleep}
            solidsAdvice={currentSolidsAdvice}
            redFlags={redFlags}
            onHeadSteady={() => {
              const head = milestones.find((m) => m.id === HEAD_CONTROL_MILESTONE_ID)
              if (head) void markMilestone(head, 'yes')
            }}
          />
        )}
        {tab === 'timeline' && on('timeline') && (
          <Timeline
            events={childEvents}
            now={now}
            schedule={schedule}
            unit={unit}
            baby={curBaby}
            caregiver={caregiver}
            caregiverPhoto={caregiverPhoto}
            activityTypes={activityTypes}
            trackers={trackers}
            trackerColors={trackerColors}
            on={on}
            timing={timing}
            issues={[...sleepProblems, ...coParentDuplicates]}
            onDelete={(list) => void remove(list)}
            onEdit={setEditing}
          />
        )}
        {tab === 'activity' && on('activities') && (
          <Activity
            baby={curBaby}
            events={childEvents}
            now={now}
            types={activityTypes}
            trackers={trackers}
            trackerTimers={trackerTimers}
            activeChildId={activeChild.id}
            onStartTrackerTimer={startCustomTimer}
            onStopTrackerTimer={stopCustomTimer}
            onCancelTrackerTimer={cancelCustomTimer}
            quickMinutes={lists.activityMinutes.map(Number)}
            goalMin={curTummyGoal}
            timing={timing}
            asleep={asleep}
            onToggleSleep={toggleSleep}
            onGoal={changeTummyGoal}
            onLog={(draft) => void quickLog(draft)}
            onEdit={setEditing}
            onManageTrackers={() => setSheet('trackers')}
            onCustomize={openDashboardSettings}
          />
        )}
        {tab === 'analytics' && on('analytics') && (
          <Analytics
            events={childEvents}
            now={now}
            schedule={schedule}
            unit={unit}
            baby={curBaby}
            onShare={(body) => void share(`${curBaby} summary`, body)}
            onYearReview={() => setSheet('yearReview')}
          />
        )}
        {tab === 'growth' && (
          <div className="stack">
            <h2 className="page-title">Growth &amp; milestones</h2>
            {on('aiInsights') && <InsightCards cards={insights} onDismiss={(id) => void dismissInsight(id)} />}
            {on('growth') && (
              <Growth
                baby={curBaby}
                events={childEvents}
                unit={unit}
                now={now}
                birth={curBirth || undefined}
                sex={curSex}
                reference={growthRef}
                onAdd={() => {
                  setLogTab('growth')
                  setTab('log')
                }}
                onEdit={setEditing}
              />
            )}
            {on('milestones') && <Milestones baby={curBaby} milestones={milestones} events={childEvents} months={wholeMonths(curBirth || undefined, now)} onMark={(m, state) => void markMilestone(m, state)} />}
          </div>
        )}
        {tab === 'vaccines' && on('vaccines') && (
          <Vaccines
            baby={curBaby}
            events={childEvents}
            types={vaccineTypes}
            ageWeeks={weeks}
            schedule={checkupSchedule}
            onAdd={() => {
              setLogTab('vaccine')
              setTab('log')
            }}
            onBack={() => setTab('today')}
            onEdit={setEditing}
          />
        )}
        {tab === 'calendar' && on('calendar') && (
          <Calendar
            signedIn={canUseCalendar}
            now={now}
            visits={visits}
            prep={prep}
            busy={calBusy || connecting}
            error={connectError ?? calError}
            googleConnected={isGoogleConnected}
            accountKey={account.email}
            onConnectGoogle={account.connectGoogle ? () => void connectGmail('calendar') : undefined}
            onSync={() => void syncGmail()}
            onDecide={(id, status) => void decide(id, status)}
            childId={activeChild.id}
            visitNotes={visitNotes}
            onSaveVisitNote={saveVisitNote}
            requestFollowUps={requestFollowUps}
            onAddReminder={reminderSource.actions.save}
            reminderRing={reminderRing}
          />
        )}
        {tab === 'agent' && on('agent') && <Agent baby={curBaby} chat={chat} busy={asking} online={online} onSend={(q) => void ask(q)} />}
        {tab === 'profile' && (
          <Profile
            key={activeChild.id}
            features={featureRows}
            dashboardCards={dashboardCardsProps}
            autoNight={nightAuto}
            onAutoNight={changeNightAuto}
            reminderSource={reminderSource}
            handoffOn={on('handoff')}
            onToggleFeature={(id, enabled) => void toggleFeature(id, enabled)}
            now={now}
            baby={curBaby}
            babyPhoto={curPhoto}
            kids={children}
            activeChildId={activeChild.id}
            onSelectChild={selectChild}
            onAddChild={addChild}
            onRemoveChild={removeChild}
            birth={curBirth}
            sex={curSex ?? ''}
            dayStart={curDayStart}
            nightStart={curNightStart}
            wakeWindows={curWakeWindows}
            napLength={curNapLength}
            caregiver={caregiver}
            caregiverPhoto={caregiverPhoto}
            onPhoto={changePhoto}
            unit={unit}
            theme={theme}
            onTheme={changeTheme}
            backgroundPhoto={backgroundPhoto}
            lists={lists}
            sleepGoalHours={sleepGoalHours}
            onSleepGoal={changeSleepGoal}
            sleepLimitH={sleepLimitH}
            onSleepLimit={changeSleepLimit}
            feedMax={feedMax}
            onFeedMax={changeFeedMax}
            countFrom={countFrom}
            onCountFrom={changeCountFrom}
            sleepAuto={sleepAuto}
            onSleepAuto={changeSleepAuto}
            logGap={logGapSetting}
            onLogGap={changeLogGap}
            onAddOption={addOption}
            onRemoveOption={(list, value) => void removeOption(list, value)}
            onRestoreOptions={(list) => void restoreOptions(list)}
            syncStatus={sync.status}
            onSyncNow={() => void sync.now()}
            onMembership={() => void sync.now()}
            joinCode={joinCode}
            openSection={profileSection}
            persistent={store.persistent}
            analytics={shareUsage}
            onToggleAnalytics={() => void toggleAnalytics()}
            reminders={reminders}
            briefingTime={briefingTime}
            nightBriefingTime={nightBriefingTime}
            notifAccess={notifAccess}
            onSetting={setSetting}
            onUnit={changeUnit}
            onToggleReminders={() => void toggleReminders()}
            onTestReminder={() => void testReminder()}
            lockScreen={lockScreenProps(store, appState)}
            onHandoff={() => setSheet('handoff')}
            onOpenWhatsNew={whatsNewItems.length > 0 ? () => openWhatsNew('all') : undefined}
            onExportBackup={exportBackup}
            onImportBackup={importBackup}
            onDeleteAll={deleteAll}
          />
        )}
        </Suspense>
      </main>

      <BottomNav theme={theme} tab={tab} on={on} onSelect={setTab} />

      <Overlays
        toast={toast}
        onUndo={(list) => void undo(list)}
        sleepPrompt={sleepPrompt}
        baby={curBaby}
        now={now}
        currentSleepStart={current?.start}
        sleepAgoChoices={lists.sleepAgo.map(Number)}
        sleepLimitH={sleepLimitH}
        onPickSleepTime={saveSleepTime}
        onCloseSleepPrompt={() => setSleepPrompt(null)}
        courseRequest={courseRequest}
        doseRing={doseRing(reminders && notifAccess === 'granted')}
        onStartCourseRequest={() => {
          setCourseRequest([])
          startCourses(courseRequest)
        }}
        onCloseCourseRequest={() => {
          setCourseRequest([])
          if (courseSentence) setText(courseSentence)
        }}
        editing={editing}
        unit={unit}
        activityTypes={activityTypes}
        editPartner={editContext.partner}
        editRunning={editContext.running}
        onSaveEdit={saveEdit}
        onCloseEdit={() => setEditing(null)}
        sheet={sheet}
        onCloseSheet={() => setSheet(null)}
        caregiver={caregiver}
        brief={brief}
        onShareHandoff={() => void share('Baby handoff', handoffText(brief))}
        whatsNewItems={whatsNewScope === 'unseen' ? unseenWhatsNew : whatsNewItems}
        onVisitWhatsNew={(item) => {
          markWhatsNewSeen([item.id])
          setSheet(null)
          if (item.target === 'bottle-card') setLogTab('feed')
          setTab(item.tab)
          setSpotlight(item)
        }}
        onMarkWhatsNewSeen={markWhatsNewSeen}
        spotlight={spotlight}
        onDismissSpotlight={() => setSpotlight(null)}
        trackers={trackers}
        trackerIcons={store.trackerIcons()}
        trackerColors={trackerColors}
        measureTypes={store.measureTypes()}
        onCreateTracker={async (input) => {
          await createTracker(input)
        }}
        onUpdateTracker={updateTracker}
        onPinTracker={pinTracker}
        yearReviewEvents={childEvents}
        yearReviewSchedule={schedule}
        onShareYearReview={(body) => void share(`${curBaby}'s Year in Review`, body)}
      />
    </div>
    </FeedMaxContext>
    </NotePhotoContext>
    </ChoicesContext>
    </ThemeContext.Provider>
    </AccountContext>
  )
}
