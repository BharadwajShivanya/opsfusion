"use client"

import { useMemo, useState } from "react"
import Link from "next/link"
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowLeft,
  Bot,
  CheckCircle2,
  Database,
  Gauge,
  KeyRound,
  Loader2,
  Lock,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  XCircle,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { MetricCard } from "@/components/metric-card"
import { StatusBadge } from "@/components/status-badge"
import {
  analyzeCloudSecurity,
  scanRealCloudSecurity,
  type CloudSecurityAnalysis,
} from "@/lib/api/cloud-security"
import {
  cloudSecuritySample,
  type CloudSecurityScan,
  type FindingSeverity,
  type FindingStatus,
  type SecurityFinding,
} from "@/lib/mock/cloud-security"

const categoryBarColors: Record<string, string> = {
  violet: "bg-violet-400",
  sky: "bg-sky-400",
  amber: "bg-amber-400",
  emerald: "bg-emerald-400",
  pink: "bg-pink-400",
  slate: "bg-slate-400",
}

const severityToneMap: Record<FindingSeverity, "danger" | "warning" | "info" | "muted"> = {
  critical: "danger",
  high: "warning",
  medium: "info",
  low: "muted",
}

const statusToneMap: Record<FindingStatus, "danger" | "warning" | "success"> = {
  fail: "danger",
  warning: "warning",
  pass: "success",
}

const SECURITY_PROMPTS = [
  "What are my top critical risks and how should I fix them first?",
  "Summarize IAM & identity exposure in this account",
  "Review S3 storage, encryption, and network perimeter gaps",
  "Give an executive security posture summary",
]

function SecurityDashboardView({
  data,
  isSample,
}: {
  data: CloudSecurityScan
  isSample: boolean
}) {
  const [statusFilter, setStatusFilter] = useState<"all" | FindingStatus>("all")
  const [severityFilter, setSeverityFilter] = useState<"all" | FindingSeverity>("all")
  const [categoryFilter, setCategoryFilter] = useState<string>("all")
  const [search, setSearch] = useState("")

  const [question, setQuestion] = useState("")
  const [analyzing, setAnalyzing] = useState(false)
  const [analysis, setAnalysis] = useState<CloudSecurityAnalysis | null>(null)
  const [analysisError, setAnalysisError] = useState<string | null>(null)

  const filteredFindings = useMemo(() => {
    const q = search.trim().toLowerCase()
    return data.findings.filter((f) => {
      if (statusFilter !== "all" && f.status !== statusFilter) return false
      if (severityFilter !== "all" && f.severity !== severityFilter) return false
      if (categoryFilter !== "all" && f.category !== categoryFilter) return false
      if (
        q &&
        !`${f.id} ${f.title} ${f.resource} ${f.framework} ${f.evidence}`.toLowerCase().includes(q)
      ) {
        return false
      }
      return true
    })
  }, [data.findings, statusFilter, severityFilter, categoryFilter, search])

  const findingById = useMemo(
    () => new Map<string, SecurityFinding>(data.findings.map((f) => [f.id, f])),
    [data.findings]
  )

  async function runAnalysis(promptOverride?: string) {
    const q = (promptOverride ?? question).trim()
    if (!q || analyzing) return
    if (promptOverride) setQuestion(promptOverride)
    setAnalyzing(true)
    setAnalysisError(null)
    try {
      const res = await analyzeCloudSecurity(q, data)
      setAnalysis(res)
    } catch (err) {
      setAnalysisError(err instanceof Error ? err.message : "Failed to run security analysis")
    } finally {
      setAnalyzing(false)
    }
  }

  const scoreTone =
    data.postureScore >= 80 ? "success" : data.postureScore >= 55 ? "warning" : "danger"

  return (
    <div className="space-y-6">
      {/* KPI Metrics */}
      <section className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <MetricCard
          label="Posture score"
          value={`${data.postureScore}/100`}
          hint={data.scannedAt}
          icon={Gauge}
          tone={scoreTone}
        />
        <MetricCard
          label="Failed controls"
          value={data.failedChecks}
          hint={`${data.severityCounts.critical} critical · ${data.severityCounts.high} high`}
          icon={ShieldAlert}
          tone={data.failedChecks > 0 ? "danger" : "success"}
        />
        <MetricCard
          label="Warnings"
          value={data.warningChecks}
          hint="Needs review"
          icon={AlertTriangle}
          tone={data.warningChecks > 0 ? "warning" : "default"}
        />
        <MetricCard
          label="Passed controls"
          value={data.passedChecks}
          hint={`${data.checksExecuted.length} API checks run`}
          icon={CheckCircle2}
          tone="success"
        />
      </section>

      {data.permissionWarnings.length > 0 && (
        <div className="rounded-lg border border-amber-500/25 bg-amber-500/5 px-4 py-3 text-xs text-amber-200/90">
          <p className="font-medium">Partial scan — some read-only API calls were skipped:</p>
          <p className="mt-1 font-mono text-[11px] text-amber-200/75">
            {data.permissionWarnings.join(" · ")}
          </p>
        </div>
      )}

      {/* Posture by Category + Risk Prioritization */}
      <section className="grid gap-4 xl:grid-cols-[1.25fr_1fr]">
        <Card className="rounded-xl border-border/70 bg-card/60 p-4 sm:p-5">
          <div className="flex items-start justify-between">
            <div>
              <h2 className="text-sm font-semibold">Posture by security domain</h2>
              <p className="mt-1 text-[11px] text-muted-foreground">
                Control pass rate across evaluated cloud & workload domains
              </p>
            </div>
            <ShieldCheck className="size-4 text-violet-300" />
          </div>
          <div className="mt-5 space-y-4">
            {data.categories.map((cat) => (
              <div key={cat.category}>
                <div className="mb-1.5 flex items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2">
                    <span
                      className={`size-2 shrink-0 rounded-full ${
                        categoryBarColors[cat.tone] ?? "bg-violet-400"
                      }`}
                    />
                    <span className="font-medium">{cat.category}</span>
                  </div>
                  <div className="flex items-center gap-3 font-mono text-[11px]">
                    <span className="text-muted-foreground">
                      {cat.passed} pass · {cat.failed} fail · {cat.warnings} warn
                    </span>
                    <span className="font-semibold">{cat.score}%</span>
                  </div>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-muted/60">
                  <div
                    className={`h-full rounded-full ${
                      categoryBarColors[cat.tone] ?? "bg-violet-400"
                    }`}
                    style={{ width: `${Math.max(4, Math.min(100, cat.score))}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </Card>

        <Card className="rounded-xl border-border/70 bg-card/60 p-4 sm:p-5">
          <div className="flex items-start justify-between">
            <div>
              <h2 className="text-sm font-semibold">Risk prioritization</h2>
              <p className="mt-1 text-[11px] text-muted-foreground">
                Open findings grouped by severity
              </p>
            </div>
            <Database className="size-4 text-violet-300" />
          </div>
          <div className="mt-5 grid grid-cols-2 gap-3">
            {(
              [
                ["Critical", data.severityCounts.critical, "border-red-500/30 bg-red-500/10 text-red-300"],
                ["High", data.severityCounts.high, "border-amber-500/30 bg-amber-500/10 text-amber-300"],
                ["Medium", data.severityCounts.medium, "border-sky-500/30 bg-sky-500/10 text-sky-300"],
                ["Low", data.severityCounts.low, "border-border/70 bg-muted/40 text-muted-foreground"],
              ] as const
            ).map(([label, count, style]) => (
              <div key={label} className={`rounded-lg border p-3.5 ${style}`}>
                <p className="font-mono text-[10px] tracking-wider uppercase">{label}</p>
                <p className="mt-1 font-mono text-2xl font-bold">{count}</p>
              </div>
            ))}
          </div>
          <div className="mt-5 rounded-lg border border-border/60 bg-background/40 p-3 text-[11px] leading-5 text-muted-foreground">
            <div className="mb-1 flex items-center gap-2 font-medium text-foreground">
              <Lock className="size-3.5 text-violet-300" />
              {isSample ? "Illustrative posture snapshot" : "Read-only live posture scan"}
            </div>
            {isSample
              ? "Showing sample cloud security findings. Switch to the Real Account tab to scan your AWS account with read-only IAM access."
              : `Scanned ${data.accountName} (${data.region}) via read-only AWS APIs${
                  data.kubernetesIncluded ? " + active Kubernetes cluster" : ""
                }. No cloud resources were modified.`}
          </div>
        </Card>
      </section>

      {/* Ask Cloud Security Agent */}
      <Card className="rounded-xl border-violet-500/25 bg-card/70 p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-violet-500/30 bg-violet-500/10 text-violet-300">
              <Bot className="size-4" />
            </div>
            <div>
              <h2 className="text-sm font-semibold">Ask Cloud Security Agent</h2>
              <p className="mt-0.5 text-[11px] text-muted-foreground">
                Ask for prioritized remediation guidance grounded strictly in the observed findings below.
              </p>
            </div>
          </div>
          {analysis && (
            <StatusBadge
              label={analysis.mode === "llm" ? "AI ANALYST" : "GROUNDED SUMMARY"}
              tone="purple"
            />
          )}
        </div>

        <div className="flex flex-wrap gap-1.5">
          {SECURITY_PROMPTS.map((prompt) => (
            <button
              key={prompt}
              type="button"
              onClick={() => void runAnalysis(prompt)}
              disabled={analyzing}
              className="rounded-full border border-border/70 bg-background/50 px-3 py-1 text-[11px] text-muted-foreground transition-colors hover:border-violet-500/40 hover:text-foreground disabled:opacity-50"
            >
              {prompt}
            </button>
          ))}
        </div>

        <div className="flex flex-col gap-2 sm:flex-row">
          <Input
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") void runAnalysis()
            }}
            placeholder="Ask about IAM, S3 public access, security groups, or what to fix first..."
            maxLength={2000}
          />
          <Button
            onClick={() => void runAnalysis()}
            disabled={analyzing || !question.trim()}
            className="shrink-0"
          >
            {analyzing ? (
              <Loader2 className="mr-2 size-4 animate-spin" />
            ) : (
              <Sparkles className="mr-2 size-4" />
            )}
            Analyze Posture
          </Button>
        </div>

        {analysisError && (
          <div className="rounded-lg border border-destructive/40 bg-destructive/10 px-3.5 py-2.5 text-xs text-red-200">
            {analysisError}
          </div>
        )}

        {analysis && (
          <div className="space-y-3 rounded-lg border border-border/70 bg-background/60 p-4">
            <div className="whitespace-pre-line text-xs leading-6 text-foreground">
              {analysis.answer}
            </div>

            {analysis.priority_actions.length > 0 && (
              <div className="border-t border-border/60 pt-3">
                <p className="font-mono text-[10px] tracking-wider text-muted-foreground uppercase">
                  Recommended priority actions (read-only guidance)
                </p>
                <ul className="mt-2 space-y-1.5 text-xs text-muted-foreground">
                  {analysis.priority_actions.map((step, idx) => (
                    <li key={idx} className="flex gap-2">
                      <span className="font-mono text-violet-300">{idx + 1}.</span>
                      <span>{step}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {analysis.cited_finding_ids.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 border-t border-border/60 pt-3">
                <span className="font-mono text-[10px] text-muted-foreground uppercase mr-1">
                  Cited findings:
                </span>
                {analysis.cited_finding_ids.map((id) => {
                  const found = findingById.get(id)
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setSearch(id)}
                      title={found?.title}
                      className="rounded border border-violet-500/30 bg-violet-500/10 px-2 py-0.5 font-mono text-[10px] text-violet-300 hover:bg-violet-500/20"
                    >
                      {id}
                    </button>
                  )
                })}
              </div>
            )}
          </div>
        )}
      </Card>

      {/* Evidence-linked findings explorer */}
      <Card className="rounded-xl border-border/70 bg-card/60 p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold">Evidence-linked findings</h2>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Every control includes observed API evidence and operator remediation steps.
            </p>
          </div>
          <span className="rounded-full border border-border/70 bg-background/60 px-2.5 py-1 font-mono text-[10px] text-muted-foreground">
            {filteredFindings.length} / {data.findings.length} SHOWN
          </span>
        </div>

        {/* Filters */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-52 flex-1">
            <Search className="pointer-events-none absolute left-2.5 top-2.5 size-3.5 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter by ID, resource, framework, or evidence..."
              className="pl-8 text-xs"
            />
          </div>

          <select
            aria-label="Filter by status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as "all" | FindingStatus)}
            className="h-9 rounded-md border border-border bg-background px-2.5 text-xs outline-none"
          >
            <option value="all">All statuses</option>
            <option value="fail">Failed</option>
            <option value="warning">Warning</option>
            <option value="pass">Passed</option>
          </select>

          <select
            aria-label="Filter by severity"
            value={severityFilter}
            onChange={(e) => setSeverityFilter(e.target.value as "all" | FindingSeverity)}
            className="h-9 rounded-md border border-border bg-background px-2.5 text-xs outline-none"
          >
            <option value="all">All severities</option>
            <option value="critical">Critical</option>
            <option value="high">High</option>
            <option value="medium">Medium</option>
            <option value="low">Low</option>
          </select>

          <select
            aria-label="Filter by category"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="h-9 rounded-md border border-border bg-background px-2.5 text-xs outline-none"
          >
            <option value="all">All domains</option>
            {data.categories.map((c) => (
              <option key={c.category} value={c.category}>
                {c.category}
              </option>
            ))}
          </select>

          {(search || statusFilter !== "all" || severityFilter !== "all" || categoryFilter !== "all") && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setSearch("")
                setStatusFilter("all")
                setSeverityFilter("all")
                setCategoryFilter("all")
              }}
            >
              Reset
            </Button>
          )}
        </div>

        {/* Finding Cards */}
        <div className="space-y-3">
          {filteredFindings.length === 0 ? (
            <div className="rounded-lg border border-border/60 bg-background/40 p-6 text-center text-xs text-muted-foreground">
              No findings match the current filters.
            </div>
          ) : (
            filteredFindings.map((finding) => (
              <div
                key={finding.id}
                className="rounded-lg border border-border/70 bg-background/45 p-4 space-y-2.5"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    {finding.status === "pass" ? (
                      <CheckCircle2 className="size-4 text-emerald-400 shrink-0" />
                    ) : finding.status === "warning" ? (
                      <AlertTriangle className="size-4 text-amber-400 shrink-0" />
                    ) : (
                      <XCircle className="size-4 text-red-400 shrink-0" />
                    )}
                    <span className="font-mono text-xs font-semibold text-violet-300">
                      {finding.id}
                    </span>
                    <h3 className="text-xs font-semibold sm:text-sm">{finding.title}</h3>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <StatusBadge
                      label={finding.severity.toUpperCase()}
                      tone={severityToneMap[finding.severity]}
                    />
                    <StatusBadge
                      label={finding.status.toUpperCase()}
                      tone={statusToneMap[finding.status]}
                    />
                    <span className="rounded border border-border/70 bg-card px-2 py-0.5 font-mono text-[10px] text-muted-foreground">
                      {finding.framework}
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap gap-x-4 gap-y-1 font-mono text-[11px] text-muted-foreground">
                  <span>Domain: {finding.category}</span>
                  <span>Resource: {finding.resource}</span>
                  <span>Region: {finding.region}</span>
                </div>

                <p className="text-xs text-muted-foreground">{finding.description}</p>

                <div className="grid gap-2 sm:grid-cols-2">
                  <div className="rounded-md border border-border/60 bg-card/50 p-2.5">
                    <p className="font-mono text-[10px] tracking-wider text-muted-foreground uppercase">
                      Observed evidence
                    </p>
                    <p className="mt-1 font-mono text-[11px] leading-4 text-foreground/90 break-words">
                      {finding.evidence}
                    </p>
                  </div>
                  <div className="rounded-md border border-border/60 bg-card/50 p-2.5">
                    <p className="font-mono text-[10px] tracking-wider text-muted-foreground uppercase">
                      Recommended remediation
                    </p>
                    <p className="mt-1 text-[11px] leading-4 text-muted-foreground">
                      {finding.remediation}
                    </p>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>

        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-xs text-violet-300 hover:text-violet-200"
        >
          Back to agent hub <ArrowDownRight className="size-3.5" />
        </Link>
      </Card>
    </div>
  )
}

export default function CloudSecurityPage() {
  const [activeTab, setActiveTab] = useState("sample")
  const [accessKeyId, setAccessKeyId] = useState("")
  const [secretAccessKey, setSecretAccessKey] = useState("")
  const [sessionToken, setSessionToken] = useState("")
  const [region, setRegion] = useState("us-east-1")
  const [includeKubernetes, setIncludeKubernetes] = useState(true)

  const [realData, setRealData] = useState<CloudSecurityScan | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function handleScan(useDefaultCreds = false) {
    setLoading(true)
    setError(null)
    try {
      const payload = useDefaultCreds
        ? {
            region: region.trim() || "us-east-1",
            include_kubernetes: includeKubernetes,
          }
        : {
            aws_access_key_id: accessKeyId.trim() || undefined,
            aws_secret_access_key: secretAccessKey.trim() || undefined,
            aws_session_token: sessionToken.trim() || undefined,
            region: region.trim() || "us-east-1",
            include_kubernetes: includeKubernetes,
          }
      const data = await scanRealCloudSecurity(payload)
      setRealData(data)
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to run Cloud Security posture scan")
    } finally {
      setLoading(false)
    }
  }

  const showingReal = activeTab === "real" && realData !== null

  return (
    <div className="mx-auto max-w-7xl space-y-6 pb-8">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <Link
            href="/"
            className="mb-3 inline-flex items-center gap-1.5 text-xs text-muted-foreground transition-colors hover:text-foreground"
          >
            <ArrowLeft className="size-3.5" /> Agent Hub
          </Link>
          <div className="flex flex-wrap items-center gap-2">
            <ShieldCheck className="size-5 text-violet-300" />
            <h1 className="text-xl font-semibold tracking-tight">Cloud Security Agent</h1>
            {showingReal ? (
              <span className="rounded-full border border-emerald-500/25 bg-emerald-500/10 px-2.5 py-1 font-mono text-[10px] tracking-wider text-emerald-300">
                LIVE SCAN
              </span>
            ) : (
              <span className="rounded-full border border-amber-500/25 bg-amber-500/10 px-2.5 py-1 font-mono text-[10px] tracking-wider text-amber-300">
                SAMPLE DATA
              </span>
            )}
          </div>
          <p className="mt-1.5 text-xs text-muted-foreground">
            {showingReal
              ? `Read-only cloud posture, policy checks, and evidence-linked findings for ${realData.accountName}.`
              : `Posture visibility, risk prioritization, and evidence-linked findings for ${cloudSecuritySample.accountName}.`}
          </p>
        </div>

        <div className="rounded-lg border border-border/70 bg-card/40 px-3 py-2 text-right">
          <p className="font-mono text-[9px] tracking-wider text-muted-foreground uppercase">
            {showingReal ? "Connected account" : "Sample account"}
          </p>
          <p className="mt-0.5 font-mono text-xs">
            {showingReal ? realData.accountId : cloudSecuritySample.accountId}
          </p>
        </div>
      </div>

      <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <TabsList>
            <TabsTrigger value="sample">Sample Data</TabsTrigger>
            <TabsTrigger value="real">Real Account</TabsTrigger>
          </TabsList>

          {showingReal && (
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => void handleScan(!accessKeyId && !secretAccessKey)}
                disabled={loading}
              >
                <RefreshCw className={`mr-1.5 size-3.5 ${loading ? "animate-spin" : ""}`} />
                Rescan
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setRealData(null)
                  setError(null)
                }}
              >
                Disconnect
              </Button>
            </div>
          )}
        </div>

        <TabsContent value="sample" className="space-y-6">
          <div className="rounded-lg border border-amber-500/20 bg-amber-500/5 px-3.5 py-2.5 text-xs text-amber-100/80">
            This posture report is populated with illustrative sample data. Switch to{" "}
            <strong className="font-medium text-amber-200">Real Account</strong> to run a live
            read-only security scan against your AWS account.
          </div>
          <SecurityDashboardView data={cloudSecuritySample} isSample={true} />
        </TabsContent>

        <TabsContent value="real" className="space-y-6">
          {!realData ? (
            <Card className="rounded-xl border-border/70 bg-card/60 p-5 sm:p-6">
              <div className="flex items-start gap-3">
                <div className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-border/70 bg-background text-violet-300">
                  <KeyRound className="size-4" />
                </div>
                <div>
                  <h2 className="text-sm font-semibold">Run a Live Read-Only Security Scan</h2>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Provide read-only AWS IAM credentials (e.g. <code className="font-mono">SecurityAudit</code>{" "}
                    or <code className="font-mono">ReadOnlyAccess</code>) to evaluate IAM, S3, EBS,
                    EC2 Security Groups, and CloudTrail, or use the server&apos;s default AWS
                    credentials.
                  </p>
                </div>
              </div>

              {error && (
                <div className="mt-4 rounded-lg border border-destructive/40 bg-destructive/10 px-3.5 py-2.5 text-xs text-red-200">
                  {error}
                </div>
              )}

              <div className="mt-5 grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-muted-foreground">
                    AWS Access Key ID
                  </label>
                  <Input
                    type="text"
                    placeholder="AKIA..."
                    value={accessKeyId}
                    onChange={(e) => setAccessKeyId(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-muted-foreground">
                    AWS Secret Access Key
                  </label>
                  <Input
                    type="password"
                    placeholder="••••••••••••••••"
                    value={secretAccessKey}
                    onChange={(e) => setSecretAccessKey(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-muted-foreground">
                    Session Token (optional)
                  </label>
                  <Input
                    type="password"
                    placeholder="Optional STS session token"
                    value={sessionToken}
                    onChange={(e) => setSessionToken(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-muted-foreground">Region</label>
                  <Input
                    type="text"
                    placeholder="us-east-1"
                    value={region}
                    onChange={(e) => setRegion(e.target.value)}
                  />
                </div>
              </div>

              <label className="mt-4 inline-flex items-center gap-2 text-xs text-muted-foreground cursor-pointer select-none">
                <Checkbox
                  checked={includeKubernetes}
                  onCheckedChange={(checked) => setIncludeKubernetes(Boolean(checked))}
                />
                Include active Kubernetes cluster posture checks (if a cluster is connected)
              </label>

              <div className="mt-5 flex flex-wrap items-center gap-3">
                <Button
                  onClick={() => void handleScan(false)}
                  disabled={loading || !accessKeyId.trim() || !secretAccessKey.trim()}
                >
                  {loading && <Loader2 className="mr-2 size-4 animate-spin" />}
                  Scan AWS Account
                </Button>
                <Button
                  variant="outline"
                  onClick={() => void handleScan(true)}
                  disabled={loading}
                >
                  Use Server / Default Credentials
                </Button>
              </div>
            </Card>
          ) : (
            <SecurityDashboardView data={realData} isSample={false} />
          )}
        </TabsContent>
      </Tabs>
    </div>
  )
}
