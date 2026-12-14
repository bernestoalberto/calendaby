/** How a custom tracker's Timeline dot looks: the icon id plus, when the palette knows the colour, its background and readable text colour. */
export interface TrackerDotStyle {
  icon: string | undefined
  background?: string
  color?: string
}
