/** Runs one step per item, each only after the one before finished; the first failure stops the rest. */
export async function inOrder<T>(items: Iterable<T>, step: (item: T) => Promise<unknown>): Promise<void> {
  await [...items].reduce<Promise<unknown>>((done, item) => done.then(() => step(item)), Promise.resolve())
}
