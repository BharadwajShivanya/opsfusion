"use client"

import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { useMounted } from "@/lib/hooks/use-mounted"
import { mockTimeSeriesMetrics } from "@/lib/mock"

export function ClusterMetricsChart() {
  const mounted = useMounted()

  if (!mounted) {
    return (
      <Card className="rounded-md border border-border/60 bg-card/60 p-4">
        <CardHeader className="p-0 pb-2">
          <CardTitle className="text-sm font-semibold">
            Cluster Resource Allocation (1h)
          </CardTitle>
        </CardHeader>
        <div className="flex h-56 items-center justify-center font-mono text-xs text-muted-foreground">
          Loading metrics telemetry...
        </div>
      </Card>
    )
  }

  return (
    <Card className="rounded-md border border-border/60 bg-card/60 p-4 backdrop-blur-xs">
      <div className="flex items-center justify-between pb-2">
        <div>
          <CardTitle className="text-sm font-semibold">
            Cluster Resource Allocation (1h)
          </CardTitle>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Aggregate CPU and Memory allocatable utilization
          </p>
        </div>
        <div className="flex items-center gap-3 font-mono text-xs">
          <span className="flex items-center gap-1.5 text-sky-400">
            <span className="size-2 rounded-full bg-sky-400" />
            CPU %
          </span>
          <span className="flex items-center gap-1.5 text-purple-400">
            <span className="size-2 rounded-full bg-purple-400" />
            Memory %
          </span>
        </div>
      </div>

      <CardContent className="p-0 pt-3">
        <div className="h-56 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart
              data={mockTimeSeriesMetrics}
              margin={{ top: 5, right: 10, left: -20, bottom: 0 }}
            >
              <defs>
                <linearGradient id="cpuGradient" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#38bdf8" stopOpacity={0.35} />
                  <stop offset="95%" stopColor="#38bdf8" stopOpacity={0} />
                </linearGradient>
                <linearGradient id="memGradient" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#c084fc" stopOpacity={0.35} />
                  <stop offset="95%" stopColor="#c084fc" stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid
                strokeDasharray="3 3"
                stroke="#27272a"
                vertical={false}
              />
              <XAxis
                dataKey="time"
                stroke="#71717a"
                fontSize={11}
                tickLine={false}
                axisLine={false}
              />
              <YAxis
                stroke="#71717a"
                fontSize={11}
                tickLine={false}
                axisLine={false}
                domain={[0, 100]}
                tickFormatter={(v) => `${v}%`}
              />
              <Tooltip
                content={({ active, payload, label }) => {
                  if (active && payload && payload.length) {
                    return (
                      <div className="rounded-md border border-border/80 bg-zinc-950 p-2.5 font-mono text-xs shadow-xl">
                        <p className="font-semibold text-zinc-300">{label}</p>
                        <div className="mt-1 space-y-1">
                          <p className="text-sky-400">
                            CPU: {payload[0]?.value}%
                          </p>
                          <p className="text-purple-400">
                            Memory: {payload[1]?.value}%
                          </p>
                        </div>
                      </div>
                    )
                  }
                  return null
                }}
              />
              <Area
                type="monotone"
                dataKey="cpuPercent"
                stroke="#38bdf8"
                strokeWidth={2}
                fillOpacity={1}
                fill="url(#cpuGradient)"
              />
              <Area
                type="monotone"
                dataKey="memoryPercent"
                stroke="#c084fc"
                strokeWidth={2}
                fillOpacity={1}
                fill="url(#memGradient)"
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </CardContent>
    </Card>
  )
}
