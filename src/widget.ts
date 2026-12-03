import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core'
import { z } from 'zod'
import { parseWidgetAction, type WidgetAction, type WidgetSnapshot } from './domain/widgetSnapshot'
import type { WidgetStatus } from './domain/widgetPrompt.model'
import type { CalendabyWidgetPlugin, WidgetEventName } from './widget.model'

const CalendabyWidget = registerPlugin<CalendabyWidgetPlugin>('CalendabyWidget')

const statusSchema = z.object({ placed: z.boolean(), canPin: z.boolean() })
const pinSchema = z.object({ requested: z.boolean() })

export const isAndroidNative = () => Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android'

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

export async function widgetStatus(): Promise<WidgetStatus | undefined> {
  if (!isAndroidNative()) return undefined
  try {
    return statusSchema.parse(await CalendabyWidget.status())
  } catch (err) {
    console.warn('Could not read the home-screen widget status', err)
    return undefined
  }
}

export async function requestWidgetPin(): Promise<boolean> {
  if (!isAndroidNative()) return false
  try {
    return pinSchema.parse(await CalendabyWidget.pin()).requested
  } catch (err) {
    console.warn('Could not request the home-screen widget', err)
    return false
  }
}

function listen(
  eventName: WidgetEventName,
  listener: (payload: { action?: unknown }, isActive: () => boolean) => void,
): () => void {
  if (!isAndroidNative()) return () => undefined
  let active = true
  let handle: PluginListenerHandle | undefined
  const isActive = () => active
  const remove = (h: PluginListenerHandle) =>
    void h.remove().catch((err: unknown) => console.warn('Could not remove widget listener', err))
  void CalendabyWidget.addListener(eventName, (payload) => {
    if (active) listener(payload, isActive)
  }).then(
    (h) => {
      if (!active) remove(h)
      else handle = h
    },
    (err: unknown) => console.warn('Could not listen for widget events', err),
  )
  return () => {
    active = false
    if (handle) remove(handle)
  }
}

export function onWidgetAction(handler: (action: WidgetAction) => void): () => void {
  return listen('widgetAction', (payload, isActive) => {
    if (payload?.action !== undefined) {
      const action = parseWidgetAction(payload.action)
      if (action) handler(action)
      return
    }
    void consumeWidgetAction().then((action) => {
      if (action && isActive()) handler(action)
    })
  })
}

export function onWidgetResume(handler: () => void): () => void {
  return listen('widgetResume', () => handler())
}
