import { AlertTriangle, RefreshCw } from "lucide-react"
import { Button } from "@/components/ui/button"

type ErrorStateProps = {
  title?: string
  message: string
  code?: string
  technicalDetails?: string
  onRetry?: () => void
}

export function ErrorState({
  title = "Telemetry Query Failed",
  message,
  code,
  technicalDetails,
  onRetry,
}: ErrorStateProps) {
  return (
    <div className="flex flex-col items-center justify-center rounded-lg border border-red-500/20 bg-red-950/10 p-8 text-center">
      <div className="rounded-full bg-red-500/10 p-3 text-red-400">
        <AlertTriangle className="size-6" />
      </div>
      <h3 className="mt-3 font-semibold text-foreground">{title}</h3>
      <p className="mt-1 max-w-md text-sm text-muted-foreground">{message}</p>

      {code && (
        <span className="mt-2 inline-block rounded-sm bg-muted px-2 py-0.5 font-mono text-xs text-muted-foreground">
          Error Code: {code}
        </span>
      )}

      {technicalDetails && (
        <pre className="mt-3 max-w-lg whitespace-pre-wrap break-words rounded-md border border-border/40 bg-background/80 p-3 text-left font-mono text-xs text-red-300">
          {technicalDetails}
        </pre>
      )}

      {onRetry && (
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="mt-4 gap-2"
          onClick={onRetry}
        >
          <RefreshCw className="size-3.5" />
          Retry Query
        </Button>
      )}
    </div>
  )
}
