"use client"

import { useMemo, useState } from "react"
import {
  Code2,
  Download,
  Filter,
  Search,
  ShieldCheck,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { PageHeader } from "@/components/page-header"
import {
  auditResultTone,
  StatusBadge,
} from "@/components/status-badge"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { DEMO_NOTICE, mockAuditEntries } from "@/lib/mock"
import type { AuditEntry } from "@/lib/types"

export default function AuditPage() {
  const [search, setSearch] = useState("")
  const [actorFilter, setActorFilter] = useState("all")
  const [resultFilter, setResultFilter] = useState("all")
  const [selectedEntry, setSelectedEntry] = useState<AuditEntry | null>(null)

  const filteredEntries = useMemo(() => {
    return mockAuditEntries.filter((entry) => {
      const q = search.toLowerCase()
      const matchesSearch =
        search === "" ||
        entry.action.toLowerCase().includes(q) ||
        entry.resource.toLowerCase().includes(q) ||
        entry.user.toLowerCase().includes(q)

      const matchesActor =
        actorFilter === "all" || entry.actorType === actorFilter

      const matchesResult =
        resultFilter === "all" || entry.result === resultFilter

      return matchesSearch && matchesActor && matchesResult
    })
  }, [search, actorFilter, resultFilter])

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <PageHeader
          title="Security & Operations Audit Trail"
          description={`${DEMO_NOTICE} Immutable audit records capturing all agent diagnostic queries, operator authorizations, and cluster mutations.`}
        />
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="gap-2 text-xs"
          onClick={() => {
            const blob = new Blob(
              [JSON.stringify(mockAuditEntries, null, 2)],
              { type: "application/json" }
            )
            const url = URL.createObjectURL(blob)
            const a = document.createElement("a")
            a.href = url
            a.download = "opsfusion-audit-log.json"
            a.click()
            URL.revokeObjectURL(url)
          }}
        >
          <Download className="size-3.5" />
          Export JSON
        </Button>
      </div>

      {/* Filter and Search Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative flex-1 min-w-[200px] max-w-sm">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by action, resource, actor..."
            className="h-8 pl-8 text-xs bg-card/60"
          />
        </div>

        <div className="flex items-center gap-2.5">
          <div className="flex items-center gap-1.5 text-xs text-muted-foreground font-mono">
            <Filter className="size-3" />
            <span>Actor:</span>
          </div>
          <select
            value={actorFilter}
            onChange={(e) => setActorFilter(e.target.value)}
            className="h-8 rounded-md border border-border/60 bg-card/60 px-2 font-mono text-xs text-foreground focus:outline-none"
          >
            <option value="all">All Actors</option>
            <option value="agent">Agent (Tool Calls)</option>
            <option value="operator">Operator (Humans)</option>
            <option value="system">System (Automated)</option>
          </select>

          <select
            value={resultFilter}
            onChange={(e) => setResultFilter(e.target.value)}
            className="h-8 rounded-md border border-border/60 bg-card/60 px-2 font-mono text-xs text-foreground focus:outline-none"
          >
            <option value="all">All Results</option>
            <option value="success">Success</option>
            <option value="denied">Denied</option>
            <option value="error">Error</option>
          </select>
        </div>
      </div>

      {/* Audit Log Table */}
      <div className="rounded-lg border border-border/70 bg-card/50 overflow-hidden backdrop-blur-xs">
        <Table>
          <TableHeader className="bg-muted/30">
            <TableRow className="hover:bg-transparent">
              <TableHead className="w-36">Timestamp</TableHead>
              <TableHead className="w-44">Actor</TableHead>
              <TableHead>Action</TableHead>
              <TableHead>Resource Target</TableHead>
              <TableHead className="w-32">Cluster</TableHead>
              <TableHead className="w-24">Result</TableHead>
              <TableHead className="w-20 text-right">Details</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {filteredEntries.length === 0 ? (
              <TableRow>
                <TableCell
                  colSpan={7}
                  className="py-8 text-center text-xs text-muted-foreground"
                >
                  No audit log entries found matching criteria.
                </TableCell>
              </TableRow>
            ) : (
              filteredEntries.map((entry) => (
                <TableRow
                  key={entry.id}
                  className="hover:bg-muted/20 transition-colors"
                >
                  <TableCell className="font-mono text-[11px] text-muted-foreground whitespace-nowrap">
                    {entry.timestamp}
                  </TableCell>
                  <TableCell>
                    <span
                      className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 font-mono text-[11px] ${
                        entry.actorType === "agent"
                          ? "bg-purple-500/15 text-purple-400"
                          : entry.actorType === "operator"
                            ? "bg-sky-500/15 text-sky-400"
                            : "bg-zinc-500/15 text-zinc-300"
                      }`}
                    >
                      {entry.user}
                    </span>
                  </TableCell>
                  <TableCell>
                    <span className="font-mono text-xs font-semibold text-foreground">
                      {entry.action}
                    </span>
                    {entry.details && (
                      <p className="mt-0.5 max-w-sm truncate text-[11px] text-muted-foreground">
                        {entry.details}
                      </p>
                    )}
                  </TableCell>
                  <TableCell className="font-mono text-xs text-sky-400">
                    {entry.resource}
                  </TableCell>
                  <TableCell className="font-mono text-xs text-muted-foreground">
                    {entry.cluster}
                  </TableCell>
                  <TableCell>
                    <StatusBadge
                      label={entry.result}
                      tone={auditResultTone(entry.result)}
                    />
                  </TableCell>
                  <TableCell className="text-right">
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-xs"
                      onClick={() => setSelectedEntry(entry)}
                      title="Inspect full audit record"
                      className="text-muted-foreground hover:text-foreground"
                    >
                      <Code2 className="size-3.5" />
                    </Button>
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>

      {/* Audit Detail Dialog */}
      <Dialog
        open={!!selectedEntry}
        onOpenChange={(open) => !open && setSelectedEntry(null)}
      >
        <DialogContent className="sm:max-w-xl">
          <DialogHeader>
            <div className="flex items-center gap-2">
              <ShieldCheck className="size-4 text-emerald-400" />
              <DialogTitle className="font-mono text-sm">
                Audit Record: {selectedEntry?.id}
              </DialogTitle>
            </div>
          </DialogHeader>

          {selectedEntry && (
            <div className="space-y-3 py-2 font-mono text-xs">
              <div className="grid grid-cols-2 gap-2 rounded-md border border-border/60 bg-muted/30 p-3">
                <div>
                  <span className="text-muted-foreground">Timestamp:</span>
                  <p className="text-foreground">{selectedEntry.timestamp}</p>
                </div>
                <div>
                  <span className="text-muted-foreground">Actor:</span>
                  <p className="text-foreground">{selectedEntry.user}</p>
                </div>
                <div>
                  <span className="text-muted-foreground">Action:</span>
                  <p className="text-foreground">{selectedEntry.action}</p>
                </div>
                <div>
                  <span className="text-muted-foreground">Resource:</span>
                  <p className="text-sky-400">{selectedEntry.resource}</p>
                </div>
              </div>

              <div>
                <span className="text-muted-foreground uppercase text-[10px]">
                  Raw Audit Payload (JSON):
                </span>
                <pre className="mt-1 rounded-md border border-border/60 bg-zinc-950 p-3 text-xs text-zinc-300 overflow-x-auto leading-relaxed">
                  {JSON.stringify(selectedEntry, null, 2)}
                </pre>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  )
}
