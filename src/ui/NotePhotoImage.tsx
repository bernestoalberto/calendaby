import { useEffect, useState } from 'react'
import { useNotePhotos } from './notePhotoContext'

const WAITING_TEXT = 'Photo is on its way'
/** How often a picture that has not arrived yet is looked for again while it is on screen. */
const LOOK_AGAIN_MS = 10_000

/** A note's picture, read from this phone when shown. It is small on screen; the file is already shrunk. */
export function NotePhotoImage({ id }: Readonly<{ id: string }>) {
  const { load } = useNotePhotos()
  const [src, setSrc] = useState<string>()
  const [loaded, setLoaded] = useState(false)

  useEffect(() => {
    let current = true
    let again: ReturnType<typeof setTimeout> | undefined
    const look = () =>
      void load(id).then((photo) => {
        if (!current) return
        setSrc(photo)
        setLoaded(true)
        if (!photo) again = setTimeout(look, LOOK_AGAIN_MS)
      })
    look()
    return () => {
      current = false
      clearTimeout(again)
    }
  }, [id, load])

  if (src) return <img className="note-photo" src={src} alt="Photo attached to this note" loading="lazy" />
  return loaded ? <p className="muted">{WAITING_TEXT}</p> : null
}
