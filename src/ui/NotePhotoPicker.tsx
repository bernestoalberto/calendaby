import { useState } from 'react'
import { randomId } from '../domain/randomId'
import { NotePhotoImage } from './NotePhotoImage'
import { useNotePhotos } from './notePhotoContext'
import { resizeBackgroundJpeg } from './photoCrop'

const FAILED_TEXT = 'Could not use that photo'

/** Adds one photo to a note: shrunk on this phone, kept here, and sent to the household when online. */
export function NotePhotoPicker({ photoId, onPhoto }: Readonly<{ photoId: string; onPhoto: (id: string) => void }>) {
  const { save } = useNotePhotos()
  const [status, setStatus] = useState('')

  async function pick(file: File | undefined) {
    if (!file) return
    setStatus('')
    try {
      const data = await resizeBackgroundJpeg(file)
      const id = randomId()
      await save(id, data)
      onPhoto(id)
    } catch (err) {
      setStatus(err instanceof Error ? err.message : FAILED_TEXT)
    }
  }

  return (
    <div className="field">
      {photoId ? (
        <>
          <NotePhotoImage id={photoId} />
          <button type="button" className="pill quiet" onClick={() => onPhoto('')}>
            Remove photo
          </button>
        </>
      ) : (
        <label className="pill quiet">
          Add a photo
          <input type="file" accept="image/*" className="visually-hidden" onChange={(e) => void pick(e.target.files?.[0])} />
        </label>
      )}
      <output>{status}</output>
    </div>
  )
}
