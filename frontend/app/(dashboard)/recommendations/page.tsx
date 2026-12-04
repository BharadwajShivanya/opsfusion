"use client"

import { PageHeader } from "@/components/page-header"
import { StatusBadge } from "@/components/status-badge"
import { LiveTable, type Column } from "@/components/live/live-table"
import { formatTime, label, severityTone, statusTone, useBackend, type RecommendationRecord } from "@/components/live/api"

export default function RecommendationsPage() {
  const recommendations = useBackend<RecommendationRecord[]>("recommendations")

  const columns: Column<RecommendationRecord>[] = [
    { header: "Created", cell: (row) => <span className="whitespace-nowrap">{formatTime(row.created_at)}</span> },
    { header: "Issue", cell: (row) => row.issue },
    { header: "Root cause", cell: (row) => <span className="text-muted-foreground">{row.root_cause}</span> },
    { header: "Recommendation", cell: (row) => <span className="text-muted-foreground">{row.recommendation}</span> },
    { header: "Confidence", cell: (row) => <span className="font-mono">{Math.round(row.confidence * 100)}%</span> },
    { header: "Risk", cell: (row) => <StatusBadge label={row.risk_level.toUpperCase()} tone={severityTone(row.risk_level === "high" ? "high" : row.risk_level)} /> },
    { header: "Proposed action", cell: (row) => <span className="font-mono">{row.action_type === "none" ? "-" : `${row.action_type} ${row.target_resource}`}</span> },
    { header: "Status", cell: (row) => <StatusBadge label={label(row.status)} tone={statusTone(row.status)} /> },
  ]

  return (
    <div className="space-y-5">
      <PageHeader
        title="AI Recommendations"
        description="Diagnostic recommendations produced by investigations. Proposals that change the cluster are approved on the Actions page."
      />
      <LiveTable
        title="Recommendations"
        rows={recommendations.data}
        columns={columns}
        rowKey={(row) => row.id}
        loading={recommendations.loading}
        error={recommendations.error}
        onRetry={recommendations.reload}
        emptyTitle="No recommendations yet"
        emptyDescription="Run an investigation from the AI Investigation Cockpit."
      />
    </div>
  )
}
