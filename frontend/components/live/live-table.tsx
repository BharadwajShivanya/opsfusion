"use client"

import type { ReactNode } from "react"
import { Inbox, RefreshCw } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { EmptyState } from "@/components/empty-state"
import { ErrorState } from "@/components/common/error-state"
import type { BackendError } from "@/components/live/api"

export type Column<T> = {
  header: string
  cell: (row: T) => ReactNode
  className?: string
}

type Props<T> = {
  title: string
  rows: T[] | null
  columns: Column<T>[]
  rowKey: (row: T) => string
  loading: boolean
  error: BackendError | null
  onRetry: () => void
  emptyTitle: string
  emptyDescription?: string
  toolbar?: ReactNode
}

/** Table with explicit loading / empty / error+retry states (NFR-REL-2). */
export function LiveTable<T>({
  title, rows, columns, rowKey, loading, error, onRetry, emptyTitle, emptyDescription, toolbar,
}: Props<T>) {
  if (error) {
    return <ErrorState title={`Could not load ${title.toLowerCase()}`} message={error.message} code={error.code} onRetry={onRetry} />
  }
  return (
    <Card className="rounded-lg border border-border/80 bg-card/70 p-0">
      <div className="flex flex-wrap items-center gap-2 border-b border-border/50 px-4 py-3">
        <h2 className="mr-auto text-sm font-semibold">{title}</h2>
        {toolbar}
        <Button size="sm" variant="outline" className="gap-1.5" onClick={onRetry} disabled={loading}>
          <RefreshCw className={`size-3.5 ${loading ? "animate-spin" : ""}`} />
          Refresh
        </Button>
      </div>
      {loading && rows === null ? (
        <div className="space-y-2 p-4">
          {[0, 1, 2].map((item) => <div key={item} className="h-8 animate-pulse rounded bg-muted/40" />)}
        </div>
      ) : !rows || rows.length === 0 ? (
        <EmptyState title={emptyTitle} description={emptyDescription} icon={Inbox} className="m-4" />
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-border/50 text-[11px] uppercase tracking-wide text-muted-foreground">
              <tr>{columns.map((column) => <th key={column.header} className={`px-4 py-2 font-medium ${column.className ?? ""}`}>{column.header}</th>)}</tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={rowKey(row)} className="border-b border-border/30 align-top last:border-0 hover:bg-muted/20">
                  {columns.map((column) => <td key={column.header} className={`px-4 py-2.5 ${column.className ?? ""}`}>{column.cell(row)}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  )
}
