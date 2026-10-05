import { proxyClusterRead } from "@/lib/api/server-proxy"

export const dynamic = "force-dynamic"

export async function GET() {
  return proxyClusterRead("workloads")
}
