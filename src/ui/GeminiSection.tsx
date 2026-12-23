import { GeminiCard } from './GeminiCard'
import { GEMINI_ID } from './geminiGuide'
import type { GeminiSectionProps } from './geminiGuide.model'
import { ProfileSection } from './ProfileSection'

export function GeminiSection({ visible, open, onToggle }: Readonly<GeminiSectionProps>) {
  if (!visible) return null
  return (
    <ProfileSection id={GEMINI_ID} title="Gemini" open={open} onToggle={onToggle} dataTour="gemini">
      <GeminiCard />
    </ProfileSection>
  )
}
