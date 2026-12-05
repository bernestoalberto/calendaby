import type { Dimensions } from '../domain/photo.model'

/** A decoded image ready to draw; `close` releases what decoding allocated. */
export interface LoadedImage extends Dimensions {
  readonly source: CanvasImageSource
  readonly close: () => void
}
