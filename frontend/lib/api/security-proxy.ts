import { NextRequest, NextResponse } from "next/server"

const BACKEND_URL = (
  process.env.OPSFUSION_API_URL ||
  process.env.BACKEND_URL ||
  process.env.NEXT_PUBLIC_API_URL ||
  "http://127.0.0.1:8000"
).replace(/\/+$/, "")

export async function proxySecurityPost(request: NextRequest, endpoint: "scan" | "analyze") {
  try {
    const body = await request.json().catch(() => ({}))
    const res = await fetch(`${BACKEND_URL}/api/v1/security/${endpoint}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      cache: "no-store",
    })
    const data = await res.json().catch(() => ({}))
    return NextResponse.json(data, { status: res.status })
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to reach backend Cloud Security API"
    return NextResponse.json({ detail: message }, { status: 502 })
  }
}
