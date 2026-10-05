"use client"

import { useState } from "react"
import { CheckCircle2, HardDrive, Plus, ShieldCheck, Upload } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { EmptyState } from "@/components/empty-state"
import { ErrorState } from "@/components/common/error-state"
import { MetricCardSkeleton } from "@/components/common/loading-skeleton"
import { PageHeader } from "@/components/page-header"
import { StatusBadge } from "@/components/status-badge"
import { ApiError, apiPost, type ClusterConnection } from "@/lib/api/kubernetes"
import { useKubernetesData } from "@/lib/hooks/use-kubernetes-data"

export default function ClustersPage() {
  const { data, loading, error, retry } = useKubernetesData<ClusterConnection>("/clusters/current")
  const [dialogOpen, setDialogOpen] = useState(false)
  const [file, setFile] = useState<File | null>(null)
  const [connecting, setConnecting] = useState(false)
  const [connectError, setConnectError] = useState("")
  const [justConnected, setJustConnected] = useState<ClusterConnection | null>(null)
  const cluster = justConnected ?? data

  async function connect() {
    if (!file) return
    setConnecting(true)
    setConnectError("")
    try {
      const connected = await apiPost<ClusterConnection>("/clusters/connect", {
        name: file.name.replace(/\.ya?ml$/i, ""),
        kubeconfig: await file.text(),
      })
      setJustConnected(connected)
      setFile(null)
      setDialogOpen(false)
      retry()
    } catch (reason) {
      setConnectError(reason instanceof ApiError ? `${reason.message} (${reason.code})` : "Unable to connect to this cluster.")
    } finally {
      setConnecting(false)
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <PageHeader title="Kubernetes Cluster" description="Connect and inspect the active Kubernetes cluster session." />
        <Button onClick={() => setDialogOpen(true)} className="gap-2 bg-emerald-600 text-white hover:bg-emerald-500">
          <Plus className="size-4" /> Connect Cluster
        </Button>
      </div>

      {loading && !cluster ? (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 4 }).map((_, index) => <MetricCardSkeleton key={index} />)}
        </div>
      ) : error?.code === "NO_CLUSTER_CONNECTED" && !cluster ? (
        <EmptyState
          icon={HardDrive}
          title="No cluster connected"
          description="Upload a kubeconfig to start a live read-only cluster session."
          action={<Button onClick={() => setDialogOpen(true)}>Connect a cluster</Button>}
        />
      ) : error && !cluster ? (
        <ErrorState message={error.message} code={error.code} onRetry={retry} />
      ) : cluster ? (
        <div className="space-y-4">
          {error && <ErrorState title="Cluster connection lost" message={error.message} code={error.code} onRetry={retry} />}
          <Card className="border-emerald-500/30 bg-emerald-950/5 p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <HardDrive className="size-4 text-emerald-400" />
                  <h2 className="font-mono text-sm font-semibold">{cluster.name}</h2>
                  <StatusBadge label={cluster.status} tone="success" />
                </div>
                <p className="mt-2 text-xs text-muted-foreground">Kubernetes {cluster.version ?? "version unavailable"}</p>
              </div>
              <p className="max-w-md text-[11px] text-muted-foreground">
                The backend holds the active Kubernetes client in memory for this session. Credentials are not persisted or returned to the browser.
              </p>
            </div>
          </Card>
          <div className="grid gap-3 sm:grid-cols-3">
            <Card className="p-4"><p className="text-xs text-muted-foreground">Kubernetes version</p><p className="mt-2 font-mono text-lg">{cluster.version ?? "—"}</p></Card>
            <Card className="p-4"><p className="text-xs text-muted-foreground">Nodes</p><p className="mt-2 font-mono text-lg">{cluster.node_count}</p></Card>
            <Card className="p-4"><p className="text-xs text-muted-foreground">Namespaces</p><p className="mt-2 font-mono text-lg">{cluster.namespace_count}</p></Card>
          </div>
        </div>
      ) : null}

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <div className="flex items-center gap-2"><HardDrive className="size-4 text-emerald-400" /><DialogTitle>Connect Kubernetes Cluster</DialogTitle></div>
            <DialogDescription className="text-xs">Choose a kubeconfig with embedded credentials and certificate data.</DialogDescription>
          </DialogHeader>
          <label className="flex cursor-pointer flex-col items-center justify-center rounded-lg border border-dashed border-border/70 p-6 text-center">
            <Upload className="size-6 text-muted-foreground" />
            <span className="mt-2 text-xs font-medium">{file?.name ?? "Choose kubeconfig.yaml"}</span>
            <span className="mt-1 text-[10px] text-muted-foreground">Maximum size: 1 MB</span>
            <input type="file" accept=".yaml,.yml,application/yaml,text/yaml" className="sr-only" onChange={(event) => setFile(event.target.files?.[0] ?? null)} />
          </label>
          <div className="flex items-start gap-2 rounded-md border border-border/60 bg-muted/20 p-2.5 text-[11px] text-muted-foreground">
            <ShieldCheck className="mt-0.5 size-4 shrink-0 text-emerald-400" />
            <p>Credentials remain in backend memory for the active session only. They are never returned to the frontend or sent to an LLM.</p>
          </div>
          {connectError && <p role="alert" className="text-xs text-red-400">{connectError}</p>}
          <DialogFooter>
            <Button variant="outline" onClick={() => setDialogOpen(false)}>Cancel</Button>
            <Button disabled={!file || connecting} onClick={connect} className="bg-emerald-600 text-white hover:bg-emerald-500">
              {connecting ? "Connecting…" : "Connect & Validate"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
