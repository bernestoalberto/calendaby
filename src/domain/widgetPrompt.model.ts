export interface WidgetStatus {
  placed: boolean
  canPin: boolean
}

export interface WidgetStatusRead {
  seq: number
  status?: WidgetStatus
}
