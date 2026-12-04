"use client"

import { useState } from "react"
import { Card } from "@/components/ui/card"
import { PageHeader } from "@/components/page-header"
import { StatusBadge } from "@/components/status-badge"
import { LiveTable, type Column } from "@/components/live/live-table"
import { formatTime, label, severityTone, statusTone, useBackend, type IncidentRecord } from "@/components/live/api"

type StoredRca = {
  summary?: string
  classification?: string
  confidence?: number
  facts?: { tool: string; path: string; value: unknown }[]
  inferences?: string[]
}

function parseRca(value: string | null): StoredRca | null {
  if (!value) return null
  try {
    return JSON.parse(value) as StoredRca
  } catch {
    return { summary: value }
  }
}

export default function IncidentsPage() {
  const incidents = useBackend<IncidentRecord[]>("incidents")
  const [selected, setSelected] = useState<IncidentRecord | null>(null)
  const all = incidents.data ?? []
  const count = (status: string) => all.filter((item) => item.status === status).length
  const rca = parseRca(selected?.root_cause_analysis ?? null)

  const columns: Column<IncidentRecord>[] = [
    { header: "Detected", cell: (row) => <span className="whitespace-nowrap">{formatTime(row.detected_at)}</span> },
    { header: "Severity", cell: (row) => <StatusBadge label={row.severity.toUpperCase()} tone={severityTone(row.severity)} /> },
    { header: "Status", cell: (row) => <StatusBadge label={label(row.status)} tone={statusTone(row.status)} /> },
    {
      header: "Issue",
      cell: (row) => (
        <button type="button" className="text-left hover:underline" onClick={() => setSelected(row)}>{row.issue}</button>
      ),
    },
    { header: "Resource", cell: (row) => <span className="font-mono">{row.resource_type}/{row.resource_name}</span> },
    { header: "Namespace", cell: (row) => <span className="font-mono">{row.namespace}</span> },
    { header: "Action", cell: (row) => <span className="font-mono text-muted-foreground">{row.recommended_action ?? "-"}</span> },
  ]

  return (
    <div className="space-y-5">
      <PageHeader title="Incidents" description="Every completed AI investigation is stored as an incident with its grounded RCA (FR-5.2)." />
      <div className="grid gap-3 sm:grid-cols-3">
        {(["open", "investigating", "resolved"] as const).map((status) => (
          <Card key={status} className="rounded-lg border border-border/80 bg-card/70 p-4">
            <div className="text-[11px] uppercase tracking-wide text-muted-foreground">{status}</div>
            <div className="mt-1 text-2xl font-semibold">{incidents.data ? count(status) : "-"}</div>
          </Card>
        ))}
      </div>
      <LiveTable
        title="All incidents"
        rows={incidents.data}
        columns={columns}
        rowKey={(row) => row.id}
        loading={incidents.loading}
        error={incidents.error}
        onRetry={incidents.reload}
        emptyTitle="No incidents yet"
        emptyDescription="Run an investigation from the AI Investigation Cockpit."
      />
      {selected && (
        <Card className="space-y-3 rounded-lg border border-border/80 bg-card/70 p-4">
          <div className="flex items-center gap-2">
            <h2 className="mr-auto text-sm font-semibold">{selected.issue}</h2>
            <button type="button" className="text-xs text-muted-foreground hover:text-foreground" onClick={() => setSelected(null)}>close</button>
          </div>
          <p className="text-sm">{rca?.summary ?? "No RCA stored."}</p>
          {rca?.facts && rca.facts.length > 0 && (
            <ul className="space-y-1">
              {rca.facts.map((fact, index) => (
                <li key={index} className="rounded border border-border/40 bg-background/50 px-2 py-1 font-mono text-[11px]">
                  {fact.tool} <span className="text-sky-300">{fact.path}</span> = {JSON.stringify(fact.value)}
                </li>
              ))}
            </ul>
          )}
          {rca?.inferences && rca.inferences.length > 0 && (
            <ul className="list-disc pl-4 text-xs text-muted-foreground">{rca.inferences.map((item, index) => <li key={index}>{item}</li>)}</ul>
          )}
        </Card>
      )}
    </div>
  )
}
