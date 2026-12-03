import { useRef, useState, type ChangeEvent } from 'react'
import { cropSquareJpeg } from './photoCrop'

interface PhotoPickerProps {
  label: string
  value: string
  fallbackText: string
  onChange: (photo: string) => void
}

/** Circular 256x256 JPEG picker with centre-crop, preview, and remove control. */
export function PhotoPicker({ label, value, fallbackText, onChange }: Readonly<PhotoPickerProps>) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string>()

  async function pick(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setBusy(true)
    setError(undefined)
    try {
      onChange(await cropSquareJpeg(file))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not use that photo')
    } finally {
      setBusy(false)
    }
  }

  let buttonLabel = value ? 'Change photo' : 'Add photo'
  if (busy) buttonLabel = 'Shrinking…'

  return (
    <div className="photo-row">
      <div className="photo-preview" aria-hidden="true">
        {value ? <img src={value} alt="" /> : <span>{fallbackText}</span>}
      </div>
      <div className="photo-actions">
        <input ref={inputRef} type="file" accept="image/*" className="sr-only" aria-label={label} onChange={(e) => void pick(e)} />
        <button type="button" className="pill quiet" disabled={busy} onClick={() => inputRef.current?.click()}>
          {buttonLabel}
        </button>
        {value && (
          <button type="button" className="link muted" onClick={() => onChange('')}>
            Remove photo
          </button>
        )}
        {error && <p className="warning">{error}</p>}
      </div>
    </div>
  )
}
