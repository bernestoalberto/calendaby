/** Puts text on the clipboard; rejects when the browser refuses. */
export type ClipboardWrite = (text: string) => Promise<void>

export interface GeminiSectionProps {
  visible: boolean
  open: boolean
  onToggle: (id: string, open: boolean) => void
}
