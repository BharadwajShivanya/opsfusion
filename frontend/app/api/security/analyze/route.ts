import { NextRequest } from "next/server"
import { proxySecurityPost } from "@/lib/api/security-proxy"

export async function POST(request: NextRequest) {
  return proxySecurityPost(request, "analyze")
}
