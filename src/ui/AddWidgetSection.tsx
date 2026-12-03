import { useEffect, useState } from 'react'
import type { WidgetStatus } from '../domain/widgetPrompt.model'
import { isAndroidNative } from '../widget'
import { ADD_WIDGET_LABEL, useWidgetPin } from './useWidgetPin'
import { watchWidgetSection } from './watchWidgetStatus'
import type { WidgetSectionBodyProps } from './widgetPrompt.model'

const TITLE = 'Home screen widget'
const PLACED_NOTE = 'The widget is on your home screen.'

export function WidgetSectionBody({ status }: Readonly<WidgetSectionBodyProps>) {
  const placed = status?.placed === true
  const canPin = !placed && status?.canPin === true
  const { note, pin } = useWidgetPin(canPin)
  return (
    <>
      <p className="muted">
        <output>{placed ? PLACED_NOTE : status && note}</output>
      </p>
      {canPin && (
        <button type="button" className="pill primary" onClick={pin}>
          {ADD_WIDGET_LABEL}
        </button>
      )}
    </>
  )
}

export function AddWidgetSection() {
  const [status, setStatus] = useState<WidgetStatus>()
  useEffect(() => watchWidgetSection(setStatus), [])
  if (!isAndroidNative()) return null
  return (
    <section className="card" data-widget-section>
      <div className="card-head">
        <h3>{TITLE}</h3>
      </div>
      <WidgetSectionBody status={status} />
    </section>
  )
}
