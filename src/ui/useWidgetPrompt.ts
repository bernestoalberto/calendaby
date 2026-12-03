import { useEffect, useState } from 'react'
import { WIDGET_DISMISSED_KEY } from '../domain/widgetPrompt'
import { dismissWidgetPrompt, watchWidgetPrompt } from './watchWidgetPrompt'
import type { WidgetDismissStore, WidgetPromptStore, WidgetPromptView } from './widgetPrompt.model'

export function useWidgetPrompt(store: WidgetPromptStore & WidgetDismissStore) {
  const [view, setView] = useState<WidgetPromptView>()
  const [dismissed, setDismissed] = useState(false)
  useEffect(() => (dismissed ? undefined : watchWidgetPrompt(store, setView)), [store, dismissed])

  function onDismissWidgetPrompt() {
    setDismissed(true)
    dismissWidgetPrompt(store).catch((err: unknown) => console.warn(`Could not save ${WIDGET_DISMISSED_KEY}`, err))
  }

  return { widgetPrompt: !dismissed && view?.show === true, canPinWidget: view?.canPin === true, onDismissWidgetPrompt }
}
