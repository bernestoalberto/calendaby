import { z } from 'zod'
import type { CropBounds, Dimensions, PickedFile } from './photo.model.js'

export const PHOTO_SIZE_PX = 256
const MAX_PHOTO_LENGTH = 65_536
const PHOTO_PREFIX = 'data:image/jpeg;base64,'
export const PHOTO_QUALITY_STEPS = [0.82, 0.65, 0.45] as const
/** Background photos: long edge cap (never upscaled), stored length cap and the JPEG quality ladder tried in order. */
export const BACKGROUND_MAX_EDGE_PX = 1280
export const BACKGROUND_MAX_LENGTH = 400_000
export const BACKGROUND_QUALITY_STEPS = [0.8, 0.65, 0.5, 0.35] as const
const BACKGROUND_NOT_IMAGE_MESSAGE = 'That file is not an image'
export const BACKGROUND_EMPTY_MESSAGE = 'That image is empty'
export const BACKGROUND_TOO_LARGE_MESSAGE = 'That image is still too large after shrinking'
const BACKGROUND_FORMAT_MESSAGE = 'Background must be a JPEG data URL'
const IMAGE_MIME_PREFIX = 'image/'
// Base64 only: the value is written into a CSS url(), so quotes or brackets must never pass.
const JPEG_DATA_URL = /^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/

export const PhotoDataUrl = z
  .string()
  .max(MAX_PHOTO_LENGTH, 'Photo must be under 64 KB')
  .refine((s) => s.startsWith(PHOTO_PREFIX), 'Photo must be a JPEG data URL')

export const PhotoSetting = z.union([z.literal(''), PhotoDataUrl])

export const BackgroundPhotoDataUrl = z
  .string()
  .max(BACKGROUND_MAX_LENGTH, BACKGROUND_TOO_LARGE_MESSAGE)
  .regex(JPEG_DATA_URL, BACKGROUND_FORMAT_MESSAGE)

/** Scales to fit a long edge of `maxEdge`, keeping the aspect ratio. Never upscales; never drops below 1px. */
export function fitWithin(width: number, height: number, maxEdge: number): Dimensions {
  const scale = Math.min(1, maxEdge / Math.max(width, height))
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) }
}

/** Why a picked file cannot become a background, or undefined when it can be tried. */
export function backgroundFileProblem(file: PickedFile): string | undefined {
  if (!file.type.startsWith(IMAGE_MIME_PREFIX)) return BACKGROUND_NOT_IMAGE_MESSAGE
  if (file.size === 0) return BACKGROUND_EMPTY_MESSAGE
  return undefined
}

/** Centre-square crop bounds for any image dimensions. */
export function cropBounds(width: number, height: number): CropBounds {
  const size = Math.min(width, height)
  return {
    sx: Math.floor((width - size) / 2),
    sy: Math.floor((height - size) / 2),
    size,
  }
}
