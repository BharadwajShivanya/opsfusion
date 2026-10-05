"use client"

import { useMemo, useState } from "react"
import { CheckCircle2, Filter, Lightbulb, ShieldAlert, Sparkles } from "lucide-react"
import { MetricCard } from "@/components/metric-card"
import { PageHeader } from "@/components/page-header"
import { RecommendationCard } from "@/components/recommendations/recommendation-card"
import { DEMO_NOTICE, mockRecommendations } from "@/lib/mock"

export default function RecommendationsPage() {
  const [recommendations, setRecommendations] = useState(mockRecommendations)
  const [statusFilter, setStatusFilter] = useState<string>("all")
  const [riskFilter, setRiskFilter] = useState<string>("all")

  const handleApprove = (id: string) => {
    setRecommendations((prev) =>
      prev.map((r) => (r.id === id ? { ...r, status: "approved" as const } : r))
    )
  }

  const handleDismiss = (id: string) => {
    setRecommendations((prev) =>
      prev.map((r) => (r.id === id ? { ...r, status: "dismissed" as const } : r))
    )
  }

  const filteredRecommendations = useMemo(() => {
    return recommendations.filter((r) => {
      const matchStatus = statusFilter === "all" || r.status === statusFilter
      const matchRisk = riskFilter === "all" || r.riskLevel === riskFilter
      return matchStatus && matchRisk
    })
  }, [recommendations, statusFilter, riskFilter])

  const pendingCount = recommendations.filter((r) => r.status === "pending").length
  const highConfidenceCount = recommendations.filter(
    (r) => r.confidence >= 0.9
  ).length

  return (
    <div className="space-y-6">
      <PageHeader
        title="AI Recommendations"
        description={`${DEMO_NOTICE} AI-generated remediation proposals synthesized from cluster evidence. Every recommendation requires explicit human sign-off.`}
      />

      {/* Summary KPI Cards */}
      <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-4">
        <MetricCard
          label="Pending Approvals"
          value={pendingCount}
          hint="Actionable"
          icon={Lightbulb}
          tone={pendingCount > 0 ? "warning" : "success"}
        />
        <MetricCard
          label="High Confidence"
          value={highConfidenceCount}
          hint=">= 90% confidence"
          icon={Sparkles}
          tone="default"
        />
        <MetricCard
          label="Low Risk Proposals"
          value="2"
          hint="Zero downtime rolling updates"
          icon={CheckCircle2}
          tone="success"
        />
        <MetricCard
          label="Supervision Policy"
          value="Strict"
          hint="Zero unapproved mutations"
          icon={ShieldAlert}
          tone="info"
        />
      </div>

      {/* Controls Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <h3 className="text-sm font-semibold text-foreground">
            Proposed Remediations
          </h3>
          <span className="font-mono text-xs text-muted-foreground">
            ({filteredRecommendations.length} available)
          </span>
        </div>

        <div className="flex items-center gap-2.5">
          <div className="flex items-center gap-1.5 text-xs text-muted-foreground font-mono">
            <Filter className="size-3" />
            <span>Status:</span>
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="h-8 rounded-md border border-border/60 bg-card/60 px-2 font-mono text-xs text-foreground focus:outline-none"
          >
            <option value="all">All Statuses</option>
            <option value="pending">Pending</option>
            <option value="approved">Approved</option>
            <option value="dismissed">Dismissed</option>
          </select>

          <select
            value={riskFilter}
            onChange={(e) => setRiskFilter(e.target.value)}
            className="h-8 rounded-md border border-border/60 bg-card/60 px-2 font-mono text-xs text-foreground focus:outline-none"
          >
            <option value="all">All Risk Levels</option>
            <option value="low">Low Risk</option>
            <option value="medium">Medium Risk</option>
            <option value="high">High Risk</option>
          </select>
        </div>
      </div>

      {/* Recommendations Cards Grid */}
      <div className="grid gap-4 md:grid-cols-2">
        {filteredRecommendations.map((rec) => (
          <RecommendationCard
            key={rec.id}
            recommendation={rec}
            onApprove={handleApprove}
            onDismiss={handleDismiss}
          />
        ))}
      </div>
    </div>
  )
}
