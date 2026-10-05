import json

import httpx
import pytest

from app.agents.troubleshooting import AgentFailure, TOOL_INPUTS, TroubleshootingAgent
from app.core.config import Settings
from app.schemas.kubernetes_tools import PodsOutput


def make_config() -> Settings:
    return Settings(LLM_API_KEY="test-key", LLM_BASE_URL="https://llm.example/v1", LLM_MODEL="test-model")


class FakeTools:
    def get_unhealthy_pods(self):
        return PodsOutput(items=[])


def test_agent_investigates_and_resolves_fact_from_tool_output():
    replies = [
        {"tool_calls": [{"id": "call-1", "function": {"name": "get_unhealthy_pods", "arguments": "{}"}}]},
        {"content": json.dumps({
            "severity": "info",
            "root_cause": {"classification": "UNKNOWN", "summary": "No unhealthy pods were returned."},
            "evidence": {"facts": [{"tool": "get_unhealthy_pods", "path": "/items"}], "inferences": ["No unhealthy pods were reported by this query."]},
            "recommendation": "Inspect the affected namespace and recent events.",
            "confidence": 0.4,
            "suggested_action": "Collect namespace events for the affected workload.",
        })},
    ]

    def handler(request):
        body = json.loads(request.content)
        assert body["model"] == "test-model"
        assert "list_deployments" not in {tool["function"]["name"] for tool in body["tools"]}
        reply = replies.pop(0)
        return httpx.Response(200, json={"choices": [{"message": reply}]}, request=request)

    client = httpx.Client(transport=httpx.MockTransport(handler))
    result = TroubleshootingAgent(make_config(), http_client=client).investigate("Why is it failing?", FakeTools())
    assert result.evidence.facts[0].value == {"items": []}
    assert result.root_cause.classification == "UNKNOWN"


def test_agent_rejects_unknown_tools():
    class UnknownToolAgent(TroubleshootingAgent):
        def _completion(self, messages):
            return {"tool_calls": [{"id": "bad", "function": {"name": "list_deployments", "arguments": "{}"}}]}

    with pytest.raises(AgentFailure, match="not allowed"):
        UnknownToolAgent(make_config()).investigate("question", FakeTools())


def test_agent_rejects_malformed_tool_arguments():
    class MalformedAgent(TroubleshootingAgent):
        def _completion(self, messages):
            if len(messages) < 3:
                return {"tool_calls": [{"id": "bad", "function": {"name": "list_pods", "arguments": "{}"}}]}
            return {"content": "{}"}

    with pytest.raises(AgentFailure, match="invalid tool arguments"):
        MalformedAgent(make_config()).investigate("question", FakeTools())


def test_tool_allowlist_exactly_matches_phase_seven_contract():
    assert set(TOOL_INPUTS) == {
        "get_cluster_info", "list_namespaces", "list_nodes", "list_pods", "get_pod",
        "get_pod_logs", "get_pod_events", "get_namespace_events", "get_deployment",
        "get_unhealthy_pods", "get_recent_cluster_events",
    }


def test_agent_handles_llm_timeout():
    def handler(request):
        raise httpx.ReadTimeout("timed out", request=request)

    client = httpx.Client(transport=httpx.MockTransport(handler))
    with pytest.raises(AgentFailure) as error:
        TroubleshootingAgent(make_config(), http_client=client)._completion([])
    assert error.value.code == "LLM_TIMEOUT"
