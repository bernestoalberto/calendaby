import type { vaccineReport } from './domain/vaccineReport'

/** One visit of the vaccine schedule, as the report lists it. */
export type ListedVisit = ReturnType<typeof vaccineReport>['listedForAge'][number]

/** One schedule line of a visit, with what is recorded against it. */
export type ListedItem = ListedVisit['items'][number]
