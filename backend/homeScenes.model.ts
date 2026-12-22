import type { z } from 'zod'
import type { HomeRequest } from './homeScenes.js'

export type HomeRequestBody = z.infer<typeof HomeRequest>

/** What a scene does when Google Home activates it. */
type SceneAction = { said: string } | { repeat: 'bottle' } | { undo: true }

export interface Scene {
  id: string
  name: string
  nicknames: string[]
  action: SceneAction
}

export interface CommandResult {
  ids: string[]
  status: 'SUCCESS' | 'ERROR'
  states?: { online: boolean }
  errorCode?: string
}
