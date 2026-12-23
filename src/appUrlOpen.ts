import { App as CapacitorApp } from '@capacitor/app'
import type { PluginListenerHandle } from '@capacitor/core'

/** Calls `onUrl` for each deep link that opens the app, until the returned function is called. */
export function onAppUrlOpen(onUrl: (url: string) => void): () => void {
  let removed = false
  let handle: PluginListenerHandle | undefined
  void CapacitorApp.addListener('appUrlOpen', ({ url }) => onUrl(url)).then((h) => {
    if (removed) void h.remove()
    else handle = h
  })
  return () => {
    removed = true
    void handle?.remove()
  }
}
