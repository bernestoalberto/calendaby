import { z } from 'zod'

export const PHOTO_SIZE_PX = 256
const MAX_PHOTO_LENGTH = 65_536
const PHOTO_PREFIX = 'data:image/jpeg;base64,'
export const PHOTO_QUALITY_STEPS = [0.82, 0.65, 0.45] as const

export const PhotoDataUrl = z
  .string()
  .max(MAX_PHOTO_LENGTH, 'Photo must be under 64 KB')
  .refine((s) => s.startsWith(PHOTO_PREFIX), 'Photo must be a JPEG data URL')

export const PhotoSetting = z.union([z.literal(''), PhotoDataUrl])

/** Centre-square crop bounds for any image dimensions. */
export function cropBounds(width: number, height: number): { sx: number; sy: number; size: number } {
  const size = Math.min(width, height)
  return {
    sx: Math.floor((width - size) / 2),
    sy: Math.floor((height - size) / 2),
    size,
  }
}
