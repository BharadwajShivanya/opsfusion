"""Grounded Cloud Security Agent for risk prioritization and posture Q&A."""

from __future__ import annotations

import json
import re

import httpx

from app.core.config import Settings, settings
from app.schemas.cloud_security import (
    CloudSecurityAnalyzeResponse,
    CloudSecurityScanResponse,
    SecurityFinding,
)

SYSTEM_PROMPT = """You are the OpsFusion Cloud Security Agent.
You analyze a read-only cloud security posture scan and answer the operator's question.

Rules:
1. Base every claim strictly on the JSON findings and posture metrics provided. Never invent resources, ARNs, or findings.
2. You are strictly read-only. Never claim to modify AWS or Kubernetes resources; only recommend operator-executed fixes.
3. Prioritize findings by severity (critical -> high -> medium -> low) and blast radius.
4. Respond with a single valid JSON object matching this exact schema:
{
  "answer": "Concise, evidence-linked explanation answering the operator's question.",
  "priority_actions": ["Step 1 ...", "Step 2 ...", "Step 3 ..."],
  "cited_finding_ids": ["IAM-001", "NET-001"]
}
"""

_CATEGORY_HINTS: dict[str, str] = {
    "iam": "IAM & Identity",
    "mfa": "IAM & Identity",
    "root": "IAM & Identity",
    "password": "IAM & Identity",
    "key": "IAM & Identity",
    "s3": "Storage & Encryption",
    "bucket": "Storage & Encryption",
    "ebs": "Storage & Encryption",
    "encrypt": "Storage & Encryption",
    "storage": "Storage & Encryption",
    "sg": "Network & Perimeter",
    "security group": "Network & Perimeter",
    "port": "Network & Perimeter",
    "ssh": "Network & Perimeter",
    "network": "Network & Perimeter",
    "vpc": "Network & Perimeter",
    "cloudtrail": "Logging & Audit",
    "log": "Logging & Audit",
    "audit": "Logging & Audit",
    "k8s": "Kubernetes & Workloads",
    "kubernetes": "Kubernetes & Workloads",
    "pod": "Kubernetes & Workloads",
    "namespace": "Kubernetes & Workloads",
}


class CloudSecurityAgent:
    """Analyze cloud security posture snapshots via LLM or deterministic fallback."""

    def __init__(self, app_settings: Settings = settings) -> None:
        self._settings = app_settings

    def analyze(
        self, question: str, scan: CloudSecurityScanResponse
    ) -> CloudSecurityAnalyzeResponse:
        """Answer a security question grounded in the provided scan snapshot."""
        if (
            self._settings.LLM_API_KEY
            and self._settings.LLM_BASE_URL
            and self._settings.LLM_MODEL
        ):
            llm_result = self._analyze_with_llm(question, scan)
            if llm_result is not None:
                return llm_result
        return self._analyze_deterministic(question, scan)

    def _analyze_with_llm(
        self, question: str, scan: CloudSecurityScanResponse
    ) -> CloudSecurityAnalyzeResponse | None:
        valid_ids = {f.id for f in scan.findings}
        compact_findings = [
            {
                "id": f.id,
                "title": f.title,
                "category": f.category,
                "severity": f.severity,
                "status": f.status,
                "resource": f.resource,
                "framework": f.framework,
                "evidence": f.evidence,
                "remediation": f.remediation,
            }
            for f in scan.findings
        ]
        user_content = json.dumps(
            {
                "question": question,
                "account": {"id": scan.accountId, "name": scan.accountName, "region": scan.region},
                "postureScore": scan.postureScore,
                "counts": {
                    "passed": scan.passedChecks,
                    "failed": scan.failedChecks,
                    "warnings": scan.warningChecks,
                },
                "findings": compact_findings,
            },
            default=str,
        )

        url = f"{self._settings.LLM_BASE_URL.rstrip('/')}/chat/completions"
        headers = {
            "Authorization": f"Bearer {self._settings.LLM_API_KEY}",
            "Content-Type": "application/json",
        }
        payload = {
            "model": self._settings.LLM_MODEL,
            "temperature": 0.1,
            "messages": [
                {"role": "system", "content": SYSTEM_PROMPT},
                {"role": "user", "content": user_content},
            ],
        }
        try:
            with httpx.Client(timeout=self._settings.LLM_TIMEOUT_SECONDS) as client:
                resp = client.post(url, headers=headers, json=payload)
                resp.raise_for_status()
                content = resp.json()["choices"][0]["message"]["content"]
            parsed = _extract_json_object(content)
            if not parsed or not isinstance(parsed.get("answer"), str):
                return None
            actions = [str(a) for a in parsed.get("priority_actions", []) if str(a).strip()][:5]
            cited = [str(c) for c in parsed.get("cited_finding_ids", []) if str(c) in valid_ids]
            return CloudSecurityAnalyzeResponse(
                answer=parsed["answer"].strip(),
                priority_actions=actions,
                cited_finding_ids=cited,
                mode="llm",
            )
        except Exception:
            return None

    def _analyze_deterministic(
        self, question: str, scan: CloudSecurityScanResponse
    ) -> CloudSecurityAnalyzeResponse:
        lower_q = question.lower()
        matched_categories = {
            cat for kw, cat in _CATEGORY_HINTS.items() if kw in lower_q
        }

        non_passing = [f for f in scan.findings if f.status != "pass"]
        if matched_categories:
            focused = [f for f in non_passing if f.category in matched_categories]
            if not focused:
                all_in_cat = [f for f in scan.findings if f.category in matched_categories]
                if all_in_cat:
                    return CloudSecurityAnalyzeResponse(
                        answer=(
                            f"All {len(all_in_cat)} checked controls in {', '.join(sorted(matched_categories))} "
                            f"passed for {scan.accountName} (overall posture score {scan.postureScore}/100)."
                        ),
                        priority_actions=[
                            f"Maintain existing controls across {', '.join(sorted(matched_categories))}.",
                            "Continue periodic posture scans to detect configuration drift.",
                        ],
                        cited_finding_ids=[f.id for f in all_in_cat[:4]],
                        mode="deterministic",
                    )
        else:
            focused = non_passing

        if not focused:
            return CloudSecurityAnalyzeResponse(
                answer=(
                    f"Account {scan.accountName} has a posture score of {scan.postureScore}/100 with "
                    f"{scan.passedChecks} passed controls and no failing findings."
                ),
                priority_actions=["Keep monitoring CloudTrail, IAM, and S3 posture on a regular cadence."],
                cited_finding_ids=[f.id for f in scan.findings[:3]],
                mode="deterministic",
            )

        top = focused[:3]
        lines = [
            f"Account {scan.accountName} ({scan.accountId}) currently scores {scan.postureScore}/100 "
            f"with {scan.failedChecks} failing and {scan.warningChecks} warning controls.",
            "",
            "Highest-priority observed findings:",
        ]
        for item in top:
            lines.append(
                f"- [{item.id}] ({item.severity.upper()}, {item.framework}) {item.title} on "
                f"`{item.resource}` — {item.evidence}"
            )

        priority_actions = [f"[{item.id}] {item.remediation}" for item in top]
        return CloudSecurityAnalyzeResponse(
            answer="\n".join(lines),
            priority_actions=priority_actions,
            cited_finding_ids=[item.id for item in top],
            mode="deterministic",
        )


def _extract_json_object(text: str) -> dict | None:
    """Parse a raw or markdown-fenced JSON object from an LLM completion."""
    cleaned = text.strip()
    fenced = re.search(r"```(?:json)?\s*(\{.*\})\s*```", cleaned, re.DOTALL)
    if fenced:
        cleaned = fenced.group(1)
    try:
        obj = json.loads(cleaned)
        return obj if isinstance(obj, dict) else None
    except json.JSONDecodeError:
        return None


cloud_security_agent = CloudSecurityAgent()
