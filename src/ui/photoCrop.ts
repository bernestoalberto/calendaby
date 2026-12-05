import {
  BACKGROUND_EMPTY_MESSAGE,
  BACKGROUND_MAX_EDGE_PX,
  BACKGROUND_QUALITY_STEPS,
  BACKGROUND_TOO_LARGE_MESSAGE,
  BackgroundPhotoDataUrl,
  backgroundFileProblem,
  cropBounds,
  fitWithin,
  PHOTO_QUALITY_STEPS,
  PHOTO_SIZE_PX,
  PhotoDataUrl,
} from '../domain/photo'
import type { LoadedImage } from './photo.model'

const JPEG_MIME = 'image/jpeg'
const CANVAS_UNAVAILABLE_MESSAGE = 'Canvas is unavailable'

async function loadImageSource(file: Blob): Promise<LoadedImage> {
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
    if (!ctx) throw new Error(CANVAS_UNAVAILABLE_MESSAGE)
    const { sx, sy, size } = cropBounds(loaded.width, loaded.height)
    ctx.drawImage(loaded.source, sx, sy, size, size, 0, 0, PHOTO_SIZE_PX, PHOTO_SIZE_PX)
    for (const quality of PHOTO_QUALITY_STEPS) {
      const url = canvas.toDataURL(JPEG_MIME, quality)
      if (PhotoDataUrl.safeParse(url).success) return url
    }
    throw new Error('Photo is still too large after shrinking')
  } finally {
    loaded.close()
  }
}

/**
 * Shrinks an image file to a background JPEG data URL: long edge at most BACKGROUND_MAX_EDGE_PX (never upscaled),
 * aspect ratio kept, quality stepped down until it fits BackgroundPhotoDataUrl. Rejects with a readable message.
 */
export async function resizeBackgroundJpeg(file: Blob): Promise<string> {
  const problem = backgroundFileProblem(file)
  if (problem) throw new Error(problem)
  const loaded = await loadImageSource(file)
  try {
    if (loaded.width <= 0 || loaded.height <= 0) throw new Error(BACKGROUND_EMPTY_MESSAGE)
    const { width, height } = fitWithin(loaded.width, loaded.height, BACKGROUND_MAX_EDGE_PX)
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error(CANVAS_UNAVAILABLE_MESSAGE)
    ctx.drawImage(loaded.source, 0, 0, width, height)
    for (const quality of BACKGROUND_QUALITY_STEPS) {
      const url = canvas.toDataURL(JPEG_MIME, quality)
      if (BackgroundPhotoDataUrl.safeParse(url).success) return url
    }
    throw new Error(BACKGROUND_TOO_LARGE_MESSAGE)
  } finally {
    loaded.close()
  }
}
