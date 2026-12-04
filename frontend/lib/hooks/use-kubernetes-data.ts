"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import { ApiError, apiGet } from "@/lib/api/kubernetes"

/** Window event that the top bar's Refresh button dispatches. */
export const REFRESH_EVENT = "opsfusion:refresh"

type Options = {
  /** Auto-refresh interval in ms. Default 30s; 0 disables polling. */
  refreshInterval?: number
}

export type KubernetesDataState<T> = {
  data: T | null
  loading: boolean
  error: ApiError | null
  retry: () => void
}

/**
 * Load a live Kubernetes endpoint (e.g. "/clusters/overview").
 *
 * - keeps the last good data when a refresh fails (pages show "refresh failed" on top of it)
 * - clears data when the backend says NO_CLUSTER_CONNECTED
 * - refreshes on an interval, when the tab becomes visible, and on the global refresh event
 */
export function useKubernetesData<T>(path: string, options: Options = {}): KubernetesDataState<T> {
  const { refreshInterval = 30_000 } = options
  const [data, setData] = useState<T | null>(null)
  const [error, setError] = useState<ApiError | null>(null)
  const [loading, setLoading] = useState(true)
  const requestId = useRef(0)
  const controller = useRef<AbortController | null>(null)

  const load = useCallback(() => {
    const id = ++requestId.current
    controller.current?.abort()
    const abort = new AbortController()
    controller.current = abort
    return apiGet<T>(path, abort.signal)
      .then((result) => {
        if (id !== requestId.current) return
        setData(result)
        setError(null)
      })
      .catch((reason: unknown) => {
        if (id !== requestId.current || abort.signal.aborted) return
        const apiError = reason instanceof ApiError ? reason : new ApiError("UNKNOWN_ERROR", String(reason), 0)
        if (apiError.code === "NO_CLUSTER_CONNECTED") setData(null)
        setError(apiError)
      })
      .finally(() => {
        if (id === requestId.current) setLoading(false)
      })
  }, [path])

  const retry = useCallback(() => {
    setLoading(true)
    void load()
  }, [load])

  useEffect(() => {
    void load()
    const onRefresh = () => void load()
    const onVisible = () => {
      if (document.visibilityState === "visible") void load()
    }
    window.addEventListener(REFRESH_EVENT, onRefresh)
    document.addEventListener("visibilitychange", onVisible)
    const timer = refreshInterval > 0 ? window.setInterval(() => {
      if (document.visibilityState === "visible") void load()
    }, refreshInterval) : undefined
    return () => {
      window.removeEventListener(REFRESH_EVENT, onRefresh)
      document.removeEventListener("visibilitychange", onVisible)
      if (timer) window.clearInterval(timer)
      controller.current?.abort()
    }
  }, [load, refreshInterval])

  return { data, loading, error, retry }
}
