import type { DomainPack } from '../core/pack.model.ts'
import { compileAntigravity } from './antigravity.ts'
import { compileClaudeCode } from './claude-code.ts'
import type { CompileOptions, CompileResult, DriftEntry, DriftResult, HarnessTarget } from './compiler.model.ts'
import { compileGenericMarkdown } from './generic-markdown.ts'

export function compilePack(pack: DomainPack, target: HarnessTarget, options?: CompileOptions): CompileResult {
  switch (target) {
    case 'claude-code':
      return compileClaudeCode(pack, options)
    case 'antigravity':
      return compileAntigravity(pack, options)
    case 'generic-markdown':
      return compileGenericMarkdown(pack, options)
  }
}

/** Checks whether compiled harness files match what is currently on disk. */
export async function checkDrift(
  compiled: CompileResult,
  readExisting: (relativePath: string) => Promise<string | undefined>,
): Promise<DriftResult> {
  const checks = await Promise.all(
    compiled.files.map(async (file): Promise<DriftEntry | undefined> => {
      const current = await readExisting(file.path)
      if (current === undefined) return { path: file.path, status: 'missing' }
      if (current.replaceAll('\r\n', '\n') !== file.content.replaceAll('\r\n', '\n')) {
        return { path: file.path, status: 'changed' }
      }
      return undefined
    }),
  )
  const drifted = checks.filter((entry): entry is DriftEntry => entry !== undefined)
  return { ok: drifted.length === 0, drifted }
}
