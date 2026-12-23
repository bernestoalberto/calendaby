import { DEFAULT_ACTIVITY_TYPES } from './activities'
import { DEFAULT_AGE_NORMS } from './ageNorms'
import { DEFAULT_FEATURES, FEATURE_RENAMES_V1, FEATURES_V2, FEATURES_V3 } from './features'
import type { FeatureLabelRename } from './features.model'
import type { FeedAgeBand } from './feedGuidance.model'
import { DEFAULT_SLEEP_NEEDS } from './sleepGoal'
import { DEFAULT_SLEEP_LIMIT_HOURS } from './sleepWhen'
import { DEFAULT_VACCINE_TYPES } from './vaccines'
import { DEFAULT_MILESTONES } from '../knowledge/milestones'
import { CHECKUPS } from '../knowledge/checkups'
import type { Checkup } from '../knowledge/checkups.model'
import { DEFAULT_STOP_WORDS } from '../agents/offlineKnowledge.seed'
import { DEFAULT_RED_FLAGS, LOW_TEMPERATURE_RED_FLAG, STOOL_COLOUR_RED_FLAG } from '../knowledge/red-flags.seed'
import type { RedFlag } from '../knowledge/red-flags.model'
import { GUIDES } from '../knowledge/guidance'
import type { Guide } from '../knowledge/guidance.model'
import { WHO_GROWTH_REFERENCE } from './growthReference'
import { DEFAULT_FEED_MAX, FEED_MAX_KEYS } from './feedMax'
import type { FeedMax } from './feedMax.model'
import { DEFAULT_LISTS, DEFAULT_SETTINGS, OPTION_LISTS } from './options'
import { MAX_DASHBOARD_CARDS } from './dashboardCards'
import type { TodayCardSeedRow } from './todayCards.model'
import { DEFAULT_TODAY_CARDS, TODAY_CARDS_V7, TODAY_CARDS_V8, TODAY_CARDS_V9, TODAY_CARDS_V10 } from './todayCards.seed'
import type { UiChoiceLabelRename, UiChoiceSeedRow } from './choices.model'
import { DEFAULT_UI_CHOICES, UI_CHOICE_RENAMES_V1, UI_CHOICE_RENAMES_V2, UI_CHOICES_V2, UI_CHOICES_V3, UI_CHOICES_V4, UI_CHOICES_V5, UI_CHOICES_V6 } from './choices.seed'
import { DEFAULT_TEMPERATURE_LIMITS, TEMPERATURE_LIMIT_KEYS, TEMPERATURE_QUICK_PICKS, TEMPERATURE_TRACKER_ID } from './temperature'
import type { TemperatureLimits } from './temperature.model'
import { DEFAULT_DAY_START, DEFAULT_NIGHT_START } from './sharedSettings'
import { COUNT_FROM_KEY, DEFAULT_COUNT_FROM } from './schedule'
import type { SolidsConfig } from './solids.model'
import { DEFAULT_SOLIDS_CONFIG, SOLIDS_SETTING_KEYS } from './solids.seed'
import type { TrackerScheduleConfig } from './trackerSchedule.model'
import { DEFAULT_TRACKER_SCHEDULE_CONFIG, TRACKER_SCHEDULE_SETTING_KEYS } from './trackerSchedule'

/**
 * The starting data of a fresh database, as a list of seeds. A seed is planted once per phone and recorded in
 * `seed_applied`; every statement is INSERT OR IGNORE, so a stored choice is never overwritten and a removed item
 * does not come back.
 *
 * To give every phone a new default, add a NEW seed with a new id holding only the new rows. Never edit a seed that
 * has shipped: phones that already ran it would not see the change.
 */
export interface Seed {
  id: string
  /**
   * Phones whose schema was already at this version before seeds were recorded got this data from the old migrations,
   * so it is marked done instead of being planted again. Use Infinity for a new seed.
   */
  since: number
  statements: string[]
}

const sqlText = (v: string) => `'${v.replaceAll("'", "''")}'`
const insertRedFlagSql = (f: RedFlag): string =>
  `INSERT OR IGNORE INTO red_flag (id, urgency, from_weeks, to_weeks, patterns, say, source, sort) VALUES (${sqlText(f.id)}, ${sqlText(f.urgency)}, ${f.from}, ${f.to}, ${sqlText(JSON.stringify(f.patterns))}, ${sqlText(f.say)}, ${sqlText(f.source)}, ${f.sort})`
const INSERT_SETTING_SQL = 'INSERT OR IGNORE INTO settings (key, value) VALUES'

/** todayCards-v2: the sort Last medicine had, which Next Nap takes over. */
const MED_CARD_SORT = 70
const HIDE_MED_CARD_SQL = `UPDATE today_card SET enabled = 0 WHERE id = 'med'`
const HALF_NAP_CARD_SQL = `UPDATE today_card SET size = 'half', sort = ${MED_CARD_SORT} WHERE id = 'nap'`
/** A saved order is a JSON array written by JSON.stringify: drop "nap" and put it just before "med", nothing else moves. */
const MOVE_NAP_IN_SAVED_ORDER_SQL = `UPDATE settings SET value = REPLACE(REPLACE(REPLACE(value, ',"nap"', ''), '"nap",', ''), '"med"', '"nap","med"')
  WHERE key = 'todayOrder' AND value LIKE '%"med"%' AND value LIKE '%"nap"%'`
/**
 * todayCards-v6: todayCards-v3 seeded Pinned trackers enabled, which leaves >4 dashboard cards enabled on phones
 * that never edited Dashboard cards. Turn it off only when >MAX_DASHBOARD_CARDS are enabled so explicit selections stay intact.
 */
const DASHBOARD_IDS_SQL = `'feed', 'diaper', 'sleep', 'nap', 'med', 'activity', 'trackers'`
const HIDE_UNSELECTED_TRACKERS_CARD_SQL = `UPDATE today_card SET enabled = 0
  WHERE id = 'trackers' AND (SELECT COUNT(*) FROM today_card WHERE enabled = 1 AND id IN (${DASHBOARD_IDS_SQL})) > ${MAX_DASHBOARD_CARDS}`

/** todayCards-v12: a full row for Pinned trackers; whether it shows and where stays as the parent left it. */
const FULL_WIDTH_TRACKERS_CARD_SQL = `UPDATE today_card SET size = 'full' WHERE id = 'trackers'`

/**
 * lockScreen-v1: how alerts appear on a locked Android phone. Sort order is strictness: show < hide < off, so a move to a
 * higher sort is a move to a stricter choice. Only "hide" carries generic texts; every alert then shows them in place of
 * its own title and text, also after unlocking.
 */
const LOCK_SCREEN_DEFAULT = 'show'
const INSERT_LOCK_SCREEN_CHOICE_SQL = 'INSERT OR IGNORE INTO lock_screen_choice (id, label, hint, sort, generic_title, generic_body) VALUES'
const LOCK_SCREEN_CHOICES_SQL = [
  `${INSERT_LOCK_SCREEN_CHOICE_SQL} ('show', 'Show details', 'Alerts show the baby''s name and what is due, also on the lock screen', 0, NULL, NULL)`,
  `${INSERT_LOCK_SCREEN_CHOICE_SQL} ('hide', 'Hide details', 'Every alert says only "You have a reminder", also after unlocking', 1, 'Calendaby', 'You have a reminder')`,
  `${INSERT_LOCK_SCREEN_CHOICE_SQL} ('off', 'Keep off the lock screen', 'Alerts appear only after unlocking the phone', 2, NULL, NULL)`,
]
const LOCK_SCREEN_SETTING_SQL = `INSERT OR IGNORE INTO settings (key, value) VALUES ('lockScreen', ${sqlText(LOCK_SCREEN_DEFAULT)})`

function featureRows(rows: typeof DEFAULT_FEATURES, firstSort: number): string[] {
  return rows.map(
    (f, i) =>
      `INSERT OR IGNORE INTO features (id, label, hint, grp, sort, enabled) VALUES (${[f.id, f.label, f.hint, f.group].map(sqlText).join(', ')}, ${firstSort + i}, ${f.off ? 0 : 1})`,
  )
}

// A new card row starts enabled; a parent's later choice is kept by INSERT OR IGNORE.
const insertTodayCardSql = (c: TodayCardSeedRow) =>
  `INSERT OR IGNORE INTO today_card (id, label, sort, size, features, enabled) VALUES (${[c.id, c.label].map(sqlText).join(', ')}, ${c.sort}, ${[c.size, c.features].map(sqlText).join(', ')}, 1)`

const insertGuidanceSql = (g: Guide, i: number) => {
  const id = `g-${i + 1}`
  return `INSERT OR IGNORE INTO guidance_entry (id, topic, from_weeks, to_weeks, text, source, sort) VALUES (${sqlText(id)}, ${sqlText(g.topic)}, ${g.from}, ${g.to}, ${sqlText(g.text)}, ${sqlText(g.source)}, ${(i + 1) * 10})`
}

const insertCheckupScheduleSql = (region: string, name: string, note: string, sources: readonly string[]) =>
  `INSERT OR IGNORE INTO checkup_schedule (region, name, note, sources) VALUES (${sqlText(region)}, ${sqlText(name)}, ${sqlText(note)}, ${sqlText(JSON.stringify(sources))})`

const insertCheckupVisitSql = (region: string, visit: Checkup, i: number) => {
  const id = `${region}-${i + 1}`
  return `INSERT OR IGNORE INTO checkup_visit (id, region, at_weeks, label, vaccines, sort) VALUES (${sqlText(id)}, ${sqlText(region)}, ${visit.at}, ${sqlText(visit.label)}, ${sqlText(JSON.stringify(visit.vaccines))}, ${(i + 1) * 10})`
}

const insertStopWordSql = (word: string) => `INSERT OR IGNORE INTO stop_word (word) VALUES (${sqlText(word)})`

/** Renames touch only a label still at its seeded text, so a label the parent changed stays. */
const renameUiChoiceSql = (r: UiChoiceLabelRename) =>
  `UPDATE ui_choice SET label = ${sqlText(r.to)} WHERE grp = ${sqlText(r.grp)} AND value = ${sqlText(r.value)} AND label = ${sqlText(r.from)}`
const renameFeatureSql = (r: FeatureLabelRename) =>
  `UPDATE features SET label = ${sqlText(r.to)} WHERE id = ${sqlText(r.id)} AND label = ${sqlText(r.from)}`

// A parent's later edit of a choice row is kept by INSERT OR IGNORE.
const insertUiChoiceSql = (c: UiChoiceSeedRow) =>
  `INSERT OR IGNORE INTO ui_choice (grp, value, label, hint, icon, features, sort, enabled) VALUES (${[c.grp, c.value, c.label, c.hint, c.icon, c.features].map(sqlText).join(', ')}, ${c.sort}, 1)`

/** Last in the list and on; a phone that already has the row keeps the parent's choice. */
const INSERT_GEMINI_FEATURE_SQL = `INSERT OR IGNORE INTO features (id, label, hint, grp, sort, enabled) SELECT 'gemini', 'Gemini', 'Shows the Gemini card. To stop access, disconnect Calendaby in Gemini.', 'Profile', COALESCE(MAX(sort), 0) + 1, 1 FROM features`
const INSERT_GEMINI_WHATS_NEW_SQL = `INSERT OR IGNORE INTO whats_new (id, title, body, tab, target, where_path, sort) VALUES ('gemini-guide', 'Use Calendaby from Gemini', 'Log a feed or ask when baby last ate from Gemini. Sign in, then follow the steps on the Gemini card. If you do not see it, turn on Gemini in Profile > Features.', 'profile', 'gemini', 'Profile > Gemini', 220)`

export const SEEDS: Seed[] = [
  // Exception to "never edit a shipped seed": lastCards left DEFAULT_FEATURES (the Today cards are now the way to log, so they cannot be hidden); schema v16 deletes the stored row.
  {
    id: 'features-v1',
    since: 5,
    statements: featureRows(DEFAULT_FEATURES, 0),
  },
  {
    id: 'features-v2',
    since: Infinity,
    statements: featureRows(FEATURES_V2, DEFAULT_FEATURES.length),
  },
  // A switch added after features-v1 shipped gets its own seed, so phones that ran v1 still receive it.
  {
    id: 'features-growth-v1',
    since: Infinity,
    statements: [
      `INSERT OR IGNORE INTO features (id, label, hint, grp, sort, enabled) SELECT 'growth', 'Growth', 'Weight, length and head size', 'Log', COALESCE(MAX(sort), 0) + 1, 1 FROM features`,
    ],
  },
  {
    id: 'growthRef-v1',
    since: Infinity,
    statements: WHO_GROWTH_REFERENCE.map(
      ([sex, kind, month, l, m, sd]) =>
        `INSERT OR IGNORE INTO growth_reference (sex, kind, month, l, m, s) VALUES (${sqlText(sex)}, ${sqlText(kind)}, ${month}, ${l}, ${m}, ${sd})`,
    ),
  },
  {
    id: 'milestones-v1',
    since: Infinity,
    statements: DEFAULT_MILESTONES.map(
      (m) =>
        `INSERT OR IGNORE INTO milestone (id, age_months, area, text, sort) VALUES (${sqlText(m.id)}, ${m.ageMonths}, ${sqlText(m.area)}, ${sqlText(m.text)}, ${m.sort})`,
    ),
  },
  {
    id: 'features-milestones-v1',
    since: Infinity,
    statements: [
      `INSERT OR IGNORE INTO features (id, label, hint, grp, sort, enabled) SELECT 'milestones', 'Milestones', 'CDC milestone checklists by age', 'Tabs', COALESCE(MAX(sort), 0) + 1, 1 FROM features`,
    ],
  },
  {
    id: 'sleepNeed-v1',
    since: Infinity,
    statements: DEFAULT_SLEEP_NEEDS.map(
      (n) => `INSERT OR IGNORE INTO sleep_need (from_weeks, to_weeks, low_hours, high_hours) VALUES (${n.fromWeeks}, ${n.toWeeks}, ${n.lowHours}, ${n.highHours})`,
    ),
  },
  // Automatic is on for a phone still on the starting goal of 14 hours, and off for one whose parent chose their own number.
  {
    id: 'sleepGoalAuto-v1',
    since: Infinity,
    statements: [
      "INSERT OR IGNORE INTO settings (key, value) SELECT 'sleepGoalAuto', CASE WHEN COALESCE((SELECT value FROM settings WHERE key = 'sleepGoalHours'), '14') = '14' THEN 'on' ELSE 'off' END",
    ],
  },
  {
    id: 'features-sleepcheck-v1',
    since: Infinity,
    statements: [
      `INSERT OR IGNORE INTO features (id, label, hint, grp, sort, enabled) SELECT 'alertSleepCheck', 'Sleep check', 'When a nap runs long or the sleep log looks wrong', 'Notifications', COALESCE(MAX(sort), 0) + 1, 1 FROM features`,
    ],
  },
  {
    id: 'features-insights-v1',
    since: Infinity,
    statements: [
      `INSERT OR IGNORE INTO features (id, label, hint, grp, sort, enabled) SELECT 'aiInsights', 'Insights', 'Short notes from the assistant about growth, milestones and sleep', 'Today', COALESCE(MAX(sort), 0) + 1, 1 FROM features`,
      `INSERT OR IGNORE INTO features (id, label, hint, grp, sort, enabled) SELECT 'alertInsights', 'New insight', 'A note when the assistant has something new', 'Notifications', COALESCE(MAX(sort), 0) + 1, 1 FROM features`,
    ],
  },
  {
    id: 'vaccineTypes-v1',
    since: Infinity,
    statements: DEFAULT_VACCINE_TYPES.map(
      (t, i) => `INSERT OR IGNORE INTO vaccine_type (id, label, sort) VALUES (${sqlText(t.id)}, ${sqlText(t.label)}, ${i})`,
    ),
  },
  {
    id: 'features-vaccines-v1',
    since: Infinity,
    statements: [
      `INSERT OR IGNORE INTO features (id, label, hint, grp, sort, enabled) SELECT 'vaccines', 'Vaccines', 'Vaccination record and the CDC schedule for the age', 'Log', COALESCE(MAX(sort), 0) + 1, 1 FROM features`,
    ],
  },
  // The "minutes ago" choices for the sleep prompt arrived after lists-v1 shipped, so phones that ran it still receive them.
  {
    id: 'sleepAgo-v1',
    since: Infinity,
    statements: DEFAULT_LISTS.sleepAgo.map((v, i) => `INSERT OR IGNORE INTO option_list (list, value, sort) VALUES ('sleepAgo', ${sqlText(v)}, ${i})`),
  },
  {
    id: 'sleepLimit-v1',
    since: Infinity,
    statements: [`INSERT OR IGNORE INTO settings (key, value) VALUES ('longestSleepHours', ${sqlText(DEFAULT_SLEEP_LIMIT_HOURS)})`],
  },
  // Seeds settings only (never shared_setting) so a fresh phone's defaults cannot overwrite the household's schedule.
  {
    id: 'schedule-v1',
    since: Infinity,
    statements: [
      `INSERT OR IGNORE INTO settings (key, value) VALUES ('dayStart', ${sqlText(DEFAULT_DAY_START)})`,
      `INSERT OR IGNORE INTO settings (key, value) VALUES ('nightStart', ${sqlText(DEFAULT_NIGHT_START)})`,
    ],
  },
  {
    id: 'activityTypes-v1',
    since: 4,
    statements: DEFAULT_ACTIVITY_TYPES.map(
      (t, i) => `INSERT OR IGNORE INTO activity_types (id, label, sort) VALUES (${sqlText(t.id)}, ${sqlText(t.label)}, ${i})`,
    ),
  },
  {
    id: 'ageNorms-v1',
    since: 5,
    statements: DEFAULT_AGE_NORMS.map(
      (n) => `INSERT OR IGNORE INTO age_norms VALUES (${[n.fromWeeks, n.toWeeks, n.wakeMinLow, n.wakeMinHigh, n.napsLow, n.napsHigh].join(', ')})`,
    ),
  },
  {
    id: 'lists-v1',
    since: 8,
    statements: OPTION_LISTS.flatMap((l) =>
      DEFAULT_LISTS[l.id].map((v, i) => `INSERT OR IGNORE INTO option_list (list, value, sort) VALUES (${sqlText(l.id)}, ${sqlText(v)}, ${i})`),
    ),
  },
  {
    id: 'settings-v1',
    since: 8,
    statements: Object.entries(DEFAULT_SETTINGS).map(([k, v]) => `INSERT OR IGNORE INTO settings (key, value) VALUES (${sqlText(k)}, ${sqlText(v)})`),
  },
  {
    id: 'redFlags-v1',
    since: Infinity,
    statements: DEFAULT_RED_FLAGS.map(insertRedFlagSql),
  },
  // redFlags-v1 already ran on phones that update: the stool colour flag reaches them here.
  {
    id: 'redFlags-v2',
    since: Infinity,
    statements: [STOOL_COLOUR_RED_FLAG].map(insertRedFlagSql),
  },
  {
    id: 'redFlags-v3',
    since: Infinity,
    statements: [LOW_TEMPERATURE_RED_FLAG].map(insertRedFlagSql),
  },
  // Where a reading turns low or warm; per-phone settings, never shared_setting. The fever line is fixed in code.
  {
    id: 'temperatureBands-v1',
    since: Infinity,
    statements: Object.entries(TEMPERATURE_LIMIT_KEYS).map(
      ([field, key]) => `${INSERT_SETTING_SQL} (${sqlText(key)}, ${sqlText(String(DEFAULT_TEMPERATURE_LIMITS[field as keyof TemperatureLimits]))})`,
    ),
  },
  // lists-v1 ran before the poop lists existed. Old diaper tags stay: a seed cannot tell a seeded tag from one a parent typed.
  {
    id: 'stoolLists-v1',
    since: Infinity,
    statements: [
      ...(['stoolColors', 'stoolTextures'] as const).flatMap((list) =>
        DEFAULT_LISTS[list].map((v, i) => `INSERT OR IGNORE INTO option_list (list, value, sort) VALUES (${sqlText(list)}, ${sqlText(v)}, ${i})`),
      ),
    ],
  },
  {
    id: 'todayCards-v1',
    since: Infinity,
    statements: DEFAULT_TODAY_CARDS.map(insertTodayCardSql),
  },
  {
    // Medicine leaves Today (it stays in Log, Timeline and the handoff); Next Nap goes half width beside Last sleep, once.
    id: 'todayCards-v2',
    since: Infinity,
    statements: [HIDE_MED_CARD_SQL, HALF_NAP_CARD_SQL, MOVE_NAP_IN_SAVED_ORDER_SQL],
  },
  {
    id: 'todayCards-v3',
    since: Infinity,
    statements: [insertTodayCardSql({ sort: 85, id: 'trackers', label: 'Pinned trackers', size: 'full', features: 'activities' })],
  },
  {
    // Last activity card is available for the top dashboard config, off by default so the 4 defaults stay unchanged.
    id: 'todayCards-v4',
    since: Infinity,
    statements: [
      `INSERT OR IGNORE INTO today_card (id, label, sort, size, features, enabled) VALUES ('activity', 'Last activity', 75, 'half', 'activities', 0)`,
    ],
  },
  {
    // Pinned trackers sits in the half-width dashboard grid alongside feed, diaper, sleep, and nap.
    id: 'todayCards-v5',
    since: Infinity,
    statements: [`UPDATE today_card SET size = 'half' WHERE id = 'trackers'`],
  },
  {
    id: 'todayCards-v6',
    since: Infinity,
    statements: [HIDE_UNSELECTED_TRACKERS_CARD_SQL],
  },
  {
    id: 'todayCards-v7',
    since: Infinity,
    statements: TODAY_CARDS_V7.map(insertTodayCardSql),
  },
  {
    id: 'todayCards-v8',
    since: Infinity,
    statements: TODAY_CARDS_V8.map(insertTodayCardSql),
  },
  {
    id: 'todayCards-v9',
    since: Infinity,
    statements: TODAY_CARDS_V9.map(insertTodayCardSql),
  },
  {
    id: 'todayCards-v10',
    since: Infinity,
    statements: [
      ...TODAY_CARDS_V10.map(insertTodayCardSql),
      `INSERT OR IGNORE INTO whats_new (id, title, body, tab, target, where_path, sort) VALUES ('med-course', 'Prescription courses', 'Start a course for a medicine: how many days and how many times a day. Today shows the day and the next dose, you get a reminder for each dose, and one tap logs it.', 'log', '', 'Log > Meds & Health > Start a prescription course', 150)`,
    ],
  },
  {
    id: 'timingDefaults-v1',
    since: Infinity,
    statements: [
      `INSERT OR IGNORE INTO settings (key, value) VALUES ('duplicateWindowSec', '120')`,
      `INSERT OR IGNORE INTO settings (key, value) VALUES ('napWindDownMin', '15')`,
      `INSERT OR IGNORE INTO settings (key, value) VALUES ('visitLeaveLeadMin', '30')`,
      `INSERT OR IGNORE INTO settings (key, value) VALUES ('caregiverFallback', 'Parent')`,
    ],
  },
  {
    id: 'analyticsDefaults-v1',
    since: Infinity,
    statements: [
      `INSERT OR IGNORE INTO settings (key, value) VALUES ('calendarMarginMin', '30')`,
      `INSERT OR IGNORE INTO settings (key, value) VALUES ('predictionLookbackDays', '7')`,
      `INSERT OR IGNORE INTO settings (key, value) VALUES ('predictionMinSamples', '3')`,
      `INSERT OR IGNORE INTO settings (key, value) VALUES ('insightsMinGapHours', '6')`,
      `INSERT OR IGNORE INTO settings (key, value) VALUES ('insightsDailyHours', '24')`,
    ],
  },
  {
    // Aligns untouched installs with the 20 min calendar margin used in code without overwriting a parent's choice.
    id: 'calendarMargin-v2',
    since: Infinity,
    statements: [`UPDATE settings SET value = '20' WHERE key = 'calendarMarginMin' AND value = '30'`],
  },
  {
    id: 'sleepRules-v1',
    since: Infinity,
    statements: [
      `INSERT OR IGNORE INTO settings (key, value) VALUES ('sleepMaxDayHours', '20')`,
      `INSERT OR IGNORE INTO settings (key, value) VALUES ('sleepCheckNapMinHours', '2')`,
      `INSERT OR IGNORE INTO settings (key, value) VALUES ('sleepCheckNapMaxHours', '4')`,
      `INSERT OR IGNORE INTO settings (key, value) VALUES ('sleepCheckNapDefaultHours', '3')`,
      `INSERT OR IGNORE INTO settings (key, value) VALUES ('sleepCheckNightHours', '12')`,
    ],
  },
  {
    id: 'predictionRules-v1',
    since: Infinity,
    statements: [`INSERT OR IGNORE INTO settings (key, value) VALUES ('bedtimeWindowMin', '300')`],
  },
  {
    id: 'viewWindows-v1',
    since: Infinity,
    statements: [
      `INSERT OR IGNORE INTO settings (key, value) VALUES ('activityRecentCount', '8')`,
      `INSERT OR IGNORE INTO settings (key, value) VALUES ('activityHistoryDays', '7')`,
      `INSERT OR IGNORE INTO settings (key, value) VALUES ('wakeWindowMaxHours', '8')`,
      `INSERT OR IGNORE INTO settings (key, value) VALUES ('recentLookbackDays', '3')`,
    ],
  },
  {
    id: 'logLimits-v1',
    since: Infinity,
    statements: [
      `INSERT OR IGNORE INTO settings (key, value) VALUES ('nursingMaxMin', '240')`,
      `INSERT OR IGNORE INTO settings (key, value) VALUES ('pumpMaxMin', '240')`,
      `INSERT OR IGNORE INTO settings (key, value) VALUES ('activityMaxMin', '600')`,
    ],
  },
  {
    id: 'whatsNew-v1',
    since: Infinity,
    statements: [
      `INSERT OR IGNORE INTO whats_new (id, title, body, tab, sort) VALUES ('timeline-day-pick', 'Pick any day & weekday colors', 'Tap the date pill on Timeline to jump to any past day. Each weekday brings its own color.', 'timeline', 10)`,
      `INSERT OR IGNORE INTO whats_new (id, title, body, tab, sort) VALUES ('log-smart-defaults', 'Smart log defaults', 'Bottle, Pump, Medicine, and Activity pre-fill your usual choices and amounts from recent logs.', 'log', 20)`,
      `INSERT OR IGNORE INTO whats_new (id, title, body, tab, sort) VALUES ('reminders-bg', 'Custom reminders & photo background', 'Add daily or weekday reminders in Profile > Smart Reminders, and set your own background photo under Look & feel.', 'profile', 30)`,
      `INSERT OR IGNORE INTO whats_new (id, title, body, tab, sort) VALUES ('app-guide-agent', 'Ask the Assistant how to use the app', 'Ask the Agent tab where any setting or feature lives for step-by-step directions.', 'agent', 40)`,
    ],
  },
  {
    id: 'nightBriefing-v1',
    since: Infinity,
    statements: [
      ...featureRows(FEATURES_V3, DEFAULT_FEATURES.length + FEATURES_V2.length),
      `INSERT OR IGNORE INTO settings (key, value) VALUES ('nightBriefingTime', '19:30')`,
    ],
  },
  {
    id: 'whatsNew-v2',
    since: Infinity,
    statements: [
      `UPDATE whats_new SET target = 'date-pill', where_path = 'Timeline > Date pill at top' WHERE id = 'timeline-day-pick'`,
      `UPDATE whats_new SET target = 'bottle-card', where_path = 'Top bar > + > Bottle' WHERE id = 'log-smart-defaults'`,
      `UPDATE whats_new SET target = 'smart-reminders', where_path = 'Profile > Smart Reminders' WHERE id = 'reminders-bg'`,
      `UPDATE whats_new SET target = 'agent-ask', where_path = 'Bottom bar > Agent' WHERE id = 'app-guide-agent'`,
    ],
  },
  {
    id: 'whatsNew-v3',
    since: Infinity,
    statements: [
      `INSERT OR IGNORE INTO whats_new (id, title, body, tab, target, where_path, sort) VALUES ('tracker-timer-alerts', 'Custom timer alerts, vibration & haptics', 'Set a minute alert (like 5 min), repeat interval, custom message, vibration, and haptic pattern for any activity or custom tracker. Tap Start on a tracker to arm it.', 'profile', 'timer-alerts', 'Profile > Dashboard cards > Timer alerts & vibration (or Activity > Manage trackers)', 50)`,
      `INSERT OR IGNORE INTO whats_new (id, title, body, tab, target, where_path, sort) VALUES ('android-family-sharing', 'Family sharing on Android', 'Invite your co-parent or join a family with a code right from Profile > Family on Android, with no sign-in required.', 'profile', 'family-sharing', 'Profile > Family', 60)`,
    ],
  },
  {
    id: 'whatsNew-v4',
    since: Infinity,
    statements: [
      `INSERT OR IGNORE INTO whats_new (id, title, body, tab, target, where_path, sort) VALUES ('log-solids', 'Log first foods', 'Log what your baby tried on the new Solids tab. Before 6 months it shows the CDC advice as a note; you can still save.', 'log', 'log-tab-solids', 'Top bar > + > Solids', 70)`,
    ],
  },
  {
    id: 'whatsNew-v5',
    since: Infinity,
    statements: [
      `INSERT OR IGNORE INTO whats_new (id, title, body, tab, target, where_path, sort) VALUES ('visit-notes', 'Notes for doctor visits', 'Write or say notes for a doctor visit on the Visits screen. Tap Add note on a visit to link it. Notes are shared with your co-parent. A note goes to the AI only when you tap Suggest reminders on it.', 'calendar', 'visit-notes', 'Bottom bar > Visits > Visit notes', 80)`,
    ],
  },
  {
    id: 'whatsNew-v6',
    since: Infinity,
    statements: [
      `INSERT OR IGNORE INTO whats_new (id, title, body, tab, where_path, sort) VALUES ('shared-babies', 'Share every baby with your family', 'Babies you add in Profile > Baby show up on every phone signed in to your family, once it syncs. Each parent signs in on their own phone, so parents need no profile.', 'profile', 'Profile > Baby', 90)`,
    ],
  },
  {
    id: 'whatsNew-v7',
    since: Infinity,
    statements: [
      `INSERT OR IGNORE INTO whats_new (id, title, body, tab, target, where_path, sort) VALUES ('log-poop-details', 'Describe the poop, bigger bottles', 'A dirty diaper now offers a colour and a consistency, saved in the note. The bottle stepper goes up to 12 oz (360 mL). Edit the choices in Quick picks.', 'log', 'log-tab-diaper', 'Top bar > + > Diaper', 100)`,
    ],
  },
  {
    id: 'whatsNew-v8',
    since: Infinity,
    statements: [
      `INSERT OR IGNORE INTO whats_new (id, title, body, tab, target, where_path, sort) VALUES ('send-feedback', 'Send us feedback', 'Write a title and a message and send it straight to us. You need to be signed in.', 'profile', 'feedback', 'Profile > Help improve Calendaby', 110)`,
    ],
  },
  // The largest bottle a parent can log, per phone, starting at 12 oz / 360 mL.
  {
    id: 'feedMax-v1',
    since: Infinity,
    statements: Object.entries(FEED_MAX_KEYS).map(([unit, key]) => `${INSERT_SETTING_SQL} (${sqlText(key)}, ${sqlText(String(DEFAULT_FEED_MAX[unit as keyof FeedMax]))})`),
  },
  {
    id: 'trackers-v1',
    since: Infinity,
    statements: [
      `INSERT OR IGNORE INTO tracker_icon (id, label, sort) VALUES ('face', 'Play', 10)`,
      `INSERT OR IGNORE INTO tracker_icon (id, label, sort) VALUES ('sun', 'Day', 20)`,
      `INSERT OR IGNORE INTO tracker_icon (id, label, sort) VALUES ('moon', 'Night', 30)`,
      `INSERT OR IGNORE INTO tracker_icon (id, label, sort) VALUES ('bottle', 'Feed', 40)`,
      `INSERT OR IGNORE INTO tracker_icon (id, label, sort) VALUES ('diaper', 'Care', 50)`,
      `INSERT OR IGNORE INTO tracker_icon (id, label, sort) VALUES ('pill', 'Health', 60)`,
      `INSERT OR IGNORE INTO tracker_icon (id, label, sort) VALUES ('ruler', 'Measure', 70)`,
      `INSERT OR IGNORE INTO tracker_icon (id, label, sort) VALUES ('spark', 'Note', 80)`,
      `INSERT OR IGNORE INTO tracker_icon (id, label, sort) VALUES ('clock', 'Timer', 90)`,
      `INSERT OR IGNORE INTO tracker_color (id, label, hex, sort) VALUES ('sage', 'Sage', '#4d8b6f', 10)`,
      `INSERT OR IGNORE INTO tracker_color (id, label, hex, sort) VALUES ('lilac', 'Lilac', '#7c5cbf', 20)`,
      `INSERT OR IGNORE INTO tracker_color (id, label, hex, sort) VALUES ('oat', 'Oat', '#c88a36', 30)`,
      `INSERT OR IGNORE INTO tracker_color (id, label, hex, sort) VALUES ('feed', 'Green', '#2e8b57', 40)`,
      `INSERT OR IGNORE INTO tracker_color (id, label, hex, sort) VALUES ('sleep', 'Blue', '#4a6fa5', 50)`,
      `INSERT OR IGNORE INTO tracker_color (id, label, hex, sort) VALUES ('diaper', 'Slate', '#687385', 60)`,
      `INSERT OR IGNORE INTO measure_type (id, label, hint, sort) VALUES ('minutes', 'Minutes', 'Track duration in minutes', 10)`,
      `INSERT OR IGNORE INTO measure_type (id, label, hint, sort) VALUES ('count', 'Count', 'Tap +1 each time it happens', 20)`,
      `INSERT OR IGNORE INTO measure_type (id, label, hint, sort) VALUES ('number', 'Number', 'Record a reading like temperature', 30)`,
      `INSERT OR IGNORE INTO measure_type (id, label, hint, sort) VALUES ('done', 'Done', 'Daily yes/no check', 40)`,
    ],
  },
  // Frozen: only the timelineFilter and mapScale groups. A later batch of option lists gets a new seed id.
  {
    id: 'uiChoices-v1',
    since: Infinity,
    statements: DEFAULT_UI_CHOICES.map(insertUiChoiceSql),
  },
  {
    id: 'uiChoices-v2',
    since: Infinity,
    statements: UI_CHOICES_V2.map(insertUiChoiceSql),
  },
  {
    id: 'uiChoices-v3',
    since: Infinity,
    statements: UI_CHOICES_V3.map(insertUiChoiceSql),
  },
  {
    id: 'uiChoices-v4',
    since: Infinity,
    statements: UI_CHOICES_V4.map(insertUiChoiceSql),
  },
  {
    id: 'uiChoices-v5',
    since: Infinity,
    statements: UI_CHOICES_V5.map(insertUiChoiceSql),
  },
  {
    id: 'uiChoices-v6',
    since: Infinity,
    statements: UI_CHOICES_V6.map(insertUiChoiceSql),
  },
  // A per-phone choice, kept in settings only (never shared_setting).
  {
    id: 'lockScreen-v1',
    since: Infinity,
    statements: [...LOCK_SCREEN_CHOICES_SQL, LOCK_SCREEN_SETTING_SQL],
  },
  {
    id: 'knowledge-v2',
    since: 25,
    statements: GUIDES.map((g, i) => insertGuidanceSql(g, i)),
  },
  {
    id: 'knowledge-v3',
    since: 26,
    statements: Object.entries(CHECKUPS).flatMap(([region, schedule]) => [
      insertCheckupScheduleSql(region, schedule.name, schedule.note, schedule.sources),
      ...schedule.visits.map((v, i) => insertCheckupVisitSql(region, v, i)),
    ]),
  },
  {
    id: 'knowledge-v4',
    since: 27,
    statements: DEFAULT_STOP_WORDS.map(insertStopWordSql),
  },
  {
    id: 'feedAgeBands-v1',
    since: 28,
    statements: (
      [
        { maxWeeks: 2, minOz: 1, maxOz: 3, suggestedOz: 2, feedsPerDay: 9 },
        { maxWeeks: 8, minOz: 2, maxOz: 4, suggestedOz: 3.5, feedsPerDay: 8 },
        { maxWeeks: 17, minOz: 4, maxOz: 6, suggestedOz: 5, feedsPerDay: 6.5 },
        { maxWeeks: 26, minOz: 4, maxOz: 7, suggestedOz: 6, feedsPerDay: 5.5 },
        { maxWeeks: Infinity, minOz: 6, maxOz: 8, suggestedOz: 7, feedsPerDay: 4.5 },
      ] satisfies readonly FeedAgeBand[]
    ).map((b) => {
      const maxWeeks = Number.isFinite(b.maxWeeks) ? b.maxWeeks : 9999
      return `INSERT OR IGNORE INTO feed_age_band (max_weeks, min_oz, max_oz, suggested_oz, feeds_per_day) VALUES (${[maxWeeks, b.minOz, b.maxOz, b.suggestedOz, b.feedsPerDay].join(', ')})`
    }),
  },
  // Solids age thresholds and advice texts (CDC); per-phone settings, never shared_setting.
  {
    id: 'solids-v1',
    since: Infinity,
    statements: Object.entries(SOLIDS_SETTING_KEYS).map(
      ([field, key]) => `${INSERT_SETTING_SQL} (${sqlText(key)}, ${sqlText(String(DEFAULT_SOLIDS_CONFIG[field as keyof SolidsConfig]))})`,
    ),
  },
  {
    id: 'appointmentsName-v1',
    since: Infinity,
    statements: [...UI_CHOICE_RENAMES_V1.map(renameUiChoiceSql), ...FEATURE_RENAMES_V1.map(renameFeatureSql)],
  },
  {
    // Nursing and Pumping share the Breastfeeding tab; the separate Pump tab is switched off.
    id: 'breastfeedingTab-v1',
    since: Infinity,
    statements: [...UI_CHOICE_RENAMES_V2.map(renameUiChoiceSql), `UPDATE ui_choice SET enabled = 0 WHERE grp = 'logTab' AND value = 'pump'`],
  },
  {
    id: 'whatsNew-v10',
    since: Infinity,
    statements: [
      `INSERT OR IGNORE INTO whats_new (id, title, body, tab, target, where_path, sort) VALUES ('last-pump', 'Last pump on Today', 'Once you have pumped, a Last pump card shows when and how much. It only appears while pumping is turned on.', 'today', '', 'Today', 130)`,
    ],
  },
  {
    id: 'whatsNew-v11',
    since: Infinity,
    statements: [
      `INSERT OR IGNORE INTO whats_new (id, title, body, tab, target, where_path, sort) VALUES ('say-more', 'Say more in one sentence', 'Try "temp 100.4", "yellow seedy poop", "pumped 15 min" or "started amoxicillin for 10 days 3 times a day" in the Say it box.', 'today', '', 'Today > Say it', 150)`,
    ],
  },
  {
    // A pinned Temperature number tracker with fever-line quick picks. A parent's own tracker with this id is kept.
    id: 'temperatureTracker-v1',
    since: Infinity,
    statements: [
      `INSERT OR IGNORE INTO activity_types (id, label, measure, unit, icon, color, quick, state, pinned, sort) VALUES (${sqlText(TEMPERATURE_TRACKER_ID)}, 'Temperature', 'number', '°F', 'pill', 'sage', ${sqlText(JSON.stringify(TEMPERATURE_QUICK_PICKS))}, 'active', 1, (SELECT COALESCE(MAX(sort), -1) + 1 FROM activity_types))`,
      `INSERT OR IGNORE INTO whats_new (id, title, body, tab, target, where_path, sort) VALUES ('log-temperature', 'Log a temperature', 'Tap a reading on the Temperature tracker. A fever shows the call-the-pediatrician note for your baby''s age. Change the unit to °C in Activity > Manage trackers.', 'activity', '', 'Activity > Temperature', 140)`,
    ],
  },
  {
    id: 'countDayFrom-v1',
    since: Infinity,
    statements: [
      `${INSERT_SETTING_SQL} (${sqlText(COUNT_FROM_KEY)}, ${sqlText(DEFAULT_COUNT_FROM)})`,
      `INSERT OR IGNORE INTO whats_new (id, title, body, tab, target, where_path, sort) VALUES ('count-day-from', 'Count the day from your time', 'If your day runs 7 to 7 instead of midnight to midnight, set it once. Today''s totals, the handoff and the widget follow it.', 'profile', 'customize', 'Profile > Quick picks & goals > Count the day from', 160)`,
    ],
  },
  {
    id: 'whatsNew-v9',
    since: Infinity,
    statements: [
      `INSERT OR IGNORE INTO whats_new (id, title, body, tab, target, where_path, sort) VALUES ('log-breastfeeding', 'Breastfeeding and pump timers', 'Nursing and pumping now share one Breastfeeding tab. Pumping and activities have their own Start/Stop timer, and you can type the minutes of an earlier nursing session. A feed logged while baby is asleep now ends the sleep.', 'log', '', 'Log > Breastfeeding', 120)`,
    ],
  },
  {
    // Automatic night sleep and the Feed card's quick row, both starting as before (feed row: first 3 quick picks).
    id: 'nightSleepFeedChips-v1',
    since: Infinity,
    statements: [
      ['autoNightSleep', 'on'],
      ['autoNightEndGraceMin', '60'],
      ['autoNightLookback', '3'],
      ['feedChipsShow', 'on'],
      ['feedChipsDefaultCount', '3'],
      ['feedChipMilk', 'last'],
      ['feedChipShowMilk', 'on'],
    ].map(([key, value]) => `${INSERT_SETTING_SQL} (${sqlText(key)}, ${sqlText(value)})`),
  },
  // Scheduled tracker limits (max times, grace, catch-up days, pending notification cap); per-phone settings.
  {
    id: 'trackerSchedule-v1',
    since: Infinity,
    statements: Object.entries(TRACKER_SCHEDULE_SETTING_KEYS).map(
      ([field, key]) => `${INSERT_SETTING_SQL} (${sqlText(key)}, ${sqlText(String(DEFAULT_TRACKER_SCHEDULE_CONFIG[field as keyof TrackerScheduleConfig]))})`,
    ),
  },
  {
    // Next Nap moves into the Sleep card, which goes full width. A phone that showed only Next Nap now shows Sleep.
    id: 'todayCards-v11',
    since: Infinity,
    statements: [
      `UPDATE today_card SET enabled = 1 WHERE id = 'sleep' AND EXISTS (SELECT 1 FROM today_card WHERE id = 'nap' AND enabled = 1)`,
      `UPDATE today_card SET label = 'Sleep', size = 'full' WHERE id = 'sleep'`,
      `UPDATE today_card SET enabled = 0 WHERE id = 'nap'`,
      `UPDATE ui_choice SET enabled = 0 WHERE grp = 'themeSection' AND value = 'nap'`,
      `UPDATE features SET hint = 'The next nap on the Sleep card' WHERE id = 'napForecast'`,
      `INSERT OR IGNORE INTO whats_new (id, title, body, tab, target, where_path, sort) VALUES ('sleep-card', 'One Sleep card', 'Last sleep and Next nap are now one Sleep card on Today, which leaves room for another card. Choose it in Profile > Dashboard cards.', 'today', '', 'Today > Sleep', 160)`,
    ],
  },
  {
    id: 'whatsNew-v12',
    since: Infinity,
    statements: [
      `INSERT OR IGNORE INTO whats_new (id, title, body, tab, target, where_path, sort) VALUES ('course-confirm', 'Safer prescription courses', 'A course said in the Say it box is shown for you to check before it starts. Dose reminders now ring to the last day even if you do not open the app, for every baby.', 'today', '', 'Today > Say it', 170)`,
    ],
  },
  {
    id: 'nursing-switch-v1',
    since: Infinity,
    statements: [
      // Listed beside Pumping, which shares its Log tab; the tab now shows while either is on.
      `INSERT OR IGNORE INTO features (id, label, hint, grp, sort, enabled) SELECT 'nursing', 'Nursing', 'Breastfeeding timer and Breast button', 'Log', sort, 1 FROM features WHERE id = 'pumping'`,
      `UPDATE ui_choice SET features = 'nursing,pumping' WHERE grp = 'logTab' AND value = 'breast'`,
      `INSERT OR IGNORE INTO whats_new (id, title, body, tab, target, where_path, sort) VALUES ('nursing-switch', 'Feeding buttons that fit', 'Log now starts on the way you last fed, and the Breastfeeding tab opens on Pumping after you pump. If you never nurse, turn Nursing off in Profile > Features.', 'profile', '', 'Profile > Features', 180)`,
    ],
  },
  {
    id: 'whatsNew-v13',
    since: Infinity,
    statements: [
      `INSERT OR IGNORE INTO whats_new (id, title, body, tab, target, where_path, sort) VALUES ('health-filter', 'Only health visits', 'The Visits screen now shows only health appointments, such as doctor, therapy and pharmacy visits. Anything else we find is under Other events.', 'calendar', 'health-filter', 'Bottom bar > Visits', 190)`,
    ],
  },
  {
    id: 'whatsNew-v14',
    since: Infinity,
    statements: [
      `INSERT OR IGNORE INTO whats_new (id, title, body, tab, target, where_path, sort) VALUES ('wider-health-search', 'Find more health appointments', 'Once Gmail is connected, turn on Wider health search on the Visits screen to also find therapy, pharmacy, dental and other health appointments, for your baby or a caregiver. It is off until you turn it on.', 'calendar', 'health-filter', 'Bottom bar > Visits > Wider health search', 200)`,
    ],
  },
  {
    id: 'whatsNew-v15',
    since: Infinity,
    statements: [
      `INSERT OR IGNORE INTO whats_new (id, title, body, tab, target, where_path, sort) VALUES ('temperature-colors', 'Temperature colors', 'Temperature readings now show a color and a word: Low, Normal, Close to fever or Fever. You see them in Activity, the Timeline and Log.', 'activity', '', 'Activity > Temperature', 210)`,
    ],
  },
  {
    id: 'todayCards-v12',
    since: Infinity,
    statements: [FULL_WIDTH_TRACKERS_CARD_SQL],
  },
  {
    id: 'features-gemini-v1',
    since: Infinity,
    statements: [INSERT_GEMINI_FEATURE_SQL],
  },
  {
    id: 'whatsNew-v16',
    since: Infinity,
    statements: [INSERT_GEMINI_WHATS_NEW_SQL],
  },
]
