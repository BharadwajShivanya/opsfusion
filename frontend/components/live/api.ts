"use client"

/**
 * Typed client for the live (non-mock) OpsFusion pages.
 * All calls go through the allowlisted proxy at /api/opsfusion/*.
 * Kept outside lib/ on purpose so it never collides with existing lib files.
 */

import { useCallback, useEffect, useRef, useState } from "react"

// ----------------------------------------------------------------- backend types
export type Severity = "critical" | "high" | "medium" | "low" | "info" | "unknown"
export type RemediationKind = "delete_pod" | "restart_deployment"

export type TraceStep = {
  step: number
  round: number
  tool: string
  arguments: Record<string, unknown>
  ok: boolean
  observation_id: string | null
  error_code: string | null
  duration_ms: number
}

export type Fact = { observation_id: string; tool: string; path: string; value: unknown }

export type Proposal = {
  action: RemediationKind
  namespace: string
  resource_name: string
  target_resource: string
  reason: string
  risk_level: "low" | "medium" | "high"
  expected_outcome: string
}

export type FailureMode = "unready_running" | "crash_loop" | "image_or_config" | "pending" | "healthy" | "unknown"

export type InvestigationResult = {
  severity: Severity
  root_cause: { classification: "INFERENCE" | "UNKNOWN"; summary: string }
  evidence: { facts: Fact[]; inferences: string[] }
  recommendation: string
  confidence: number
  suggested_action: string
  affected_resource: { kind: string; namespace: string | null; name: string } | null
  trace: TraceStep[]
  rounds: number
  /** Facts the model cited that the server could not verify; removed from the answer (FR-3.3). */
  rejected_facts: { observation_id: string | null; tool: string | null; path: string; reason: string }[]
  /** How many times the model was asked to fix an invalid answer. */
  corrections: number
  cluster_name: string
  elapsed_ms: number
  proposal: Proposal | null
  /** Why nothing was proposed (e.g. CrashLoopBackOff: a restart would not help). */
  proposal_note: string | null
  failure_mode: FailureMode
  incident_id: string | null
  recommendation_id: string | null
  action_id: string | null
}

export type RemediationResult = {
  status: "SUCCESS" | "FAILED"
  verified: boolean
  verification: string
  resource: string
  action: RemediationKind
  approved_by: string
  action_id: string | null
  audit_correlation_id: string | null
}

export type ActionRecord = {
  id: string
  cluster_id: string
  incident_id: string | null
  title: string
  action_type: RemediationKind
  target_resource: string
  namespace: string
  requested_by: string
  approved_by: string | null
  approved_at: string | null
  status: string
  verification_status: string
  details: string | null
  created_at: string
  updated_at: string
}

export type AuditRecord = {
  id: string
  timestamp: string
  cluster_id: string | null
  actor: string
  actor_type: string
  action: string
  resource: string
  result: "pending" | "success" | "failed" | "denied" | "error" | string
  details: string | null
  extra_metadata: string | null
}

export type IncidentRecord = {
  id: string
  cluster_id: string
  severity: string
  status: string
  issue: string
  resource_type: string
  resource_name: string
  namespace: string
  detected_at: string
  root_cause_analysis: string | null
  recommended_action: string | null
}

export type RecommendationRecord = {
  id: string
  incident_id: string | null
  cluster_id: string
  issue: string
  root_cause: string
  recommendation: string
  confidence: number
  risk_level: string
  status: string
  target_resource: string
  namespace: string
  action_type: string
  created_at: string
}

// ------------------------------------------------------------------- fetch layer
export class BackendError extends Error {
  constructor(public code: string, message: string, public status: number) {
    super(message)
  }
}

export async function backend<T>(path: string, init?: { method?: "GET" | "POST"; body?: unknown }): Promise<T> {
  let response: Response
  try {
    response = await fetch(`/api/opsfusion/${path}`, {
      method: init?.method ?? "GET",
      headers: { "Content-Type": "application/json" },
      body: init?.body === undefined ? undefined : JSON.stringify(init.body),
      cache: "no-store",
    })
  } catch {
    throw new BackendError("NETWORK_ERROR", "The OpsFusion server could not be reached.", 0)
  }
  const text = await response.text()
  let payload: unknown = null
  try {
    payload = text ? JSON.parse(text) : null
  } catch {
    payload = null
  }
  if (!response.ok) {
    const error = (payload as { error?: { code?: string; message?: string } } | null)?.error
    throw new BackendError(error?.code ?? `HTTP_${response.status}`, error?.message ?? "The request failed.", response.status)
  }
  return payload as T
}

/** Load a backend resource with loading/error/retry state (NFR-REL-2). */
export function useBackend<T>(path: string) {
  const [data, setData] = useState<T | null>(null)
  const [error, setError] = useState<BackendError | null>(null)
  const [loading, setLoading] = useState(true)
  const request = useRef(0)

  const fetchInto = useCallback(
    (id: number) =>
      backend<T>(path)
        .then((result) => {
          if (id === request.current) {
            setData(result)
            setError(null)
          }
        })
        .catch((err: unknown) => {
          if (id === request.current) setError(err instanceof BackendError ? err : new BackendError("UNKNOWN", String(err), 0))
        })
        .finally(() => {
          if (id === request.current) setLoading(false)
        }),
    [path],
  )

  useEffect(() => {
    void fetchInto(++request.current)
  }, [fetchInto])

  const reload = useCallback(() => {
    setLoading(true)
    setError(null)
    return fetchInto(++request.current)
  }, [fetchInto])

  return { data, error, loading, reload }
}

// ---------------------------------------------------------------------- helpers
export function severityTone(severity: string): "danger" | "warning" | "info" | "muted" {
  if (severity === "critical" || severity === "high") return "danger"
  if (severity === "medium" || severity === "warning") return "warning"
  if (severity === "low" || severity === "info") return "info"
  return "muted"
}

export function statusTone(status: string): "success" | "warning" | "danger" | "info" | "muted" {
  if (["success", "completed", "resolved", "verified_healthy", "approved", "connected"].includes(status)) return "success"
  if (["pending", "pending_approval", "executing", "open", "investigating"].includes(status)) return "warning"
  if (["failed", "error", "denied", "verification_failed"].includes(status)) return "danger"
  if (status === "informational") return "info"
  return "muted"
}

export function formatTime(value: string | null | undefined): string {
  if (!value) return "-"
  // The backend stores UTC; SQLite drops the offset, so treat naive values as UTC.
  const iso = /[zZ]|[+-]\d\d:?\d\d$/.test(value) ? value : `${value}Z`
  const date = new Date(iso)
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString()
}

export function label(value: string): string {
  return value.replace(/_/g, " ").toUpperCase()
}
