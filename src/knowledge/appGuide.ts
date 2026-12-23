import type { AppGuideEntry, AppGuideTopic } from './appGuide.model.js'
import { GEMINI_DISCONNECT, GEMINI_LIMITS, GEMINI_STEPS } from './geminiGuide.js'

export const APP_GUIDE_TOPICS = [
  'today',
  'logging',
  'timeline',
  'activity',
  'calendar',
  'growth-vaccines',
  'sharing',
  'reminders-appearance',
  'gemini',
] as const satisfies readonly AppGuideTopic[]

const APP_GUIDE: readonly AppGuideEntry[] = [
  {
    topic: 'today',
    title: 'Today screen & cards',
    where: 'Bottom bar > Today',
    steps: [
      'Use the "Say it" box at the top to type or speak an entry like "4 oz formula" or "wet diaper".',
      'Tap a Last card button (Bottle, Breast, Log diaper, Sleep/Wake) for quick logging.',
      'Tap "Rearrange cards" at the bottom of Today to drag or move cards up/down, or reset the order.',
      'Tap "What\'s new" on Today (or in Profile) anytime to see recent feature highlights.',
    ],
  },
  {
    topic: 'logging',
    title: 'Logging entries & smart defaults',
    where: 'Top bar > + (Log button)',
    steps: [
      'Tap the "+" button in the top-right bar to open the full Log screen.',
      'Pick a tab (Bottle, Breast, Solids, Diaper, Sleep, Meds & Health, Tummy & Play, Pump, Growth, Vaccines, Note).',
      'Solids: type what the baby tried. Before 6 months the tab shows the CDC advice as a note (never blocks Save); after that, tap "Head is steady" once head control is there. From 4 to under 7 months, Today shows a solids tip until the first solids entry. Solids do not move the next-feed forecast.',
      'Bottle, Pump, Medicine, and Activity pre-fill your usual milk type, amounts, and durations from recent logs.',
      'Use the Time field at the bottom of the form (or "Another day") to backdate an entry; tap Undo in the toast if you make a mistake.',
    ],
  },
  {
    topic: 'timeline',
    title: 'Timeline, day picker & editing',
    where: 'Bottom bar > Timeline',
    steps: [
      'Tap the date pill at the top to pick any past day, or use the left/right arrows; each weekday has its own accent color.',
      'Tap "Today" when viewing a past day to jump back to today.',
      'Use the filter pills (All Events, Feeds, Sleep, Diapers, Activities) to narrow the list.',
      'Tap the pencil icon on any entry to edit its time, amount, or notes, or delete it.',
    ],
  },
  {
    topic: 'activity',
    title: 'Tummy time & activities',
    where: 'Bottom bar > Activity',
    steps: [
      'Tap a 3/5/10 minute chip next to any activity (Tummy time, Bath, Outdoor, Indoor, etc.) for one-tap logging.',
      'Set your daily tummy time goal on the Tummy time card.',
      'Add custom activity names at the bottom of the Activity list.',
    ],
  },
  {
    topic: 'calendar',
    title: 'Doctor visits & Appointments',
    where: 'Bottom bar > Visits',
    steps: [
      'Tap "Sync Gmail" to scan for appointment emails as proposals, then Confirm or Dismiss each one. With Wider health search on, it also looks for therapy, pharmacy, dental and other health appointments, for your baby or a caregiver.',
      'Visits shows health appointments (doctor, therapy, pharmacy and similar). Anything else found in Gmail or Google Calendar is under "Other events" on the same screen; confirming a found email there moves it to the main list.',
      'Confirmed visits appear in the two-week agenda and flag overlaps with predicted naps or feeds.',
      'Open a visit to see "What to expect" (checkup details, recorded vaccines, and leave-by time).',
      'Visit notes: tap "Add note" in the Visit notes card (or Add note on a visit to link it), type or tap the mic to say it, then Save note. Tap Edit on a note to change it. Notes are shared with your co-parent. A note goes to the AI only when you tap "Suggest reminders" on it (signed in, with a subscription); each suggestion becomes a reminder only when you tap "Add reminder", and reminders stay on this phone.',
    ],
  },
  {
    topic: 'growth-vaccines',
    title: 'Growth, milestones & vaccines',
    where: 'Today > Growth card or Log > Growth / Vaccines',
    steps: [
      'Log weight, length, or head size from Log > Growth (or type e.g. "weighed 6.2 kg, 62 cm") to see WHO percentiles.',
      'Open Growth & milestones from Today to answer CDC milestone checklists (Yes, Not yet, Not sure).',
      'Log vaccinations from Log > Vaccines and view recorded doses alongside the CDC schedule on the Vaccines screen.',
    ],
  },
  {
    topic: 'sharing',
    title: 'Family sharing & baby profile',
    where: 'Top bar > Baby name or Caregiver avatar > Profile',
    steps: [
      'Open Profile > Baby to set the baby\'s name, birth date, sex (for growth charts), photo, day/night start, and wake windows.',
      'Open Profile > Family to create or enter an invite code (or share an invite link) so co-parents stay in sync.',
      'Open Profile > Quick picks & goals to customize bottle amounts, durations, tags, medicines, and sleep goals.',
    ],
  },
  {
    topic: 'reminders-appearance',
    title: 'Smart reminders, privacy & look',
    where: 'Profile > Smart Reminders / Look & feel',
    steps: [
      'Turn on Smart Reminders in Profile for nap wind-down, feed, diaper, sleep-check, and custom daily/weekday reminders.',
      'On Android, choose Lock screen privacy (Show details vs Hide on lock screen) under Smart Reminders.',
      'Open Profile > Look & feel to switch Light/Night mode, accent color, gingham vs plain or your own Background photo, and section styles.',
      'Open Profile > Features to show or hide individual cards, tabs, and notification types.',
      'Turn Nursing or Pumping off in Profile > Features to hide their buttons; logs already saved are kept.',
    ],
  },
  {
    topic: 'gemini',
    title: 'Connect Gemini',
    where: 'Profile > Gemini',
    steps: [
      'Sign in to Calendaby and open Profile > Gemini. If you do not see it, turn on Gemini in Profile > Features.',
      ...GEMINI_STEPS,
      GEMINI_LIMITS,
      GEMINI_DISCONNECT,
    ],
  },
]

/** Returns vetted app navigation/how-to entries by topic or keyword query. */
export function findAppGuide(topic?: AppGuideTopic, query?: string): AppGuideEntry[] {
  if (topic) return APP_GUIDE.filter((e) => e.topic === topic)
  const q = query?.trim().toLowerCase()
  if (!q) return [...APP_GUIDE]
  const words = q.split(/\s+/).filter(Boolean)
  const matches = APP_GUIDE.filter((e) => {
    const hay = `${e.topic} ${e.title} ${e.where} ${e.steps.join(' ')}`.toLowerCase()
    return words.some((w) => hay.includes(w))
  })
  return matches.length > 0 ? matches : [...APP_GUIDE]
}
