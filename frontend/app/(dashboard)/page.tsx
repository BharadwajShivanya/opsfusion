"use client"

import Link from "next/link"
import {
  Activity,
  ArrowRight,
  ArrowUpRight,
  Boxes,
  CheckCircle2,
  Cloud,
  Cpu,
  ShieldCheck,
  Sparkles,
  TriangleAlert,
} from "lucide-react"
import { Card } from "@/components/ui/card"
import type { ClusterOverview } from "@/lib/api/kubernetes"
import { useKubernetesData } from "@/lib/hooks/use-kubernetes-data"
import { awsCostSample } from "@/lib/mock/aws-cost"
import { cloudSecuritySample } from "@/lib/mock/cloud-security"

const usd = (value: number, digits = 0) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", minimumFractionDigits: digits, maximumFractionDigits: digits }).format(value)
const awsChange = ((awsCostSample.monthlySpend - awsCostSample.previousMonthSpend) / awsCostSample.previousMonthSpend) * 100

// Derived from the same sample module as the AWS page, so the two never disagree.
const awsPreview = {
  monthlySpend: usd(awsCostSample.monthlySpend, 2),
  change: `${awsChange >= 0 ? "+" : ""}${awsChange.toFixed(1)}% vs last month`,
  forecast: usd(awsCostSample.forecast),
  opportunities: `${usd(awsCostSample.potentialSavings)}/mo`,
}

export default function AgentHubPage() {
  const { data: cluster, loading, error } = useKubernetesData<ClusterOverview>("/clusters/overview")
  const connected = Boolean(cluster)
  const healthTone = cluster?.health === "Healthy" ? "success" : cluster ? "warning" : "default"

  return (
    <div className="mx-auto max-w-7xl space-y-8 pb-8">
      <section className="relative overflow-hidden rounded-2xl border border-border/70 bg-card/50 px-6 py-8 sm:px-9 sm:py-10">
        <div className="pointer-events-none absolute -right-16 -top-24 size-80 rounded-full bg-emerald-500/10 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-28 right-1/3 size-64 rounded-full bg-sky-500/10 blur-3xl" />
        <div className="relative max-w-3xl">
          <div className="mb-5 inline-flex items-center gap-2 rounded-full border border-emerald-500/20 bg-emerald-500/5 px-3 py-1 font-mono text-[10px] tracking-[0.18em] text-emerald-300 uppercase">
            <Cpu className="size-3.5" /> Cloud operations workspace
          </div>
          <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">OpsFusion</h1>
          <p className="mt-3 max-w-2xl text-sm leading-6 text-muted-foreground sm:text-base">
            Focused agents for understanding your infrastructure. Choose a workspace to inspect Kubernetes health, explore cloud cost signals, or audit cloud security posture.
          </p>
          <div className="mt-6 flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-border/70 bg-background/60 px-3 py-1.5">
              <CheckCircle2 className="size-3.5 text-emerald-400" /> 3 agents available
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-border/70 bg-background/60 px-3 py-1.5">
              <Sparkles className="size-3.5 text-violet-400" /> Read-only posture &amp; cost analysis
            </span>
          </div>
        </div>
      </section>

      <section className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="font-mono text-[10px] tracking-[0.18em] text-muted-foreground uppercase">Agent workspaces</p>
            <h2 className="mt-1 text-lg font-semibold">Choose where to start</h2>
          </div>
          <p className="text-xs text-muted-foreground">Each agent has its own focused dashboard.</p>
        </div>

        <div className="grid gap-4 xl:grid-cols-3">
          <Link href="/kubernetes" className="group block rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400">
            <Card className="h-full rounded-2xl border-emerald-500/20 bg-card/70 transition-all group-hover:-translate-y-0.5 group-hover:border-emerald-500/45 group-hover:bg-card">
              <div className="flex items-start justify-between px-5 pt-5">
                <div className="flex size-11 items-center justify-center rounded-xl border border-emerald-500/25 bg-emerald-500/10 text-emerald-300">
                  <Boxes className="size-5" />
                </div>
                <span className={`rounded-full border px-2.5 py-1 font-mono text-[10px] ${connected ? "border-emerald-500/25 bg-emerald-500/10 text-emerald-300" : "border-border bg-muted/50 text-muted-foreground"}`}>
                  {loading ? "CHECKING" : connected ? "CONNECTED" : "SETUP NEEDED"}
                </span>
              </div>
              <div className="px-5 pt-4">
                <h3 className="flex items-center gap-2 text-base font-semibold">
                  Kubernetes Troubleshooting <ArrowUpRight className="size-4 text-muted-foreground transition-colors group-hover:text-emerald-300" />
                </h3>
                <p className="mt-1.5 min-h-10 text-xs leading-5 text-muted-foreground">Inspect cluster health, workloads, events, and guided troubleshooting.</p>
              </div>
              <div className="mx-5 mt-4 rounded-xl border border-border/60 bg-background/50 p-3.5">
                <div className="mb-3 flex items-center justify-between">
                  <span className="font-mono text-[10px] tracking-wider text-muted-foreground uppercase">Live cluster snapshot</span>
                  {cluster && <span className="max-w-28 truncate text-[10px] text-muted-foreground">{cluster.name}</span>}
                </div>
                {cluster ? (
                  <div className="grid grid-cols-3 gap-2">
                    <MiniStat label="Health" value={cluster.health} tone={healthTone} />
                    <MiniStat label="Pods" value={cluster.total_pods} />
                    <MiniStat label="Unhealthy" value={cluster.unhealthy_pod_count} tone={cluster.unhealthy_pod_count ? "danger" : "success"} />
                  </div>
                ) : (
                  <div className="flex min-h-16 items-center gap-2 text-xs text-muted-foreground">
                    <TriangleAlert className="size-4 shrink-0 text-amber-400" />
                    {error?.code === "NO_CLUSTER_CONNECTED" ? "Connect a cluster to load live Kubernetes status." : loading ? "Loading cluster status…" : "Cluster snapshot is unavailable."}
                  </div>
                )}
              </div>
              <div className="flex items-center justify-between px-5 py-4 text-xs">
                <span className="text-muted-foreground">Live cluster data</span>
                <span className="inline-flex items-center gap-1 font-medium text-emerald-300">Open workspace <ArrowRight className="size-3.5 transition-transform group-hover:translate-x-0.5" /></span>
              </div>
            </Card>
          </Link>

          <Link href="/aws" className="group block rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400">
            <Card className="h-full rounded-2xl border-sky-500/20 bg-card/70 transition-all group-hover:-translate-y-0.5 group-hover:border-sky-500/45 group-hover:bg-card">
              <div className="flex items-start justify-between px-5 pt-5">
                <div className="flex size-11 items-center justify-center rounded-xl border border-sky-500/25 bg-sky-500/10 text-sky-300">
                  <Cloud className="size-5" />
                </div>
                <span className="rounded-full border border-amber-500/25 bg-amber-500/10 px-2.5 py-1 font-mono text-[10px] text-amber-300">SAMPLE DATA</span>
              </div>
              <div className="px-5 pt-4">
                <h3 className="flex items-center gap-2 text-base font-semibold">
                  AWS Cloud Cost <ArrowUpRight className="size-4 text-muted-foreground transition-colors group-hover:text-sky-300" />
                </h3>
                <p className="mt-1.5 min-h-10 text-xs leading-5 text-muted-foreground">Explore spend trends, service breakdowns, forecasts, and savings opportunities.</p>
              </div>
              <div className="mx-5 mt-4 rounded-xl border border-border/60 bg-background/50 p-3.5">
                <div className="mb-3 flex items-start justify-between gap-3">
                  <div>
                    <p className="font-mono text-[10px] tracking-wider text-muted-foreground uppercase">Estimated monthly spend</p>
                    <p className="mt-1 font-mono text-2xl font-semibold">{awsPreview.monthlySpend}</p>
                  </div>
                  <span className="mt-1 rounded-md bg-amber-500/10 px-2 py-1 font-mono text-[10px] text-amber-300">{awsPreview.change}</span>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <MiniStat label="Forecast" value={awsPreview.forecast} />
                  <MiniStat label="Potential savings" value={awsPreview.opportunities} tone="success" />
                </div>
              </div>
              <div className="flex items-center justify-between px-5 py-4 text-xs">
                <span className="text-muted-foreground">Illustrative AWS data</span>
                <span className="inline-flex items-center gap-1 font-medium text-sky-300">Open workspace <ArrowRight className="size-3.5 transition-transform group-hover:translate-x-0.5" /></span>
              </div>
            </Card>
          </Link>

          <Link href="/security" className="group block rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400">
            <Card className="h-full rounded-2xl border-violet-500/20 bg-card/70 transition-all group-hover:-translate-y-0.5 group-hover:border-violet-500/45 group-hover:bg-card">
              <div className="flex items-start justify-between px-5 pt-5">
                <div className="flex size-11 items-center justify-center rounded-xl border border-violet-500/25 bg-violet-500/10 text-violet-300">
                  <ShieldCheck className="size-5" />
                </div>
                <span className="rounded-full border border-violet-500/25 bg-violet-500/10 px-2.5 py-1 font-mono text-[10px] text-violet-300">READY · LIVE SCAN</span>
              </div>
              <div className="px-5 pt-4">
                <h3 className="flex items-center gap-2 text-base font-semibold">
                  Cloud Security Agent <ArrowUpRight className="size-4 text-muted-foreground transition-colors group-hover:text-violet-300" />
                </h3>
                <p className="mt-1.5 min-h-10 text-xs leading-5 text-muted-foreground">Cloud posture, policy checks, risk prioritization, and evidence-linked security findings.</p>
              </div>
              <div className="mx-5 mt-4 rounded-xl border border-border/60 bg-background/50 p-3.5">
                <div className="mb-3 flex items-start justify-between gap-3">
                  <div>
                    <p className="font-mono text-[10px] tracking-wider text-muted-foreground uppercase">Sample posture score</p>
                    <p className="mt-1 font-mono text-2xl font-semibold">{cloudSecuritySample.postureScore}/100</p>
                  </div>
                  <span className="mt-1 rounded-md bg-red-500/10 px-2 py-1 font-mono text-[10px] text-red-300">
                    {cloudSecuritySample.severityCounts.critical} critical · {cloudSecuritySample.severityCounts.high} high
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <MiniStat label="Passed" value={cloudSecuritySample.passedChecks} tone="success" />
                  <MiniStat label="Failed" value={cloudSecuritySample.failedChecks} tone="danger" />
                  <MiniStat label="Warnings" value={cloudSecuritySample.warningChecks} tone="warning" />
                </div>
              </div>
              <div className="flex items-center justify-between px-5 py-4 text-xs">
                <span className="text-muted-foreground">Sample + live AWS scan</span>
                <span className="inline-flex items-center gap-1 font-medium text-violet-300">Open workspace <ArrowRight className="size-3.5 transition-transform group-hover:translate-x-0.5" /></span>
              </div>
            </Card>
          </Link>
        </div>
      </section>

      <section className="grid gap-3 sm:grid-cols-3">
        <ValueNote icon={Activity} title="Evidence first" text="Agent insights are designed to separate observed data from interpretation." />
        <ValueNote icon={ShieldCheck} title="Human controlled" text="Kubernetes changes require an explicit operator approval." />
        <ValueNote icon={Cloud} title="One workspace" text="Move between focused infrastructure agents from one home screen." />
      </section>
    </div>
  )
}

function MiniStat({ label, value, tone = "default" }: { label: string; value: string | number; tone?: "default" | "success" | "warning" | "danger" }) {
  const colors = {
    default: "text-foreground",
    success: "text-emerald-300",
    warning: "text-amber-300",
    danger: "text-red-300",
  }
  return (
    <div className="min-w-0 rounded-lg border border-border/50 bg-card/50 px-2.5 py-2">
      <p className="truncate font-mono text-[9px] tracking-wider text-muted-foreground uppercase">{label}</p>
      <p className={`mt-1 truncate font-mono text-sm font-semibold ${colors[tone]}`}>{value}</p>
    </div>
  )
}

function ValueNote({ icon: Icon, title, text }: { icon: typeof Activity; title: string; text: string }) {
  return (
    <div className="flex gap-3 rounded-xl border border-border/60 bg-card/30 p-3.5">
      <Icon className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
      <div><h3 className="text-xs font-medium">{title}</h3><p className="mt-1 text-[11px] leading-4 text-muted-foreground">{text}</p></div>
    </div>
  )
}
