"use client"

import { useMemo, useState } from "react"
import { Layers, Search } from "lucide-react"
import { Input } from "@/components/ui/input"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { resourceStatusTone, StatusBadge } from "@/components/status-badge"
import { cn } from "@/lib/utils"
import type { Workload } from "@/lib/types"

export function WorkloadsTable({ workloads, namespaces }: { workloads: Workload[]; namespaces: string[] }) {
  const [namespace, setNamespace] = useState("all")
  const [resourceType, setResourceType] = useState("all")
  const [search, setSearch] = useState("")

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase()
    return workloads.filter((item) => {
      if (namespace !== "all" && item.namespace !== namespace) return false
      if (resourceType !== "all" && item.type !== resourceType) return false
      return !query || [item.name, item.namespace, item.node].some((value) => value.toLowerCase().includes(query))
    })
  }, [workloads, namespace, resourceType, search])

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="relative min-w-[200px] max-w-sm flex-1">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search workloads by name or node…" className="h-8 bg-card/60 pl-8 text-xs" />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center rounded-md border border-border/60 bg-muted/30 p-0.5 text-xs font-mono">
            {["all", "Pod", "Deployment"].map((type) => (
              <button key={type} type="button" onClick={() => setResourceType(type)} className={cn("rounded-sm px-2.5 py-1", resourceType === type ? "bg-background font-semibold text-foreground shadow-xs" : "text-muted-foreground hover:text-foreground")}>
                {type === "all" ? "All Types" : `${type}s`}
              </button>
            ))}
          </div>
          <label className="flex items-center gap-1.5 text-xs font-mono text-muted-foreground">
            <Layers className="size-3.5" />
            <select value={namespace} onChange={(event) => setNamespace(event.target.value)} className="h-8 rounded-md border border-border/60 bg-card/60 px-2 text-xs text-foreground">
              <option value="all">All Namespaces</option>
              {namespaces.map((item) => <option key={item} value={item}>{item}</option>)}
            </select>
          </label>
        </div>
      </div>

      <div className="overflow-hidden rounded-lg border border-border/70 bg-card/50">
        <Table>
          <TableHeader className="bg-muted/30">
            <TableRow><TableHead>Type</TableHead><TableHead>Name</TableHead><TableHead>Namespace</TableHead><TableHead>Status</TableHead><TableHead className="text-center">Ready</TableHead><TableHead className="text-center">Restarts</TableHead><TableHead>Node</TableHead><TableHead>Age</TableHead></TableRow>
          </TableHeader>
          <TableBody>
            {filtered.length === 0 ? (
              <TableRow><TableCell colSpan={8} className="py-8 text-center text-xs text-muted-foreground">No Kubernetes workloads match these filters.</TableCell></TableRow>
            ) : filtered.map((item) => (
              <TableRow key={item.id} className="hover:bg-muted/20">
                <TableCell className="font-mono text-[11px] text-muted-foreground">{item.type}</TableCell>
                <TableCell className="font-mono text-xs font-medium">{item.name}</TableCell>
                <TableCell className="font-mono text-xs text-muted-foreground">{item.namespace}</TableCell>
                <TableCell><StatusBadge label={item.status} tone={resourceStatusTone(item.status)} pulsing={item.status === "CrashLoopBackOff"} /></TableCell>
                <TableCell className="text-center font-mono text-xs">{item.ready}</TableCell>
                <TableCell className="text-center font-mono text-xs">{item.restarts}</TableCell>
                <TableCell className="font-mono text-[11px] text-muted-foreground">{item.node}</TableCell>
                <TableCell className="font-mono text-[11px] text-muted-foreground">{item.age}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  )
}
