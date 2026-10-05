"""Tool-bounded Kubernetes troubleshooting agent using an OpenAI-compatible API."""

from __future__ import annotations

import json
import re
from typing import Any, Literal

import httpx
from pydantic import BaseModel, ConfigDict, Field, ValidationError

from app.core.config import Settings, settings
from app.kubernetes.tools import KubernetesReadOnlyTools, KubernetesToolError
from app.schemas.kubernetes_tools import (
    DeploymentInput,
    EmptyToolInput,
    NamespaceInput,
    PodInput,
    PodLogsInput,
    RecentEventsInput,
)


TOOL_INPUTS: dict[str, type[BaseModel]] = {
    "get_cluster_info": EmptyToolInput,
    "list_namespaces": EmptyToolInput,
    "list_nodes": EmptyToolInput,
    "list_pods": NamespaceInput,
    "get_pod": PodInput,
    "get_pod_logs": PodLogsInput,
    "get_pod_events": PodInput,
    "get_namespace_events": NamespaceInput,
    "get_deployment": DeploymentInput,
    "get_unhealthy_pods": EmptyToolInput,
    "get_recent_cluster_events": RecentEventsInput,
}


class AgentFailure(Exception):
    """Safe, machine-readable agent failure."""

    def __init__(self, code: str, message: str, status_code: int = 502):
        super().__init__(message)
        self.code = code
        self.message = message
        self.status_code = status_code


class Fact(BaseModel):
    """A server-resolved value selected from a tool response."""

    tool: str
    path: str
    value: Any


class Evidence(BaseModel):
    facts: list[Fact] = Field(default_factory=list)
    inferences: list[str] = Field(default_factory=list)


class RootCause(BaseModel):
    classification: Literal["INFERENCE", "UNKNOWN"]
    summary: str


class TroubleshootingResult(BaseModel):
    severity: Literal["critical", "high", "medium", "low", "info", "unknown"]
    root_cause: RootCause
    evidence: Evidence
    recommendation: str
    confidence: float = Field(ge=0, le=1)
    suggested_action: str


_SYSTEM_PROMPT = """You are a read-only Kubernetes troubleshooting assistant.
Investigate the user's issue using the supplied Kubernetes tools before answering.
You have no access to Kubernetes except these named tools. Use only returned tool data
for claims about cluster state. If resources are missing or access is denied, say so.
Never invent cluster facts. Do not suggest changing cluster state or carrying out
remediation; recommendations and suggested actions must be diagnostic/read-only.
When finished, return ONLY JSON with these keys:
severity (critical|high|medium|low|info|unknown),
root_cause ({classification: INFERENCE|UNKNOWN, summary: string}),
evidence ({facts: [{tool, path}], inferences: [string]}),
recommendation (string), confidence (number 0..1), suggested_action (string).
Facts must select exact values from a successful tool result. `path` is a JSON Pointer
into that tool result (for example /items/0/phase). Only reference tools that returned
successfully. Inferences are interpretations, not observed facts. If evidence is
insufficient, classify root cause UNKNOWN and lower confidence."""


def _tool_specs() -> list[dict[str, Any]]:
    return [
        {
            "type": "function",
            "function": {
                "name": name,
                "description": f"Read Kubernetes data using {name}.",
                "parameters": schema.model_json_schema(),
            },
        }
        for name, schema in TOOL_INPUTS.items()
    ]


def _as_json(value: Any) -> Any:
    if isinstance(value, BaseModel):
        return value.model_dump(mode="json")
    try:
        return json.loads(json.dumps(value, default=str))
    except (TypeError, ValueError):
        raise AgentFailure("MALFORMED_TOOL_OUTPUT", "A Kubernetes tool returned an invalid result.") from None


def _json_pointer(document: Any, pointer: str) -> Any:
    if pointer == "":
        return document
    if not pointer.startswith("/"):
        raise KeyError(pointer)
    value = document
    for raw in pointer[1:].split("/"):
        key = raw.replace("~1", "/").replace("~0", "~")
        if isinstance(value, list):
            value = value[int(key)]
        elif isinstance(value, dict):
            value = value[key]
        else:
            raise KeyError(pointer)
    return value


class TroubleshootingAgent:
    """Runs a bounded LLM/tool loop; LLM never receives a Kubernetes client."""

    def __init__(
        self,
        config: Settings = settings,
        *,
        http_client: httpx.Client | None = None,
        max_rounds: int = 8,
        max_tool_calls: int = 16,
    ) -> None:
        self.config = config
        self._client = http_client or httpx.Client(timeout=config.LLM_TIMEOUT_SECONDS)
        self._owns_client = http_client is None
        self.max_rounds = max_rounds
        self.max_tool_calls = max_tool_calls

    def close(self) -> None:
        if self._owns_client:
            self._client.close()

    def _completion(self, messages: list[dict[str, Any]]) -> dict[str, Any]:
        if not self.config.LLM_API_KEY or not self.config.LLM_BASE_URL or not self.config.LLM_MODEL:
            raise AgentFailure("LLM_NOT_CONFIGURED", "Configure LLM_API_KEY, LLM_BASE_URL, and LLM_MODEL.", 503)
        base_url = self.config.LLM_BASE_URL.rstrip("/")
        url = base_url if base_url.endswith("/chat/completions") else f"{base_url}/chat/completions"
        try:
            response = self._client.post(
                url,
                headers={"Authorization": f"Bearer {self.config.LLM_API_KEY}"},
                json={
                    "model": self.config.LLM_MODEL,
                    "messages": messages,
                    "tools": _tool_specs(),
                    "tool_choice": "auto",
                    "parallel_tool_calls": False,
                    "temperature": 0,
                },
            )
        except httpx.TimeoutException:
            raise AgentFailure("LLM_TIMEOUT", "The troubleshooting model timed out.", 504) from None
        except httpx.HTTPError:
            raise AgentFailure("LLM_API_ERROR", "The troubleshooting model could not be reached.", 502) from None
        if response.is_error:
            raise AgentFailure("LLM_API_ERROR", "The troubleshooting model returned an API error.", 502)
        try:
            payload = response.json()
            message = payload["choices"][0]["message"]
            if not isinstance(message, dict):
                raise ValueError
            return message
        except (ValueError, KeyError, IndexError, TypeError):
            raise AgentFailure("MALFORMED_LLM_RESPONSE", "The troubleshooting model returned an invalid response.", 502) from None

    @staticmethod
    def _call_tool(tools: KubernetesReadOnlyTools, name: str, arguments: Any) -> Any:
        if name not in TOOL_INPUTS:
            raise AgentFailure("UNKNOWN_TOOL", "The model requested a tool that is not allowed.", 502)
        if not isinstance(arguments, dict):
            raise AgentFailure("MALFORMED_TOOL_CALL", "The model supplied invalid tool arguments.", 502)
        try:
            parsed = TOOL_INPUTS[name].model_validate(arguments)
        except ValidationError:
            raise AgentFailure("MALFORMED_TOOL_CALL", "The model supplied invalid tool arguments.", 502) from None
        # Fixed, explicit dispatch: no getattr, shell, kubectl, or arbitrary API paths.
        if name == "get_cluster_info": result = tools.get_cluster_info()
        elif name == "list_namespaces": result = tools.list_namespaces()
        elif name == "list_nodes": result = tools.list_nodes()
        elif name == "list_pods": result = tools.list_pods(parsed.namespace)
        elif name == "get_pod": result = tools.get_pod(parsed.namespace, parsed.pod_name)
        elif name == "get_pod_logs": result = tools.get_pod_logs(parsed.namespace, parsed.pod_name, parsed.tail_lines)
        elif name == "get_pod_events": result = tools.get_pod_events(parsed.namespace, parsed.pod_name)
        elif name == "get_namespace_events": result = tools.get_namespace_events(parsed.namespace)
        elif name == "get_deployment": result = tools.get_deployment(parsed.namespace, parsed.deployment_name)
        elif name == "get_unhealthy_pods": result = tools.get_unhealthy_pods()
        else: result = tools.get_recent_cluster_events(parsed.limit)
        return _as_json(result)

    def investigate(self, question: str, tools: KubernetesReadOnlyTools) -> TroubleshootingResult:
        question = question.strip()
        if not question or len(question) > 2000:
            raise AgentFailure("INVALID_QUESTION", "Question must contain 1 to 2000 characters.", 422)
        messages: list[dict[str, Any]] = [
            {"role": "system", "content": _SYSTEM_PROMPT},
            {"role": "user", "content": question},
        ]
        observations: dict[str, Any] = {}
        successful_calls = 0
        total_calls = 0

        for _ in range(self.max_rounds):
            message = self._completion(messages)
            calls = message.get("tool_calls") or []
            if calls:
                messages.append({"role": "assistant", "content": message.get("content"), "tool_calls": calls})
                for call in calls:
                    total_calls += 1
                    if total_calls > self.max_tool_calls:
                        raise AgentFailure("TOO_MANY_TOOL_CALLS", "The investigation exceeded its tool-call limit.", 502)
                    try:
                        function = call["function"]
                        name = function["name"]
                        raw_args = function["arguments"]
                        arguments = json.loads(raw_args) if isinstance(raw_args, str) else raw_args
                        result = self._call_tool(tools, name, arguments)
                        observations[name] = result
                        successful_calls += 1
                        tool_content = {"ok": True, "data": result}
                    except KubernetesToolError as exc:
                        tool_content = {"ok": False, "error": {"code": exc.code, "message": str(exc)}}
                    except AgentFailure as exc:
                        raise exc
                    except (KeyError, TypeError, json.JSONDecodeError):
                        raise AgentFailure("MALFORMED_TOOL_CALL", "The model supplied an invalid tool call.", 502) from None
                    messages.append({"role": "tool", "tool_call_id": call.get("id", ""), "content": json.dumps(tool_content)})
                continue

            if successful_calls == 0:
                raise AgentFailure("INVESTIGATION_REQUIRED", "The model answered before retrieving Kubernetes evidence.", 502)
            content = message.get("content")
            try:
                body = json.loads(content) if isinstance(content, str) else content
                result = TroubleshootingResult.model_validate(body)
                raw_facts = body["evidence"]["facts"]
                facts: list[Fact] = []
                for item in raw_facts:
                    tool_name = item["tool"]
                    path = item["path"]
                    if tool_name not in observations or not isinstance(path, str):
                        raise ValueError
                    facts.append(Fact(tool=tool_name, path=path, value=_json_pointer(observations[tool_name], path)))
                result.evidence.facts = facts
            except (ValidationError, ValueError, KeyError, TypeError, json.JSONDecodeError, IndexError):
                raise AgentFailure("MALFORMED_AGENT_RESPONSE", "The model returned an invalid or unsupported diagnosis.", 502) from None
            if re.search(r"\b(restart|delete|scale|patch|apply|drain|modify|write|remove|roll ?back|kill)\b", result.suggested_action, re.I):
                raise AgentFailure("UNSAFE_SUGGESTION", "The model suggested a cluster-changing action; no diagnosis was returned.", 502)
            return result
        raise AgentFailure("INVESTIGATION_LIMIT_REACHED", "The model did not finish its investigation within the allowed limit.", 502)


agent = TroubleshootingAgent()
