/**
 * Browser-side client for the live Kubernetes endpoints.
 *
 * Browser -> /api/kubernetes/<path> (Next.js route) -> backend /api/v1/<path>
 * The kubeconfig and all cluster credentials stay on the backend.
 */

// ------------------------------------------------------------ backend response types
// These mirror backend/app/schemas/*.py. Keep them in sync when the API changes.

export type ClusterConnection = {
  id?: string | null
  name: string
  status: string
  version: string | null
  node_count: number
  namespace_count: number
}

export type KubernetesEvent = {
  name: string
  namespace: string | null
  involved_kind: string | null
  involved_name: string | null
  type: string | null
  reason: string | null
  message: string
  count: number
  event_time: string | null
}

export type ClusterOverview = {
  name: string
  status: string
  health: "Healthy" | "Degraded" | "Unhealthy" | (string & {})
  kubernetes_version: string | null
  node_count: number
  ready_node_count: number
  namespace_count: number
  total_pods: number
  unhealthy_pod_count: number
  recent_events: KubernetesEvent[]
}

export type KubernetesContainer = {
  name: string
  ready: boolean
  restart_count: number
  state: "running" | "waiting" | "terminated" | "unknown"
  reason: string | null
  /** Why the previous run ended, e.g. "OOMKilled" (useful during CrashLoopBackOff). */
  last_terminated_reason?: string | null
  last_exit_code?: number | null
}

export type KubernetesPod = {
  name: string
  namespace: string
  phase: string | null
  node_name: string | null
  start_time: string | null
  containers: KubernetesContainer[]
  container_count: number
  reason: string | null
  owner_kind?: string | null
  owner_name?: string | null
}

export type KubernetesDeployment = {
  name: string
  namespace: string
  replicas: number
  ready_replicas: number
  updated_replicas: number
  available_replicas: number
  unavailable_replicas: number
}

export type KubernetesNamespace = {
  name: string
  status: string | null
  created_at: string | null
}

export type WorkloadsResponse = {
  namespaces: KubernetesNamespace[]
  pods: KubernetesPod[]
  deployments: KubernetesDeployment[]
}

// -------------------------------------------------------------------- fetch layer
/** Machine-readable error from the backend's `{ error: { code, message } }` envelope. */
export class ApiError extends Error {
  readonly code: string
  readonly status: number

  constructor(code: string, message: string, status: number) {
    super(message)
    this.name = "ApiError"
    this.code = code
    this.status = status
  }
}

const BASE = "/api/kubernetes"

async function parse<T>(response: Response): Promise<T> {
  const text = await response.text()
  let payload: unknown = null
  try {
    payload = text ? JSON.parse(text) : null
  } catch {
    payload = null
  }
  if (!response.ok) {
    const error = (payload as { error?: { code?: string; message?: string } } | null)?.error
    throw new ApiError(
      error?.code ?? `HTTP_${response.status}`,
      error?.message ?? `Request failed with status ${response.status}.`,
      response.status,
    )
  }
  return payload as T
}

async function request<T>(path: string, init: RequestInit): Promise<T> {
  let response: Response
  try {
    response = await fetch(`${BASE}${path}`, { cache: "no-store", ...init })
  } catch {
    throw new ApiError("NETWORK_ERROR", "The OpsFusion server could not be reached.", 0)
  }
  return parse<T>(response)
}

/** GET a live endpoint, e.g. apiGet<ClusterOverview>("/clusters/overview"). */
export function apiGet<T>(path: string, signal?: AbortSignal): Promise<T> {
  return request<T>(path, { method: "GET", signal })
}

/** POST JSON, e.g. apiPost<ClusterConnection>("/clusters/connect", { kubeconfig }). */
export function apiPost<T>(path: string, body: unknown): Promise<T> {
  return request<T>(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  })
}
