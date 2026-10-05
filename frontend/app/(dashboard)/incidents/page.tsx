import {
  Activity,
  AlertOctagon,
  Clock,
  Sparkles,
} from "lucide-react"
import { IncidentTable } from "@/components/incident-table"
import { MetricCard } from "@/components/metric-card"
import { PageHeader } from "@/components/page-header"
import { DEMO_NOTICE, mockIncidents } from "@/lib/mock"

export default function IncidentsPage() {
  const openCount = mockIncidents.filter((i) => i.status === "open").length
  const investigatingCount = mockIncidents.filter(
    (i) => i.status === "investigating"
  ).length
  const resolvedCount = mockIncidents.filter(
    (i) => i.status === "resolved"
  ).length

  return (
    <div className="space-y-6">
      <PageHeader
        title="Incident Management"
        description={`${DEMO_NOTICE} Real-time Kubernetes anomaly triage. Trigger autonomous SRE investigations with tool-assisted root cause analysis.`}
      />

      {/* Incident Metrics */}
      <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-4">
        <MetricCard
          label="Open Incidents"
          value={openCount}
          hint="Unmitigated"
          icon={AlertOctagon}
          tone="danger"
          delta={{ value: "+2 in 1h", isPositive: false }}
        />
        <MetricCard
          label="Under Investigation"
          value={investigatingCount}
          hint="Agent triage active"
          icon={Sparkles}
          tone="warning"
        />
        <MetricCard
          label="Resolved Today"
          value={resolvedCount}
          hint="Verified healthy"
          icon={Activity}
          tone="success"
        />
        <MetricCard
          label="Mean Time to RCA"
          value="26s"
          hint="AI automated"
          subtext="Human MTTR: ~22m"
          icon={Clock}
          tone="default"
        />
      </div>

      {/* Filterable Incident Table */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-foreground">
            All Detected Incidents
          </h3>
          <span className="font-mono text-xs text-muted-foreground">
            Showing {mockIncidents.length} total incidents
          </span>
        </div>
        <IncidentTable incidents={mockIncidents} showFilters />
      </div>
    </div>
  )
}
