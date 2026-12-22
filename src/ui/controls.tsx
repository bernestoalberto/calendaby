import { useId, useRef, type ReactNode, useLayoutEffect } from 'react'
import { CloseIcon } from './icons'

/** Makes the next Tab start at the top of the page: a sheet no button opened has nowhere to hand focus back to. */
function restartTabOrder() {
  document.body.tabIndex = -1
  document.body.focus({ preventScroll: true })
  document.body.blur()
  document.body.removeAttribute('tabindex')
}

export function Sheet(props: Readonly<{ title: string; onClose: () => void; footer?: ReactNode; children: ReactNode }>) {
  const ref = useRef<HTMLDialogElement>(null)
  const titleId = useId()

  // A layout effect, so the dialog is closed while still on the page and the browser can hand focus back to its opener.
  useLayoutEffect(() => {
    const dialog = ref.current
    if (!dialog) return
    const openedByItself = document.activeElement === document.body
    if (!dialog.open && typeof dialog.showModal === 'function') dialog.showModal()
    return () => {
      if (dialog.open && typeof dialog.close === 'function') dialog.close()
      if (openedByItself) restartTabOrder()
    }
  }, [])

  return (
    <dialog
      ref={ref}
      className="sheet"
      aria-labelledby={titleId}
      onClose={() => {
        // StrictMode's dev remount closes and reopens the dialog; the queued close event then lands on an open dialog.
        if (ref.current?.open) return
        if (ref.current) ref.current.returnValue = ''
        props.onClose()
      }}
    >
      <header className="sheet-header">
        <button type="button" className="icon-button" aria-label="Close" onClick={props.onClose}>
          <CloseIcon />
        </button>
        <h1 id={titleId}>{props.title}</h1>
        <span className="icon-button" />
      </header>
      <div className="sheet-body">{props.children}</div>
      {props.footer && <footer className="sheet-footer">{props.footer}</footer>}
    </dialog>
  )
}

export function Segmented<T extends string>(props: Readonly<{
  options: { label: ReactNode; value: T; tour?: string }[]
  value: T
  onChange: (v: T) => void
  variant?: 'pills' | 'track' | 'mini'
  label?: string
}>) {
  return (
    <div className={`segmented ${props.variant ?? 'track'}`} role="tablist" aria-label={props.label}>
      {props.options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="tab"
          aria-selected={o.value === props.value}
          data-tour={o.tour}
          onClick={() => props.onChange(o.value)}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

export function TagChips(props: Readonly<{ options: string[]; value: string[]; onChange: (v: string[]) => void }>) {
  return (
    <div className="chips">
      {props.options.map((o) => {
        const on = props.value.includes(o)
        return (
          <button
            key={o}
            type="button"
            aria-pressed={on}
            className={on ? 'chip on' : 'chip'}
            onClick={() => props.onChange(on ? props.value.filter((v) => v !== o) : [...props.value, o])}
          >
            {o}
          </button>
        )
      })}
    </div>
  )
}

export function Badge(props: Readonly<{ tone?: 'lilac' | 'sage' | 'oat'; children: ReactNode }>) {
  return <span className={`badge ${props.tone ?? 'oat'}`}>{props.children}</span>
}

/** Always mounted, so a screen reader hears the text when it appears. */
export function SleepWarning({ text }: Readonly<{ text: string | undefined }>) {
  return <output className={text ? 'sleep-warning warning' : 'sleep-warning'}>{text}</output>
}
