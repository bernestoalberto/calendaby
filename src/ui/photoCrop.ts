import { cropBounds, PHOTO_QUALITY_STEPS, PHOTO_SIZE_PX, PhotoDataUrl } from '../domain/photo'

async function loadImageSource(file: Blob): Promise<{ source: CanvasImageSource; width: number; height: number; close: () => void }> {
  if (typeof createImageBitmap === 'function') {
    const bitmap = await createImageBitmap(file)
    return { source: bitmap, width: bitmap.width, height: bitmap.height, close: () => bitmap.close() }
  }
  const url = URL.createObjectURL(file)
  const img = new Image()
  await new Promise<void>((resolve, reject) => {
    img.onload = () => resolve()
    img.onerror = () => reject(new Error('Could not read that image'))
    img.src = url
  })
  return { source: img, width: img.naturalWidth, height: img.naturalHeight, close: () => URL.revokeObjectURL(url) }
}

/** Centre-crops and shrinks an image file to a 256x256 JPEG data URL under 64 KB. */
export async function cropSquareJpeg(file: Blob): Promise<string> {
  const loaded = await loadImageSource(file)
  try {
    if (loaded.width <= 0 || loaded.height <= 0) throw new Error('Image is empty')
    const canvas = document.createElement('canvas')
    canvas.width = PHOTO_SIZE_PX
    canvas.height = PHOTO_SIZE_PX
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Canvas is unavailable')
    const { sx, sy, size } = cropBounds(loaded.width, loaded.height)
    ctx.drawImage(loaded.source, sx, sy, size, size, 0, 0, PHOTO_SIZE_PX, PHOTO_SIZE_PX)
    for (const quality of PHOTO_QUALITY_STEPS) {
      const url = canvas.toDataURL('image/jpeg', quality)
      if (PhotoDataUrl.safeParse(url).success) return url
    }
    throw new Error('Photo is still too large after shrinking')
  } finally {
    loaded.close()
  }
}
