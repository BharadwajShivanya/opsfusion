import type { AwsCostSample } from "@/lib/mock/aws-cost"

export type AwsConnectPayload = {
  aws_access_key_id?: string
  aws_secret_access_key?: string
  aws_session_token?: string
  region?: string
}

export async function fetchRealAwsCost(payload: AwsConnectPayload = {}): Promise<AwsCostSample> {
  const res = await fetch("/api/aws/cost", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  })

  const data = await res.json().catch(() => ({}))
  if (!res.ok) {
    throw new Error(data?.detail || `Failed to fetch AWS cost data (${res.status})`)
  }
  return data as AwsCostSample
}
