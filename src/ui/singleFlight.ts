/** Runs a task unless the previous one is still pending. */
export function singleFlight() {
  let pending = false
  return async (task: () => Promise<unknown>): Promise<void> => {
    if (pending) return
    pending = true
    try {
      await task()
    } finally {
      pending = false
    }
  }
}
