/**
 * Server-only helpers used by the route handlers in app/api/kubernetes/*.
 * They forward requests to the FastAPI backend and pass its JSON (including
 * the `{ error: { code, message } }` envelope) straight back to the browser.
 *
 * Configure the backend location with OPSFUSION_API_URL in frontend/.env.local.
 */

const BACKEND = (process.env.OPSFUSION_API_URL ?? "http://localhost:8000").replace(/\/+$/, "")

/** kubeconfig upload limit (FR-1.2) + a little room for the JSON envelope. */
const MAX_CONNECT_BODY_BYTES = 1_100_000

export type ClusterReadPath = "current" | "overview" | "workloads"

function errorResponse(status: number, code: string, message: string) {
  return Response.json({ error: { code, message, details: {} } }, { status })
}

async function forward(path: string, init: RequestInit = {}): Promise<Response> {
  try {
    const upstream = await fetch(`${BACKEND}/api/v1${path}`, {
      cache: "no-store",
      ...init,
      headers: { Accept: "application/json", ...(init.body ? { "Content-Type": "application/json" } : {}) },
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

/** GET /api/v1/clusters/{current|overview|workloads} */
export function proxyClusterRead(path: ClusterReadPath): Promise<Response> {
  return forward(`/clusters/${path}`)
}

/** POST /api/v1/clusters/connect - the kubeconfig is passed through, never logged or stored here. */
export async function proxyClusterConnect(request: Request): Promise<Response> {
  const body = await request.text()
  if (new TextEncoder().encode(body).length > MAX_CONNECT_BODY_BYTES) {
    return errorResponse(413, "KUBECONFIG_TOO_LARGE", "Kubeconfig exceeds the 1 MB limit.")
  }
  return forward("/clusters/connect", { method: "POST", body })
}

/** POST /api/v1/actions/remediate (human-approved remediation, FR-4). */
export async function proxyRemediation(request: Request): Promise<Response> {
  return forward("/actions/remediate", { method: "POST", body: await request.text() })
}
