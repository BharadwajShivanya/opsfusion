"use client"

import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from "recharts"
import { Card, CardContent, CardTitle } from "@/components/ui/card"
import { useMounted } from "@/lib/hooks/use-mounted"
import type { KubernetesPod } from "@/lib/api/kubernetes"

const COLOR_MAP: Record<string, string> = {
  Running: "#10b981",
  Succeeded: "#38bdf8",
  "Not ready": "#f59e0b",
  Pending: "#eab308",
  CrashLoopBackOff: "#ef4444",
  ImagePullBackOff: "#f97316",
  ErrImagePull: "#f97316",
  OOMKilled: "#f43f5e",
  Failed: "#dc2626",
}

/** Bucket a live pod into one display status (worst container wins). */
export function podHealthLabel(pod: KubernetesPod): string {
  if (pod.containers.some((container) => container.state !== "running" && container.last_terminated_reason === "OOMKilled")) return "OOMKilled"
  const waiting = pod.containers.find((container) => container.state === "waiting" && container.reason)
  if (waiting?.reason) return waiting.reason
  const terminated = pod.containers.find((container) => container.state === "terminated" && container.reason && container.reason !== "Completed")
  if (terminated?.reason) return terminated.reason
  if (pod.phase === "Running" && pod.containers.some((container) => !container.ready)) return "Not ready"
  return pod.phase ?? "Unknown"
}

export function PodDistributionChart({ pods }: { pods: KubernetesPod[] }) {
  const mounted = useMounted()
  const counts = new Map<string, number>()
  for (const pod of pods) {
    const label = podHealthLabel(pod)
    counts.set(label, (counts.get(label) ?? 0) + 1)
  }
  const data = [...counts.entries()]
    .map(([label, count]) => ({ label, count }))
    .sort((a, b) => b.count - a.count)
  const totalPods = pods.length

  return (
    <Card className="rounded-md border border-border/60 bg-card/60 p-4 backdrop-blur-xs">
      <div className="pb-2">
        <CardTitle className="text-sm font-semibold">Pod Health Distribution</CardTitle>
        <p className="mt-0.5 text-xs text-muted-foreground">{totalPods} pods across all namespaces · live</p>
      </div>

      <CardContent className="p-0 pt-2">
        {!mounted ? (
          <div className="flex h-48 items-center justify-center font-mono text-xs text-muted-foreground">Loading…</div>
        ) : totalPods === 0 ? (
          <div className="flex h-48 items-center justify-center font-mono text-xs text-muted-foreground">No pods</div>
        ) : (
          <div className="flex flex-col items-center gap-4 sm:flex-row">
            <div className="relative h-48 w-48 shrink-0">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Tooltip
                    content={({ active, payload }) => {
                      if (!active || !payload?.length) return null
                      const item = payload[0].payload as { label: string; count: number }
                      return (
                        <div className="rounded-md border border-border/80 bg-zinc-950 p-2 font-mono text-xs shadow-xl">
                          <p className="font-semibold text-zinc-200">{item.label}</p>
                          <p className="text-muted-foreground">{item.count} pods ({((item.count / totalPods) * 100).toFixed(1)}%)</p>
                        </div>
                      )
                    }}
                  />
                  <Pie data={data} cx="50%" cy="50%" innerRadius={50} outerRadius={75} paddingAngle={3} dataKey="count" isAnimationActive={false}>
                    {data.map((entry) => <Cell key={entry.label} fill={COLOR_MAP[entry.label] ?? "#71717a"} />)}
                  </Pie>
                </PieChart>
              </ResponsiveContainer>
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
                <span className="font-mono text-2xl font-bold">{totalPods}</span>
                <span className="font-mono text-[10px] text-muted-foreground uppercase">Pods</span>
              </div>
            </div>

            <div className="w-full flex-1 space-y-2.5">
              {data.map((item) => {
                const pct = Math.round((item.count / totalPods) * 100)
                const color = COLOR_MAP[item.label] ?? "#71717a"
                return (
                  <div key={item.label} className="text-xs">
                    <div className="flex items-center justify-between font-mono">
                      <span className="flex items-center gap-2">
                        <span className="size-2 rounded-full" style={{ backgroundColor: color }} />
                        <span className="text-foreground">{item.label}</span>
                      </span>
                      <span className="text-muted-foreground">{item.count} ({pct}%)</span>
                    </div>
                    <div className="mt-1 h-1 w-full overflow-hidden rounded-full bg-muted/40">
                      <div className="h-full rounded-full" style={{ width: `${pct}%`, backgroundColor: color }} />
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  )
}
