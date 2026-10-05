"use client"

import { useState } from "react"
import {
  ArrowRight,
  CheckCircle2,
  Cpu,
  Layers,
  Sparkles,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { ConfirmationDialog } from "@/components/common/confirmation-dialog"
import {
  recommendationStatusTone,
  StatusBadge,
} from "@/components/status-badge"
import { cn } from "@/lib/utils"
import type { Recommendation } from "@/lib/types"

type RecommendationCardProps = {
  recommendation: Recommendation
  onApprove?: (id: string) => void
  onDismiss?: (id: string) => void
}

export function RecommendationCard({
  recommendation,
  onApprove,
  onDismiss,
}: RecommendationCardProps) {
  const [showConfirm, setShowConfirm] = useState(false)
  const [status, setStatus] = useState(recommendation.status)
  const [confirmed, setConfirmed] = useState(false)
  const [approvedBy, setApprovedBy] = useState("")
  const [executing, setExecuting] = useState(false)
  const [executionError, setExecutionError] = useState<string | null>(null)
  const actionAllowed = recommendation.actionType === "delete_pod" || recommendation.actionType === "restart_deployment"

  const handleApprove = async () => {
    if (!actionAllowed || !confirmed || !approvedBy.trim()) return
    setExecuting(true)
    setExecutionError(null)
    try {
      const [, resourceName] = recommendation.targetResource.split("/", 2)
      const response = await fetch("/api/kubernetes/actions/remediate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: recommendation.actionType,
          namespace: recommendation.namespace,
          resource_name: resourceName,
          approved_by: approvedBy.trim(),
          confirmed: true,
        }),
      })
      const result = await response.json()
      if (!response.ok) throw new Error(result?.error?.message ?? "The remediation request failed.")
      if (result?.status !== "SUCCESS" || result?.verified !== true) {
        throw new Error(result?.verification ?? "The expected workload state was not verified.")
      }
      setStatus("approved")
      setShowConfirm(false)
      if (onApprove) onApprove(recommendation.id)
    } catch (error) {
      setExecutionError(error instanceof Error ? error.message : "The remediation request failed.")
    } finally {
      setExecuting(false)
    }
  }

  const handleDismiss = () => {
    setStatus("dismissed")
    if (onDismiss) onDismiss(recommendation.id)
  }

  const confidencePct = (recommendation.confidence * 100).toFixed(0)

  return (
    <>
      <Card className="rounded-lg border border-border/70 bg-card/60 backdrop-blur-xs transition-colors hover:border-border">
        <CardHeader className="border-b border-border/40 p-4 pb-3">
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <span className="flex items-center gap-1 font-mono text-[11px] font-medium text-emerald-400">
                  <Sparkles className="size-3" />
                  AI Recommendation
                </span>
                <span className="text-muted-foreground">•</span>
                <span className="font-mono text-[11px] text-muted-foreground">
                  Confidence {confidencePct}%
                </span>
              </div>
              <CardTitle className="text-sm font-semibold">
                {recommendation.issue}
              </CardTitle>
            </div>

            <StatusBadge
              label={status}
              tone={recommendationStatusTone(status)}
            />
          </div>
        </CardHeader>

        <CardContent className="space-y-3.5 p-4 text-xs">
          {/* Target resource pill */}
          <div className="flex flex-wrap items-center gap-2 font-mono text-[11px]">
            <span className="flex items-center gap-1 rounded bg-muted/60 px-2 py-0.5 text-muted-foreground">
              <Layers className="size-3" />
              {recommendation.namespace}
            </span>
            <span className="flex items-center gap-1 rounded bg-muted/60 px-2 py-0.5 text-foreground font-semibold">
              <Cpu className="size-3" />
              {recommendation.targetResource}
            </span>
            <span
              className={cn(
                "rounded px-2 py-0.5 font-medium",
                recommendation.riskLevel === "low"
                  ? "bg-emerald-500/10 text-emerald-400"
                  : recommendation.riskLevel === "medium"
                    ? "bg-amber-500/10 text-amber-400"
                    : "bg-red-500/10 text-red-400"
              )}
            >
              Risk: {recommendation.riskLevel.toUpperCase()}
            </span>
          </div>

          {/* Root cause analysis */}
          <div className="rounded-md border border-border/40 bg-background/50 p-2.5">
            <p className="font-mono text-[10px] font-semibold text-muted-foreground uppercase">
              Root Cause
            </p>
            <p className="mt-1 leading-relaxed text-foreground">
              {recommendation.rootCause}
            </p>
          </div>

          {/* Suggested action */}
          <div className="rounded-md border border-emerald-500/20 bg-emerald-950/10 p-2.5">
            <p className="font-mono text-[10px] font-semibold text-emerald-400 uppercase">
              Recommended Remediation
            </p>
            <p className="mt-1 leading-relaxed text-zinc-200">
              {recommendation.recommendation}
            </p>
          </div>

          {/* Action buttons */}
          {status === "pending" && (
            <div className="flex items-center justify-end gap-2 pt-1">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={handleDismiss}
                className="text-xs text-muted-foreground hover:text-foreground"
              >
                Dismiss
              </Button>
              <Button
                type="button"
                size="sm"
                className="gap-1.5 bg-emerald-600 hover:bg-emerald-500 text-white font-medium text-xs"
                onClick={() => setShowConfirm(true)}
                disabled={!actionAllowed}
                title={!actionAllowed ? "Only delete_pod and restart_deployment are supported." : undefined}
              >
                {actionAllowed ? "Approve & Execute" : "Not Supported"}
                <ArrowRight className="size-3.5" />
              </Button>
            </div>
          )}

          {status === "approved" && (
            <div className="flex items-center gap-1.5 text-xs font-medium text-emerald-400">
              <CheckCircle2 className="size-4" />
              Remediation executed and independently verified
            </div>
          )}
        </CardContent>
      </Card>

      <ConfirmationDialog
        open={showConfirm}
        onOpenChange={(open) => {
          setShowConfirm(open)
          if (!open) {
            setConfirmed(false)
            setApprovedBy("")
          }
        }}
        title="Approve Controlled Remediation"
        description="This action will modify your Kubernetes cluster. The backend checks permission, performs only the selected action, and verifies the resulting state."
        confirmText="Confirm & Execute"
        onConfirm={handleApprove}
        isLoading={executing}
        confirmDisabled={!actionAllowed || !confirmed || !approvedBy.trim()}
      >
        <div className="space-y-2 rounded-md border border-border/60 bg-muted/30 p-2.5 font-mono text-xs">
          <div>
            <span className="text-muted-foreground">Action: </span>
            <span className="text-emerald-400 font-semibold">
              {recommendation.actionType}
            </span>
          </div>
          <div>
            <span className="text-muted-foreground">Target: </span>
            <span className="text-foreground">
              {recommendation.namespace}/{recommendation.targetResource}
            </span>
          </div>
          <div>
            <span className="text-muted-foreground">Supervision: </span>
            <span className="text-amber-400">
              Rollout verification active (60s watcher)
            </span>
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
    </>
  )
}
