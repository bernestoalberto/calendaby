import { latestWidgetStatus } from '../domain/widgetPrompt'
import type { WidgetStatus, WidgetStatusRead } from '../domain/widgetPrompt.model'
import { isAndroidNative, onWidgetResume, widgetStatus } from '../widget'

const SECTION_BUTTON_SELECTOR = '[data-widget-section] button'

import { focusMain } from './focusMain'

/** Reads the widget status now, on resume and on return to view; failed, stale or unchanged reads are not reported. */
export function watchWidgetStatus(onStatus: (status: WidgetStatus) => void, onFailed?: () => void): () => void {
  if (!isAndroidNative()) return () => undefined
  let active = true
  let seq = 0
  let read: WidgetStatusRead = { seq: 0 }
  let reported: WidgetStatus | undefined
  const refresh = () => {
    const mine = ++seq
    void widgetStatus().then((status) => {
      read = latestWidgetStatus(read, mine, status)
      const next = read.status
      if (active && mine === seq && !next) onFailed?.()
      if (!active || read.seq !== mine || !next) return
      if (next.placed === reported?.placed && next.canPin === reported.canPin) return
      reported = next
      onStatus(next)
    })
  }
  const onVisible = () => {
    if (document.visibilityState === 'visible') refresh()
  }
  refresh()
  const stopResume = onWidgetResume(refresh)
  document.addEventListener('visibilitychange', onVisible)
  return () => {
    active = false
    stopResume()
    document.removeEventListener('visibilitychange', onVisible)
  }
}

/** The Profile section's watch: moves focus off its button before a change removes it. */
export function watchWidgetSection(onStatus: (status: WidgetStatus) => void): () => void {
  const report = (status: WidgetStatus) => {
    if ((status.placed || !status.canPin) && document.activeElement?.closest(SECTION_BUTTON_SELECTOR)) focusMain()
    onStatus(status)
  }
  // A failed first read still shows the manual steps.
  return watchWidgetStatus(report, () => onStatus({ placed: false, canPin: false }))
}
