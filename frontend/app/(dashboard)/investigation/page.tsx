"use client"

import { useEffect, useRef, useState } from "react"
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  Clock,
  Search,
  ShieldCheck,
  Wrench,
  XCircle,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { ErrorState } from "@/components/common/error-state"
import { PageHeader } from "@/components/page-header"
import { StatusBadge } from "@/components/status-badge"
import { ApprovalDialog, type ApprovalTarget } from "@/components/live/approval-dialog"
import {
  backend,
  BackendError,
  severityTone,
  type InvestigationResult,
  type RemediationResult,
} from "@/components/live/api"

type Phase = "IDLE" | "INVESTIGATING" | "COMPLETE" | "FAILED"

// Matches deploy/demo/broken-apps.yaml (namespace opsfusion-demo).
const EXAMPLES = [
  "Why is payments-api not ready in namespace opsfusion-demo?",
  "Why is orders-worker failing in namespace opsfusion-demo?",
  "Why is catalog-web not starting in namespace opsfusion-demo?",
  "Which pods are unhealthy right now and why?",
]

function formatValue(value: unknown): string {
  const text = typeof value === "string" ? value : JSON.stringify(value)
  return text.length > 160 ? `${text.slice(0, 160)}…` : text
}

export default function InvestigationPage() {
  const [question, setQuestion] = useState("")
  const [phase, setPhase] = useState<Phase>("IDLE")
  const [elapsed, setElapsed] = useState(0)
  const [result, setResult] = useState<InvestigationResult | null>(null)
  const [error, setError] = useState<BackendError | null>(null)
  const [approval, setApproval] = useState<ApprovalTarget | null>(null)
  const [remediation, setRemediation] = useState<RemediationResult | null>(null)
  const timer = useRef<ReturnType<typeof setInterval> | null>(null)

  useEffect(() => () => {
    if (timer.current) clearInterval(timer.current)
  }, [])

  const run = async () => {
    const trimmed = question.trim()
    if (!trimmed || phase === "INVESTIGATING") return
    setPhase("INVESTIGATING")
    setResult(null)
    setError(null)
    setRemediation(null)
    setElapsed(0)
    const started = Date.now()
    timer.current = setInterval(() => setElapsed(Math.floor((Date.now() - started) / 1000)), 500)
    try {
      const data = await backend<InvestigationResult>("agent/investigate", { method: "POST", body: { question: trimmed } })
      setResult(data)
      setPhase("COMPLETE")
    } catch (err) {
      setError(err instanceof BackendError ? err : new BackendError("UNKNOWN", String(err), 0))
      setPhase("FAILED")
    } finally {
      if (timer.current) clearInterval(timer.current)
      setElapsed(Math.floor((Date.now() - started) / 1000))
    }
  }

  const phaseTone = { IDLE: "muted", INVESTIGATING: "info", COMPLETE: "success", FAILED: "danger" } as const
  const target = result?.affected_resource

  return (
    <div className="space-y-5">
      <PageHeader
        title="AI Investigation Cockpit"
        description="Ask a question about the connected cluster. The agent can only call 11 read-only Kubernetes tools; every fact below is resolved by the server from a real tool response."
        actions={
          <div className="flex items-center gap-2 font-mono text-xs">
            <StatusBadge label={phase} tone={phaseTone[phase]} pulsing={phase === "INVESTIGATING"} />
            {phase !== "IDLE" && (
              <span className="flex items-center gap-1 text-muted-foreground"><Clock className="size-3.5" />{elapsed}s</span>
            )}
          </div>
        }
      />

      {/* Question */}
      <Card className="space-y-3 rounded-lg border border-border/80 bg-card/70 p-4">
        <textarea
          value={question}
          onChange={(event) => setQuestion(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) void run()
          }}
          rows={3}
          maxLength={2000}
          placeholder="e.g. Why is the payments pod failing?"
          className="w-full resize-y rounded-md border border-border bg-background px-3 py-2 text-sm outline-none focus:border-primary"
        />
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap gap-1.5">
            {EXAMPLES.map((example) => (
              <button
                key={example}
                type="button"
                onClick={() => setQuestion(example)}
                className="rounded-full border border-border/60 px-2.5 py-1 text-[11px] text-muted-foreground hover:text-foreground"
              >
                {example}
              </button>
            ))}
          </div>
          <Button size="sm" className="gap-2" disabled={!question.trim() || phase === "INVESTIGATING"} onClick={run}>
            <Search className="size-3.5" />
            {phase === "INVESTIGATING" ? "Investigating…" : "Investigate"}
          </Button>
        </div>
      </Card>

      {phase === "INVESTIGATING" && (
        <Card className="flex items-center gap-3 rounded-lg border border-sky-500/20 bg-sky-950/10 p-4 text-sm text-sky-300">
          <Bot className="size-4 animate-pulse" />
          The agent is calling read-only tools (max 8 rounds / 16 tool calls). This usually takes 10–60 seconds.
        </Card>
      )}

      {phase === "FAILED" && error && (
        <ErrorState
          title="Investigation failed"
          message={error.message}
          code={error.code}
          technicalDetails={
            error.code === "NO_CLUSTER_CONNECTED" ? "Connect a cluster on the Clusters page first." :
            error.code === "LLM_NOT_CONFIGURED" ? "Set LLM_API_KEY, LLM_BASE_URL and LLM_MODEL in backend/.env." :
            error.code === "UNSAFE_SUGGESTION" ? "The model proposed a cluster change, so the answer was discarded (FR-3.4)." :
            undefined
          }
          onRetry={run}
        />
      )}

      {result && (
        <div className="grid gap-5 lg:grid-cols-2">
          {/* Autonomous Execution Trace */}
          <Card className="rounded-lg border border-border/80 bg-card/70 p-4">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-sm font-semibold">Autonomous Execution Trace</h2>
              <span className="font-mono text-[11px] text-muted-foreground">
                {result.trace.length} tool calls · {result.rounds} rounds{result.corrections ? ` · ${result.corrections} self-correction${result.corrections > 1 ? "s" : ""}` : ""} · {(result.elapsed_ms / 1000).toFixed(1)}s
              </span>
            </div>
            <ol className="space-y-2">
              {result.trace.map((step) => (
                <li key={step.step} className="flex items-start gap-2.5 rounded-md border border-border/50 bg-background/50 p-2.5">
                  {step.ok ? <CheckCircle2 className="mt-0.5 size-3.5 shrink-0 text-emerald-400" /> : <XCircle className="mt-0.5 size-3.5 shrink-0 text-red-400" />}
                  <div className="min-w-0 flex-1 font-mono text-[11px]">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-foreground">{step.tool}</span>
                      {step.observation_id && <span className="text-muted-foreground">{step.observation_id}</span>}
                      <span className="ml-auto text-muted-foreground">{step.duration_ms} ms</span>
                    </div>
                    {Object.keys(step.arguments).length > 0 && (
                      <div className="truncate text-muted-foreground">{JSON.stringify(step.arguments)}</div>
                    )}
                    {step.error_code && <div className="text-red-300">{step.error_code}</div>}
                  </div>
                </li>
              ))}
            </ol>
          </Card>

          {/* Root Cause Analysis */}
          <div className="space-y-5">
            <Card className="space-y-3 rounded-lg border border-border/80 bg-card/70 p-4">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="mr-auto text-sm font-semibold">Root Cause Analysis</h2>
                <StatusBadge label={result.severity.toUpperCase()} tone={severityTone(result.severity)} />
                <StatusBadge label={result.root_cause.classification} tone={result.root_cause.classification === "INFERENCE" ? "purple" : "muted"} />
                <span className="font-mono text-xs text-muted-foreground">confidence {(result.confidence * 100).toFixed(0)}%</span>
              </div>
              {target && (
                <p className="font-mono text-[11px] text-muted-foreground">
                  target: {target.kind.toLowerCase()}/{target.name}{target.namespace ? ` · ns ${target.namespace}` : ""}
                </p>
              )}
              <p className="text-sm leading-relaxed">{result.root_cause.summary}</p>

              <div>
                <h3 className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Verified facts</h3>
                {result.evidence.facts.length === 0 ? (
                  <p className="text-xs text-muted-foreground">No facts cited.</p>
                ) : (
                  <ul className="space-y-1">
                    {result.evidence.facts.map((fact, index) => (
                      <li key={index} className="rounded border border-border/40 bg-background/50 px-2 py-1 font-mono text-[11px]">
                        <span className="text-muted-foreground">{fact.tool}</span>
                        <span className="text-sky-300">{fact.path}</span>
                        <span className="text-muted-foreground"> = </span>
                        <span>{formatValue(fact.value)}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              {(result.rejected_facts?.length ?? 0) > 0 && (
                <details className="rounded-md border border-amber-500/25 bg-amber-950/10 px-2.5 py-1.5 text-[11px] text-amber-200/90">
                  <summary className="cursor-pointer">
                    {result.rejected_facts.length} cited fact{result.rejected_facts.length > 1 ? "s" : ""} removed: not found in the tool results
                  </summary>
                  <ul className="mt-1 space-y-0.5 font-mono text-[10px] text-amber-200/70">
                    {result.rejected_facts.map((fact, index) => <li key={index}>{fact.path}: {fact.reason}</li>)}
                  </ul>
                </details>
              )}

              {result.evidence.inferences.length > 0 && (
                <div>
                  <h3 className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Inferences</h3>
                  <ul className="list-disc space-y-1 pl-4 text-xs text-muted-foreground">
                    {result.evidence.inferences.map((item, index) => <li key={index}>{item}</li>)}
                  </ul>
                </div>
              )}

              <div className="rounded-md border border-border/50 bg-background/50 p-2.5 text-xs">
                <div className="font-semibold">Recommendation</div>
                <p className="mt-0.5 text-muted-foreground">{result.recommendation}</p>
                <div className="mt-2 font-semibold">Next diagnostic step</div>
                <p className="mt-0.5 text-muted-foreground">{result.suggested_action}</p>
              </div>
            </Card>

            {/* Supervised Remediation Gate */}
            <Card className="space-y-3 rounded-lg border border-border/80 bg-card/70 p-4">
              <div className="flex items-center gap-2">
                <ShieldCheck className="size-4 text-emerald-400" />
                <h2 className="text-sm font-semibold">Supervised Remediation Gate</h2>
              </div>
              {!result.proposal ? (
                <div className="space-y-2 text-xs">
                  <div className="flex items-center gap-2">
                    <StatusBadge label="NO ACTION PROPOSED" tone="muted" />
                    {result.failure_mode !== "unknown" && <span className="font-mono text-[11px] text-muted-foreground">{result.failure_mode.replace(/_/g, " ")}</span>}
                  </div>
                  <p className="leading-relaxed text-muted-foreground">
                    {result.proposal_note ?? "OpsFusion only proposes a fix when a restart can actually help: pods that are running but failing readiness."}
                  </p>
                </div>
              ) : remediation ? (
                <div className={`rounded-md border p-3 text-xs ${remediation.verified ? "border-emerald-500/30 bg-emerald-950/20 text-emerald-300" : "border-red-500/30 bg-red-950/20 text-red-300"}`}>
                  <div className="font-semibold">{remediation.verified ? "SUCCESS - verified" : "FAILED - not verified"}</div>
                  <p className="mt-1">{remediation.verification}</p>
                  <p className="mt-1 font-mono text-[10px] opacity-80">approved by {remediation.approved_by} · audit {remediation.audit_correlation_id}</p>
                </div>
              ) : (
                <>
                  <div className="rounded-md border border-border/60 bg-background/60 p-3 font-mono text-[11px] leading-relaxed">
                    <div><span className="text-muted-foreground">proposed:</span> {result.proposal.action}</div>
                    <div><span className="text-muted-foreground">target:</span> {result.proposal.target_resource} · ns {result.proposal.namespace}</div>
                    <div><span className="text-muted-foreground">risk:</span> {result.proposal.risk_level}</div>
                    <div className="mt-1 text-muted-foreground">{result.proposal.reason}</div>
                    {result.proposal.expected_outcome && (
                      <div className="mt-1 text-sky-300/90">expected: {result.proposal.expected_outcome}</div>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <StatusBadge label="PENDING_APPROVAL" tone="warning" />
                    <Button
                      size="sm"
                      variant="destructive"
                      className="ml-auto gap-2"
                      onClick={() => setApproval({ ...result.proposal!, action_id: result.action_id })}
                    >
                      <Wrench className="size-3.5" />
                      Review & Approve Remediation
                    </Button>
                  </div>
                </>
              )}
              {!result.incident_id && (
                <p className="flex items-center gap-1.5 text-[11px] text-amber-300">
                  <AlertTriangle className="size-3.5" /> Not saved to history (database unavailable).
                </p>
              )}
            </Card>
          </div>
        </div>
      )}

      <ApprovalDialog target={approval} onClose={() => setApproval(null)} onFinished={setRemediation} />
    </div>
  )
}
