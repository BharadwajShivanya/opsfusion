"use client"

import { useMemo, useState } from "react"
import Link from "next/link"
import {
  ArrowRight,
  Bot,
  Filter,
  Search,
} from "lucide-react"
import { buttonVariants } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { cn } from "@/lib/utils"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import {
  incidentStatusTone,
  severityTone,
  StatusBadge,
} from "@/components/status-badge"
import type { Incident } from "@/lib/types"

type IncidentTableProps = {
  incidents: Incident[]
  showFilters?: boolean
  compact?: boolean
}

export function IncidentTable({
  incidents,
  showFilters = false,
  compact = false,
}: IncidentTableProps) {
  const [search, setSearch] = useState("")
  const [severityFilter, setSeverityFilter] = useState<string>("all")
  const [statusFilter, setStatusFilter] = useState<string>("all")

  const filteredIncidents = useMemo(() => {
    return incidents.filter((item) => {
      const matchesSearch =
        search === "" ||
        item.issue.toLowerCase().includes(search.toLowerCase()) ||
        item.resource.toLowerCase().includes(search.toLowerCase()) ||
        item.namespace.toLowerCase().includes(search.toLowerCase())

      const matchesSeverity =
        severityFilter === "all" || item.severity === severityFilter

      const matchesStatus =
        statusFilter === "all" || item.status === statusFilter

      return matchesSearch && matchesSeverity && matchesStatus
    })
  }, [incidents, search, severityFilter, statusFilter])

  return (
    <div className="space-y-3">
      {showFilters && (
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="relative flex-1 min-w-[200px] max-w-sm">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search incidents by pod, issue, ns..."
              className="h-8 pl-8 text-xs bg-card/60"
            />
          </div>

          <div className="flex items-center gap-2">
            <div className="flex items-center gap-1 text-xs text-muted-foreground">
              <Filter className="size-3" />
              <span>Severity:</span>
            </div>
            <select
              value={severityFilter}
              onChange={(e) => setSeverityFilter(e.target.value)}
              className="h-8 rounded-md border border-border/60 bg-card/60 px-2 font-mono text-xs text-foreground focus:outline-none"
            >
              <option value="all">All Severities</option>
              <option value="critical">Critical</option>
              <option value="warning">Warning</option>
              <option value="info">Info</option>
            </select>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="h-8 rounded-md border border-border/60 bg-card/60 px-2 font-mono text-xs text-foreground focus:outline-none"
            >
              <option value="all">All Statuses</option>
              <option value="open">Open</option>
              <option value="investigating">Investigating</option>
              <option value="resolved">Resolved</option>
            </select>
          </div>
        </div>
      )}

      <div className="rounded-lg border border-border/70 bg-card/50 overflow-hidden backdrop-blur-xs">
        <Table>
          <TableHeader className="bg-muted/30">
            <TableRow className="hover:bg-transparent">
              <TableHead className="w-24">Severity</TableHead>
              <TableHead>Anomaly / Issue</TableHead>
              <TableHead>Target Resource</TableHead>
              <TableHead className="w-28">Namespace</TableHead>
              <TableHead className="w-28">Detected</TableHead>
              <TableHead className="w-28">Status</TableHead>
              <TableHead className="w-32 text-right">Action</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {filteredIncidents.length === 0 ? (
              <TableRow>
                <TableCell
                  colSpan={7}
                  className="py-8 text-center text-xs text-muted-foreground"
                >
                  No incidents match the selected criteria.
                </TableCell>
              </TableRow>
            ) : (
              filteredIncidents.map((incident) => (
                <TableRow
                  key={incident.id}
                  className="group hover:bg-muted/20 transition-colors"
                >
                  <TableCell>
                    <StatusBadge
                      label={incident.severity}
                      tone={severityTone(incident.severity)}
                    />
                  </TableCell>
                  <TableCell>
                    <div className="font-medium text-xs text-foreground">
                      {incident.issue}
                    </div>
                    {!compact && incident.rootCauseSnippet && (
                      <p className="mt-0.5 max-w-md truncate text-[11px] text-muted-foreground">
                        {incident.rootCauseSnippet}
                      </p>
                    )}
                  </TableCell>
                  <TableCell className="font-mono text-xs text-sky-400">
                    {incident.resource}
                  </TableCell>
                  <TableCell className="font-mono text-xs text-muted-foreground">
                    {incident.namespace}
                  </TableCell>
                  <TableCell className="text-xs text-muted-foreground whitespace-nowrap">
                    {incident.detected}
                  </TableCell>
                  <TableCell>
                    <StatusBadge
                      label={incident.status}
                      tone={incidentStatusTone(incident.status)}
                      pulsing={incident.status === "investigating"}
                    />
                  </TableCell>
                  <TableCell className="text-right">
                    <Link
                      href={`/investigation?incident=${incident.id}`}
                      className={cn(
                        buttonVariants({ variant: "ghost", size: "sm" }),
                        "h-7 gap-1 px-2 text-xs text-emerald-400 hover:bg-emerald-500/10 hover:text-emerald-300"
                      )}
                    >
                      <Bot className="size-3.5" />
                      <span>Investigate</span>
                      <ArrowRight className="size-3 opacity-60 group-hover:translate-x-0.5 transition-transform" />
                    </Link>
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>
    </div>
  )
}
