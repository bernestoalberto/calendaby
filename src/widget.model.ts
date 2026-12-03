import type { PluginListenerHandle } from '@capacitor/core'
import type { WidgetSnapshot } from './domain/widgetSnapshot'

export type WidgetEventName = 'widgetAction' | 'widgetResume'

export interface CalendabyWidgetPlugin {
  update(snapshot: WidgetSnapshot): Promise<void>
  clear(): Promise<void>
  consumeAction(): Promise<{ action?: unknown }>
  status(): Promise<unknown>
  pin(): Promise<unknown>
  addListener(
    eventName: WidgetEventName,
    listenerFunc: (payload: { action?: unknown }) => void,
  ): Promise<PluginListenerHandle>
}
