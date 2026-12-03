import { useSyncExternalStore } from 'react'
import type { AppState, AppStateStore } from './appState.model'

/** Subscribes a component to one stored slice of `AppStateStore` without allocating new objects. */
export function useAppSelector<T>(store: AppStateStore, selector: (state: AppState) => T): T {
  return useSyncExternalStore(
    store.subscribe,
    () => selector(store.getSnapshot()),
    () => selector(store.getSnapshot()),
  )
}
