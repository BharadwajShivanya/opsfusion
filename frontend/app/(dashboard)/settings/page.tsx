"use client"

import { useState } from "react"
import {
  Bot,
  CheckCircle2,
  HardDrive,
  Lock,
  Save,
  Shield,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { PageHeader } from "@/components/page-header"

export default function SettingsPage() {
  const [saved, setSaved] = useState(false)
  const [modelName, setModelName] = useState("gemini-1.5-pro")
  const [maxIterations, setMaxIterations] = useState("6")
  const [apiEndpoint, setApiEndpoint] = useState("http://localhost:8000/api/v1")

  const handleSave = () => {
    setSaved(true)
    setTimeout(() => setSaved(false), 2000)
  }

  return (
    <div className="space-y-6 max-w-4xl">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <PageHeader
          title="Platform Settings"
          description="Configure Kubernetes cluster connectivity policies, AI agent runtime parameters, and security boundaries."
        />
        <Button
          type="button"
          onClick={handleSave}
          className="gap-2 bg-emerald-600 hover:bg-emerald-500 text-white font-medium text-xs shadow-xs"
        >
          {saved ? (
            <>
              <CheckCircle2 className="size-3.5" />
              Settings Saved
            </>
          ) : (
            <>
              <Save className="size-3.5" />
              Save Configuration
            </>
          )}
        </Button>
      </div>

      {/* Security & RBAC Policy */}
      <Card className="rounded-lg border border-border/70 bg-card/60 backdrop-blur-xs">
        <CardHeader className="border-b border-border/40 p-4 pb-3">
          <div className="flex items-center gap-2">
            <Shield className="size-4 text-emerald-400" />
            <CardTitle className="text-sm font-semibold">
              Security & RBAC Enforcement
            </CardTitle>
          </div>
        </CardHeader>
        <CardContent className="space-y-4 p-4 text-xs">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="block font-mono text-[11px] text-muted-foreground uppercase">
                Kubernetes ServiceAccount Role
              </label>
              <Input
                className="mt-1 font-mono text-xs bg-muted/30"
                value="opsfusion-diagnostic-reader (Read-Only)"
                disabled
              />
              <p className="mt-1 text-[11px] text-muted-foreground">
                Official Python client executes with strict read permissions.
              </p>
            </div>

            <div>
              <label className="block font-mono text-[11px] text-muted-foreground uppercase">
                Human-in-the-Loop Remediation Policy
              </label>
              <div className="mt-1 flex items-center justify-between rounded-md border border-emerald-500/30 bg-emerald-950/20 px-3 py-2 text-xs font-mono text-emerald-400">
                <span className="flex items-center gap-2">
                  <Lock className="size-3.5" />
                  Mandatory Human Sign-Off (Enforced)
                </span>
                <span className="font-bold">LOCKED</span>
              </div>
              <p className="mt-1 text-[11px] text-muted-foreground">
                Autonomous agent can NEVER execute cluster mutations without operator approval.
              </p>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* AI Agent Configuration */}
      <Card className="rounded-lg border border-border/70 bg-card/60 backdrop-blur-xs">
        <CardHeader className="border-b border-border/40 p-4 pb-3">
          <div className="flex items-center gap-2">
            <Bot className="size-4 text-sky-400" />
            <CardTitle className="text-sm font-semibold">
              AI Troubleshooting Agent Runtime
            </CardTitle>
          </div>
        </CardHeader>
        <CardContent className="space-y-4 p-4 text-xs">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="block font-mono text-[11px] text-muted-foreground uppercase">
                LLM Provider API
              </label>
              <Input
                className="mt-1 font-mono text-xs"
                value="OpenAI-Compatible Function Calling"
                disabled
              />
            </div>

            <div>
              <label className="block font-mono text-[11px] text-muted-foreground uppercase">
                Target Model
              </label>
              <Input
                className="mt-1 font-mono text-xs"
                value={modelName}
                onChange={(e) => setModelName(e.target.value)}
                placeholder="e.g. gpt-4o, gemini-1.5-pro"
              />
            </div>

            <div>
              <label className="block font-mono text-[11px] text-muted-foreground uppercase">
                Max Investigation Tool Loops
              </label>
              <Input
                className="mt-1 font-mono text-xs"
                value={maxIterations}
                onChange={(e) => setMaxIterations(e.target.value)}
                placeholder="e.g. 6"
              />
              <p className="mt-1 text-[11px] text-muted-foreground">
                Safety loop ceiling to prevent runaway API tokens.
              </p>
            </div>

            <div>
              <label className="block font-mono text-[11px] text-muted-foreground uppercase">
                FastAPI Backend Endpoint
              </label>
              <Input
                className="mt-1 font-mono text-xs"
                value={apiEndpoint}
                onChange={(e) => setApiEndpoint(e.target.value)}
              />
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Cluster Defaults */}
      <Card className="rounded-lg border border-border/70 bg-card/60 backdrop-blur-xs">
        <CardHeader className="border-b border-border/40 p-4 pb-3">
          <div className="flex items-center gap-2">
            <HardDrive className="size-4 text-amber-400" />
            <CardTitle className="text-sm font-semibold">
              Cluster Defaults & Scoping
            </CardTitle>
          </div>
        </CardHeader>
        <CardContent className="space-y-4 p-4 text-xs">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="block font-mono text-[11px] text-muted-foreground uppercase">
                Default Target Cluster
              </label>
              <Input
                className="mt-1 font-mono text-xs bg-muted/30"
                value="kind-opsfusion-local (v1.31.2)"
                disabled
              />
            </div>

            <div>
              <label className="block font-mono text-[11px] text-muted-foreground uppercase">
                Default Triage Namespace
              </label>
              <Input
                className="mt-1 font-mono text-xs"
                defaultValue="prod"
              />
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}
