"""Pydantic schemas for the Cloud Security Agent."""

from typing import Literal, Optional

from pydantic import BaseModel, Field

SecurityCategory = Literal[
    "IAM & Identity",
    "Storage & Encryption",
    "Network & Perimeter",
    "Logging & Audit",
    "Kubernetes & Workloads",
]

FindingSeverity = Literal["critical", "high", "medium", "low"]
FindingStatus = Literal["fail", "warning", "pass"]
Tone = Literal["sky", "violet", "amber", "emerald", "pink", "slate"]


class CloudSecurityScanRequest(BaseModel):
    """Optional AWS credentials and scan options for live cloud security posture checks."""

    aws_access_key_id: Optional[str] = Field(default=None, description="AWS Access Key ID")
    aws_secret_access_key: Optional[str] = Field(default=None, description="AWS Secret Access Key")
    aws_session_token: Optional[str] = Field(default=None, description="Optional AWS Session Token")
    region: str = Field(default="us-east-1", description="AWS Region for regional security checks")
    include_kubernetes: bool = Field(
        default=True,
        description="Include security posture checks for the active Kubernetes cluster if connected",
    )


class SecurityFinding(BaseModel):
    """One evidence-linked security posture check result."""

    id: str
    title: str
    category: SecurityCategory
    severity: FindingSeverity
    status: FindingStatus
    resource: str
    region: str
    framework: str
    description: str
    evidence: str
    remediation: str


class CategoryPosture(BaseModel):
    """Aggregated posture score and control counts for a security domain."""

    category: SecurityCategory
    score: int
    passed: int
    failed: int
    warnings: int
    tone: Tone


class SeverityCounts(BaseModel):
    """Count of non-passing findings broken down by severity."""

    critical: int = 0
    high: int = 0
    medium: int = 0
    low: int = 0


class CloudSecurityScanResponse(BaseModel):
    """Complete cloud security posture snapshot returned by the scanner."""

    accountId: str
    accountName: str
    region: str
    scannedAt: str
    postureScore: int
    passedChecks: int
    failedChecks: int
    warningChecks: int
    severityCounts: SeverityCounts
    categories: list[CategoryPosture]
    findings: list[SecurityFinding]
    checksExecuted: list[str]
    permissionWarnings: list[str]
    kubernetesIncluded: bool = False


class CloudSecurityAnalyzeRequest(BaseModel):
    """Operator question grounded against a cloud security posture snapshot."""

    question: str = Field(min_length=1, max_length=2000)
    scan: CloudSecurityScanResponse


class CloudSecurityAnalyzeResponse(BaseModel):
    """Grounded security analysis and prioritized remediation steps."""

    answer: str
    priority_actions: list[str]
    cited_finding_ids: list[str]
    mode: Literal["llm", "deterministic"]
