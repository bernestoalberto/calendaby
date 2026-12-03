import { showWidgetPrompt, WIDGET_DISMISSED_KEY, WIDGET_DISMISSED_VALUE } from '../domain/widgetPrompt'
import type { WidgetStatus } from '../domain/widgetPrompt.model'
import { isAndroidNative } from '../widget'
import { focusMain } from './focusMain'
import { watchWidgetStatus } from './watchWidgetStatus'
import type { WidgetDismissalRead, WidgetDismissStore, WidgetPromptStore, WidgetPromptView } from './widgetPrompt.model'

const CARD_SELECTOR = '[data-card="addWidget"]'

/** Reports whether to offer the widget, once both the status and the dismissal are known. */
export function watchWidgetPrompt(store: WidgetPromptStore, onView: (view: WidgetPromptView) => void): () => void {
  if (!isAndroidNative()) return () => undefined
  let active = true
  let status: WidgetStatus | undefined
  let setting: WidgetDismissalRead | undefined
  const report = () => {
    if (!active || !setting || !status) return
    const show = showWidgetPrompt(status, setting.dismissed)
    // Called while the card is still in the page, so focus inside it can be moved before it goes.
    if (!show && document.activeElement?.closest(CARD_SELECTOR)) focusMain()
    onView({ show, canPin: status.canPin })
    // A set dismissal is final, so stop watching.
    if (setting.dismissed === WIDGET_DISMISSED_VALUE) stopStatus()
  }
  void store.getSetting(WIDGET_DISMISSED_KEY).then(
    (dismissed) => {
      setting = { dismissed }
      report()
    },
    (err: unknown) => console.warn('Could not read the widget prompt setting', err),
  )
  const stopStatus = watchWidgetStatus((next) => {
    status = next
    report()
  })
  return () => {
    active = false
    stopStatus()
  }
}

export function dismissWidgetPrompt(store: WidgetDismissStore): Promise<void> {
  // The card holding focus is about to go.
  focusMain()
  return store.setSetting(WIDGET_DISMISSED_KEY, WIDGET_DISMISSED_VALUE)
}
