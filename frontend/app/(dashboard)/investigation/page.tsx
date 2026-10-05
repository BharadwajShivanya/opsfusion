"use client"

import { useState } from "react"
import {
  AlertTriangle,
  ArrowRight,
  Bot,
  CheckCircle2,
  Clock,
  FileCode2,
  ShieldCheck,
  Sparkles,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { ConfirmationDialog } from "@/components/common/confirmation-dialog"
import { InvestigationTimeline } from "@/components/investigation/investigation-timeline"
import { LogViewer } from "@/components/logs/log-viewer"
import { PageHeader } from "@/components/page-header"
import { StatusBadge } from "@/components/status-badge"
import {
  DEMO_NOTICE,
  mockInvestigation,
  mockWorkloads,
} from "@/lib/mock"

export default function InvestigationPage() {
  const [activeTab, setActiveTab] = useState<"evidence" | "logs">("evidence")
  const [showApprovalModal, setShowApprovalModal] = useState(false)
  const [remediationApproved, setRemediationApproved] = useState(false)

  const paymentsPod = mockWorkloads.find((w) => w.name.startsWith("payments-api"))

  const handleApproveRemediation = () => {
    setRemediationApproved(true)
    setShowApprovalModal(false)
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <PageHeader
          title="AI Investigation Cockpit"
          description={`${DEMO_NOTICE} Autonomous, tool-bounded SRE diagnostic agent analyzing telemetry to synthesize verified Root Cause Analyses.`}
        />
        <div className="flex items-center gap-2">
          <span className="flex items-center gap-1.5 rounded-md border border-emerald-500/30 bg-emerald-950/20 px-2.5 py-1 font-mono text-xs font-semibold text-emerald-400">
            <Sparkles className="size-3.5" />
            Session: {mockInvestigation.id}
          </span>
        </div>
      </div>

      {/* Incident Context Banner */}
      <Card className="rounded-lg border border-border/80 bg-card/70 p-4 backdrop-blur-xs">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/40 pb-3">
          <div className="flex items-center gap-2.5">
            <div className="rounded-md bg-red-500/10 p-2 text-red-400 border border-red-500/20">
              <AlertTriangle className="size-4" />
            </div>
            <div>
              <div className="flex items-center gap-2 font-mono text-xs">
                <span className="text-muted-foreground">Incident Target:</span>
                <span className="font-semibold text-foreground">
                  {mockInvestigation.targetResource}
                </span>
                <span className="text-muted-foreground">•</span>
                <span className="text-muted-foreground">
                  ns: {mockInvestigation.namespace}
                </span>
              </div>
              <h2 className="text-sm font-semibold text-foreground">
                {mockInvestigation.title}
              </h2>
            </div>
          </div>

          <div className="flex items-center gap-2 font-mono text-xs">
            <StatusBadge label="Investigation Complete" tone="success" />
            <span className="flex items-center gap-1 text-muted-foreground">
              <Clock className="size-3" />
              Duration: 26s
            </span>
          </div>
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-4 font-mono text-xs text-muted-foreground">
          <div className="flex items-center gap-4">
            <span className="flex items-center gap-1.5">
              <Bot className="size-3.5 text-emerald-400" />
              Agent: {mockInvestigation.agentName}
            </span>
            <span>Tools Invoked: 4/6</span>
            <span>Iteration Limit: Enforced</span>
          </div>
          <span className="text-emerald-400 font-semibold">
            Strict Read-Only Mode (No kubectl shell)
          </span>
        </div>
      </Card>

      {/* 2-Column SRE Diagnostic Console */}
      <div className="grid gap-6 lg:grid-cols-12">
        {/* Left Column (5 cols): Autonomous Investigation Timeline */}
        <div className="space-y-4 lg:col-span-5">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-semibold text-foreground">
                Autonomous Execution Trace
              </h3>
              <p className="text-xs text-muted-foreground">
                Step-by-step diagnostic tool calls and telemetry extraction
              </p>
            </div>
            <span className="rounded bg-muted px-2 py-0.5 font-mono text-[10px] text-muted-foreground">
              5 Steps Completed
            </span>
          </div>

          <InvestigationTimeline steps={mockInvestigation.steps} />
        </div>

        {/* Right Column (7 cols): RCA, Evidence & Human Remediation Gate */}
        <div className="space-y-6 lg:col-span-7">
          {/* Root Cause Analysis Card */}
          {mockInvestigation.rootCauseAnalysis && (
            <Card className="rounded-lg border border-border/80 bg-card/60 backdrop-blur-xs">
              <CardHeader className="border-b border-border/40 p-4 pb-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Sparkles className="size-4 text-emerald-400" />
                    <CardTitle className="text-sm font-semibold">
                      Root Cause Analysis (RCA)
                    </CardTitle>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs text-muted-foreground">
                      Confidence:
                    </span>
                    <span className="rounded bg-emerald-500/15 px-2 py-0.5 font-mono text-xs font-bold text-emerald-400 border border-emerald-500/30">
                      {(mockInvestigation.rootCauseAnalysis.confidence * 100).toFixed(0)}%
                    </span>
                  </div>
                </div>
              </CardHeader>

              <CardContent className="space-y-4 p-4 text-xs">
                {/* Executive Summary */}
                <div className="rounded-md border border-border/40 bg-background/50 p-3">
                  <p className="font-mono text-[10px] font-semibold text-muted-foreground uppercase">
                    Executive Summary
                  </p>
                  <p className="mt-1 leading-relaxed text-foreground">
                    {mockInvestigation.rootCauseAnalysis.summary}
                  </p>
                </div>

                {/* Primary Root Cause */}
                <div className="rounded-md border border-red-500/25 bg-red-950/10 p-3">
                  <p className="font-mono text-[10px] font-semibold text-red-400 uppercase">
                    Identified Technical Root Cause
                  </p>
                  <p className="mt-1 font-mono text-xs leading-relaxed text-zinc-200">
                    {mockInvestigation.rootCauseAnalysis.rootCause}
                  </p>
                </div>

                {/* Verified Evidence Breakdown */}
                <div>
                  <p className="font-mono text-[10px] font-semibold text-muted-foreground uppercase mb-2">
                    Verified Evidence
                  </p>
                  <ul className="space-y-1.5 font-mono text-xs">
                    {mockInvestigation.rootCauseAnalysis.evidence.map(
                      (item, idx) => (
                        <li
                          key={idx}
                          className="flex items-start gap-2 rounded bg-muted/30 p-2 text-zinc-300"
                        >
                          <CheckCircle2 className="size-3.5 shrink-0 text-emerald-400 mt-0.5" />
                          <span>{item}</span>
                        </li>
                      )
                    )}
                  </ul>
                </div>

                {/* Blast Radius & Affected Services */}
                <div className="flex items-center justify-between border-t border-border/40 pt-3 font-mono text-xs">
                  <span className="text-muted-foreground">Blast Radius:</span>
                  <span className="rounded bg-amber-500/15 px-2 py-0.5 text-amber-400 font-semibold uppercase">
                    {mockInvestigation.rootCauseAnalysis.blastRadius}
                  </span>
                  <span className="text-muted-foreground">Affected:</span>
                  <span className="text-foreground">
                    {mockInvestigation.rootCauseAnalysis.affectedServices.join(", ")}
                  </span>
                </div>
              </CardContent>
            </Card>
          )}

          {/* Interactive Evidence Explorer */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <div className="flex rounded-md border border-border/60 bg-muted/30 p-0.5 text-xs font-mono">
                <button
                  type="button"
                  onClick={() => setActiveTab("evidence")}
                  className={`rounded-sm px-3 py-1 transition-colors ${
                    activeTab === "evidence"
                      ? "bg-background text-foreground font-semibold shadow-xs"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  Deployment Diff
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab("logs")}
                  className={`rounded-sm px-3 py-1 transition-colors ${
                    activeTab === "logs"
                      ? "bg-background text-foreground font-semibold shadow-xs"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  Crashing Logs
                </button>
              </div>
              <span className="font-mono text-[11px] text-muted-foreground">
                Extracted via read-only tools
              </span>
            </div>

            {activeTab === "evidence" ? (
              <div className="rounded-lg border border-border/70 bg-zinc-950 p-3 font-mono text-xs text-zinc-300">
                <div className="flex items-center justify-between border-b border-border/40 pb-2 text-[11px] text-muted-foreground">
                  <span className="flex items-center gap-1.5">
                    <FileCode2 className="size-3.5 text-sky-400" />
                    manifest_fix.patch
                  </span>
                  <span>Unified Diff</span>
                </div>
                <pre className="mt-2 text-xs overflow-x-auto leading-relaxed text-zinc-300">
                  <span className="text-zinc-500">--- deployment/payments-api (current spec)</span>{"\n"}
                  <span className="text-zinc-500">+++ deployment/payments-api (recommended spec)</span>{"\n"}
                  <span className="text-sky-400">@@ -28,7 +28,7 @@</span>{"\n"}
                  <span className="text-zinc-400">       - name: PAYMENTS_DB_PASSWORD</span>{"\n"}
                  <span className="text-zinc-400">         valueFrom:</span>{"\n"}
                  <span className="text-zinc-400">           secretKeyRef:</span>{"\n"}
                  <span className="text-zinc-400">             name: payments-secret</span>{"\n"}
                  <span className="text-red-400 bg-red-950/40">-            key: db-password</span>{"\n"}
                  <span className="text-emerald-400 bg-emerald-950/40">+            key: database-password</span>
                </pre>
              </div>
            ) : (
              <LogViewer
                title="Captured Crash Logs"
                resourceName="payments-api-7f9c-abcd"
                namespace="prod"
                logs={paymentsPod?.logsSnippet || []}
                maxHeight="260px"
              />
            )}
          </div>

          {/* Controlled Human Remediation Gate */}
          <Card className="rounded-lg border border-emerald-500/30 bg-emerald-950/10 p-4">
            <div className="flex items-start justify-between gap-3">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="size-4 text-emerald-400" />
                  <h4 className="text-sm font-semibold text-foreground">
                    Supervised Remediation Action
                  </h4>
                </div>
                <p className="text-xs text-muted-foreground">
                  {mockInvestigation.recommendation?.description}
                </p>
              </div>

              <span className="rounded bg-emerald-500/20 px-2 py-0.5 font-mono text-[10px] font-bold text-emerald-300 uppercase">
                Risk: {mockInvestigation.recommendation?.riskLevel}
              </span>
            </div>

            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-emerald-500/20 pt-3">
              <div className="font-mono text-xs text-muted-foreground">
                Target: <span className="text-foreground">deployment/payments-api</span> • Rollout Watcher: <span className="text-emerald-400">Active</span>
              </div>

              {remediationApproved ? (
                <div className="flex items-center gap-2 font-mono text-xs font-semibold text-emerald-400">
                  <CheckCircle2 className="size-4" />
                  Remediation Action Approved & Dispatched
                </div>
              ) : (
                <Button
                  type="button"
                  size="sm"
                  onClick={() => setShowApprovalModal(true)}
                  className="gap-2 bg-emerald-600 hover:bg-emerald-500 text-white font-medium text-xs shadow-xs"
                >
                  <span>Review & Approve Remediation</span>
                  <ArrowRight className="size-3.5" />
                </Button>
              )}
            </div>
          </Card>
        </div>
      </div>

      {/* Confirmation Dialog */}
      <ConfirmationDialog
        open={showApprovalModal}
        onOpenChange={setShowApprovalModal}
        title="Approve Controlled Remediation"
        description="The AI agent proposes executing a rolling restart on deployment/payments-api after verifying secret key bindings."
        confirmText="Authorize & Execute"
        onConfirm={handleApproveRemediation}
      >
        <div className="space-y-2 rounded-md border border-border/60 bg-muted/40 p-3 font-mono text-xs">
          <div className="flex justify-between">
            <span className="text-muted-foreground">Remediation Action:</span>
            <span className="text-emerald-400 font-semibold">restart_deployment</span>
          </div>
          <div className="flex justify-between">
            <span className="text-muted-foreground">Target Namespace:</span>
            <span className="text-foreground">prod</span>
          </div>
          <div className="flex justify-between">
            <span className="text-muted-foreground">Target Workload:</span>
            <span className="text-foreground">deployment/payments-api</span>
          </div>
          <div className="flex justify-between border-t border-border/40 pt-1.5">
            <span className="text-muted-foreground">Supervision Policy:</span>
            <span className="text-amber-400">60s Post-Rollout Readiness Probe</span>
          </div>
        </div>
      </ConfirmationDialog>
    </div>
  )
}
