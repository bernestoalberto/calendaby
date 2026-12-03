import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core'
import { parseWidgetAction, type WidgetAction, type WidgetSnapshot } from './domain/widgetSnapshot'

interface CalendabyWidgetPlugin {
  update(snapshot: WidgetSnapshot): Promise<void>
  clear(): Promise<void>
  consumeAction(): Promise<{ action?: unknown }>
  addListener(
    eventName: 'widgetAction',
    listenerFunc: (payload: { action?: unknown }) => void,
  ): Promise<PluginListenerHandle>
}

const CalendabyWidget = registerPlugin<CalendabyWidgetPlugin>('CalendabyWidget')

const isAndroidNative = () => Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android'

export async function updateWidget(snapshot: WidgetSnapshot): Promise<void> {
  if (!isAndroidNative()) return
  try {
    await CalendabyWidget.update(snapshot)
  } catch (err) {
    console.warn('Could not update the home-screen widget', err)
  }
}

export async function clearWidget(): Promise<void> {
  if (!isAndroidNative()) return
  try {
    await CalendabyWidget.clear()
  } catch (err) {
    console.warn('Could not clear the home-screen widget', err)
  }
}

export async function consumeWidgetAction(): Promise<WidgetAction | undefined> {
  if (!isAndroidNative()) return undefined
  try {
    const res = await CalendabyWidget.consumeAction()
    return parseWidgetAction(res?.action)
  } catch (err) {
    console.warn('Could not read the home-screen widget action', err)
    return undefined
  }
}

export function onWidgetAction(handler: (action: WidgetAction) => void): () => void {
  if (!isAndroidNative()) return () => undefined
  let active = true
  let handle: PluginListenerHandle | undefined
  void CalendabyWidget.addListener('widgetAction', (payload) => {
    if (payload?.action !== undefined) {
      const action = parseWidgetAction(payload.action)
      if (action && active) handler(action)
      return
    }
    void consumeWidgetAction().then((action) => {
      if (action && active) handler(action)
    })
  }).then(
    (h) => {
      if (!active) void h.remove().catch((err: unknown) => console.warn('Could not remove widget listener', err))
      else handle = h
    },
    (err: unknown) => console.warn('Could not listen for widget actions', err),
  )
  return () => {
    active = false
    if (handle) void handle.remove().catch((err: unknown) => console.warn('Could not remove widget listener', err))
  }
}
