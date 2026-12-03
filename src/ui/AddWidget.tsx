import { PlusIcon } from './icons'
import type { AddWidgetProps } from './today.model'
import { TodayCard } from './TodayCard'
import { ADD_WIDGET_LABEL, useWidgetPin } from './useWidgetPin'

export function AddWidget({ canPin, onDismiss }: Readonly<AddWidgetProps>) {
  const { note, pin } = useWidgetPin(canPin)
  return (
    <TodayCard
      className="tip"
      tone="lilac"
      icon={<PlusIcon />}
      title="Add the Calendaby widget"
      actions={[canPin && { label: ADD_WIDGET_LABEL, onClick: pin }, { label: 'Dismiss', onClick: onDismiss }]}
    >
      {/* Always rendered, so the live region exists before the text arrives. */}
      <p className="muted">
        <output>{note}</output>
      </p>
    </TodayCard>
  )
}
