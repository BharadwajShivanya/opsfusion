"use client"

import {
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
} from "recharts"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { useMounted } from "@/lib/hooks/use-mounted"
import { mockPodDistribution } from "@/lib/mock"

const COLOR_MAP: Record<string, string> = {
  Running: "#10b981", // emerald-500
  Pending: "#f59e0b", // amber-500
  CrashLoopBackOff: "#ef4444", // red-500
  OOMKilled: "#f43f5e", // rose-500
}

export function PodDistributionChart() {
  const mounted = useMounted()

  const totalPods = mockPodDistribution.reduce(
    (acc, curr) => acc + curr.count,
    0
  )

  if (!mounted) {
    return (
      <Card className="rounded-md border border-border/60 bg-card/60 p-4">
        <CardHeader className="p-0 pb-2">
          <CardTitle className="text-sm font-semibold">
            Pod Health Distribution
          </CardTitle>
        </CardHeader>
        <div className="flex h-56 items-center justify-center font-mono text-xs text-muted-foreground">
          Loading distribution telemetry...
        </div>
      </Card>
    )
  }

  return (
    <Card className="rounded-md border border-border/60 bg-card/60 p-4 backdrop-blur-xs">
      <div className="flex items-center justify-between pb-2">
        <div>
          <CardTitle className="text-sm font-semibold">
            Pod Health Distribution
          </CardTitle>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {totalPods} total pods active across all namespaces
          </p>
        </div>
      </div>

      <CardContent className="p-0 pt-2">
        <div className="flex flex-col items-center gap-4 sm:flex-row">
          <div className="relative h-48 w-48 shrink-0">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Tooltip
                  content={({ active, payload }) => {
                    if (active && payload && payload.length) {
                      const data = payload[0].payload
                      return (
                        <div className="rounded-md border border-border/80 bg-zinc-950 p-2 font-mono text-xs shadow-xl">
                          <p className="font-semibold text-zinc-200">
                            {data.label}
                          </p>
                          <p className="text-muted-foreground">
                            {data.count} pods (
                            {((data.count / totalPods) * 100).toFixed(1)}%)
                          </p>
                        </div>
                      )
                    }
                    return null
                  }}
                />
                <Pie
                  data={mockPodDistribution}
                  cx="50%"
                  cy="50%"
                  innerRadius={50}
                  outerRadius={75}
                  paddingAngle={3}
                  dataKey="count"
                >
                  {mockPodDistribution.map((entry, index) => (
                    <Cell
                      key={`cell-${index}`}
                      fill={COLOR_MAP[entry.label] || "#71717a"}
                    />
                  ))}
                </Pie>
              </PieChart>
            </ResponsiveContainer>
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
              <span className="font-mono text-2xl font-bold">{totalPods}</span>
              <span className="font-mono text-[10px] text-muted-foreground uppercase">
                Pods
              </span>
            </div>
          </div>

          <div className="flex-1 space-y-2.5">
            {mockPodDistribution.map((item) => {
              const pct = ((item.count / totalPods) * 100).toFixed(0)
              const color = COLOR_MAP[item.label] || "#71717a"
              return (
                <div key={item.label} className="text-xs">
                  <div className="flex items-center justify-between font-mono">
                    <span className="flex items-center gap-2">
                      <span
                        className="size-2 rounded-full"
                        style={{ backgroundColor: color }}
                      />
                      <span className="text-foreground">{item.label}</span>
                    </span>
                    <span className="text-muted-foreground">
                      {item.count} ({pct}%)
                    </span>
                  </div>
                  <div className="mt-1 h-1 w-full overflow-hidden rounded-full bg-muted/40">
                    <div
                      className="h-full rounded-full"
                      style={{
                        width: `${pct}%`,
                        backgroundColor: color,
                      }}
                    />
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      </CardContent>
    </Card>
  )
}
