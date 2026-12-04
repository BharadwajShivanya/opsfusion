import { cn } from "@/lib/utils"
import type {
  AuditResult,
  ClusterStatus,
  IncidentSeverity,
  IncidentStatus,
  RecommendationStatus,
  ResourceStatus,
} from "@/lib/types"

type StatusTone =
  | "success"
  | "warning"
  | "danger"
  | "info"
  | "muted"
  | "purple"

type StatusBadgeProps = {
  label: string
  tone?: StatusTone
  pulsing?: boolean
  className?: string
}

const toneStyles: Record<StatusTone, { badge: string; dot: string }> = {
  success: {
    badge: "border-emerald-500/20 bg-emerald-500/10 text-emerald-400",
    dot: "bg-emerald-400",
  },
  warning: {
    badge: "border-amber-500/20 bg-amber-500/10 text-amber-400",
    dot: "bg-amber-400",
  },
  danger: {
    badge: "border-red-500/25 bg-red-500/10 text-red-400",
    dot: "bg-red-400",
  },
  info: {
    badge: "border-sky-500/20 bg-sky-500/10 text-sky-400",
    dot: "bg-sky-400",
  },
  purple: {
    badge: "border-purple-500/20 bg-purple-500/10 text-purple-400",
    dot: "bg-purple-400",
  },
  muted: {
    badge: "border-border/60 bg-muted/40 text-muted-foreground",
    dot: "bg-zinc-500",
  },
}

export function StatusBadge({
  label,
  tone = "muted",
  pulsing = false,
  className,
}: StatusBadgeProps) {
  const currentTone = toneStyles[tone] || toneStyles.muted

  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-sm border px-2 py-0.5 text-xs font-mono font-medium tracking-tight whitespace-nowrap select-none",
        currentTone.badge,
        className
      )}
    >
      <span
        className={cn(
          "size-1.5 rounded-full shrink-0",
          currentTone.dot,
          pulsing && "animate-pulse"
        )}
      />
      {label}
    </span>
  )
}

export function resourceStatusTone(status: ResourceStatus): StatusTone {
  switch (status) {
    case "Running":
      return "success"
    case "Pending":
      return "warning"
    case "CrashLoopBackOff":
    case "OOMKilled":
    case "Failed":
    case "Evicted":
    case "Error":
    case "ImagePullBackOff":
    case "ErrImagePull":
    case "InvalidImageName":
    case "CreateContainerConfigError":
    case "CreateContainerError":
      return "danger"
    case "Not ready":
    case "ContainerCreating":
      return "warning"
    default:
      return "muted"
  }
}

export function severityTone(severity: IncidentSeverity): StatusTone {
  switch (severity) {
    case "critical":
      return "danger"
    case "warning":
      return "warning"
    case "info":
      return "info"
    default:
      return "muted"
  }
}

export function incidentStatusTone(status: IncidentStatus): StatusTone {
  switch (status) {
    case "open":
      return "danger"
    case "investigating":
      return "warning"
    case "resolved":
      return "success"
    default:
      return "muted"
  }
}

export function clusterStatusTone(status: ClusterStatus): StatusTone {
  switch (status) {
    case "connected":
      return "success"
    case "degraded":
      return "warning"
    case "disconnected":
      return "danger"
    default:
      return "muted"
  }
}

export function recommendationStatusTone(status: RecommendationStatus): StatusTone {
  switch (status) {
    case "approved":
      return "success"
    case "dismissed":
      return "muted"
    case "pending":
      return "warning"
    default:
      return "muted"
  }
}

export function auditResultTone(result: AuditResult): StatusTone {
  switch (result) {
    case "success":
      return "success"
    case "denied":
      return "warning"
    case "error":
      return "danger"
    default:
      return "muted"
  }
}
