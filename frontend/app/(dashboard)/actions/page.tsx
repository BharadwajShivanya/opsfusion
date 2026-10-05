"use client"

import { useState } from "react"
import {
  CheckCircle2,
  FileCheck2,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { ConfirmationDialog } from "@/components/common/confirmation-dialog"
import { MetricCard } from "@/components/metric-card"
import { PageHeader } from "@/components/page-header"
import { StatusBadge } from "@/components/status-badge"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { DEMO_NOTICE, mockRemediationActions } from "@/lib/mock"
import type { RemediationAction } from "@/lib/types"

export default function ActionsPage() {
  const [actions, setActions] = useState<RemediationAction[]>(
    mockRemediationActions.filter((action) => action.status === "pending_approval")
  )
  const [selectedActionForApproval, setSelectedActionForApproval] =
    useState<RemediationAction | null>(null)
  const [approvedBy, setApprovedBy] = useState("")
  const [confirmed, setConfirmed] = useState(false)
  const [executing, setExecuting] = useState(false)
  const [executionError, setExecutionError] = useState<string | null>(null)

  const pendingActions = actions.filter((a) => a.status === "pending_approval")
  const historyActions = actions.filter((a) => a.status !== "pending_approval")

  const handleApprove = async () => {
    if (!selectedActionForApproval || !confirmed || !approvedBy.trim()) return
    setExecuting(true)
    setExecutionError(null)
    const action = selectedActionForApproval
    try {
      const response = await fetch("/api/kubernetes/actions/remediate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: action.type,
          namespace: action.namespace,
          resource_name: action.targetResource.replace(/^(pod|deployment)\//, ""),
          approved_by: approvedBy.trim(),
          confirmed: true,
        }),
      })
      const result = await response.json()
      if (!response.ok) {
        throw new Error(result?.error?.message ?? "The remediation request failed.")
      }
      const verified = result?.status === "SUCCESS" && result?.verified === true
      setActions((prev) => prev.map((item) => item.id === action.id ? {
        ...item,
        status: verified ? "completed" : "failed",
        approvedBy: approvedBy.trim(),
        approvedAt: new Date().toLocaleString(),
        verificationStatus: verified ? "verified_healthy" : "verification_failed",
        details: result.verification,
      } : item))
      setSelectedActionForApproval(null)
      setConfirmed(false)
      setApprovedBy("")
    } catch (error) {
      setExecutionError(error instanceof Error ? error.message : "The remediation request failed.")
    } finally {
      setExecuting(false)
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Controlled Remediation Actions"
        description={`${DEMO_NOTICE} Supervised execution engine. Remediations require operator sign-off and trigger post-action health verification.`}
      />

      {/* Action KPIs */}
      <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-4">
        <MetricCard
          label="Pending Sign-Off"
          value={pendingActions.length}
          hint="Awaiting operator approval"
          icon={ShieldAlert}
          tone={pendingActions.length > 0 ? "warning" : "success"}
        />
        <MetricCard
          label="Completed Today"
          value={historyActions.filter((action) => action.status === "completed").length}
          hint="Kubernetes action completed"
          icon={FileCheck2}
          tone="default"
        />
        <MetricCard
          label="Verified Successes"
          value={historyActions.filter((action) => action.verificationStatus === "verified_healthy").length}
          hint="Expected state confirmed"
          icon={CheckCircle2}
          tone="success"
        />
        <MetricCard
          label="Available Actions"
          value="2"
          hint="Delete pod, restart deployment"
          icon={RotateCcw}
          tone="info"
        />
      </div>

      {/* Pending Approvals Section */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <ShieldAlert className="size-4 text-amber-400" />
            <h3 className="text-sm font-semibold text-foreground">
              Pending Human-in-the-Loop Approvals
            </h3>
          </div>
          <span className="font-mono text-xs text-amber-400 font-semibold">
            {pendingActions.length} Action Pending
          </span>
        </div>

        {pendingActions.length === 0 ? (
          <Card className="rounded-lg border border-dashed border-border/70 p-6 text-center text-xs text-muted-foreground bg-card/30">
            No remediation actions pending operator approval.
          </Card>
        ) : (
          <div className="space-y-3">
            {pendingActions.map((action) => (
              <Card
                key={action.id}
                className="rounded-lg border border-amber-500/30 bg-amber-950/10 p-4 backdrop-blur-xs"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 font-mono text-xs">
                      <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-amber-300 font-bold">
                        ACTION REQ
                      </span>
                      <span className="text-muted-foreground">•</span>
                      <span className="text-muted-foreground">
                        Requested by: {action.requestedBy}
                      </span>
                      <span className="text-muted-foreground">•</span>
                      <span className="text-muted-foreground">{action.requestedAt}</span>
                    </div>
                    <h4 className="text-sm font-semibold text-foreground">
                      {action.title}
                    </h4>
                    <p className="text-xs text-zinc-300 max-w-2xl">{action.details}</p>
                  </div>

                  <Button
                    type="button"
                    size="sm"
                    disabled={action.type !== "delete_pod" && action.type !== "restart_deployment"}
                    title={action.type !== "delete_pod" && action.type !== "restart_deployment" ? "Only pod deletion and Deployment restart are supported." : undefined}
                    className="gap-1.5 bg-emerald-600 hover:bg-emerald-500 text-white font-medium text-xs shadow-xs"
                    onClick={() => {
                      setSelectedActionForApproval(action)
                      setConfirmed(false)
                      setApprovedBy("")
                      setExecutionError(null)
                    }}
                  >
                    <ShieldCheck className="size-3.5" />
                    Review & Authorize
                  </Button>
                </div>

                {action.dryRunDiff && (
                  <div className="mt-3 rounded-md border border-border/60 bg-zinc-950 p-3 font-mono text-xs text-zinc-300">
                    <p className="text-[10px] text-muted-foreground uppercase font-semibold pb-1 border-b border-border/40">
                      Pre-Flight Dry Run Diff
                    </p>
                    <pre className="mt-2 text-xs overflow-x-auto text-zinc-300 leading-relaxed">
                      {action.dryRunDiff}
                    </pre>
                  </div>
                )}
              </Card>
            ))}
          </div>
        )}
      </div>

      {/* Action Execution History Table */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-foreground">
            Remediation Execution & Verification History
          </h3>
          <span className="font-mono text-xs text-muted-foreground">
            Immutable Audit Trace
          </span>
        </div>

        <div className="rounded-lg border border-border/70 bg-card/50 overflow-hidden backdrop-blur-xs">
          <Table>
            <TableHeader className="bg-muted/30">
              <TableRow className="hover:bg-transparent">
                <TableHead>Action</TableHead>
                <TableHead>Target Resource</TableHead>
                <TableHead className="w-24">Namespace</TableHead>
                <TableHead className="w-32">Requested By</TableHead>
                <TableHead className="w-32">Approved By</TableHead>
                <TableHead className="w-28">Status</TableHead>
                <TableHead className="w-32">Verification</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {historyActions.map((action) => (
                <TableRow key={action.id} className="hover:bg-muted/20">
                  <TableCell>
                    <span className="font-medium text-xs text-foreground">
                      {action.title}
                    </span>
                    <p className="mt-0.5 text-[11px] text-muted-foreground">
                      {action.details}
                    </p>
                  </TableCell>
                  <TableCell className="font-mono text-xs text-sky-400">
                    {action.targetResource}
                  </TableCell>
                  <TableCell className="font-mono text-xs text-muted-foreground">
                    {action.namespace}
                  </TableCell>
                  <TableCell className="font-mono text-[11px] text-muted-foreground">
                    {action.requestedBy}
                  </TableCell>
                  <TableCell className="font-mono text-[11px] text-zinc-300">
                    {action.approvedBy || "—"}
                  </TableCell>
                  <TableCell>
                    <StatusBadge label={action.status} tone={action.status === "completed" ? "success" : "danger"} />
                  </TableCell>
                  <TableCell>
                    <span className="inline-flex items-center gap-1.5 rounded-sm border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 font-mono text-xs text-emerald-400 font-medium">
                      <CheckCircle2 className="size-3" />
                      {action.verificationStatus === "verified_healthy" ? "Verified" : "Failed"}
                    </span>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </div>

      {/* Confirmation Modal */}
      {selectedActionForApproval && (
        <ConfirmationDialog
          open={!!selectedActionForApproval}
          onOpenChange={(open) => {
            if (!open) {
              setSelectedActionForApproval(null)
              setConfirmed(false)
              setApprovedBy("")
            }
          }}
          title="Authorize Remediation Execution"
          description="You are authorizing the execution of a controlled remediation command on the cluster."
          confirmText="Confirm & Roll Out"
          onConfirm={handleApprove}
          isLoading={executing}
          confirmDisabled={!confirmed || !approvedBy.trim()}
        >
          <div className="space-y-2 rounded-md border border-border/60 bg-muted/40 p-3 font-mono text-xs">
            <div>
              <span className="text-muted-foreground">Action: </span>
              <span className="text-emerald-400 font-semibold">
                {selectedActionForApproval.type}
              </span>
            </div>
            <div>
              <span className="text-muted-foreground">Target: </span>
              <span className="text-foreground">
                {selectedActionForApproval.namespace}/{selectedActionForApproval.targetResource}
              </span>
            </div>
            <div className="border-t border-border/40 pt-1 text-[11px] text-muted-foreground">
              Verification: The backend re-queries Kubernetes and reports success only after confirming the expected state.
            </div>
            <div className="rounded border border-red-500/40 bg-red-950/30 p-2 font-sans font-semibold text-red-300">
              This action will modify your Kubernetes cluster.
            </div>
            <label className="flex items-start gap-2 font-sans text-xs text-foreground">
              <input type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} />
              I explicitly approve this Kubernetes action.
            </label>
            <label className="block font-sans text-xs text-muted-foreground">
              Approver name
              <input value={approvedBy} onChange={(event) => setApprovedBy(event.target.value)} maxLength={128} className="mt-1 block h-8 w-full rounded border border-border bg-background px-2 text-foreground" />
            </label>
            {executionError && <p role="alert" className="font-sans text-xs text-red-400">{executionError}</p>}
          </div>
        </ConfirmationDialog>
      )}
    </div>
  )
}
