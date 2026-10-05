import type { ReactNode } from "react"
import type { LucideIcon } from "lucide-react"
import { Card } from "@/components/ui/card"
import { cn } from "@/lib/utils"

type MetricCardTone = "default" | "success" | "warning" | "danger" | "info"

type MetricCardProps = {
  label: string
  value: string | number
  hint?: string
  subtext?: string
  icon?: LucideIcon
  tone?: MetricCardTone
  delta?: {
    value: string
    isPositive?: boolean
    isNeutral?: boolean
  }
  progressPercent?: number
  className?: string
  action?: ReactNode
}

const toneBorders: Record<MetricCardTone, string> = {
  default: "border-border/60 hover:border-border",
  success: "border-emerald-500/20 hover:border-emerald-500/40 bg-emerald-950/5",
  warning: "border-amber-500/30 hover:border-amber-500/50 bg-amber-950/5",
  danger: "border-red-500/30 hover:border-red-500/50 bg-red-950/10",
  info: "border-sky-500/20 hover:border-sky-500/40 bg-sky-950/5",
}

const toneValueColors: Record<MetricCardTone, string> = {
  default: "text-foreground",
  success: "text-emerald-400",
  warning: "text-amber-400",
  danger: "text-red-400",
  info: "text-sky-400",
}

export function MetricCard({
  label,
  value,
  hint,
  subtext,
  icon: Icon,
  tone = "default",
  delta,
  progressPercent,
  className,
  action,
}: MetricCardProps) {
  return (
    <Card
      className={cn(
        "relative overflow-hidden rounded-md border bg-card/60 p-4 backdrop-blur-xs transition-colors",
        toneBorders[tone],
        className
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <p className="truncate text-[11px] font-mono font-medium tracking-wider text-muted-foreground uppercase">
            {label}
          </p>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span
              className={cn(
                "font-mono text-2xl font-bold tracking-tight tabular-nums",
                toneValueColors[tone]
              )}
            >
              {value}
            </span>
            {hint && (
              <span className="font-mono text-xs text-muted-foreground">
                {hint}
              </span>
            )}
          </div>
        </div>

        {Icon && (
          <div className="rounded-md border border-border/50 bg-background/50 p-2 text-muted-foreground">
            <Icon className="size-4 shrink-0" />
          </div>
        )}

        {action}
      </div>

      {(delta || subtext) && (
        <div className="mt-2.5 flex items-center justify-between text-[11px]">
          {subtext && <span className="text-muted-foreground">{subtext}</span>}
          {delta && (
            <span
              className={cn(
                "font-mono font-medium",
                delta.isNeutral
                  ? "text-muted-foreground"
                  : delta.isPositive
                    ? "text-emerald-400"
                    : "text-red-400"
              )}
            >
              {delta.value}
            </span>
          )}
        </div>
      )}

      {progressPercent !== undefined && (
        <div className="mt-3">
          <div className="flex justify-between font-mono text-[10px] text-muted-foreground">
            <span>Utilization</span>
            <span>{progressPercent}%</span>
          </div>
          <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-muted/50">
            <div
              className={cn(
                "h-full rounded-full transition-all duration-500",
                progressPercent > 85
                  ? "bg-red-500"
                  : progressPercent > 70
                    ? "bg-amber-500"
                    : "bg-emerald-500"
              )}
              style={{ width: `${Math.min(Math.max(progressPercent, 0), 100)}%` }}
            />
          </div>
        </div>
      )}
    </Card>
  )
}
