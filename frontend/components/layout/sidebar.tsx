"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import {
  Activity,
  Cloud,
  Boxes,
  Cpu,
  FileCheck2,
  HardDrive,
  Home,
  Lightbulb,
  Radio,
  ScrollText,
  Settings,
  ShieldCheck,
  Sparkles,
} from "lucide-react"
import type { ClusterConnection } from "@/lib/api/kubernetes"
import { useKubernetesData } from "@/lib/hooks/use-kubernetes-data"
import { cn } from "@/lib/utils"

type SidebarProps = {
  onNavigate?: () => void
}

const agentItems = [
  { href: "/", label: "Agent Hub", icon: Home, badge: "HOME" },
  { href: "/kubernetes", label: "Kubernetes", icon: Boxes, badge: "LIVE" },
  { href: "/aws", label: "AWS Cloud Cost", icon: Cloud, badge: "SAMPLE" },
  { href: "/security", label: "Cloud Security", icon: ShieldCheck, badge: "LIVE" },
]

const kubernetesItems = [
  { href: "/clusters", label: "Clusters", icon: HardDrive },
  { href: "/workloads", label: "Workloads", icon: Boxes },
  { href: "/incidents", label: "Incidents", icon: Activity },
  { href: "/investigation", label: "AI Investigation", icon: Sparkles },
  { href: "/recommendations", label: "Recommendations", icon: Lightbulb },
  { href: "/actions", label: "Actions", icon: FileCheck2 },
  { href: "/audit", label: "Audit Logs", icon: ScrollText },
  { href: "/settings", label: "Settings", icon: Settings },
]

export function Sidebar({ onNavigate }: SidebarProps) {
  const pathname = usePathname()
  const { data: cluster, error, loading } = useKubernetesData<ClusterConnection>("/clusters/current")
  const inKubernetesWorkspace = pathname === "/kubernetes" || kubernetesItems.some((item) => pathname === item.href || pathname.startsWith(`${item.href}/`))

  return (
    <div className="flex h-full flex-col bg-sidebar text-sidebar-foreground border-r border-sidebar-border">
      {/* Brand Header */}
      <div className="flex items-center gap-2.5 border-b border-sidebar-border px-4 py-3.5">
        <div className="flex size-7 items-center justify-center rounded-md bg-emerald-500/15 border border-emerald-500/30 text-emerald-400">
          <Cpu className="size-4 stroke-[2.2]" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <span className="font-semibold text-sm tracking-tight text-sidebar-foreground">
              OpsFusion
            </span>
            <span className="rounded bg-emerald-500/10 px-1 py-0.2 font-mono text-[9px] text-emerald-400 font-medium border border-emerald-500/20">
              MULTI-AGENT
            </span>
          </div>
          <p className="text-[11px] text-muted-foreground truncate">
            Agentic DevOps Platform
          </p>
        </div>
      </div>

      {/* Navigation Links */}
      <nav className="flex-1 overflow-y-auto px-2.5 py-3 space-y-0.5">
        <div className="px-2 pb-1.5 text-[10px] font-mono font-medium text-muted-foreground uppercase tracking-wider">
          Agent Workspaces
        </div>
        {agentItems.map((item) => {
          const active =
            item.href === "/"
              ? pathname === "/"
              : pathname === item.href || (item.href === "/kubernetes" && pathname.startsWith("/kubernetes/"))
          const Icon = item.icon

          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={onNavigate}
              className={cn(
                "group flex items-center justify-between rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors",
                active
                  ? "bg-sidebar-accent text-sidebar-accent-foreground font-semibold"
                  : "text-muted-foreground hover:bg-sidebar-accent/50 hover:text-sidebar-foreground"
              )}
            >
              <div className="flex items-center gap-2.5">
                <Icon
                  className={cn(
                    "size-4 shrink-0 transition-colors",
                    active
                      ? "text-emerald-400"
                      : "text-muted-foreground group-hover:text-sidebar-foreground"
                  )}
                />
                <span>{item.label}</span>
              </div>
              <span className="font-mono text-[8px] tracking-wider text-muted-foreground">{item.badge}</span>
            </Link>
          )
        })}
        {inKubernetesWorkspace && (
          <>
            <div className="px-2 pb-1.5 pt-5 text-[10px] font-mono font-medium text-muted-foreground uppercase tracking-wider">
              Kubernetes Workspace
            </div>
            {kubernetesItems.map((item) => {
              const active = pathname === item.href || pathname.startsWith(`${item.href}/`)
              const Icon = item.icon
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={onNavigate}
                  className={cn(
                    "group flex items-center gap-2.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors",
                    active ? "bg-sidebar-accent text-sidebar-accent-foreground font-semibold" : "text-muted-foreground hover:bg-sidebar-accent/50 hover:text-sidebar-foreground"
                  )}
                >
                  <Icon className={cn("size-4 shrink-0", active ? "text-emerald-400" : "text-muted-foreground group-hover:text-sidebar-foreground")} />
                  <span>{item.label}</span>
                </Link>
              )
            })}
          </>
        )}
      </nav>

      {/* Cluster Status Footer */}
      {inKubernetesWorkspace && <div className="border-t border-sidebar-border p-3 bg-muted/10">
        <div className="rounded-md border border-border/60 bg-card/40 p-2.5">
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-1.5 font-mono text-[11px] font-medium text-foreground">
              <Radio className={`size-3 ${cluster ? "text-emerald-400" : error ? "text-muted-foreground" : "text-amber-400"}`} />
              {cluster?.name ?? (loading ? "Checking cluster…" : "No active cluster")}
            </span>
            <span className="font-mono text-[10px] text-muted-foreground">
              {cluster?.version ?? "—"}
            </span>
          </div>
          <div className="mt-2 flex items-center justify-between font-mono text-[10px] text-muted-foreground">
            <span>Nodes: {cluster?.node_count ?? "—"}</span>
            <span>Namespaces: {cluster?.namespace_count ?? "—"}</span>
          </div>
        </div>
      </div>}
    </div>
  )
}
