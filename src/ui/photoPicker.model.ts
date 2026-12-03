export interface PhotoPickerProps {
  readonly label: string
  readonly value: string
  readonly fallbackText: string
  readonly onChange: (photo: string) => void
}
