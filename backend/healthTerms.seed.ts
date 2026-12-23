import type { GmailQueryTerm, HealthTerm } from './healthTerms.model.js'

const INCLUDE = [
  'doctor', 'pediatrician', 'pediatric', 'clinic', 'hospital', 'medical', 'check up', 'well visit', 'well child', 'well baby',
  'newborn screening', 'urgent care', 'emergency room', 'lab', 'labs', 'blood test', 'blood work', 'scan', 'ultrasound', 'x ray',
  'shot', 'shots', 'immunization', 'vaccine', 'vaccination', 'eye exam', 'hearing test', 'dermatologist', 'allergist',
  'cardiologist', 'optometrist', 'audiology', 'ent', 'ob', 'ob gyn', 'nicu', 'prenatal', 'postpartum', 'lactation', 'midwife',
  'physio', 'physiotherapy', 'physical therapy', 'occupational therapy', 'speech therapy', 'therapy', 'therapist', 'counseling',
  'psychiatrist', 'psychologist', 'orthodontist', 'dentist', 'dental', 'pharmacy', 'pharmacies', 'prescription',
  'well check', 'wellness', 'physical', 'surgery', 'pre op', 'post op', 'mri', 'ekg', 'mammogram', 'colonoscopy', 'dermatology',
  'cardiology', 'neurology', 'neurologist', 'allergy', 'chiropractor', 'chiropractic', 'orthodontics', 'podiatrist', 'podiatry',
  'gynecologist', 'gynecology', 'obstetrician', 'obstetrics', 'therapies', 'ot', 'nurse', 'paediatric', 'paediatrician',
]
const EXCLUDE = ['vet', 'vets', 'veterinary', 'veterinarian', '% off', 'coupon']
// A doctor whose surname is Vet. Not read in a location, where Dr is Drive.
const EXCEPT = ['dr vet', 'dr. vet']

const GMAIL_BOOKING = ['appt', 'booking', 'booked', 'session', 'visit', 'consultation', 'reminder', 'confirmed']
const GMAIL_CARE = [
  'physical therapy', 'occupational therapy', 'speech therapy', 'therapist', 'pharmacy', 'vaccine', 'vaccination', 'immunization',
  'doctor', 'dentist', 'dental', 'obgyn', 'prenatal', 'postpartum', 'lactation', 'midwife', 'ultrasound', 'urgent care',
]
const GMAIL_EXCLUDE = ['veterinary', 'veterinarian']

const term = (text: string, kind: HealthTerm['kind']): HealthTerm => ({ term: text, kind, notAfterNumber: false, skipLocation: false })

/** Starting rows of `health_term`; a row already in the table is never overwritten. */
export const DEFAULT_HEALTH_TERMS: readonly HealthTerm[] = [
  ...INCLUDE.map((text) => term(text, 'include')),
  { ...term('dr', 'include'), skipLocation: true },
  { ...term('pt', 'include'), notAfterNumber: true },
  ...EXCLUDE.map((text) => term(text, 'exclude')),
  ...EXCEPT.map((text) => ({ ...term(text, 'except'), skipLocation: true })),
]

const queryTerms = (terms: string[], kind: GmailQueryTerm['kind']): GmailQueryTerm[] => terms.map((text) => ({ term: text, kind }))

/** Starting rows of `gmail_query_term`; a row already in the table is never overwritten. */
export const DEFAULT_GMAIL_QUERY_TERMS: readonly GmailQueryTerm[] = [
  ...queryTerms(GMAIL_BOOKING, 'booking'),
  ...queryTerms(GMAIL_CARE, 'care'),
  ...queryTerms(GMAIL_EXCLUDE, 'exclude'),
]
