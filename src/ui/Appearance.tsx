import { parseSwatch } from '../domain/options'
import { CORNERS_ONLY, DEFAULT_THEME, SECTIONS, type Look, type SectionId, type SectionStyle, type Shape, type Theme } from '../domain/theme'
import { useRef, useState, type ChangeEvent } from 'react'
import type { BackgroundPhoto } from '../state/backgroundPhoto.model'
import { afterPhotoRemoved, afterPhotoSaved, photoButtonLabel, shownBackground } from './backgroundChoice'
import type { BackgroundOutcome, BackgroundRowProps } from './backgroundChoice.model'
import { Segmented } from './controls'
import { resizeBackgroundJpeg } from './photoCrop'

const PHOTO_FAILED = 'Could not use that photo'
const BACKGROUND_OPTIONS = [
  { value: 'gingham', label: 'Gingham' },
  { value: 'plain', label: 'Plain' },
] as const
const PHOTO_OPTION = { value: 'photo', label: 'Photo' } as const

const SHAPE_OPTIONS = [
  { value: 'sharp', label: 'Sharp' },
  { value: 'soft', label: 'Soft' },
  { value: 'round', label: 'Round' },
] as const

const LOOK_OPTIONS = [
  { value: 'default', label: 'Default' },
  { value: 'tint', label: 'Tint' },
  { value: 'solid', label: 'Solid' },
  { value: 'outline', label: 'Outline' },
] as const

interface Props {
  theme: Theme
  /** Name|#colour rows from the database. */
  swatches: string[]
  /** The one on-device background photo from App; without it the Photo choice is hidden. */
  photo?: BackgroundPhoto
  onTheme: (t: Theme) => void
}

function Row(props: Readonly<{ label: string; children: React.ReactNode }>) {
  return (
    <div className="appearance-row">
      <span className="field-label">{props.label}</span>
      {props.children}
    </div>
  )
}

/** A section's own colour, with a way back to the main one. */
function SectionColour({ label, color, pickerStart, onChange }: Readonly<{ label: string; color: string | undefined; pickerStart: string; onChange: (color: string | undefined) => void }>) {
  return (
    <Row label="Colour">
      <div className="swatches">
        <input type="color" className="swatch picker" aria-label={`${label} colour`} value={color ?? pickerStart} onChange={(e) => onChange(e.target.value)} />
        {color && (
          <button type="button" className="link" onClick={() => onChange(undefined)}>
            Use main colour
          </button>
        )}
      </div>
    </Row>
  )
}

/** A section's own colour and fill. */
function SectionFill({ label, own = {}, pickerStart, onChange }: Readonly<{ label: string; own?: SectionStyle; pickerStart: string; onChange: (patch: Partial<SectionStyle>) => void }>) {
  return (
    <>
      <SectionColour label={label} color={own.color} pickerStart={pickerStart} onChange={(color) => onChange({ color })} />
      <Row label="Fill">
        <Segmented value={own.look ?? 'default'} onChange={(v: Look) => onChange({ look: v === 'default' ? undefined : v })} options={[...LOOK_OPTIONS]} />
      </Row>
    </>
  )
}

/** Gingham, plain or the parent's own photo, with upload and remove controls for the photo. */
function BackgroundRow({ theme, photo, onTheme, hasPhoto, onPhotoChanged }: Readonly<BackgroundRowProps>) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string>()

  function show(outcome: BackgroundOutcome) {
    setError(outcome.error)
    if (outcome.theme) onTheme(outcome.theme)
  }

  async function pick(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file || !photo) return
    setBusy(true)
    setError(undefined)
    try {
      const result = await photo.save(await resizeBackgroundJpeg(file))
      onPhotoChanged()
      show(afterPhotoSaved(theme, result))
    } catch (err) {
      setError(err instanceof Error ? err.message : PHOTO_FAILED)
    } finally {
      setBusy(false)
    }
  }

  async function remove() {
    if (!photo) return
    const result = await photo.clear()
    onPhotoChanged()
    show(afterPhotoRemoved(theme, result))
  }

  function choose(v: Theme['background']) {
    if (v === 'photo' && !hasPhoto) inputRef.current?.click()
    else onTheme({ ...theme, background: v })
  }

  const options = photo ? [...BACKGROUND_OPTIONS, PHOTO_OPTION] : [...BACKGROUND_OPTIONS]
  return (
    <Row label="Background">
      <Segmented value={shownBackground(theme.background, hasPhoto)} onChange={choose} options={options} />
      {photo && (
        <div className="photo-actions">
          <input ref={inputRef} type="file" accept="image/*" className="visually-hidden" tabIndex={-1} aria-label="Background photo" onChange={(e) => void pick(e)} />
          <button type="button" className="pill quiet" disabled={busy} onClick={() => inputRef.current?.click()}>
            {photoButtonLabel(hasPhoto, busy)}
          </button>
          {hasPhoto && (
            <button type="button" className="link muted" disabled={busy} onClick={() => void remove()}>
              Remove photo
            </button>
          )}
          {error && <p className="warning" role="alert">{error}</p>}
        </div>
      )}
    </Row>
  )
}

export function Appearance({ theme, swatches, photo, onTheme }: Readonly<Props>) {
  const [resetError, setResetError] = useState<string>()
  // One source of truth: the photo instance itself, re-read after every upload, remove or reset.
  const [hasPhoto, setHasPhoto] = useState(() => Boolean(photo?.current()))
  const syncPhoto = () => setHasPhoto(Boolean(photo?.current()))
  const palette = swatches.map(parseSwatch)
  // The picker needs some colour to start from: the first swatch, else a neutral grey.
  const pickerStart = theme.accent ?? palette[0]?.hex ?? '#808080'
  const set = <K extends keyof Theme>(key: K, value: Theme[K]) => onTheme({ ...theme, [key]: value })

  function setSection(id: SectionId, patch: Partial<SectionStyle>) {
    const next: SectionStyle = { ...theme.sections[id], ...patch }
    // An undefined field means "back to the page-wide look", so it is dropped rather than stored.
    const clean = Object.fromEntries(Object.entries(next).filter(([, v]) => v !== undefined)) as SectionStyle
    const sections = { ...theme.sections }
    if (Object.keys(clean).length) sections[id] = clean
    else delete sections[id]
    onTheme({ ...theme, sections })
  }

  // Reset always restores the default look; a photo that could not be forgotten is reported, not hidden.
  async function resetAll() {
    onTheme(DEFAULT_THEME)
    const result = await photo?.clear()
    syncPhoto()
    setResetError(result && !result.ok ? result.reason : undefined)
  }

  return (
    <>
      <section className="card">
        <div className="card-head">
          <h3>Look &amp; feel</h3>
          <button type="button" className="link" onClick={() => void resetAll()}>
            Reset all
          </button>
        </div>
        <p className="muted">Changes show right away and stay on this phone.</p>
        {resetError && <p className="warning" role="alert">{resetError}</p>}

        <Row label="Mode">
          <Segmented
            value={theme.mode}
            onChange={(v) => set('mode', v)}
            options={[
              { value: 'auto', label: 'Auto' },
              { value: 'light', label: 'Light' },
              { value: 'dark', label: 'Night' },
            ]}
          />
        </Row>

        <Row label="Main colour">
          <div className="swatches">
            {palette.map((s) => (
              <button
                key={s.hex}
                type="button"
                className="swatch"
                style={{ background: s.hex }}
                aria-label={s.name}
                aria-pressed={theme.accent === s.hex}
                onClick={() => set('accent', s.hex)}
              />
            ))}
            <input
              type="color"
              className="swatch picker"
              aria-label="Pick any colour"
              value={pickerStart}
              onChange={(e) => set('accent', e.target.value)}
            />
            {theme.accent && (
              <button type="button" className="link" onClick={() => set('accent', undefined)}>
                Original
              </button>
            )}
          </div>
        </Row>

        <BackgroundRow theme={theme} photo={photo} onTheme={onTheme} hasPhoto={hasPhoto} onPhotoChanged={syncPhoto} />

        <Row label="Corners">
          <Segmented value={theme.shape} onChange={(v) => set('shape', v)} options={[...SHAPE_OPTIONS]} />
        </Row>
        <Row label="Spacing">
          <Segmented
            value={theme.density}
            onChange={(v) => set('density', v)}
            options={[
              { value: 'compact', label: 'Compact' },
              { value: 'cozy', label: 'Cozy' },
              { value: 'roomy', label: 'Roomy' },
            ]}
          />
        </Row>
        <Row label="Size">
          <Segmented
            value={theme.size}
            onChange={(v) => set('size', v)}
            options={[
              { value: 'small', label: 'Small' },
              { value: 'medium', label: 'Medium' },
              { value: 'large', label: 'Large' },
            ]}
          />
        </Row>
        <Row label="Font">
          <Segmented
            value={theme.font}
            onChange={(v) => set('font', v)}
            options={[
              { value: 'default', label: 'Default' },
              { value: 'system', label: 'System' },
              { value: 'serif', label: 'Serif' },
            ]}
          />
        </Row>
        <Row label="Shadows">
          <Segmented
            value={theme.depth}
            onChange={(v) => set('depth', v)}
            options={[
              { value: 'flat', label: 'Flat' },
              { value: 'soft', label: 'Soft' },
              { value: 'lifted', label: 'Lifted' },
            ]}
          />
        </Row>
      </section>

      <section className="card">
        <div className="card-head">
          <h3>Sections</h3>
        </div>
        <p className="muted">Give a part of the app its own colour, fill and corners. Anything you leave alone follows the look above.</p>
        {SECTIONS.map((s) => {
          const own = theme.sections[s.id]
          return (
            <details key={s.id} className="section-style">
              <summary>
                <span>
                  <b>{s.label}</b>
                  <small className="muted">{s.hint}</small>
                </span>
                <span className="swatch dot" style={{ background: own?.color ?? 'transparent' }} aria-hidden="true" />
              </summary>
              {!CORNERS_ONLY.has(s.id) && <SectionFill label={s.label} own={own} pickerStart={pickerStart} onChange={(patch) => setSection(s.id, patch)} />}
              <Row label="Corners">
                <Segmented
                  value={own?.shape ?? 'page'}
                  onChange={(v: Shape | 'page') => setSection(s.id, { shape: v === 'page' ? undefined : v })}
                  options={[{ value: 'page', label: 'Like page' }, ...SHAPE_OPTIONS]}
                />
              </Row>
              {own && (
                <button type="button" className="link" onClick={() => setSection(s.id, { color: undefined, look: undefined, shape: undefined })}>
                  Reset this section
                </button>
              )}
            </details>
          )
        })}
      </section>
    </>
  )
}
