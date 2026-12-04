"""FR-3 troubleshooting agent tests (SRS section 7: FR-3.1, FR-3.4)."""

import json

import httpx
import pytest

from app.agents.troubleshooting import AgentFailure, TOOL_INPUTS, TroubleshootingAgent, resolve_json_pointer
from app.core.config import Settings
from app.kubernetes.tools import KubernetesToolError
from app.schemas.kubernetes_tools import ContainerStatusOutput, PodOutput, PodsOutput


def make_config() -> Settings:
    return Settings(LLM_API_KEY="test-key", LLM_BASE_URL="https://llm.example/v1", LLM_MODEL="test-model")


def crashing_pod(name="payments-api-7d9-abc"):
    return PodOutput(
        name=name, namespace="prod", phase="Running", node_name="node-1", start_time=None,
        containers=[ContainerStatusOutput(name="app", ready=False, restart_count=7, state="waiting", reason="CrashLoopBackOff")],
        container_count=1, reason=None, owner_kind="ReplicaSet", owner_name="payments-api-7d9",
    )


class FakeTools:
    def get_unhealthy_pods(self):
        return PodsOutput(items=[])

    def get_pod(self, namespace, pod_name):
        return crashing_pod(pod_name)


def final_answer(**overrides):
    body = {
        "severity": "info",
        "root_cause": {"classification": "UNKNOWN", "summary": "No unhealthy pods were returned."},
        "evidence": {"facts": [{"observation_id": "obs-1", "path": "/items"}], "inferences": ["Nothing failing."]},
        "recommendation": "Inspect the affected namespace and recent events.",
        "confidence": 0.4,
        "suggested_action": "Collect namespace events for the affected workload.",
        "affected_resource": None,
    }
    body.update(overrides)
    return {"content": json.dumps(body)}


def scripted(replies):
    class ScriptedAgent(TroubleshootingAgent):
        def _completion(self, messages):
            return replies.pop(0)
    return ScriptedAgent(make_config())


def tool_call(name, args="{}", call_id="call-1"):
    return {"tool_calls": [{"id": call_id, "function": {"name": name, "arguments": args}}]}


def test_agent_investigates_and_resolves_fact_from_tool_output():
    """Regression: the LLM returns facts as {observation_id, path} WITHOUT a value."""
    replies = [tool_call("get_unhealthy_pods"), final_answer()]

    def handler(request):
        body = json.loads(request.content)
        assert body["model"] == "test-model"
        assert "list_deployments" not in {tool["function"]["name"] for tool in body["tools"]}
        return httpx.Response(200, json={"choices": [{"message": replies.pop(0)}]}, request=request)

    client = httpx.Client(transport=httpx.MockTransport(handler))
    result = TroubleshootingAgent(make_config(), http_client=client).investigate("Why is it failing?", FakeTools())
    assert result.evidence.facts[0].value == []
    assert result.evidence.facts[0].observation_id == "obs-1"
    assert result.root_cause.classification == "UNKNOWN"
    assert [step.tool for step in result.trace] == ["get_unhealthy_pods"]
    assert result.trace[0].ok is True


def test_legacy_tool_name_facts_still_resolve():
    replies = [tool_call("get_unhealthy_pods"),
               final_answer(evidence={"facts": [{"tool": "get_unhealthy_pods", "path": "/items"}], "inferences": []})]
    assert scripted(replies).investigate("q", FakeTools()).evidence.facts[0].value == []


def test_repeated_tool_calls_keep_separate_observations():
    """Two get_pod calls must not overwrite each other (old code keyed by tool name)."""
    replies = [
        tool_call("get_pod", json.dumps({"namespace": "prod", "pod_name": "pod-a"}), "c1"),
        tool_call("get_pod", json.dumps({"namespace": "prod", "pod_name": "pod-b"}), "c2"),
        final_answer(
            severity="high",
            root_cause={"classification": "INFERENCE", "summary": "pod-a is crash looping."},
            evidence={"facts": [{"observation_id": "obs-1", "path": "/name"},
                                {"observation_id": "obs-2", "path": "/name"}], "inferences": []},
            affected_resource={"kind": "Pod", "namespace": "prod", "name": "pod-a"},
        ),
    ]
    result = scripted(replies).investigate("q", FakeTools())
    assert [fact.value for fact in result.evidence.facts] == ["pod-a", "pod-b"]
    assert result.affected_resource.name == "pod-a"


def test_ungrounded_answer_is_rejected_after_corrections():
    """FR-3.3: if no cited fact can be verified, even after 2 correction rounds, the answer is refused."""
    bad = final_answer(evidence={"facts": [{"observation_id": "obs-1", "path": "/items/0/phase"}], "inferences": []})
    replies = [tool_call("get_unhealthy_pods"), bad, bad, bad]
    with pytest.raises(AgentFailure) as error:
        scripted(replies).investigate("q", FakeTools())
    assert error.value.code == "MALFORMED_AGENT_RESPONSE"
    assert "/items/0/phase" in error.value.message


def test_model_is_told_what_failed_and_can_correct_itself():
    seen = []

    class Recording(TroubleshootingAgent):
        replies = [
            tool_call("get_unhealthy_pods"),
            final_answer(evidence={"facts": [{"observation_id": "obs-9", "path": "/items"}], "inferences": []}),
            final_answer(),  # corrected: obs-1 /items
        ]

        def _completion(self, messages):
            seen.append(messages[-1]["content"])
            return self.replies.pop(0)

    result = Recording(make_config()).investigate("q", FakeTools())
    assert result.corrections == 1
    assert result.evidence.facts[0].observation_id == "obs-1"
    assert "obs-9" in seen[-1] and "does not exist" in seen[-1]


def test_unverifiable_facts_are_dropped_when_others_are_verified():
    mixed = final_answer(evidence={"facts": [{"observation_id": "obs-1", "path": "/items"},
                                             {"observation_id": "obs-1", "path": "/items/5/name"}], "inferences": []})
    result = scripted([tool_call("get_unhealthy_pods"), mixed, mixed, mixed]).investigate("q", FakeTools())
    assert [fact.path for fact in result.evidence.facts] == ["/items"]
    assert result.rejected_facts[0]["path"] == "/items/5/name"
    assert result.corrections == 2


def test_fact_from_failed_tool_call_is_rejected():
    class FailingTools(FakeTools):
        def get_unhealthy_pods(self):
            raise KubernetesToolError("RBAC_PERMISSION_DENIED", "denied", 403)

    bad = final_answer(evidence={"facts": [{"tool": "get_unhealthy_pods", "path": "/items"}], "inferences": []})
    replies = [tool_call("get_unhealthy_pods"), tool_call("get_pod", json.dumps({"namespace": "a", "pod_name": "b"}), "c2"), bad, bad, bad]
    with pytest.raises(AgentFailure) as error:
        scripted(replies).investigate("q", FailingTools())
    assert error.value.code == "MALFORMED_AGENT_RESPONSE"


def test_json_with_surrounding_prose_is_accepted():
    answer = final_answer()
    answer["content"] = "Here is my diagnosis:\n" + answer["content"] + "\nLet me know if you need more."
    assert scripted([tool_call("get_unhealthy_pods"), answer]).investigate("q", FakeTools()).severity == "info"


def test_invalid_json_gets_a_correction_round():
    replies = [tool_call("get_unhealthy_pods"), {"content": "The pods look fine."}, final_answer()]
    assert scripted(replies).investigate("q", FakeTools()).corrections == 1


def test_code_fenced_json_answer_is_accepted():
    answer = final_answer()
    answer["content"] = "```json\n" + answer["content"] + "\n```"
    assert scripted([tool_call("get_unhealthy_pods"), answer]).investigate("q", FakeTools()).severity == "info"


@pytest.mark.parametrize("text", [
    "Restart the payments deployment", "delete the pod", "Scale replicas to 3", "kubectl apply the fix",
    "drain node-1", "roll back to v2", "rollback the release", "kill the process", "patch the image",
])
def test_unsafe_suggestion_is_rejected(text):
    """FR-3.4 / section 7: mutation keywords terminate with UNSAFE_SUGGESTION (502).
    The model gets one rewrite chance; repeating the unsafe suggestion still fails."""
    replies = [tool_call("get_unhealthy_pods"), final_answer(suggested_action=text), final_answer(suggested_action=text)]
    with pytest.raises(AgentFailure) as error:
        scripted(replies).investigate("q", FakeTools())
    assert error.value.code == "UNSAFE_SUGGESTION"
    assert error.value.status_code == 502


def test_reasoning_round_limit():
    """FR-3.2: more than 8 rounds -> INVESTIGATION_LIMIT_REACHED."""
    class Looping(TroubleshootingAgent):
        def _completion(self, messages):
            return tool_call("get_unhealthy_pods")

    with pytest.raises(AgentFailure) as error:
        Looping(make_config(), max_tool_calls=100).investigate("q", FakeTools())
    assert error.value.code == "INVESTIGATION_LIMIT_REACHED"


def test_tool_call_limit():
    """FR-3.2: more than 16 tool calls -> INVESTIGATION_LIMIT_REACHED."""
    many = {"tool_calls": [{"id": f"c{i}", "function": {"name": "get_unhealthy_pods", "arguments": "{}"}} for i in range(17)]}
    with pytest.raises(AgentFailure) as error:
        scripted([many]).investigate("q", FakeTools())
    assert error.value.code == "INVESTIGATION_LIMIT_REACHED"
    assert error.value.status_code == 502


def test_answer_without_evidence_is_rejected():
    with pytest.raises(AgentFailure) as error:
        scripted([final_answer()]).investigate("q", FakeTools())
    assert error.value.code == "INVESTIGATION_REQUIRED"


def test_agent_rejects_unknown_tools():
    """FR-3.1 / DC-1: anything outside the 11 tools (e.g. a shell) is refused."""
    for name in ("list_deployments", "kubectl_exec", "run_shell"):
        with pytest.raises(AgentFailure, match="not allowed"):
            scripted([tool_call(name)]).investigate("question", FakeTools())


def test_agent_rejects_malformed_tool_arguments():
    with pytest.raises(AgentFailure, match="invalid tool arguments"):
        scripted([tool_call("list_pods")]).investigate("question", FakeTools())


def test_tool_allowlist_exactly_matches_srs_contract():
    assert set(TOOL_INPUTS) == {
        "get_cluster_info", "list_namespaces", "list_nodes", "list_pods", "get_pod",
        "get_pod_logs", "get_pod_events", "get_namespace_events", "get_deployment",
        "get_unhealthy_pods", "get_recent_cluster_events",
    }
    assert len(TOOL_INPUTS) == 11


def test_json_pointer_rfc6901_escapes():
    doc = {"a/b": {"m~n": [10, 20]}}
    assert resolve_json_pointer(doc, "/a~1b/m~0n/1") == 20
    with pytest.raises(KeyError):
        resolve_json_pointer(doc, "/a~1b/m~0n/x")


def test_agent_handles_llm_timeout():
    def handler(request):
        raise httpx.ReadTimeout("timed out", request=request)

    client = httpx.Client(transport=httpx.MockTransport(handler))
    with pytest.raises(AgentFailure) as error:
        TroubleshootingAgent(make_config(), http_client=client)._completion([])
    assert error.value.code == "LLM_TIMEOUT"


def test_llm_not_configured():
    with pytest.raises(AgentFailure) as error:
        TroubleshootingAgent(Settings(LLM_API_KEY=None, LLM_BASE_URL=None, LLM_MODEL=None))._completion([])
    assert error.value.code == "LLM_NOT_CONFIGURED"


def test_provider_error_message_is_shown_and_rate_limits_are_retried(monkeypatch):
    monkeypatch.setattr("app.agents.troubleshooting.time.sleep", lambda _: None)
    calls = []

    def handler(request):
        calls.append(1)
        if len(calls) < 3:
            return httpx.Response(429, headers={"retry-after": "2"}, json={"error": {"message": "Rate limit reached"}}, request=request)
        return httpx.Response(400, json={"error": {"code": "tool_use_failed", "message": "Failed to call a function."}}, request=request)

    client = httpx.Client(transport=httpx.MockTransport(handler))
    with pytest.raises(AgentFailure) as error:
        TroubleshootingAgent(make_config(), http_client=client)._completion([])
    assert len(calls) == 3
    assert error.value.code == "LLM_API_ERROR"
    assert "HTTP 400" in error.value.message and "tool_use_failed" in error.value.message
    assert "test-key" not in error.value.message


def test_answer_sent_through_pseudo_json_tool_is_accepted():
    """gpt-oss on Groq sometimes 'calls' a tool named json to return its answer."""
    answer = final_answer()
    pseudo = {"tool_calls": [{"id": "x", "function": {"name": "json", "arguments": answer["content"]}}]}
    result = scripted([tool_call("get_unhealthy_pods"), pseudo]).investigate("q", FakeTools())
    assert result.severity == "info" and result.evidence.facts[0].value == []


def test_groq_tool_use_failed_is_recovered_from_failed_generation():
    answer = json.loads(final_answer()["content"])
    replies = [
        httpx.Response(200, json={"choices": [{"message": tool_call("get_unhealthy_pods")}]}),
        httpx.Response(400, json={"error": {
            "message": "Tool call validation failed: attempted to call tool 'json' which was not in request.tools",
            "type": "invalid_request_error", "code": "tool_use_failed",
            "failed_generation": json.dumps({"name": "json", "arguments": answer}),
        }}),
    ]

    def handler(request):
        response = replies.pop(0)
        response.request = request
        return response

    client = httpx.Client(transport=httpx.MockTransport(handler))
    result = TroubleshootingAgent(make_config(), http_client=client).investigate("q", FakeTools())
    assert result.root_cause.classification == "UNKNOWN"


def test_other_400_errors_are_still_reported():
    def handler(request):
        return httpx.Response(400, json={"error": {"code": "tool_use_failed", "message": "bad call",
                                                    "failed_generation": "garbage"}}, request=request)

    client = httpx.Client(transport=httpx.MockTransport(handler))
    with pytest.raises(AgentFailure) as error:
        TroubleshootingAgent(make_config(), http_client=client)._completion([])
    assert "tool_use_failed" in error.value.message


def test_strict_srs_mode_terminates_on_first_unsafe_suggestion():
    config = make_config()
    config.AGENT_GUARDRAIL_RETRY = False

    class Strict(TroubleshootingAgent):
        replies = [tool_call("get_unhealthy_pods"), final_answer(suggested_action="Restart payments-api")]

        def _completion(self, messages):
            return self.replies.pop(0)

    with pytest.raises(AgentFailure) as error:
        Strict(config).investigate("q", FakeTools())
    assert error.value.code == "UNSAFE_SUGGESTION" and "Restart" in error.value.message


def test_model_can_rephrase_an_unsafe_suggestion_once():
    replies = [tool_call("get_unhealthy_pods"), final_answer(suggested_action="Restart the deployment"),
               final_answer(suggested_action="Check payments-db readiness and the startup logs")]
    result = scripted(replies).investigate("q", FakeTools())
    assert result.suggested_action.startswith("Check")


@pytest.mark.parametrize("text", ["Check the restart count of the container", "Inspect container restarts and recent events",
                                  "Review the restartCount field"])
def test_read_only_phrases_are_not_flagged(text):
    result = scripted([tool_call("get_unhealthy_pods"), final_answer(suggested_action=text)]).investigate("q", FakeTools())
    assert result.suggested_action == text
