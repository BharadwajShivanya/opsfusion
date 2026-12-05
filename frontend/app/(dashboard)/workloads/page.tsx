"use client"

import Link from "next/link"
import { AlertTriangle, Boxes, CheckCircle2, RotateCcw } from "lucide-react"
import { MetricCard } from "@/components/metric-card"
import { MetricCardSkeleton, TableSkeleton } from "@/components/common/loading-skeleton"
import { ErrorState } from "@/components/common/error-state"
import { EmptyState } from "@/components/empty-state"
import { PageHeader } from "@/components/page-header"
import { WorkloadsTable } from "@/components/workloads-table"
import { PodDistributionChart } from "@/components/charts/pod-distribution-chart"
import type { Workload } from "@/lib/types"
import type { KubernetesPod, WorkloadsResponse } from "@/lib/api/kubernetes"
import { useKubernetesData } from "@/lib/hooks/use-kubernetes-data"

function resourceAge(createdAt: string | null) {
  if (!createdAt) return "—"
  const seconds = Math.max(0, Math.floor((Date.now() - new Date(createdAt).getTime()) / 1000))
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m`
  if (seconds < 86400) return `${Math.floor(seconds / 3600)}h`
  return `${Math.floor(seconds / 86400)}d`
}

function podWorkload(pod: KubernetesPod): Workload {
  const oom = pod.containers.find((container) => container.state !== "running" && container.last_terminated_reason === "OOMKilled")
  const problem = oom ? { reason: "OOMKilled" } : pod.containers.find((container) => container.reason && container.state !== "running")
  const readyCount = pod.containers.filter((container) => container.ready).length
  return {
    id: `pod/${pod.namespace}/${pod.name}`,
    name: pod.name,
    namespace: pod.namespace,
    type: "Pod",
    status: (problem?.reason ?? pod.reason ?? pod.phase ?? "Unknown") as Workload["status"],
    ready: `${readyCount}/${pod.container_count}`,
    restarts: pod.containers.reduce((count, container) => count + container.restart_count, 0),
    age: resourceAge(pod.start_time),
    node: pod.node_name ?? "—",
  }
}

function toWorkloads(response: WorkloadsResponse): Workload[] {
  return [
    ...response.pods.map(podWorkload),
    ...response.deployments.map((deployment) => ({
      id: `deployment/${deployment.namespace}/${deployment.name}`,
      name: deployment.name,
      namespace: deployment.namespace,
      type: "Deployment" as const,
      status: deployment.ready_replicas === deployment.replicas ? "Running" as const : "Pending" as const,
      ready: `${deployment.ready_replicas}/${deployment.replicas}`,
      restarts: 0,
      age: "—",
      node: "—",
    })),
  ]
}

export default function WorkloadsPage() {
  const { data, loading, error, retry } = useKubernetesData<WorkloadsResponse>("/clusters/workloads")
  const workloads = data ? toWorkloads(data) : []
  const pods = data?.pods ?? []
  const unhealthy = pods.filter((pod) =>
    ["Pending", "Failed", "Unknown"].includes(pod.phase ?? "Unknown") ||
    pod.containers.some((container) => !container.ready || (container.reason && container.state !== "running")),
  )
  const restartCount = pods.reduce((total, pod) => total + pod.containers.reduce((count, container) => count + container.restart_count, 0), 0)
  const unavailableDeployments = data?.deployments.filter((deployment) => deployment.ready_replicas < deployment.replicas).length ?? 0

  return (
    <div className="space-y-6">
      <PageHeader title="Kubernetes Workloads" description={data ? `${data.namespaces.length} namespaces · ${pods.length} pods · ${data.deployments.length} deployments` : "Live pods, deployments, namespace status, and container restarts."} />
      {loading && !data ? (
        <>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">{Array.from({ length: 4 }).map((_, index) => <MetricCardSkeleton key={index} />)}</div>
          <TableSkeleton rows={6} columns={8} />
        </>
      ) : error?.code === "NO_CLUSTER_CONNECTED" && !data ? (
        <EmptyState title="No cluster connected" description="Connect a cluster to load real workloads and namespaces." action={<Link href="/clusters" className="text-sm text-emerald-400 hover:underline">Connect a cluster</Link>} />
      ) : error && !data ? (
        <ErrorState message={error.message} code={error.code} onRetry={retry} />
      ) : data ? (
        <>
          {error && <ErrorState title="Live refresh failed" message={error.message} code={error.code} onRetry={retry} />}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <MetricCard label="Pods" value={pods.length} icon={Boxes} />
            <MetricCard label="Unhealthy pods" value={unhealthy.length} hint="pending, failed, or not ready" icon={AlertTriangle} tone={unhealthy.length ? "danger" : "success"} />
            <MetricCard label="Deployments" value={data.deployments.length} hint={`${unavailableDeployments} not fully available`} icon={CheckCircle2} tone={unavailableDeployments ? "warning" : "success"} />
            <MetricCard label="Container restarts" value={restartCount} icon={RotateCcw} tone={restartCount ? "warning" : "success"} />
          </div>
          {pods.length > 0 && <PodDistributionChart pods={pods} />}
          {workloads.length === 0 ? (
            <EmptyState title="No workloads found" description="The connected cluster returned no pods or deployments." />
          ) : (
            <WorkloadsTable workloads={workloads} namespaces={data.namespaces.map((namespace) => namespace.name)} />
          )}
        </>
      ) : <TableSkeleton rows={4} columns={8} />}
    </div>
  )
}
