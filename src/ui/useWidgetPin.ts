import { useState } from 'react'
import { requestWidgetPin } from '../widget'
import { singleFlight } from './singleFlight'

export const ADD_WIDGET_LABEL = 'Add widget'
const STEPS = 'long-press your home screen, tap Widgets, then choose Calendaby.'
const MANUAL_NOTE = `To add it, ${STEPS}`
const AFTER_PIN_NOTE = `If nothing appeared, ${STEPS}`

/** The note and the Add button's handler, for any place that offers the widget. */
export function useWidgetPin(canPin: boolean) {
  const [asked, setAsked] = useState('')
  const [once] = useState(singleFlight)
  const pin = () => void once(() => requestWidgetPin().then((requested) => setAsked(requested ? AFTER_PIN_NOTE : MANUAL_NOTE)))
  return { note: canPin ? asked : MANUAL_NOTE, pin }
}
