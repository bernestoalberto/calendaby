import type { OpenPgDb } from './memory/db.ts'
import type { EmbedFn } from './memory/postgres-store.ts'

export type CliIo = {
  readFile: (path: string) => Promise<string>
  writeFile?: (path: string, content: string) => Promise<void>
  readStdin?: () => Promise<string>
  env?: Readonly<Record<string, string | undefined>>
  openDb?: (url: string, namespace: string, agent: string, expectedLogin: string) => Promise<OpenPgDb>
  embed?: EmbedFn
}

export type CliResult = {
  code: 0 | 1 | 2
  output: string
}
