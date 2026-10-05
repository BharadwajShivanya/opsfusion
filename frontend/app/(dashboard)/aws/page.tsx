import Link from "next/link"
import {
  ArrowDownRight,
  ArrowLeft,
  ArrowUpRight,
  BadgeDollarSign,
  Boxes,
  Cloud,
  Database,
  Gauge,
  Lightbulb,
  Server,
  ShieldAlert,
} from "lucide-react"
import { Card } from "@/components/ui/card"
import { MetricCard } from "@/components/metric-card"
import { awsCostSample } from "@/lib/mock/aws-cost"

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
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(value)
}

export default function AwsCostDashboardPage() {
  const change = ((awsCostSample.monthlySpend - awsCostSample.previousMonthSpend) / awsCostSample.previousMonthSpend) * 100
  const maxTrend = Math.max(...awsCostSample.trend.map((point) => point.spend))

  return (
    <div className="mx-auto max-w-7xl space-y-6 pb-8">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <Link href="/" className="mb-3 inline-flex items-center gap-1.5 text-xs text-muted-foreground transition-colors hover:text-foreground">
            <ArrowLeft className="size-3.5" /> Agent Hub
          </Link>
          <div className="flex flex-wrap items-center gap-2">
            <Cloud className="size-5 text-sky-300" />
            <h1 className="text-xl font-semibold tracking-tight">AWS Cloud Cost Optimization</h1>
            <span className="rounded-full border border-amber-500/25 bg-amber-500/10 px-2.5 py-1 font-mono text-[10px] tracking-wider text-amber-300">SAMPLE DATA</span>
          </div>
          <p className="mt-1.5 text-xs text-muted-foreground">A preview of spend visibility and optimization insights for {awsCostSample.accountName}.</p>
        </div>
        <div className="rounded-lg border border-border/70 bg-card/40 px-3 py-2 text-right">
          <p className="font-mono text-[9px] tracking-wider text-muted-foreground uppercase">Sample account</p>
          <p className="mt-0.5 font-mono text-xs">{awsCostSample.accountId}</p>
        </div>
      </div>

      <div className="rounded-lg border border-amber-500/20 bg-amber-500/5 px-3.5 py-2.5 text-xs text-amber-100/80">
        This dashboard is populated with illustrative data only. It is not connected to an AWS account and does not represent actual charges.
      </div>

      <section className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <MetricCard label="Spend this month" value={money(awsCostSample.monthlySpend)} hint={awsCostSample.period} icon={BadgeDollarSign} tone="info" delta={{ value: `+${change.toFixed(1)}% vs last month`, isPositive: false }} />
        <MetricCard label="Forecast at month end" value={money(awsCostSample.forecast)} hint="Estimated" icon={Gauge} tone="default" />
        <MetricCard label="Potential savings" value={`${money(awsCostSample.potentialSavings)}/mo`} hint="3 opportunities" icon={Lightbulb} tone="success" />
        <MetricCard label="Services tracked" value={awsCostSample.services.length} hint="Across 3 regions" icon={Boxes} tone="default" />
      </section>

      <section className="grid gap-4 xl:grid-cols-[1.25fr_1fr]">
        <Card className="rounded-xl border-border/70 bg-card/60 p-4 sm:p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div><h2 className="text-sm font-semibold">Monthly spend trend</h2><p className="mt-1 text-[11px] text-muted-foreground">Six-month sample · USD</p></div>
            <div className="text-right"><p className="font-mono text-lg font-semibold">{money(awsCostSample.monthlySpend)}</p><p className="inline-flex items-center gap-1 text-[10px] text-amber-300"><ArrowUpRight className="size-3" /> {change.toFixed(1)}% from September</p></div>
          </div>
          <div className="mt-6 flex h-52 items-end gap-2 border-b border-border/60 px-1 sm:gap-4">
            {awsCostSample.trend.map((point, index) => (
              <div key={point.month} className="flex h-full flex-1 flex-col items-center justify-end gap-2">
                <span className="font-mono text-[9px] text-muted-foreground">{money(point.spend)}</span>
                <div className={`w-full max-w-12 rounded-t-md ${index === awsCostSample.trend.length - 1 ? "bg-sky-400" : "bg-sky-400/30"}`} style={{ height: `${Math.max(12, (point.spend / maxTrend) * 72)}%` }} />
                <span className="pb-2 font-mono text-[10px] text-muted-foreground">{point.month}</span>
              </div>
            ))}
          </div>
          <div className="mt-3 flex items-center justify-between text-[10px] text-muted-foreground"><span>May 2026</span><span>October 2026</span></div>
        </Card>

        <Card className="rounded-xl border-border/70 bg-card/60 p-4 sm:p-5">
          <div className="flex items-start justify-between"><div><h2 className="text-sm font-semibold">Spend by service</h2><p className="mt-1 text-[11px] text-muted-foreground">Current billing period</p></div><Database className="size-4 text-sky-300" /></div>
          <div className="mt-5 space-y-4">
            {awsCostSample.services.map((service) => (
              <div key={service.name}>
                <div className="mb-1.5 flex items-center justify-between gap-2 text-xs">
                  <div className="flex min-w-0 items-center gap-2"><span className={`size-2 shrink-0 rounded-full ${serviceColors[service.tone]}`} /><span className="truncate">{service.name}</span></div>
                  <div className="flex shrink-0 items-center gap-2 font-mono"><span>{money(service.spend)}</span><span className={`text-[10px] ${service.change.startsWith("+") ? "text-amber-300" : "text-emerald-300"}`}>{service.change}</span></div>
                </div>
                <div className="h-1.5 overflow-hidden rounded-full bg-muted/60"><div className={`h-full rounded-full ${serviceColors[service.tone]}`} style={{ width: `${service.share}%` }} /></div>
              </div>
            ))}
          </div>
        </Card>
      </section>

      <section className="grid gap-4 xl:grid-cols-[1.25fr_1fr]">
        <Card className="rounded-xl border-border/70 bg-card/60 p-4 sm:p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div><h2 className="text-sm font-semibold">Optimization opportunities</h2><p className="mt-1 text-[11px] text-muted-foreground">Suggestions are informational; no AWS changes are performed.</p></div>
            <span className="rounded-full border border-emerald-500/20 bg-emerald-500/5 px-2.5 py-1 font-mono text-[10px] text-emerald-300">{awsCostSample.opportunities.length} FOUND</span>
          </div>
          <div className="mt-4 space-y-2.5">
            {awsCostSample.opportunities.map((item, index) => {
              const Icon = opportunityIcons[index]
              return (
                <div key={item.title} className="flex flex-wrap items-start justify-between gap-3 rounded-lg border border-border/60 bg-background/40 p-3.5">
                  <div className="flex min-w-0 gap-3"><div className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-border/70 bg-card text-sky-300"><Icon className="size-4" /></div><div><div className="flex flex-wrap items-center gap-2"><h3 className="text-xs font-medium">{item.title}</h3><span className={`rounded px-1.5 py-0.5 font-mono text-[9px] ${item.priority === "High" ? "bg-amber-500/10 text-amber-300" : "bg-muted text-muted-foreground"}`}>{item.priority} priority</span></div><p className="mt-1 text-[11px] leading-4 text-muted-foreground">{item.detail}</p></div></div>
                  <div className="ml-11 shrink-0 sm:ml-0 sm:text-right"><p className="font-mono text-sm font-semibold text-emerald-300">{item.savings}</p><p className="text-[9px] text-muted-foreground">estimated savings</p></div>
                </div>
              )
            })}
          </div>
        </Card>

        <Card className="rounded-xl border-border/70 bg-card/60 p-4 sm:p-5">
          <div className="flex items-start justify-between"><div><h2 className="text-sm font-semibold">Regional spend</h2><p className="mt-1 text-[11px] text-muted-foreground">Allocation by AWS region</p></div><Cloud className="size-4 text-sky-300" /></div>
          <div className="mt-5 space-y-5">
            {awsCostSample.regions.map((region) => (
              <div key={region.region}>
                <div className="mb-1.5 flex justify-between text-xs"><span className="font-mono">{region.region}</span><span className="font-mono text-muted-foreground">{money(region.spend)} · {region.share}%</span></div>
                <div className="h-2 overflow-hidden rounded-full bg-muted/60"><div className="h-full rounded-full bg-gradient-to-r from-sky-500 to-cyan-300" style={{ width: `${region.share}%` }} /></div>
              </div>
            ))}
          </div>
          <div className="mt-6 rounded-lg border border-border/60 bg-background/40 p-3 text-[11px] leading-5 text-muted-foreground">
            <div className="mb-1 flex items-center gap-2 font-medium text-foreground"><ShieldAlert className="size-3.5 text-amber-300" /> Data connection</div>
            AWS billing data is sample content for this preview. Cost Explorer integration can be added later with read-only AWS access.
          </div>
          <Link href="/" className="mt-4 inline-flex items-center gap-1.5 text-xs text-sky-300 hover:text-sky-200">Back to agent hub <ArrowDownRight className="size-3.5" /></Link>
        </Card>
      </section>
    </div>
  )
}
