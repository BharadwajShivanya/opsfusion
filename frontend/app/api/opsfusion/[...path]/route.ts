/**
 * Server-side proxy from the Next.js app to the FastAPI backend.
 *
 * Browser -> /api/opsfusion/<path> -> ${OPSFUSION_API_URL}/api/v1/<path>
 *
 * Only an explicit allowlist of backend routes is reachable, so this cannot be
 * used as an open proxy. Set OPSFUSION_API_URL in frontend/.env.local
 * (default http://localhost:8000).
 */

export const dynamic = "force-dynamic"
// Investigations can take up to 8 LLM rounds; remediation waits up to 60s.
export const maxDuration = 300

const BACKEND = (process.env.OPSFUSION_API_URL ?? "http://localhost:8000").replace(/\/+$/, "")

const GET_ROUTES = [
  /^actions$/,
  /^audit$/,
  /^incidents$/,
  /^incidents\/[A-Za-z0-9-]{1,64}$/,
  /^recommendations$/,
  /^clusters\/current$/,
]
const POST_ROUTES = [
  /^agent\/investigate$/,
  /^actions\/remediate$/,
  /^actions\/[A-Za-z0-9-]{1,64}\/dismiss$/,
]

type RouteContext = { params: Promise<{ path: string[] }> }

function errorResponse(status: number, code: string, message: string) {
  return Response.json({ error: { code, message, details: {} } }, { status })
}

async function forward(request: Request, context: RouteContext, method: "GET" | "POST") {
  const { path } = await context.params
  const joined = (path ?? []).join("/")
  const allowed = (method === "GET" ? GET_ROUTES : POST_ROUTES).some((rule) => rule.test(joined))
  if (!allowed) return errorResponse(404, "ROUTE_NOT_ALLOWED", "This backend route is not exposed.")

  const search = new URL(request.url).search
  try {
    const upstream = await fetch(`${BACKEND}/api/v1/${joined}${search}`, {
      method,
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: method === "POST" ? await request.text() : undefined,
      cache: "no-store",
    })
    const text = await upstream.text()
    return new Response(text, {
      status: upstream.status,
      headers: { "Content-Type": upstream.headers.get("Content-Type") ?? "application/json" },
    })
  } catch {
    return errorResponse(502, "BACKEND_UNREACHABLE", `The OpsFusion backend at ${BACKEND} could not be reached.`)
  }
}

export async function GET(request: Request, context: RouteContext) {
  return forward(request, context, "GET")
}

export async function POST(request: Request, context: RouteContext) {
  return forward(request, context, "POST")
}
