type LogAdviceSeverity = 'error' | 'info'

export interface LogAdvice {
  readonly severity: LogAdviceSeverity
  readonly message: string
  readonly suggestion?: string
  readonly action?: 'wake' | 'sleep'
}
