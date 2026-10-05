"use client"

import Link from "next/link"
import { Activity, AlertTriangle, Boxes, HardDrive, Server } from "lucide-react"
import { MetricCard } from "@/components/metric-card"
import { MetricCardSkeleton, TableSkeleton } from "@/components/common/loading-skeleton"
import { ErrorState } from "@/components/common/error-state"
import { EmptyState } from "@/components/empty-state"
import { PageHeader } from "@/components/page-header"
import { Card } from "@/components/ui/card"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import type { ClusterOverview } from "@/lib/api/kubernetes"
import { useKubernetesData } from "@/lib/hooks/use-kubernetes-data"

function age(value: string | null) {
  if (!value) return "—"
  const seconds = Math.max(0, Math.floor((Date.now() - new Date(value).getTime()) / 1000))
  if (seconds < 60) return `${seconds}s`
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m`
  if (seconds < 86400) return `${Math.floor(seconds / 3600)}h`
  return `${Math.floor(seconds / 86400)}d`
}

export default function OverviewPage() {
  const { data, loading, error, retry } = useKubernetesData<ClusterOverview>("/clusters/overview")

  return (
    <div className="space-y-6">
      <PageHeader title="Cluster Overview" description={data ? `Live Kubernetes telemetry for ${data.name}.` : "Live Kubernetes cluster health and workload telemetry."} />

      {loading && !data ? (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
          {Array.from({ length: 6 }).map((_, index) => <MetricCardSkeleton key={index} />)}
        </div>
      ) : error?.code === "NO_CLUSTER_CONNECTED" && !data ? (
        <EmptyState title="No cluster connected" description="Connect a Kubernetes cluster to load real health, workload, and event data." action={<Link href="/clusters" className="text-sm text-emerald-400 hover:underline">Connect a cluster</Link>} />
      ) : error && !data ? (
        <ErrorState message={error.message} code={error.code} onRetry={retry} />
      ) : data ? (
        <>
          {error && <ErrorState title="Live refresh failed" message={error.message} code={error.code} onRetry={retry} />}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
            <MetricCard label="Cluster health" value={data.health} hint={data.status} icon={HardDrive} tone={data.health === "Healthy" ? "success" : "warning"} subtext={data.name} />
            <MetricCard label="Kubernetes" value={data.kubernetes_version ?? "Unknown"} icon={Activity} tone="info" subtext="API server version" />
            <MetricCard label="Nodes ready" value={`${data.ready_node_count}/${data.node_count}`} icon={Server} tone={data.ready_node_count === data.node_count ? "success" : "warning"} />
            <MetricCard label="Namespaces" value={data.namespace_count} icon={Boxes} />
            <MetricCard label="Total pods" value={data.total_pods} icon={Boxes} />
            <MetricCard label="Unhealthy pods" value={data.unhealthy_pod_count} icon={AlertTriangle} tone={data.unhealthy_pod_count ? "danger" : "success"} />
          </div>

          <section className="space-y-3">
            <div>
              <h2 className="text-sm font-semibold">Recent Kubernetes Events</h2>
              <p className="text-xs text-muted-foreground">Live events returned by the Kubernetes API.</p>
            </div>
            {data.recent_events.length === 0 ? (
              <EmptyState title="No recent events" description="The Kubernetes API returned no events for this cluster." />
            ) : (
              <Card className="overflow-hidden border-border/70 bg-card/50">
                <Table>
                  <TableHeader className="bg-muted/30"><TableRow><TableHead>Type</TableHead><TableHead>Reason</TableHead><TableHead>Object</TableHead><TableHead>Namespace</TableHead><TableHead>Message</TableHead><TableHead className="text-right">Age</TableHead></TableRow></TableHeader>
                  <TableBody>
                    {data.recent_events.map((event) => (
                      <TableRow key={`${event.namespace}-${event.name}`}>
                        <TableCell><span className={event.type === "Warning" ? "text-amber-400" : "text-emerald-400"}>{event.type ?? "Unknown"}</span></TableCell>
                        <TableCell className="font-mono text-xs">{event.reason ?? "—"}</TableCell>
                        <TableCell className="font-mono text-xs">{event.involved_kind ?? "Resource"}/{event.involved_name ?? "—"}</TableCell>
                        <TableCell className="font-mono text-xs text-muted-foreground">{event.namespace ?? "—"}</TableCell>
                        <TableCell className="max-w-sm truncate text-xs text-muted-foreground" title={event.message}>{event.message}</TableCell>
                        <TableCell className="text-right font-mono text-xs text-muted-foreground">{age(event.event_time)}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </Card>
            )}
          </section>
        </>
      ) : <TableSkeleton rows={4} columns={6} />}
    </div>
  )
}
