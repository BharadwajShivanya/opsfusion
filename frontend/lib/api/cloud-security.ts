import type { CloudSecurityScan } from "@/lib/mock/cloud-security"

export type CloudSecurityScanPayload = {
  aws_access_key_id?: string
  aws_secret_access_key?: string
  aws_session_token?: string
  region?: string
  include_kubernetes?: boolean
}

export type CloudSecurityAnalysis = {
  answer: string
  priority_actions: string[]
  cited_finding_ids: string[]
  mode: "llm" | "deterministic"
}

export async function scanRealCloudSecurity(
  payload: CloudSecurityScanPayload = {}
): Promise<CloudSecurityScan> {
  const res = await fetch("/api/security/scan", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  })

  const data = await res.json().catch(() => ({}))
  if (!res.ok) {
    throw new Error(data?.detail || `Failed to run cloud security scan (${res.status})`)
  }
  return data as CloudSecurityScan
}

export async function analyzeCloudSecurity(
  question: string,
  scan: CloudSecurityScan
): Promise<CloudSecurityAnalysis> {
  const res = await fetch("/api/security/analyze", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ question, scan }),
  })

  const data = await res.json().catch(() => ({}))
  if (!res.ok) {
    throw new Error(data?.detail || `Failed to analyze cloud security posture (${res.status})`)
  }
  return data as CloudSecurityAnalysis
}
