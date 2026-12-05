export type PlanItemKind = 'nap' | 'feed' | 'bedtime'

export interface DayPlanItem {
  readonly at: number
  readonly endAt?: number
  readonly kind: PlanItemKind
  readonly label: string
}
