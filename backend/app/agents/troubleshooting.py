"""Tool-bounded Kubernetes troubleshooting agent using an OpenAI-compatible API.

SRS coverage: FR-3.1 (11 fixed read-only tools), FR-3.2 (8 rounds / 16 tool
calls), FR-3.3 (JSON Pointer grounding), FR-3.4 (mutation keyword guardrail),
NFR-SEC-4 (read-only system prompt).
"""

from __future__ import annotations

import json
import re
import time
from typing import Any, Literal

import httpx
from pydantic import BaseModel, Field, ValidationError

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


# FR-3.1: the complete, fixed tool registry exposed to the LLM.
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

TOOL_DESCRIPTIONS: dict[str, str] = {
    "get_cluster_info": "Server version, node count and namespace count.",
    "list_namespaces": "Namespaces with status and creation time.",
    "list_nodes": "Node readiness, roles, CPU/memory capacity and OS image.",
    "list_pods": "Pods in one namespace with phase, owner and container states (incl. last termination reason, e.g. OOMKilled).",
    "get_pod": "One pod's phase, owner and container status details, incl. last_terminated_reason (e.g. OOMKilled) and last_exit_code.",
    "get_pod_logs": "Last tail_lines (1-1000) log lines of a pod, max 20,000 characters.",
    "get_pod_events": "Kubernetes events involving one pod.",
    "get_namespace_events": "Kubernetes events in one namespace.",
    "get_deployment": "Desired, updated, ready and available replicas of a deployment.",
    "get_unhealthy_pods": "Failing, pending, crash-looping or unready pods across all namespaces.",
    "get_recent_cluster_events": "Newest cluster-wide events (limit 1-200).",
}

# Some models (e.g. gpt-oss on Groq) try to deliver the final answer by "calling" a
# non-existent tool. These are never executed; their arguments are treated as the answer.
ANSWER_PSEUDO_TOOLS = {"json", "final_answer", "finalanswer", "answer", "submit", "submit_answer",
                       "submit_diagnosis", "respond", "response", "output", "final"}

# FR-3.4: cluster modification keywords that must never appear in a suggested action.
MUTATION_KEYWORDS = re.compile(
    r"\b(restart\w*|delet\w*|scal(e|es|ed|ing)|patch\w*|apply|appl(ies|ied|ying)|drain\w*|modif\w*|"
    r"writ(e|es|ing|ten)|remov\w*|roll ?back\w*|kill\w*)\b",
    re.IGNORECASE,
)
# Read-only phrases that contain a keyword but describe observing, not changing, the cluster.
_READ_ONLY_PHRASES = re.compile(
    r"\b(restart[ _-]?counts?|restartcount|number of restarts|restarts? (count|history|reason)|"
    r"container restarts|(recent|previous|past) restarts?|deletion ?timestamp|scale[ _-]?down events?)\b",
    re.IGNORECASE,
)


def unsafe_keyword(text: str) -> str | None:
    """Return the first mutation keyword in `text`, ignoring read-only phrases like 'restart count'."""
    match = MUTATION_KEYWORDS.search(_READ_ONLY_PHRASES.sub(" ", text))
    return match.group(0) if match else None


class AgentFailure(Exception):
    """Safe, machine-readable agent failure."""

    def __init__(self, code: str, message: str, status_code: int = 502):
        super().__init__(message)
        self.code = code
        self.message = message
        self.status_code = status_code


# --------------------------------------------------------------------------- output models
class Fact(BaseModel):
    """A value resolved by the *server* from a recorded tool observation."""

    observation_id: str
    tool: str
    path: str
    value: Any = None


class Evidence(BaseModel):
    facts: list[Fact] = Field(default_factory=list)
    inferences: list[str] = Field(default_factory=list)


class RootCause(BaseModel):
    classification: Literal["INFERENCE", "UNKNOWN"]
    summary: str = Field(max_length=4000)


class AffectedResource(BaseModel):
    kind: Literal["Pod", "Deployment", "Node", "Namespace", "Other"]
    namespace: str | None = Field(default=None, max_length=253)
    name: str = Field(min_length=1, max_length=253)


class TraceStep(BaseModel):
    """One executed tool call, shown in the 'Autonomous Execution Trace' panel."""

    step: int
    round: int
    tool: str
    arguments: dict[str, Any]
    ok: bool
    observation_id: str | None = None
    error_code: str | None = None
    duration_ms: int


class TroubleshootingResult(BaseModel):
    severity: Literal["critical", "high", "medium", "low", "info", "unknown"]
    root_cause: RootCause
    evidence: Evidence
    recommendation: str = Field(max_length=4000)
    confidence: float = Field(ge=0, le=1)
    suggested_action: str = Field(max_length=2000)
    affected_resource: AffectedResource | None = None
    trace: list[TraceStep] = Field(default_factory=list)
    rounds: int = 0
    # Facts the model cited that the server could NOT verify; they were removed (FR-3.3).
    rejected_facts: list[dict[str, Any]] = Field(default_factory=list)
    corrections: int = 0


# ------------------------------------------------------------------ what the LLM must return
class _LLMFact(BaseModel):
    observation_id: str | None = None
    tool: str | None = None
    path: str


class _LLMEvidence(BaseModel):
    facts: list[_LLMFact] = Field(default_factory=list)
    inferences: list[str] = Field(default_factory=list)


class _LLMAnswer(BaseModel):
    severity: Literal["critical", "high", "medium", "low", "info", "unknown"]
    root_cause: RootCause
    evidence: _LLMEvidence
    recommendation: str = Field(max_length=4000)
    confidence: float = Field(ge=0, le=1)
    suggested_action: str = Field(max_length=2000)
    affected_resource: AffectedResource | None = None


_SYSTEM_PROMPT = """You are a read-only Kubernetes troubleshooting assistant.
Investigate the user's issue using the supplied Kubernetes tools before answering.
You have no access to Kubernetes except these named tools. Use only returned tool data
for claims about cluster state. If resources are missing or access is denied, say so.
Never invent cluster facts.

You are strictly read-only. Never suggest changing cluster state. The fields
`recommendation` and `suggested_action` must describe diagnostic, read-only next steps
and must NOT contain any of these words: restart, delete, scale, patch, apply, drain,
modify, write, remove, rollback, kill. A human operator decides on any fix separately:
if a restart or another change might help, do not say so. Describe the evidence instead
(for example "pods are running but not ready although the database is ready again") and
set affected_resource; the OpsFusion backend decides whether to offer a remediation.

Investigate in depth before answering. After finding unhealthy pods, read the logs
(get_pod_logs) and events (get_pod_events) of the pods relevant to the question, and
check the owning Deployment (get_deployment) and any dependency the logs mention.
Do not stop after a single listing call when logs or events could explain the cause.

Every successful tool result is returned with an `observation_id` (for example "obs-2").

When finished, write the final answer as plain text in your message content. Do NOT
call a tool to deliver it: there is no "json", "final_answer" or "submit" tool, and only
the Kubernetes tools listed above exist.
Return ONLY a JSON object (no markdown fences) with these keys:
  severity: critical|high|medium|low|info|unknown
  root_cause: {"classification": "INFERENCE"|"UNKNOWN", "summary": string}
  evidence: {"facts": [{"observation_id": string, "path": string}], "inferences": [string]}
  recommendation: string
  confidence: number between 0 and 1
  suggested_action: string
  affected_resource: {"kind": "Pod"|"Deployment"|"Node"|"Namespace"|"Other",
                      "namespace": string|null, "name": string} or null

Facts must select exact values from a successful tool result: `path` is an RFC 6901
JSON Pointer into the `data` of that observation (for example /items/0/phase or
/containers/0/reason). Do not include the value; the server resolves it.
Inferences are interpretations, not observed facts. affected_resource is the single
workload most responsible for the problem (prefer the Deployment if the failing pod
belongs to one; its name is the pod name without the last two "-hash" parts). If the
question asks about one workload, always set affected_resource to it. If it is about
several unrelated workloads, set affected_resource to null. If evidence is insufficient, classify root cause UNKNOWN, lower
confidence and set affected_resource to null."""


def _tool_specs() -> list[dict[str, Any]]:
    return [
        {
            "type": "function",
            "function": {
                "name": name,
                "description": f"Read-only. {TOOL_DESCRIPTIONS[name]}",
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


def resolve_json_pointer(document: Any, pointer: str) -> Any:
    """RFC 6901 JSON Pointer resolution. Raises KeyError/IndexError/ValueError on a miss."""
    if pointer == "":
        return document
    if not pointer.startswith("/"):
        raise KeyError(pointer)
    value = document
    for raw in pointer[1:].split("/"):
        key = raw.replace("~1", "/").replace("~0", "~")
        if isinstance(value, list):
            if not key.isdigit():
                raise KeyError(pointer)
            value = value[int(key)]
        elif isinstance(value, dict):
            value = value[key]
        else:
            raise KeyError(pointer)
    return value


def _strip_code_fence(content: str) -> str:
    text = content.strip()
    match = re.fullmatch(r"```(?:json)?\s*(.*?)\s*```", text, re.DOTALL)
    return match.group(1) if match else text


def _extract_json(content: Any) -> Any:
    """Parse the model's final answer; tolerate code fences and prose around the JSON object."""
    if not isinstance(content, str):
        return content
    text = _strip_code_fence(content)
    try:
        return json.loads(text)
    except json.JSONDecodeError:
        start, end = text.find("{"), text.rfind("}")
        if start != -1 and end > start:
            return json.loads(text[start:end + 1])
        raise


def _pseudo_tool_answer(name: Any, arguments: Any) -> dict[str, Any] | None:
    """Turn `json({...})`-style pseudo tool calls into a normal final-answer message."""
    if not isinstance(name, str) or name.strip().lower() not in ANSWER_PSEUDO_TOOLS:
        return None
    if isinstance(arguments, str):
        return {"content": arguments}
    return {"content": json.dumps(arguments)}


def _recover_failed_generation(response: httpx.Response) -> dict[str, Any] | None:
    """Groq returns HTTP 400 `tool_use_failed` when a model calls a tool that does not
    exist, and includes the model's raw output as `failed_generation`. When that output is
    the final answer sent through a pseudo tool (e.g. 'json'), recover it instead of failing."""
    if response.status_code != 400:
        return None
    try:
        error = response.json().get("error") or {}
    except ValueError:
        return None
    if not isinstance(error, dict) or error.get("code") != "tool_use_failed":
        return None
    raw = error.get("failed_generation")
    if not isinstance(raw, str) or not raw.strip():
        return None
    try:
        parsed = json.loads(raw)
    except json.JSONDecodeError:
        parsed = None
    candidates = parsed if isinstance(parsed, list) else [parsed]
    for item in candidates:
        if isinstance(item, dict) and "name" in item:
            recovered = _pseudo_tool_answer(item.get("name"), item.get("arguments", item.get("parameters", {})))
            if recovered is not None:
                return recovered
    # Raw text that contains the diagnosis object itself.
    if '"root_cause"' in raw and '"severity"' in raw:
        return {"content": raw}
    return None


def _provider_error(response: httpx.Response) -> str:
    """Readable provider error (status + provider message). Never includes the API key."""
    detail = ""
    try:
        error = response.json().get("error")
        if isinstance(error, dict):
            detail = " ".join(str(error.get(key)) for key in ("code", "message") if error.get(key))
        elif isinstance(error, str):
            detail = error
    except ValueError:
        detail = response.text[:200]
    hints = {
        401: "Check LLM_API_KEY.",
        403: "The key is not allowed to use this model.",
        404: "Check LLM_MODEL and LLM_BASE_URL.",
        413: "The request is too large for this model's free-tier limit; try another model.",
        429: "Rate limit reached; wait a minute or use a model/provider with higher free limits.",
    }
    text = f"LLM provider returned HTTP {response.status_code}"
    if detail:
        text += f": {detail[:400]}"
    if response.status_code in hints:
        text += f" ({hints[response.status_code]})"
    return text


class TroubleshootingAgent:
    """Runs a bounded LLM/tool loop; the LLM never receives a Kubernetes client."""

    def __init__(
        self,
        config: Settings = settings,
        *,
        http_client: httpx.Client | None = None,
        max_rounds: int = 8,
        max_tool_calls: int = 16,
        max_corrections: int = 2,
    ) -> None:
        self.config = config
        self._client = http_client or httpx.Client(timeout=config.LLM_TIMEOUT_SECONDS)
        self._owns_client = http_client is None
        self.max_rounds = max_rounds
        self.max_tool_calls = max_tool_calls
        self.max_corrections = max_corrections

    def close(self) -> None:
        if self._owns_client:
            self._client.close()

    def _completion(self, messages: list[dict[str, Any]]) -> dict[str, Any]:
        if not self.config.LLM_API_KEY or not self.config.LLM_BASE_URL or not self.config.LLM_MODEL:
            raise AgentFailure("LLM_NOT_CONFIGURED", "Configure LLM_API_KEY, LLM_BASE_URL, and LLM_MODEL.", 503)
        base_url = self.config.LLM_BASE_URL.rstrip("/")
        url = base_url if base_url.endswith("/chat/completions") else f"{base_url}/chat/completions"
        body = {
            "model": self.config.LLM_MODEL,
            "messages": messages,
            "tools": _tool_specs(),
            "tool_choice": "auto",
            "parallel_tool_calls": False,
            "temperature": 0,
        }
        for attempt in range(3):
            try:
                response = self._client.post(
                    url,
                    headers={"Authorization": f"Bearer {self.config.LLM_API_KEY}"},
                    json=body,
                    timeout=self.config.LLM_TIMEOUT_SECONDS,
                )
            except httpx.TimeoutException:
                raise AgentFailure("LLM_TIMEOUT", "The troubleshooting model timed out.", 504) from None
            except httpx.HTTPError:
                raise AgentFailure("LLM_API_ERROR", "The troubleshooting model could not be reached.", 502) from None
            # Free tiers (Groq, Gemini...) rate-limit per minute: wait and retry instead of failing.
            if response.status_code == 429 and attempt < 2:
                try:
                    wait = float(response.headers.get("retry-after", "5"))
                except ValueError:
                    wait = 5.0
                time.sleep(min(max(wait, 1.0), 20.0))
                continue
            break
        if response.is_error:
            recovered = _recover_failed_generation(response)
            if recovered is not None:
                return recovered
            raise AgentFailure("LLM_API_ERROR", _provider_error(response), 502)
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

    @staticmethod
    def _resolve_fact(item: _LLMFact, observations: list[dict[str, Any]]) -> Fact:
        """FR-3.3: independently validate every pointer against recorded observations.

        Raises ValueError with a human-readable reason when the fact cannot be verified.
        """
        if item.observation_id:
            candidates = [obs for obs in observations if obs["id"] == item.observation_id]
            if not candidates:
                raise ValueError(f"observation_id '{item.observation_id}' does not exist (valid: "
                                 f"{', '.join(o['id'] for o in observations)})")
        elif item.tool:
            # Backwards compatible: newest observation of that tool where the pointer resolves.
            candidates = [obs for obs in reversed(observations) if obs["tool"] == item.tool]
            if not candidates:
                raise ValueError(f"no successful call of tool '{item.tool}'")
        else:
            raise ValueError("fact has neither observation_id nor tool")
        for obs in candidates:
            try:
                value = resolve_json_pointer(obs["data"], item.path)
            except (KeyError, IndexError, ValueError, TypeError):
                continue
            return Fact(observation_id=obs["id"], tool=obs["tool"], path=item.path, value=value)
        raise ValueError(f"path '{item.path}' does not exist in {candidates[0]['id']} ({candidates[0]['tool']})")

    def _check_answer(self, content: Any, observations: list[dict[str, Any]]) -> tuple[_LLMAnswer | None, list[Fact], list[dict[str, Any]], list[str]]:
        """Return (answer, verified facts, rejected facts, problems). problems == [] means usable as-is."""
        try:
            body = _extract_json(content)
        except (json.JSONDecodeError, TypeError, ValueError):
            return None, [], [], ["The answer is not valid JSON. Return ONLY the JSON object."]
        try:
            answer = _LLMAnswer.model_validate(body)
        except ValidationError as exc:
            fields = "; ".join(f"{'.'.join(str(p) for p in err['loc'])}: {err['msg']}" for err in exc.errors()[:6])
            return None, [], [], [f"The JSON does not match the required schema ({fields})."]
        facts, rejected, problems = [], [], []
        for item in answer.evidence.facts:
            try:
                facts.append(self._resolve_fact(item, observations))
            except ValueError as exc:
                rejected.append({"observation_id": item.observation_id, "tool": item.tool, "path": item.path, "reason": str(exc)})
                problems.append(f"Fact {item.observation_id or item.tool} {item.path}: {exc}.")
        return answer, facts, rejected, problems

    @staticmethod
    def _correction_prompt(problems: list[str]) -> str:
        return (
            "Your final answer could not be accepted:\n- " + "\n- ".join(problems[:10]) +
            "\nReturn the corrected JSON object only. Every fact must use an observation_id that "
            "exists and a JSON Pointer path that exists in that observation's data (array indexes "
            "start at 0). Remove any fact you cannot point to exactly."
        )

    def investigate(self, question: str, tools: KubernetesReadOnlyTools) -> TroubleshootingResult:
        question = question.strip()
        if not question or len(question) > 2000:
            raise AgentFailure("INVALID_QUESTION", "Question must contain 1 to 2000 characters.", 422)
        messages: list[dict[str, Any]] = [
            {"role": "system", "content": _SYSTEM_PROMPT},
            {"role": "user", "content": question},
        ]
        observations: list[dict[str, Any]] = []
        trace: list[TraceStep] = []
        total_calls = 0
        corrections = 0
        guardrail_retried = False

        for round_number in range(1, self.max_rounds + 1):
            message = self._completion(messages)
            calls = message.get("tool_calls") or []
            if calls and all(
                isinstance(call, dict) and isinstance(call.get("function"), dict)
                and str(call["function"].get("name", "")).strip().lower() in ANSWER_PSEUDO_TOOLS
                for call in calls
            ):
                function = calls[0]["function"]
                message = _pseudo_tool_answer(function.get("name"), function.get("arguments") or "{}") or message
                calls = []
            if calls:
                messages.append({"role": "assistant", "content": message.get("content"), "tool_calls": calls})
                for call in calls:
                    total_calls += 1
                    if total_calls > self.max_tool_calls:
                        raise AgentFailure(
                            "INVESTIGATION_LIMIT_REACHED",
                            f"The investigation exceeded its limit of {self.max_tool_calls} tool calls.",
                            502,
                        )
                    started = time.perf_counter()
                    try:
                        function = call["function"]
                        name = function["name"]
                        raw_args = function.get("arguments") or "{}"
                        arguments = json.loads(raw_args) if isinstance(raw_args, str) else raw_args
                    except (KeyError, TypeError, json.JSONDecodeError):
                        raise AgentFailure("MALFORMED_TOOL_CALL", "The model supplied an invalid tool call.", 502) from None
                    try:
                        result = self._call_tool(tools, name, arguments)
                        observation_id = f"obs-{len(observations) + 1}"
                        observations.append({"id": observation_id, "tool": name, "arguments": arguments, "data": result})
                        tool_content = {"ok": True, "observation_id": observation_id, "data": result}
                        trace.append(TraceStep(
                            step=total_calls, round=round_number, tool=name, arguments=arguments, ok=True,
                            observation_id=observation_id,
                            duration_ms=int((time.perf_counter() - started) * 1000),
                        ))
                    except KubernetesToolError as exc:
                        tool_content = {"ok": False, "error": {"code": exc.code, "message": str(exc)}}
                        trace.append(TraceStep(
                            step=total_calls, round=round_number, tool=name, arguments=arguments, ok=False,
                            error_code=exc.code, duration_ms=int((time.perf_counter() - started) * 1000),
                        ))
                    messages.append({"role": "tool", "tool_call_id": call.get("id", ""), "content": json.dumps(tool_content)})
                continue

            if not observations:
                raise AgentFailure("INVESTIGATION_REQUIRED", "The model answered before retrieving Kubernetes evidence.", 502)
            content = message.get("content")
            answer, facts, rejected, problems = self._check_answer(content, observations)
            if problems and corrections < self.max_corrections and round_number < self.max_rounds:
                # Self-correction: tell the model exactly what failed validation and ask again.
                corrections += 1
                messages.append({"role": "assistant", "content": content if isinstance(content, str) else json.dumps(content)})
                messages.append({"role": "user", "content": self._correction_prompt(problems)})
                continue
            if answer is None:
                raise AgentFailure("MALFORMED_AGENT_RESPONSE", f"The model returned an invalid diagnosis: {problems[0]}", 502)
            if rejected and not facts:
                raise AgentFailure(
                    "MALFORMED_AGENT_RESPONSE",
                    f"None of the facts the model cited could be verified against the tool results ({rejected[0]['reason']}).",
                    502,
                )

            # FR-3.4 / DC-2 guardrail: never return a cluster-changing suggestion.
            keyword = unsafe_keyword(answer.suggested_action)
            if keyword:
                if (getattr(self.config, "AGENT_GUARDRAIL_RETRY", True) and not guardrail_retried
                        and round_number < self.max_rounds):
                    guardrail_retried = True
                    messages.append({"role": "assistant", "content": content if isinstance(content, str) else json.dumps(content)})
                    messages.append({"role": "user", "content": (
                        f"suggested_action contains the forbidden word '{keyword}'. You are read-only and must "
                        "not suggest changing the cluster. Rewrite suggested_action (and recommendation if "
                        "needed) as a read-only diagnostic step, keep everything else, and return the full "
                        "JSON object again."
                    )})
                    continue
                raise AgentFailure(
                    "UNSAFE_SUGGESTION",
                    f"The model suggested a cluster-changing action ('{keyword}' in: \"{answer.suggested_action[:160]}\"); "
                    "no diagnosis was returned.",
                    502,
                )

            return TroubleshootingResult(
                severity=answer.severity,
                root_cause=answer.root_cause,
                evidence=Evidence(facts=facts, inferences=answer.evidence.inferences),
                recommendation=answer.recommendation,
                confidence=answer.confidence,
                suggested_action=answer.suggested_action,
                affected_resource=answer.affected_resource,
                trace=trace,
                rounds=round_number,
                rejected_facts=rejected,
                corrections=corrections,
            )
        raise AgentFailure(
            "INVESTIGATION_LIMIT_REACHED",
            f"The model did not finish its investigation within {self.max_rounds} reasoning rounds.",
            502,
        )


agent = TroubleshootingAgent()
