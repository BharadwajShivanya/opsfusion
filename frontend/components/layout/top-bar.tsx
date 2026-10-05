"use client"

import { useState } from "react"
import { usePathname } from "next/navigation"
import {
  Circle,
  Cloud,
  Cpu,
  HardDrive,
  Menu,
  RefreshCw,
  Search,
} from "lucide-react"
import Link from "next/link"
import { Button } from "@/components/ui/button"
import type { ClusterConnection } from "@/lib/api/kubernetes"
import { useKubernetesData } from "@/lib/hooks/use-kubernetes-data"

type TopBarProps = {
  onOpenSidebar?: () => void
}

export function TopBar({ onOpenSidebar }: TopBarProps) {
  const pathname = usePathname()
  const isAwsWorkspace = pathname.startsWith("/aws")
  const isAgentHub = pathname === "/"
  const { data: currentCluster, error } = useKubernetesData<ClusterConnection>("/clusters/current")
  const [isRefreshing, setIsRefreshing] = useState(false)

  const handleRefresh = () => {
    setIsRefreshing(true)
    window.dispatchEvent(new Event("opsfusion:refresh"))
    setTimeout(() => setIsRefreshing(false), 800)
  }

  const connectionLabel = currentCluster ? currentCluster.name : error?.code === "NO_CLUSTER_CONNECTED" ? "No cluster connected" : error ? "Connection unavailable" : "Checking connection…"

  return (
    <header className="flex h-13 shrink-0 items-center justify-between gap-3 border-b border-border/80 bg-background/95 px-3 md:px-4 backdrop-blur-md">
      {/* Left: Mobile hamburger & Cluster Selector */}
      <div className="flex items-center gap-2.5">
        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          className="lg:hidden"
          onClick={onOpenSidebar}
          aria-label="Open navigation"
        >
          <Menu className="size-4" />
        </Button>

        <Link href={isAwsWorkspace || isAgentHub ? "/" : "/clusters"} className="flex max-w-[230px] items-center gap-2 rounded-md border border-border/70 bg-card/60 px-2.5 py-1.5 font-mono text-xs">
          {isAwsWorkspace ? <Cloud className="size-3.5 shrink-0 text-sky-300" /> : isAgentHub ? <Cpu className="size-3.5 shrink-0 text-emerald-400" /> : <HardDrive className="size-3.5 shrink-0 text-emerald-400" />}
          <span className="truncate">{isAwsWorkspace ? "AWS Cost Agent" : isAgentHub ? "OpsFusion Agent Hub" : connectionLabel}</span>
        </Link>
      </div>

      {/* Center: Search trigger placeholder */}
      <div className="hidden md:flex items-center">
        <div className="flex items-center gap-2 rounded-md border border-border/60 bg-muted/20 px-3 py-1 text-xs text-muted-foreground w-64 cursor-pointer hover:border-border transition-colors">
          <Search className="size-3.5" />
          <span>Search resources, logs...</span>
          <kbd className="ml-auto rounded border border-border/70 bg-muted px-1.5 py-0.2 font-mono text-[10px] text-muted-foreground">
            ⌘K
          </kbd>
        </div>
      </div>

      {/* Right: Telemetry status & Actions */}
      <div className="flex items-center gap-2">
        {isAwsWorkspace ? (
          <span className="hidden rounded-full border border-amber-500/25 bg-amber-500/10 px-2.5 py-1 font-mono text-[10px] text-amber-300 sm:inline-flex">SAMPLE DATA</span>
        ) : !isAgentHub ? <div className="hidden lg:flex items-center gap-1.5 font-mono text-xs text-muted-foreground">
          <Circle className={`size-2 fill-current ${currentCluster ? "text-emerald-400" : error ? "text-red-400" : "text-amber-400"}`} />
          <span>{currentCluster ? "Connected" : error?.code === "NO_CLUSTER_CONNECTED" ? "Not connected" : error ? "Offline" : "Checking"}</span>
        </div> : null}

        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={handleRefresh}
          className="h-8 gap-1.5 border-border/70 text-xs"
          title="Refresh cluster telemetry"
        >
          <RefreshCw
            className={`size-3.5 ${isRefreshing ? "animate-spin text-emerald-400" : ""}`}
          />
          <span className="hidden sm:inline">Refresh</span>
        </Button>

      </div>
    </header>
  )
}
