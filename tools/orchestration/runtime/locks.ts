export class ResourceLockManager {
  private readonly held = new Set<string>()

  acquire(resources: readonly string[]): () => void {
    for (const r of resources) {
      if (this.held.has(r)) {
        throw new Error(`Resource "${r}" is already locked`)
      }
    }
    for (const r of resources) this.held.add(r)
    return () => {
      for (const r of resources) this.held.delete(r)
    }
  }
}

export async function withTimeout<T>(timeoutMs: number, run: (signal: AbortSignal) => Promise<T>): Promise<T> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(new Error(`Timed out after ${timeoutMs}ms`)), timeoutMs)
  try {
    return await run(controller.signal)
  } finally {
    clearTimeout(timer)
  }
}
