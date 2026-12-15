"use client"

import { useSyncExternalStore } from "react"

/**
 * Pages that belong to a client but don't live under /clients/<id> (the asset
 * detail page, /assets/<id>) announce their client here so the sidebar keeps
 * showing that client's context menu instead of falling back to global nav.
 *
 * Usage (page): useEffect(() => { setContextClient(clientId); return () => setContextClient(null) }, [clientId])
 * Usage (nav):  const ctxClient = useContextClient()
 */
let current: string | null = null
const subscribers = new Set<() => void>()

export function setContextClient(id: string | null) {
  if (current === id) return
  current = id
  subscribers.forEach((fn) => fn())
}

export function useContextClient(): string | null {
  return useSyncExternalStore(
    (cb) => { subscribers.add(cb); return () => { subscribers.delete(cb) } },
    () => current,
    () => null,
  )
}
