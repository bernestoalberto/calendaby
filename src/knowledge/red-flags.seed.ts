import { mo } from './guidance.js'
import { LOW_TEMPERATURE_FLAG_ID, STOOL_COLOUR_FLAG_ID } from './red-flags.js'
import type { RedFlag } from './red-flags.model.js'

const FEVER_PATTERNS: readonly string[] = [
  String.raw`fever|temp(?:erature)?\b|feels? hot`,
  String.raw`\b(?:10[0-5]|3[89]|40)(?:[.,]\d)? ?(?:°|deg)? ?[fc]\b`,
]

/** redFlags-v2: black, red or white stool, written as "Black poop" by the diaper form or typed by a parent. */
export const STOOL_COLOUR_RED_FLAG: RedFlag = {
  id: STOOL_COLOUR_FLAG_ID,
  urgency: 'call-now',
  from: 0,
  to: mo(36),
  patterns: [
    String.raw`\b(?:black|red|white|gr[ae]y|chalky|clay)\b.{0,40}\b(?:poop|poo|stool|stools|bowel)\b`,
    String.raw`\b(?:poop|poo|stool|stools)\b.{0,40}\b(?:black|red|white|gr[ae]y|chalky)\b`,
  ],
  say: 'Black, red or white or grey stool: call the pediatrician.',
  source: 'medlineDiarrhea',
  sort: 10,
}

/** Pieces of the low temperature patterns. All stay inside one sentence, and only a person's temperature counts. */
const SENTENCE_PART = '[^.!?]*'
const LOW_TEMP = String.raw`\blow temp(?:erature)?\b`
const PERSON = String.raw`\b(?:he|she|they|her|his|him|their|them|baby|son|daughter|newborn|infant|toddler|child|kid|has|had)\b`
const THING = String.raw`\b(?:wash\w*|laundry|dry|dryer|iron|(?:re)?heat\w*|warm\w*|cook\w*|oven|milk|formula|bottles?|water|bath|room|nursery|house|fridge|freezer|outside|weather)\b`
const THING_FREE_SENTENCE = `(?:^|[.!?])(?!${SENTENCE_PART}${THING})${SENTENCE_PART}`
const OWNER = String.raw`(?:her|his|their|baby|(?!(?:it|that|what|room|nursery|house|water|bath|milk|bottle|oven|fridge)['’])\w+['’]s)`
const READS_LOW = String.raw`(?:(?:is|was|reads|seems|feels|looks) )?(?:(?:very|too|really|still|a bit|quite) )?low\b`

/** redFlags-v3: the source warns about a low temperature but gives no number, so the text gives none either. */
export const LOW_TEMPERATURE_RED_FLAG: RedFlag = {
  id: LOW_TEMPERATURE_FLAG_ID,
  urgency: 'call-now',
  from: 0,
  to: mo(36),
  patterns: [
    'hypothermi',
    String.raw`\blow body temp`,
    String.raw`\b${OWNER} (?:body )?temp(?:erature)? ${READS_LOW}`,
    `${THING_FREE_SENTENCE}${PERSON}${SENTENCE_PART}${LOW_TEMP}`,
    `${THING_FREE_SENTENCE}${LOW_TEMP}${SENTENCE_PART}${PERSON}`,
  ],
  say: 'If a temperature reads low, measure it again. If it is still low, or your baby seems unwell, call the pediatrician.',
  source: 'medlineFever',
  sort: 11,
}

/** Seed rows for the `red_flag` table (device SQLite schema v17 and backend SQLite). Never imported by runtime logic. */
export const DEFAULT_RED_FLAGS: readonly RedFlag[] = [
  {
    id: 'breathing',
    urgency: 'emergency',
    from: 0,
    to: mo(36),
    patterns: ['breath|gasp|wheez|grunt|ribs? (?:pull|suck)|blue (?:lips|tongue|nails|face)|turn(?:ed|ing)? blue'],
    say: 'Trouble breathing, or blue lips, tongue or nails: call 911 now.',
    source: 'medlineFever',
    sort: 0,
  },
  {
    id: 'unresponsive',
    urgency: 'emergency',
    from: 0,
    to: mo(36),
    patterns: ["(?:hard|can'?t|won'?t|cannot) (?:to )?wake|unresponsive|limp|floppy|seizure|convuls|stiff neck"],
    say: 'Hard to wake, limp, a seizure or a stiff neck: call 911 now.',
    source: 'medlineFever',
    sort: 1,
  },
  {
    id: 'fever-under-3-months',
    urgency: 'call-now',
    from: 0,
    to: mo(3),
    patterns: FEVER_PATTERNS,
    say: 'Under 3 months, a rectal temperature of 100.4 F (38 C) or higher needs a call to the pediatrician now, or urgent care if you cannot reach them. Call before giving any medicine.',
    source: 'medlineFever',
    sort: 2,
  },
  {
    id: 'fever',
    urgency: 'call-now',
    from: mo(3),
    to: mo(36),
    patterns: FEVER_PATTERNS,
    say: 'Call the pediatrician for a fever of 102.2 F (39 C) or higher under 12 months, a fever lasting more than 48 hours under age 2, or any fever over 105 F (40.5 C). With crying that cannot be calmed, a new rash or bruises, or trouble breathing, call 911.',
    source: 'medlineFever',
    sort: 3,
  },
  {
    id: 'dehydration',
    urgency: 'call-now',
    from: 0,
    to: mo(36),
    patterns: ['dehydrat|no (?:wet|pee)|dry (?:diaper|mouth)|no tears|sunken|soft spot'],
    say: 'No wet diaper for 6 hours, no tears, a dry sticky mouth or a sunken soft spot: call the pediatrician now.',
    source: 'medlineDiarrhea',
    sort: 4,
  },
  {
    id: 'diarrhea-under-3-months',
    urgency: 'call-now',
    from: 0,
    to: mo(3),
    patterns: ['diarrh|watery (?:poop|stool)'],
    say: 'Diarrhea in a baby under 3 months: call the pediatrician.',
    source: 'medlineDiarrhea',
    sort: 5,
  },
  {
    id: 'blood-or-vomiting',
    urgency: 'call-now',
    from: 0,
    to: mo(36),
    patterns: ['blood|vomit|throw(?:ing)? up'],
    say: 'Blood, mucus or pus in the stool, or vomiting for more than 24 hours: call the pediatrician.',
    source: 'medlineDiarrhea',
    sort: 6,
  },
  {
    id: 'jaundice',
    urgency: 'call-now',
    from: 0,
    to: mo(2),
    patterns: ['yellow|jaundice'],
    say: 'Bright yellow skin, yellow soles, or jaundice that keeps increasing or lasts over 2 weeks: call the pediatrician. With fever, listlessness or poor feeding it is an emergency.',
    source: 'medlineJaundice',
    sort: 7,
  },
  {
    id: 'inconsolable',
    urgency: 'call-now',
    from: 0,
    to: mo(36),
    patterns: ["inconsolable|can'?t (?:be )?(?:calm|sooth|settle)|won'?t stop crying|crying for hours"],
    say: 'Crying that cannot be calmed: call the pediatrician. If there is also a fever, call 911.',
    source: 'medlineFever',
    sort: 8,
  },
  {
    id: 'lost-skills',
    urgency: 'call-soon',
    from: 0,
    to: mo(36),
    patterns: ['lost (?:a |the |some )?skills?|stopped (?:smiling|babbling|talking|walking|crawling)|regress'],
    say: 'Losing skills a baby already had is a reason to talk to the pediatrician soon and ask about developmental screening.',
    source: 'cdcMilestones',
    sort: 9,
  },
  STOOL_COLOUR_RED_FLAG,
  LOW_TEMPERATURE_RED_FLAG,
]
