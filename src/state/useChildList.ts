import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { ChildProfile } from '../domain/children.model'
import { childListActions, LOAD_FAILED_MESSAGE } from './childList'
import type { ChildList, ChildListHooks, ChildListPort } from './childList.model'

/** The babies from the shared store; the first one is always `primary`, built from the shared settings. */
export function useChildList(port: ChildListPort, primary: ChildProfile, hooks: ChildListHooks): ChildList {
  const [stored, setStored] = useState<ChildProfile[]>([])
  const [loaded, setLoaded] = useState(false)
  const onErrorRef = useRef(hooks.onError)
  useEffect(() => {
    onErrorRef.current = hooks.onError
  })

  // The store's first entry is the primary baby passed in; the list keeps the live one from the settings instead.
  const reload = useCallback(async () => {
    const [, ...others] = await port.listChildren(primary)
    setStored(others)
  }, [port, primary])

  useEffect(() => {
    let live = true
    port.listChildren(primary).then(
      ([, ...others]) => {
        if (!live) return
        setStored(others)
        setLoaded(true)
      },
      () => {
        if (!live) return
        setLoaded(true)
        onErrorRef.current(LOAD_FAILED_MESSAGE)
      },
    )
    return () => {
      live = false
    }
  }, [port, primary])

  const children = useMemo(() => [primary, ...stored], [primary, stored])
  return { children, loaded, reload, ...childListActions(port, hooks, reload) }
}
