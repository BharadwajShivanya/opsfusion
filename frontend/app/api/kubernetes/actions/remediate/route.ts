import { proxyRemediation } from "@/lib/api/server-proxy"

export const dynamic = "force-dynamic"

export async function POST(request: Request) {
  return proxyRemediation(request)
}
