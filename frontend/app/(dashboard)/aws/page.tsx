"use client"

import { useState } from "react"
import Link from "next/link"
import {
  ArrowDownRight,
  ArrowLeft,
  ArrowUpRight,
  BadgeDollarSign,
  Boxes,
  CheckCircle2,
  Cloud,
  Database,
  Gauge,
  KeyRound,
  Lightbulb,
  Loader2,
  RefreshCw,
  Server,
  ShieldAlert,
} from "lucide-react"
import { Card } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { MetricCard } from "@/components/metric-card"
import { awsCostSample, type AwsCostSample } from "@/lib/mock/aws-cost"
import { fetchRealAwsCost } from "@/lib/api/aws-cost"

const serviceColors: Record<string, string> = {
  sky: "bg-sky-400",
  violet: "bg-violet-400",
  amber: "bg-amber-400",
  emerald: "bg-emerald-400",
  pink: "bg-pink-400",
  slate: "bg-slate-400",
}

const opportunityIcons = [Server, Boxes, Database]

function money(value: number) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  }).format(value)
}

function AwsCostDashboardView({
  data,
  isSample,
}: {
  data: AwsCostSample
  isSample: boolean
}) {
  const change =
    data.previousMonthSpend > 0
      ? ((data.monthlySpend - data.previousMonthSpend) / data.previousMonthSpend) * 100
      : 0
  const maxTrend = Math.max(1, ...data.trend.map((point) => point.spend))

  return (
    <div className="space-y-6">
      <section className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <MetricCard
          label="Spend this month"
          value={money(data.monthlySpend)}
          hint={data.period}
          icon={BadgeDollarSign}
          tone="info"
          delta={
            data.previousMonthSpend > 0
              ? {
                  value: `${change >= 0 ? "+" : ""}${change.toFixed(1)}% vs last month`,
                  isPositive: change <= 0,
                }
              : undefined
          }
        />
        <MetricCard
          label="Forecast at month end"
          value={money(data.forecast)}
          hint="Estimated"
          icon={Gauge}
          tone="default"
        />
        <MetricCard
          label="Potential savings"
          value={`${money(data.potentialSavings)}/mo`}
          hint={`${data.opportunities.length} ${data.opportunities.length === 1 ? "opportunity" : "opportunities"}`}
          icon={Lightbulb}
          tone="success"
        />
        <MetricCard
          label="Services tracked"
          value={data.services.length}
          hint={`Across ${data.regions.length} ${data.regions.length === 1 ? "region" : "regions"}`}
          icon={Boxes}
          tone="default"
        />
      </section>

      <section className="grid gap-4 xl:grid-cols-[1.25fr_1fr]">
        <Card className="rounded-xl border-border/70 bg-card/60 p-4 sm:p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold">Monthly spend trend</h2>
              <p className="mt-1 text-[11px] text-muted-foreground">
                {isSample ? "Six-month sample · USD" : "Six-month Cost Explorer · USD"}
              </p>
            </div>
            <div className="text-right">
              <p className="font-mono text-lg font-semibold">{money(data.monthlySpend)}</p>
              {data.previousMonthSpend > 0 && (
                <p className="inline-flex items-center gap-1 text-[10px] text-amber-300">
                  <ArrowUpRight className="size-3" /> {change.toFixed(1)}% vs last month
                </p>
              )}
            </div>
          </div>
          <div className="mt-6 flex h-52 items-end gap-2 border-b border-border/60 px-1 sm:gap-4">
            {data.trend.map((point, index) => (
              <div
                key={point.month}
                className="flex h-full flex-1 flex-col items-center justify-end gap-2"
              >
                <span className="font-mono text-[9px] text-muted-foreground">
                  {money(point.spend)}
                </span>
                <div
                  className={`w-full max-w-12 rounded-t-md ${
                    index === data.trend.length - 1 ? "bg-sky-400" : "bg-sky-400/30"
                  }`}
                  style={{ height: `${Math.max(12, (point.spend / maxTrend) * 72)}%` }}
                />
                <span className="pb-2 font-mono text-[10px] text-muted-foreground">
                  {point.month}
                </span>
              </div>
            ))}
          </div>
          <div className="mt-3 flex items-center justify-between text-[10px] text-muted-foreground">
            <span>{data.trend[0]?.month ?? "Start"}</span>
            <span>{data.trend[data.trend.length - 1]?.month ?? "Current"}</span>
          </div>
        </Card>

        <Card className="rounded-xl border-border/70 bg-card/60 p-4 sm:p-5">
          <div className="flex items-start justify-between">
            <div>
              <h2 className="text-sm font-semibold">Spend by service</h2>
              <p className="mt-1 text-[11px] text-muted-foreground">Current billing period</p>
            </div>
            <Database className="size-4 text-sky-300" />
          </div>
          <div className="mt-5 space-y-4">
            {data.services.length === 0 ? (
              <p className="text-xs text-muted-foreground">No service spend recorded for this period.</p>
            ) : (
              data.services.map((service) => (
                <div key={service.name}>
                  <div className="mb-1.5 flex items-center justify-between gap-2 text-xs">
                    <div className="flex min-w-0 items-center gap-2">
                      <span
                        className={`size-2 shrink-0 rounded-full ${
                          serviceColors[service.tone] ?? "bg-sky-400"
                        }`}
                      />
                      <span className="truncate">{service.name}</span>
                    </div>
                    <div className="flex shrink-0 items-center gap-2 font-mono">
                      <span>{money(service.spend)}</span>
                      <span
                        className={`text-[10px] ${
                          service.change.startsWith("+") ? "text-amber-300" : "text-emerald-300"
                        }`}
                      >
                        {service.change}
                      </span>
                    </div>
                  </div>
                  <div className="h-1.5 overflow-hidden rounded-full bg-muted/60">
                    <div
                      className={`h-full rounded-full ${
                        serviceColors[service.tone] ?? "bg-sky-400"
                      }`}
                      style={{ width: `${Math.min(100, service.share)}%` }}
                    />
                  </div>
                </div>
              ))
            )}
          </div>
        </Card>
      </section>

      <section className="grid gap-4 xl:grid-cols-[1.25fr_1fr]">
        <Card className="rounded-xl border-border/70 bg-card/60 p-4 sm:p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold">Optimization opportunities</h2>
              <p className="mt-1 text-[11px] text-muted-foreground">
                Suggestions are informational; no AWS changes are performed.
              </p>
            </div>
            <span className="rounded-full border border-emerald-500/20 bg-emerald-500/5 px-2.5 py-1 font-mono text-[10px] text-emerald-300">
              {data.opportunities.length} FOUND
            </span>
          </div>
          <div className="mt-4 space-y-2.5">
            {data.opportunities.length === 0 ? (
              <div className="rounded-lg border border-border/60 bg-background/40 p-4 text-xs text-muted-foreground">
                No Cost Explorer rightsizing or Savings Plans recommendations were returned for this account.
              </div>
            ) : (
              data.opportunities.map((item, index) => {
                const Icon = opportunityIcons[index % opportunityIcons.length]
                return (
                  <div
                    key={item.title}
                    className="flex flex-wrap items-start justify-between gap-3 rounded-lg border border-border/60 bg-background/40 p-3.5"
                  >
                    <div className="flex min-w-0 gap-3">
                      <div className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-border/70 bg-card text-sky-300">
                        <Icon className="size-4" />
                      </div>
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-xs font-medium">{item.title}</h3>
                          <span
                            className={`rounded px-1.5 py-0.5 font-mono text-[9px] ${
                              item.priority === "High"
                                ? "bg-amber-500/10 text-amber-300"
                                : "bg-muted text-muted-foreground"
                            }`}
                          >
                            {item.priority} priority
                          </span>
                        </div>
                        <p className="mt-1 text-[11px] leading-4 text-muted-foreground">
                          {item.detail}
                        </p>
                      </div>
                    </div>
                    <div className="ml-11 shrink-0 sm:ml-0 sm:text-right">
                      <p className="font-mono text-sm font-semibold text-emerald-300">
                        {item.savings}
                      </p>
                      <p className="text-[9px] text-muted-foreground">estimated savings</p>
                    </div>
                  </div>
                )
              })
            )}
          </div>
        </Card>

        <Card className="rounded-xl border-border/70 bg-card/60 p-4 sm:p-5">
          <div className="flex items-start justify-between">
            <div>
              <h2 className="text-sm font-semibold">Regional spend</h2>
              <p className="mt-1 text-[11px] text-muted-foreground">Allocation by AWS region</p>
            </div>
            <Cloud className="size-4 text-sky-300" />
          </div>
          <div className="mt-5 space-y-5">
            {data.regions.length === 0 ? (
              <p className="text-xs text-muted-foreground">No regional breakdown available.</p>
            ) : (
              data.regions.map((region) => (
                <div key={region.region}>
                  <div className="mb-1.5 flex justify-between text-xs">
                    <span className="font-mono">{region.region}</span>
                    <span className="font-mono text-muted-foreground">
                      {money(region.spend)} · {region.share}%
                    </span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-muted/60">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-sky-500 to-cyan-300"
                      style={{ width: `${Math.min(100, region.share)}%` }}
                    />
                  </div>
                </div>
              ))
            )}
          </div>
          <div className="mt-6 rounded-lg border border-border/60 bg-background/40 p-3 text-[11px] leading-5 text-muted-foreground">
            <div className="mb-1 flex items-center gap-2 font-medium text-foreground">
              {isSample ? (
                <>
                  <ShieldAlert className="size-3.5 text-amber-300" /> Data connection
                </>
              ) : (
                <>
                  <CheckCircle2 className="size-3.5 text-emerald-300" /> Live Cost Explorer
                </>
              )}
            </div>
            {isSample
              ? "AWS billing data is sample content for this preview. Switch to the Real Account tab to connect Cost Explorer with read-only AWS access."
              : `Connected to AWS account ${data.accountId} via read-only Cost Explorer APIs.`}
          </div>
          <Link
            href="/"
            className="mt-4 inline-flex items-center gap-1.5 text-xs text-sky-300 hover:text-sky-200"
          >
            Back to agent hub <ArrowDownRight className="size-3.5" />
          </Link>
        </Card>
      </section>
    </div>
  )
}

export default function AwsCostDashboardPage() {
  const [activeTab, setActiveTab] = useState("sample")
  const [accessKeyId, setAccessKeyId] = useState("")
  const [secretAccessKey, setSecretAccessKey] = useState("")
  const [sessionToken, setSessionToken] = useState("")
  const [region, setRegion] = useState("us-east-1")

  const [realData, setRealData] = useState<AwsCostSample | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function handleConnect(useDefaultCreds = false) {
    setLoading(true)
    setError(null)
    try {
      const payload = useDefaultCreds
        ? { region: region.trim() || "us-east-1" }
        : {
            aws_access_key_id: accessKeyId.trim() || undefined,
            aws_secret_access_key: secretAccessKey.trim() || undefined,
            aws_session_token: sessionToken.trim() || undefined,
            region: region.trim() || "us-east-1",
          }
      const data = await fetchRealAwsCost(payload)
      setRealData(data)
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to connect to AWS Cost Explorer")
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
            <Cloud className="size-5 text-sky-300" />
            <h1 className="text-xl font-semibold tracking-tight">AWS Cloud Cost Optimization</h1>
            {showingReal ? (
              <span className="rounded-full border border-emerald-500/25 bg-emerald-500/10 px-2.5 py-1 font-mono text-[10px] tracking-wider text-emerald-300">
                LIVE ACCOUNT
              </span>
            ) : (
              <span className="rounded-full border border-amber-500/25 bg-amber-500/10 px-2.5 py-1 font-mono text-[10px] tracking-wider text-amber-300">
                SAMPLE DATA
              </span>
            )}
          </div>
          <p className="mt-1.5 text-xs text-muted-foreground">
            {showingReal
              ? `Live spend visibility and optimization insights for ${realData.accountName}.`
              : `A preview of spend visibility and optimization insights for ${awsCostSample.accountName}.`}
          </p>
        </div>

        <div className="rounded-lg border border-border/70 bg-card/40 px-3 py-2 text-right">
          <p className="font-mono text-[9px] tracking-wider text-muted-foreground uppercase">
            {showingReal ? "Connected account" : "Sample account"}
          </p>
          <p className="mt-0.5 font-mono text-xs">
            {showingReal ? realData.accountId : awsCostSample.accountId}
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
                onClick={() => handleConnect(!accessKeyId && !secretAccessKey)}
                disabled={loading}
              >
                <RefreshCw className={`mr-1.5 size-3.5 ${loading ? "animate-spin" : ""}`} />
                Refresh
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
            This dashboard is populated with illustrative data only. It is not connected to an AWS
            account and does not represent actual charges.
          </div>
          <AwsCostDashboardView data={awsCostSample} isSample={true} />
        </TabsContent>

        <TabsContent value="real" className="space-y-6">
          {!realData ? (
            <Card className="rounded-xl border-border/70 bg-card/60 p-5 sm:p-6">
              <div className="flex items-start gap-3">
                <div className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-border/70 bg-background text-sky-300">
                  <KeyRound className="size-4" />
                </div>
                <div>
                  <h2 className="text-sm font-semibold">Connect your AWS Account</h2>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Enter read-only IAM credentials with <code className="font-mono">ce:GetCostAndUsage</code>,{" "}
                    <code className="font-mono">ce:GetCostForecast</code>, and{" "}
                    <code className="font-mono">sts:GetCallerIdentity</code> permissions, or use the
                    backend&apos;s default AWS credentials.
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

              <div className="mt-5 flex flex-wrap items-center gap-3">
                <Button
                  onClick={() => handleConnect(false)}
                  disabled={loading || !accessKeyId.trim() || !secretAccessKey.trim()}
                >
                  {loading && <Loader2 className="mr-2 size-4 animate-spin" />}
                  Connect AWS Account
                </Button>
                <Button
                  variant="outline"
                  onClick={() => handleConnect(true)}
                  disabled={loading}
                >
                  Use Server / Default Credentials
                </Button>
              </div>
            </Card>
          ) : (
            <AwsCostDashboardView data={realData} isSample={false} />
          )}
        </TabsContent>
      </Tabs>
    </div>
  )
}
