"use client"

import { useState } from "react"
import {
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Loader2,
  Terminal,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import type { InvestigationStep } from "@/lib/types"

type InvestigationTimelineProps = {
  steps: InvestigationStep[]
  className?: string
}

export function InvestigationTimeline({
  steps,
  className,
}: InvestigationTimelineProps) {
  const [expandedSteps, setExpandedSteps] = useState<Record<number, boolean>>({
    1: true,
    3: true,
  })

  const toggleStep = (stepNumber: number) => {
    setExpandedSteps((prev) => ({
      ...prev,
      [stepNumber]: !prev[stepNumber],
    }))
  }

  return (
    <div className={cn("space-y-4", className)}>
      <div className="relative pl-6 before:absolute before:top-2 before:bottom-2 before:left-[11px] before:w-[2px] before:bg-border/60">
        {steps.map((step) => {
          const isExpanded = expandedSteps[step.stepNumber]
          const isCompleted = step.status === "completed"
          const isInProgress = step.status === "in_progress"

          return (
            <div key={step.stepNumber} className="relative pb-6 last:pb-0">
              {/* Step indicator node */}
              <div
                className={cn(
                  "absolute -left-6 top-0 flex size-6 items-center justify-center rounded-full border bg-background text-xs font-mono",
                  isCompleted &&
                    "border-emerald-500/40 bg-emerald-950/40 text-emerald-400",
                  isInProgress &&
                    "border-sky-500/50 bg-sky-950/40 text-sky-400 ring-2 ring-sky-500/20",
                  step.status === "pending" &&
                    "border-border/60 bg-muted/40 text-muted-foreground"
                )}
              >
                {isCompleted ? (
                  <CheckCircle2 className="size-3.5 stroke-[2.5]" />
                ) : isInProgress ? (
                  <Loader2 className="size-3.5 animate-spin" />
                ) : (
                  <span>{step.stepNumber}</span>
                )}
              </div>

              {/* Step body */}
              <div className="rounded-lg border border-border/60 bg-card/50 p-3.5 transition-colors hover:border-border">
                <div
                  className="flex cursor-pointer items-start justify-between gap-2"
                  onClick={() => toggleStep(step.stepNumber)}
                >
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-[11px] text-muted-foreground">
                        Step {step.stepNumber}
                      </span>
                      <h4 className="text-sm font-semibold text-foreground">
                        {step.title}
                      </h4>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      {step.description}
                    </p>
                  </div>

                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-xs"
                    className="shrink-0 text-muted-foreground"
                  >
                    {isExpanded ? (
                      <ChevronDown className="size-4" />
                    ) : (
                      <ChevronRight className="size-4" />
                    )}
                  </Button>
                </div>

                {/* Tool call details if available and expanded */}
                {step.toolCall && isExpanded && (
                  <div className="mt-3 rounded-md border border-border/50 bg-zinc-950 p-3 font-mono text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/40 pb-2">
                      <div className="flex items-center gap-2 text-emerald-400">
                        <Terminal className="size-3.5" />
                        <span className="font-bold">
                          tool::{step.toolCall.toolName}()
                        </span>
                      </div>
                      <div className="flex items-center gap-3 text-[11px] text-muted-foreground">
                        <span className="flex items-center gap-1">
                          <Clock className="size-3" />
                          {step.toolCall.durationMs}ms
                        </span>
                        <span className="rounded bg-zinc-800 px-1.5 py-0.5 text-zinc-300">
                          {step.toolCall.timestamp}
                        </span>
                      </div>
                    </div>

                    <div className="mt-2 space-y-2">
                      <div>
                        <span className="text-[10px] text-muted-foreground uppercase">
                          Parameters:
                        </span>
                        <pre className="mt-0.5 rounded bg-zinc-900/80 p-2 text-zinc-300 overflow-x-auto">
                          {JSON.stringify(step.toolCall.parameters, null, 2)}
                        </pre>
                      </div>

                      <div>
                        <span className="text-[10px] text-muted-foreground uppercase">
                          Telemetry Output Summary:
                        </span>
                        <p className="mt-0.5 text-zinc-300">
                          {step.toolCall.outputSummary}
                        </p>
                      </div>

                      {Boolean(step.toolCall.rawOutput) && (
                        <details className="mt-1 text-[11px] text-zinc-400">
                          <summary className="cursor-pointer hover:text-zinc-200">
                            Inspect raw tool payload
                          </summary>
                          <pre className="mt-1.5 max-h-40 overflow-auto rounded bg-zinc-900 p-2 text-zinc-300">
                            {JSON.stringify(step.toolCall.rawOutput, null, 2)}
                          </pre>
                        </details>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
