"use client"

import { useSyncExternalStore } from "react"

const subscribe = () => () => {}

/** True only in the browser, after hydration. Use to guard client-only widgets like charts. */
export function useMounted(): boolean {
  return useSyncExternalStore(subscribe, () => true, () => false)
}
