/** Pixel size of an image. */
export interface Dimensions {
  readonly width: number
  readonly height: number
}

/** What is checked about a picked file before decoding it. */
export interface PickedFile {
  readonly type: string
  readonly size: number
}

/** A square region of a source image. */
export interface CropBounds {
  readonly sx: number
  readonly sy: number
  readonly size: number
}
