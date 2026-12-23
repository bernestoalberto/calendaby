export interface WiderSearchState {
  /** What the server stored; missing while it is not known. */
  enabled?: boolean
  /** A request is in flight. */
  busy: boolean
  error?: string
}

export interface WiderSearchSession {
  load: () => Promise<void>
  /** Resolves true once the server has stored the agreement. */
  grant: () => Promise<boolean>
  /** Resolves true once the server has removed the agreement. */
  revoke: () => Promise<boolean>
  /** Ignores every later answer: the account changed or the screen closed. */
  stop: () => void
}

export interface WiderSearchProps {
  /** Runs after the wider search was turned on. */
  onGranted: () => void
}

export interface WiderSearchCardProps {
  state: WiderSearchState
  onTurnOn: () => void
  onTurnOff: () => void
  onRetry: () => void
}

export interface ConsentSheetProps {
  onAccept: () => void
  onClose: () => void
}
