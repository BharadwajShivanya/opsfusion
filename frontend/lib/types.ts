/**
 * Shared UI types.
 *
 * Backend (API) types live in lib/api/kubernetes.ts and components/live/api.ts.
 * These are the presentation-level types used by tables and status badges.
 */

/** Pod / workload status as shown in the Workloads table and StatusBadge. */
export type ResourceStatus =
  | "Running"
  | "Pending"
  | "Succeeded"
  | "Failed"
  | "Unknown"
  | "Evicted"
  | "OOMKilled"
  | "Completed"
  | "Error"
  | "CrashLoopBackOff"
  | "ImagePullBackOff"
  | "ErrImagePull"
  | "InvalidImageName"
  | "CreateContainerConfigError"
  | "CreateContainerError"
  | "ContainerCreating"
  | "Terminating"
  | (string & {}) // any other reason the Kubernetes API reports

export type WorkloadType = "Pod" | "Deployment" | "StatefulSet" | "DaemonSet"

export type Workload = {
  id: string
  name: string
  namespace: string
  type: WorkloadType
  status: ResourceStatus
  /** "ready/total", e.g. "1/2" */
  ready: string
  restarts: number
  age: string
  node: string
}

export type IncidentSeverity = "critical" | "high" | "medium" | "low" | "warning" | "info" | "unknown" | (string & {})
export type IncidentStatus = "open" | "investigating" | "resolved" | (string & {})
export type ClusterStatus = "connected" | "degraded" | "disconnected" | (string & {})
export type RecommendationStatus = "pending" | "approved" | "dismissed" | "informational" | (string & {})
export type AuditResult = "pending" | "success" | "failed" | "denied" | "error" | (string & {})
