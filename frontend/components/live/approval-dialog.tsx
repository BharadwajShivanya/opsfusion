"use client"

import { useState } from "react"
import { ConfirmationDialog } from "@/components/common/confirmation-dialog"
import { backend, BackendError, type RemediationKind, type RemediationResult } from "@/components/live/api"

export type ApprovalTarget = {
  action: RemediationKind
  namespace: string
  resource_name: string
  action_id?: string | null
  reason?: string | null
}

type Props = {
  target: ApprovalTarget | null
  onClose: () => void
  onFinished: (result: RemediationResult) => void
}

/**
 * Supervised Remediation Gate (FR-4.1): operator signature + explicit
 * confirmation, then POST /actions/remediate. The backend still runs the RBAC
 * SelfSubjectAccessReview and the 60s verification watcher.
 */
export function ApprovalDialog({ target, onClose, onFinished }: Props) {
  const [approvedBy, setApprovedBy] = useState("")
  const [confirmed, setConfirmed] = useState(false)
  const [executing, setExecuting] = useState(false)
  const [error, setError] = useState<BackendError | null>(null)

  const close = () => {
    setConfirmed(false)
    setError(null)
    onClose()
  }

  const submit = async () => {
    if (!target || !confirmed || !approvedBy.trim()) return
    setExecuting(true)
    setError(null)
    try {
      const result = await backend<RemediationResult>("actions/remediate", {
        method: "POST",
        body: {
          action: target.action,
          namespace: target.namespace,
          resource_name: target.resource_name,
          action_id: target.action_id ?? null,
          approved_by: approvedBy.trim(),
          confirmed: true,
        },
      })
      onFinished(result)
      close()
    } catch (err) {
      setError(err instanceof BackendError ? err : new BackendError("UNKNOWN", String(err), 0))
    } finally {
      setExecuting(false)
    }
  }

  const kind = target?.action === "delete_pod" ? "pod" : "deployment"

  return (
    <ConfirmationDialog
      open={target !== null}
      onOpenChange={(open) => (!open && !executing ? close() : undefined)}
      title="Approve Controlled Remediation"
      description="This changes the live cluster. OpsFusion checks RBAC first, then waits up to 60 seconds to verify the result."
      confirmText="Approve & Execute"
      variant="destructive"
      isLoading={executing}
      confirmDisabled={!confirmed || !approvedBy.trim()}
      onConfirm={submit}
    >
      {target && (
        <div className="space-y-3">
          <div className="rounded-md border border-border/60 bg-background/60 p-3 font-mono text-[11px] leading-relaxed">
            <div><span className="text-muted-foreground">action:</span> {target.action}</div>
            <div><span className="text-muted-foreground">target:</span> {kind}/{target.resource_name}</div>
            <div><span className="text-muted-foreground">namespace:</span> {target.namespace}</div>
            {target.reason && <div className="mt-1 text-muted-foreground">{target.reason}</div>}
          </div>
          <label className="block space-y-1">
            <span className="text-[11px] text-muted-foreground">Operator signature (approved_by)</span>
            <input
              value={approvedBy}
              onChange={(event) => setApprovedBy(event.target.value)}
              placeholder="your name or SAP ID"
              maxLength={128}
              className="w-full rounded-md border border-border bg-background px-2.5 py-1.5 font-mono text-xs outline-none focus:border-primary"
            />
          </label>
          <label className="flex items-start gap-2 text-[11px] leading-snug">
            <input type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} className="mt-0.5" />
            <span>I reviewed the evidence and approve this change to the live cluster.</span>
          </label>
          {error && (
            <p className="rounded-md border border-red-500/30 bg-red-950/20 p-2 font-mono text-[11px] text-red-300">
              {error.code}: {error.message}
            </p>
          )}
        </div>
      )}
    </ConfirmationDialog>
  )
}
