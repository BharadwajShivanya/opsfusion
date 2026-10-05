"use client"

import { useMemo, useState } from "react"
import {
  Check,
  Copy,
  Download,
  Filter,
  Terminal,
  WrapText,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { cn } from "@/lib/utils"

type LogViewerProps = {
  logs: string[]
  title?: string
  resourceName?: string
  namespace?: string
  containerName?: string
  maxHeight?: string
  className?: string
}

export function LogViewer({
  logs,
  title = "Container Logs",
  resourceName,
  namespace,
  containerName,
  maxHeight = "480px",
  className,
}: LogViewerProps) {
  const [filterText, setFilterText] = useState("")
  const [wrapLines, setWrapLines] = useState(false)
  const [copied, setCopied] = useState(false)

  const filteredLogs = useMemo(() => {
    if (!filterText.trim()) return logs
    const lower = filterText.toLowerCase()
    return logs.filter((line) => line.toLowerCase().includes(lower))
  }, [logs, filterText])

  const handleCopy = () => {
    navigator.clipboard.writeText(logs.join("\n"))
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  const handleDownload = () => {
    const blob = new Blob([logs.join("\n")], { type: "text/plain" })
    const url = URL.createObjectURL(blob)
    const a = document.createElement("a")
    a.href = url
    a.download = `${resourceName || "container"}-logs.txt`
    a.click()
    URL.revokeObjectURL(url)
  }

  const formatLine = (line: string) => {
    // Detect log level patterns
    if (line.includes("[FATAL]") || line.includes("[ERROR]") || line.includes("level=error") || line.includes("SIGKILL")) {
      return "text-red-400 font-medium"
    }
    if (line.includes("[WARN]") || line.includes("level=warning")) {
      return "text-amber-300"
    }
    if (line.includes("[INFO]") || line.includes("level=info")) {
      return "text-zinc-300"
    }
    if (line.includes("[DEBUG]")) {
      return "text-zinc-500"
    }
    return "text-zinc-400"
  }

  return (
    <div
      className={cn(
        "flex flex-col overflow-hidden rounded-lg border border-border/80 bg-zinc-950 text-zinc-200 shadow-2xl",
        className
      )}
    >
      {/* Header bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/60 bg-zinc-900/90 px-3 py-2 text-xs">
        <div className="flex items-center gap-2">
          <Terminal className="size-4 text-emerald-400" />
          <span className="font-semibold text-foreground">{title}</span>
          {resourceName && (
            <span className="rounded bg-zinc-800 px-1.5 py-0.5 font-mono text-[11px] text-zinc-300">
              {namespace ? `${namespace}/` : ""}
              {resourceName}
            </span>
          )}
          {containerName && (
            <span className="font-mono text-[11px] text-muted-foreground">
              ({containerName})
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          <div className="relative">
            <Filter className="pointer-events-none absolute top-1/2 left-2 size-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={filterText}
              onChange={(e) => setFilterText(e.target.value)}
              placeholder="Filter logs (e.g. error)..."
              className="h-7 w-44 bg-zinc-950 pl-7 text-xs sm:w-56"
            />
          </div>

          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            onClick={() => setWrapLines(!wrapLines)}
            className={cn(
              "text-zinc-400 hover:text-white",
              wrapLines && "bg-zinc-800 text-white"
            )}
            title="Toggle line wrap"
          >
            <WrapText className="size-3.5" />
          </Button>

          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            onClick={handleCopy}
            className="text-zinc-400 hover:text-white"
            title="Copy logs"
          >
            {copied ? (
              <Check className="size-3.5 text-emerald-400" />
            ) : (
              <Copy className="size-3.5" />
            )}
          </Button>

          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            onClick={handleDownload}
            className="text-zinc-400 hover:text-white"
            title="Download log file"
          >
            <Download className="size-3.5" />
          </Button>
        </div>
      </div>

      {/* Terminal View */}
      <div
        className="overflow-auto p-2 font-mono text-xs leading-relaxed select-text"
        style={{ maxHeight }}
      >
        {filteredLogs.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-8 text-zinc-500">
            <p>No log entries match &quot;{filterText}&quot;</p>
            <Button
              type="button"
              variant="link"
              size="sm"
              onClick={() => setFilterText("")}
              className="mt-1 text-xs text-zinc-400"
            >
              Clear filter
            </Button>
          </div>
        ) : (
          <table className="w-full border-collapse">
            <tbody>
              {filteredLogs.map((line, index) => (
                <tr
                  key={index}
                  className="group hover:bg-zinc-900/60 transition-colors"
                >
                  <td className="w-10 pr-3 text-right font-mono text-[11px] text-zinc-600 select-none group-hover:text-zinc-400 align-top">
                    {index + 1}
                  </td>
                  <td
                    className={cn(
                      "py-0.5",
                      formatLine(line),
                      wrapLines ? "break-all whitespace-pre-wrap" : "whitespace-pre"
                    )}
                  >
                    {line}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* Footer Info */}
      <div className="flex items-center justify-between border-t border-border/40 bg-zinc-900/80 px-3 py-1 font-mono text-[10px] text-zinc-500">
        <span>
          Showing {filteredLogs.length} of {logs.length} lines
        </span>
        <span className="flex items-center gap-1.5">
          <span className="size-1.5 rounded-full bg-emerald-500 animate-pulse" />
          Snapshot buffer
        </span>
      </div>
    </div>
  )
}
