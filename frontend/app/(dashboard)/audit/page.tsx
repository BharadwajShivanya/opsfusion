"use client"

import { useMemo, useState } from "react"
import { Download } from "lucide-react"
import { Button } from "@/components/ui/button"
import { PageHeader } from "@/components/page-header"
import { StatusBadge } from "@/components/status-badge"
import { LiveTable, type Column } from "@/components/live/live-table"
import { formatTime, label, statusTone, useBackend, type AuditRecord } from "@/components/live/api"

const RESULTS = ["all", "pending", "success", "failed", "denied", "error"] as const

function correlation(record: AuditRecord): string | null {
  try {
    const meta = JSON.parse(record.extra_metadata ?? "{}") as { correlation_id?: string }
    return meta.correlation_id ?? null
  } catch {
    return null
  }
}

export default function AuditPage() {
  const [actor, setActor] = useState("")
  const [result, setResult] = useState<(typeof RESULTS)[number]>("all")
  const query = actor.trim() ? `audit?limit=500&actor=${encodeURIComponent(actor.trim())}` : "audit?limit=500"
  const audit = useBackend<AuditRecord[]>(query)

  const rows = useMemo(
    () => audit.data?.filter((row) => result === "all" || row.result === result) ?? null,
    [audit.data, result],
  )

  const exportJson = () => {
    const blob = new Blob([JSON.stringify(rows ?? [], null, 2)], { type: "application/json" })
    const url = URL.createObjectURL(blob)
    const link = document.createElement("a")
    link.href = url
    link.download = `opsfusion-audit-${new Date().toISOString().slice(0, 19)}.json`
    link.click()
    URL.revokeObjectURL(url)
  }

  const columns: Column<AuditRecord>[] = [
    { header: "Timestamp (local)", cell: (row) => <span className="whitespace-nowrap font-mono">{formatTime(row.timestamp)}</span> },
    { header: "Actor", cell: (row) => <span>{row.actor} <span className="text-muted-foreground">({row.actor_type})</span></span> },
    { header: "Action", cell: (row) => <span className="font-mono">{row.action}</span> },
    { header: "Resource", cell: (row) => <span className="font-mono">{row.resource}</span> },
    { header: "Result", cell: (row) => <StatusBadge label={label(row.result)} tone={statusTone(row.result)} /> },
    { header: "Details", cell: (row) => <span className="text-muted-foreground">{row.details ?? "-"}</span> },
    { header: "Correlation", cell: (row) => <span className="font-mono text-[10px] text-muted-foreground">{correlation(row)?.slice(0, 8) ?? "-"}</span> },
  ]

  return (
    <div className="space-y-5">
      <PageHeader
        title="Immutable Audit Log"
        description="Append-only record of cluster connections, investigations and every remediation attempt. A remediation writes a 'pending' row before touching the cluster and a final row afterwards, linked by a correlation id."
      />
      <LiveTable
        title="Audit entries"
        rows={rows}
        columns={columns}
        rowKey={(row) => row.id}
        loading={audit.loading}
        error={audit.error}
        onRetry={audit.reload}
        emptyTitle="No audit entries"
        emptyDescription="Connect a cluster or run an investigation to create the first records."
        toolbar={
          <>
            <input
              value={actor}
              onChange={(event) => setActor(event.target.value)}
              placeholder="filter by actor"
              className="h-8 rounded-md border border-border bg-background px-2 text-xs outline-none focus:border-primary"
            />
            <select
              value={result}
              onChange={(event) => setResult(event.target.value as (typeof RESULTS)[number])}
              className="h-8 rounded-md border border-border bg-background px-2 text-xs"
            >
              {RESULTS.map((item) => <option key={item} value={item}>{item}</option>)}
            </select>
            <Button size="sm" variant="outline" className="gap-1.5" onClick={exportJson} disabled={!rows?.length}>
              <Download className="size-3.5" />Export JSON
            </Button>
          </>
        }
      />
    </div>
  )
}
