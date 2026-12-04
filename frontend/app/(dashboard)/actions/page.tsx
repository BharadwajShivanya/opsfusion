"use client"

import { useState } from "react"
import { Wrench, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { PageHeader } from "@/components/page-header"
import { StatusBadge } from "@/components/status-badge"
import { ApprovalDialog, type ApprovalTarget } from "@/components/live/approval-dialog"
import { LiveTable, type Column } from "@/components/live/live-table"
import {
  backend,
  formatTime,
  label,
  statusTone,
  useBackend,
  type ActionRecord,
  type RemediationResult,
} from "@/components/live/api"

function resourceName(record: ActionRecord) {
  return record.target_resource.replace(/^(pod|deployment)\//, "")
}

export default function ActionsPage() {
  const pending = useBackend<ActionRecord[]>("actions?status=pending_approval")
  const history = useBackend<ActionRecord[]>("actions?limit=200")
  const [approval, setApproval] = useState<ApprovalTarget | null>(null)
  const [message, setMessage] = useState<string | null>(null)

  const refresh = () => {
    void pending.reload()
    void history.reload()
  }

  const dismiss = async (record: ActionRecord) => {
    const who = window.prompt("Dismiss this proposal. Your name (signature):")
    if (!who?.trim()) return
    try {
      await backend(`actions/${record.id}/dismiss?dismissed_by=${encodeURIComponent(who.trim())}`, { method: "POST" })
      setMessage(`Dismissed ${record.title}.`)
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Could not dismiss the action.")
    }
    refresh()
  }

  const onFinished = (result: RemediationResult) => {
    setMessage(`${result.status}: ${result.verification}`)
    refresh()
  }

  const pendingColumns: Column<ActionRecord>[] = [
    { header: "Proposed action", cell: (row) => <span className="font-mono">{row.action_type}</span> },
    { header: "Target", cell: (row) => <span className="font-mono">{row.target_resource}</span> },
    { header: "Namespace", cell: (row) => <span className="font-mono">{row.namespace}</span> },
    { header: "Why", cell: (row) => <span className="text-muted-foreground">{row.details ?? "-"}</span> },
    { header: "Proposed", cell: (row) => formatTime(row.created_at) },
    {
      header: "",
      className: "text-right",
      cell: (row) => (
        <div className="flex justify-end gap-1.5">
          <Button size="sm" variant="ghost" className="gap-1" onClick={() => dismiss(row)}><X className="size-3.5" />Dismiss</Button>
          <Button
            size="sm"
            variant="destructive"
            className="gap-1"
            onClick={() => setApproval({ action: row.action_type, namespace: row.namespace, resource_name: resourceName(row), action_id: row.id, reason: row.details })}
          >
            <Wrench className="size-3.5" />Approve
          </Button>
        </div>
      ),
    },
  ]

  const historyColumns: Column<ActionRecord>[] = [
    { header: "Action", cell: (row) => <span className="font-mono">{row.action_type}</span> },
    { header: "Target", cell: (row) => <span className="font-mono">{row.namespace}/{row.target_resource}</span> },
    { header: "Status", cell: (row) => <StatusBadge label={label(row.status)} tone={statusTone(row.status)} /> },
    { header: "Verification", cell: (row) => <StatusBadge label={label(row.verification_status)} tone={statusTone(row.verification_status)} /> },
    { header: "Requested by", cell: (row) => row.requested_by },
    { header: "Approved by", cell: (row) => row.approved_by ?? "-" },
    { header: "When", cell: (row) => formatTime(row.approved_at ?? row.created_at) },
    { header: "Details", cell: (row) => <span className="text-muted-foreground">{row.details ?? "-"}</span> },
  ]

  return (
    <div className="space-y-5">
      <PageHeader
        title="Remediation Actions"
        description="Proposals from AI investigations wait here for a human. Nothing changes in the cluster until an operator signs and confirms (FR-4.1)."
      />
      {message && (
        <div className="rounded-md border border-border/60 bg-card/60 px-3 py-2 font-mono text-xs">{message}</div>
      )}
      <LiveTable
        title="Pending approval"
        rows={pending.data}
        columns={pendingColumns}
        rowKey={(row) => row.id}
        loading={pending.loading}
        error={pending.error}
        onRetry={pending.reload}
        emptyTitle="No proposals waiting"
        emptyDescription="Run an investigation; if it finds a fixable workload, the proposal appears here."
      />
      <LiveTable
        title="History"
        rows={history.data?.filter((row) => row.status !== "pending_approval") ?? null}
        columns={historyColumns}
        rowKey={(row) => row.id}
        loading={history.loading}
        error={history.error}
        onRetry={history.reload}
        emptyTitle="No actions yet"
      />
      <ApprovalDialog target={approval} onClose={() => setApproval(null)} onFinished={onFinished} />
    </div>
  )
}
