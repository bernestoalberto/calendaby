import type { LockScreenChoice } from '../notifications.model'
import type { AppStateStore } from '../state/appState.model'

export interface LockScreenChoiceProps {
  /** Empty when the phone is not Android; the control then renders nothing. */
  choices: LockScreenChoice[]
  /** The app state the control reads its saved choice and retry flag from. */
  state: AppStateStore
  onSave: (choice: string) => void
}
