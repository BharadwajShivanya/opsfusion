"""Read-only Cloud Security Agent posture scanner for AWS and optional Kubernetes."""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Any, Callable

from botocore.exceptions import ClientError

from app.kubernetes.session import active_cluster
from app.kubernetes.tools import KubernetesReadOnlyTools, KubernetesToolError
from app.schemas.cloud_security import (
    CategoryPosture,
    CloudSecurityScanRequest,
    CloudSecurityScanResponse,
    SecurityCategory,
    SecurityFinding,
    SeverityCounts,
    Tone,
)
from app.services.aws_session import build_boto_session

SENSITIVE_PORTS: dict[int, str] = {
    22: "SSH",
    3389: "RDP",
    3306: "MySQL",
    5432: "PostgreSQL",
    6379: "Redis",
    27017: "MongoDB",
}

CATEGORY_TONES: dict[SecurityCategory, Tone] = {
    "IAM & Identity": "violet",
    "Storage & Encryption": "sky",
    "Network & Perimeter": "amber",
    "Logging & Audit": "emerald",
    "Kubernetes & Workloads": "pink",
}

SEVERITY_PENALTY = {"critical": 18, "high": 10, "medium": 5, "low": 2}
SEVERITY_ORDER = {"critical": 0, "high": 1, "medium": 2, "low": 3}
STATUS_ORDER = {"fail": 0, "warning": 1, "pass": 2}


def _safe_aws_call(
    label: str,
    fn: Callable[[], Any],
    checks_executed: list[str],
    warnings: list[str],
) -> tuple[bool, Any]:
    """Execute one read-only AWS API call, recording permission warnings gracefully."""
    try:
        result = fn()
        checks_executed.append(label)
        return True, result
    except ClientError as exc:
        code = exc.response.get("Error", {}).get("Code", "ClientError")
        if code in {"AccessDenied", "AccessDeniedException", "UnauthorizedOperation"}:
            warnings.append(f"{label}: skipped ({code})")
            return False, None
        warnings.append(f"{label}: {code}")
        return False, None
    except Exception as exc:  # pragma: no cover - defensive fallback
        warnings.append(f"{label}: {type(exc).__name__}")
        return False, None


def _check_iam(
    iam: Any,
    findings: list[SecurityFinding],
    checks_executed: list[str],
    warnings: list[str],
) -> None:
    """Evaluate IAM root MFA, password policy, user MFA, and access key hygiene."""
    ok, summary_resp = _safe_aws_call(
        "iam:GetAccountSummary", iam.get_account_summary, checks_executed, warnings
    )
    if ok:
        summary = summary_resp.get("SummaryMap", {})
        root_mfa = int(summary.get("AccountMFAEnabled", 0))
        root_keys = int(summary.get("AccountAccessKeysPresent", 0))
        findings.append(
            SecurityFinding(
                id="IAM-001",
                title="Root account MFA enabled",
                category="IAM & Identity",
                severity="critical",
                status="pass" if root_mfa >= 1 else "fail",
                resource="arn:aws:iam::root",
                region="global",
                framework="CIS AWS 1.5",
                description="The AWS account root user should be protected with hardware or virtual MFA.",
                evidence=f"AccountMFAEnabled={root_mfa}, AccountAccessKeysPresent={root_keys}",
                remediation="Enable MFA on the AWS root user in IAM Security Credentials and remove root access keys.",
            )
        )
        if root_keys > 0:
            findings.append(
                SecurityFinding(
                    id="IAM-002",
                    title="Root account access keys absent",
                    category="IAM & Identity",
                    severity="critical",
                    status="fail",
                    resource="arn:aws:iam::root",
                    region="global",
                    framework="CIS AWS 1.4",
                    description="Root access keys grant unrestricted programmatic access to the entire account.",
                    evidence=f"AccountAccessKeysPresent={root_keys}",
                    remediation="Delete active root access keys and use scoped IAM roles instead.",
                )
            )

    ok_pw, pw_resp = _safe_aws_call(
        "iam:GetAccountPasswordPolicy",
        lambda: _get_password_policy(iam),
        checks_executed,
        warnings,
    )
    if ok_pw:
        policy = pw_resp
        if policy is None:
            findings.append(
                SecurityFinding(
                    id="IAM-003",
                    title="Strong IAM password policy configured",
                    category="IAM & Identity",
                    severity="medium",
                    status="fail",
                    resource="iam:account-password-policy",
                    region="global",
                    framework="CIS AWS 1.8",
                    description="No custom IAM account password policy is configured.",
                    evidence="GetAccountPasswordPolicy returned NoSuchEntity",
                    remediation="Configure a password policy requiring >= 14 characters, mixed case, numbers, and symbols.",
                )
            )
        else:
            min_len = int(policy.get("MinimumPasswordLength", 0))
            strong = (
                min_len >= 14
                and bool(policy.get("RequireSymbols"))
                and bool(policy.get("RequireNumbers"))
                and bool(policy.get("RequireUppercaseCharacters"))
            )
            findings.append(
                SecurityFinding(
                    id="IAM-003",
                    title="Strong IAM password policy configured",
                    category="IAM & Identity",
                    severity="medium",
                    status="pass" if strong else "warning",
                    resource="iam:account-password-policy",
                    region="global",
                    framework="CIS AWS 1.8",
                    description="IAM password policy should enforce length >= 14 and character complexity.",
                    evidence=(
                        f"MinimumPasswordLength={min_len}, RequireSymbols={policy.get('RequireSymbols')}, "
                        f"RequireNumbers={policy.get('RequireNumbers')}, "
                        f"RequireUppercase={policy.get('RequireUppercaseCharacters')}"
                    ),
                    remediation="Update IAM password policy to require at least 14 characters with symbols, numbers, and uppercase letters.",
                )
            )

    ok_users, users_resp = _safe_aws_call("iam:ListUsers", iam.list_users, checks_executed, warnings)
    if not ok_users:
        return

    users = users_resp.get("Users", [])
    users_without_mfa: list[str] = []
    stale_keys: list[str] = []
    now = datetime.now(timezone.utc)

    for user in users[:50]:
        username = user["UserName"]
        has_console = _user_has_login_profile(iam, username)
        if has_console:
            mfa = iam.list_mfa_devices(UserName=username).get("MFADevices", [])
            if not mfa:
                users_without_mfa.append(username)

        keys = iam.list_access_keys(UserName=username).get("AccessKeyMetadata", [])
        for key in keys:
            if key.get("Status") == "Active" and key.get("CreateDate"):
                age_days = (now - key["CreateDate"]).days
                if age_days > 90:
                    stale_keys.append(f"{username} ({age_days}d)")

    checks_executed.extend(["iam:ListMFADevices", "iam:ListAccessKeys"])
    findings.append(
        SecurityFinding(
            id="IAM-004",
            title="MFA enabled for all console IAM users",
            category="IAM & Identity",
            severity="high",
            status="fail" if users_without_mfa else "pass",
            resource="iam:users",
            region="global",
            framework="CIS AWS 1.10",
            description="Every IAM user with AWS Management Console access should have MFA enabled.",
            evidence=(
                f"Users missing MFA ({len(users_without_mfa)}): {', '.join(users_without_mfa[:8])}"
                if users_without_mfa
                else f"All {len(users)} scanned IAM users with console access have MFA configured."
            ),
            remediation="Require virtual or hardware MFA for all console IAM users, or migrate them to AWS IAM Identity Center (SSO).",
        )
    )
    findings.append(
        SecurityFinding(
            id="IAM-005",
            title="IAM access keys rotated within 90 days",
            category="IAM & Identity",
            severity="medium",
            status="warning" if stale_keys else "pass",
            resource="iam:access-keys",
            region="global",
            framework="CIS AWS 1.14",
            description="Long-lived static IAM access keys increase blast radius if leaked.",
            evidence=(
                f"Active keys > 90 days ({len(stale_keys)}): {', '.join(stale_keys[:8])}"
                if stale_keys
                else f"No active access keys older than 90 days across {len(users)} users."
            ),
            remediation="Rotate IAM access keys older than 90 days and prefer temporary STS role credentials.",
        )
    )


def _get_password_policy(iam: Any) -> dict[str, Any] | None:
    try:
        return iam.get_account_password_policy().get("PasswordPolicy")
    except ClientError as exc:
        if exc.response.get("Error", {}).get("Code") == "NoSuchEntity":
            return None
        raise


def _user_has_login_profile(iam: Any, username: str) -> bool:
    try:
        iam.get_login_profile(UserName=username)
        return True
    except ClientError as exc:
        if exc.response.get("Error", {}).get("Code") == "NoSuchEntity":
            return False
        raise


def _check_storage(
    s3: Any,
    ec2: Any,
    region: str,
    findings: list[SecurityFinding],
    checks_executed: list[str],
    warnings: list[str],
) -> None:
    """Evaluate S3 public access blocks, S3 bucket encryption, and EBS encryption."""
    ok_s3, buckets_resp = _safe_aws_call("s3:ListBuckets", s3.list_buckets, checks_executed, warnings)
    if ok_s3:
        buckets = buckets_resp.get("Buckets", [])
        public_risk: list[str] = []
        unencrypted: list[str] = []

        for bucket in buckets[:40]:
            name = bucket["Name"]
            if not _s3_public_access_blocked(s3, name):
                public_risk.append(name)
            if not _s3_has_default_encryption(s3, name):
                unencrypted.append(name)

        checks_executed.extend(["s3:GetPublicAccessBlock", "s3:GetBucketEncryption"])
        findings.append(
            SecurityFinding(
                id="STG-001",
                title="S3 Block Public Access enabled on all buckets",
                category="Storage & Encryption",
                severity="critical",
                status="fail" if public_risk else "pass",
                resource=f"s3://{public_risk[0]}" if public_risk else "s3:all-buckets",
                region="global",
                framework="CIS AWS 2.1.4",
                description="S3 buckets should block public ACLs and public bucket policies unless explicitly intended.",
                evidence=(
                    f"Buckets without full Block Public Access ({len(public_risk)}): {', '.join(public_risk[:8])}"
                    if public_risk
                    else f"All {len(buckets)} scanned S3 buckets enforce Block Public Access."
                ),
                remediation="Enable all four S3 Block Public Access settings at the account and bucket level.",
            )
        )
        findings.append(
            SecurityFinding(
                id="STG-002",
                title="S3 default server-side encryption enabled",
                category="Storage & Encryption",
                severity="medium",
                status="fail" if unencrypted else "pass",
                resource=f"s3://{unencrypted[0]}" if unencrypted else "s3:all-buckets",
                region="global",
                framework="CIS AWS 2.1.1",
                description="S3 buckets should enforce SSE-S3 or SSE-KMS default encryption at rest.",
                evidence=(
                    f"Buckets missing encryption config ({len(unencrypted)}): {', '.join(unencrypted[:8])}"
                    if unencrypted
                    else f"All {len(buckets)} scanned S3 buckets have default encryption configured."
                ),
                remediation="Configure default bucket encryption with AWS KMS (SSE-KMS) or AES-256 (SSE-S3).",
            )
        )

    ok_ebs, vol_resp = _safe_aws_call(
        "ec2:DescribeVolumes", ec2.describe_volumes, checks_executed, warnings
    )
    if ok_ebs:
        volumes = vol_resp.get("Volumes", [])
        plain_vols = [v["VolumeId"] for v in volumes if not v.get("Encrypted")]
        findings.append(
            SecurityFinding(
                id="STG-003",
                title="EBS volumes encrypted at rest",
                category="Storage & Encryption",
                severity="high",
                status="fail" if plain_vols else "pass",
                resource=plain_vols[0] if plain_vols else f"ec2:ebs:{region}",
                region=region,
                framework="CIS AWS 2.2.1",
                description="EBS volumes attached or unattached in the region should be encrypted at rest.",
                evidence=(
                    f"Unencrypted EBS volumes ({len(plain_vols)}/{len(volumes)}): {', '.join(plain_vols[:8])}"
                    if plain_vols
                    else f"All {len(volumes)} EBS volumes in {region} are encrypted."
                ),
                remediation="Enable EBS encryption by default in EC2 settings and snapshot/copy unencrypted volumes into encrypted volumes.",
            )
        )


def _s3_public_access_blocked(s3: Any, bucket: str) -> bool:
    try:
        cfg = s3.get_public_access_block(Bucket=bucket).get("PublicAccessBlockConfiguration", {})
        return all(
            bool(cfg.get(flag))
            for flag in (
                "BlockPublicAcls",
                "IgnorePublicAcls",
                "BlockPublicPolicy",
                "RestrictPublicBuckets",
            )
        )
    except ClientError:
        return False


def _s3_has_default_encryption(s3: Any, bucket: str) -> bool:
    try:
        rules = s3.get_bucket_encryption(Bucket=bucket).get(
            "ServerSideEncryptionConfiguration", {}
        ).get("Rules", [])
        return len(rules) > 0
    except ClientError:
        return False


def _check_network(
    ec2: Any,
    region: str,
    findings: list[SecurityFinding],
    checks_executed: list[str],
    warnings: list[str],
) -> None:
    """Inspect EC2 security groups for unrestricted internet ingress and permissive default SGs."""
    ok_sg, sg_resp = _safe_aws_call(
        "ec2:DescribeSecurityGroups", ec2.describe_security_groups, checks_executed, warnings
    )
    if not ok_sg:
        return

    groups = sg_resp.get("SecurityGroups", [])
    exposed_sensitive: list[str] = []
    permissive_default: list[str] = []

    for sg in groups:
        sg_id = sg.get("GroupId", "unknown")
        sg_name = sg.get("GroupName", "")
        perms = sg.get("IpPermissions", [])
        if sg_name == "default" and perms:
            permissive_default.append(sg_id)

        for perm in perms:
            cidrs = [r.get("CidrIp") for r in perm.get("IpRanges", [])] + [
                r.get("CidrIpv6") for r in perm.get("Ipv6Ranges", [])
            ]
            if not any(c in {"0.0.0.0/0", "::/0"} for c in cidrs):
                continue

            proto = str(perm.get("IpProtocol", ""))
            from_p = perm.get("FromPort")
            to_p = perm.get("ToPort")
            if proto == "-1":
                exposed_sensitive.append(f"{sg_id} (ALL traffic)")
                continue
            if from_p is None or to_p is None:
                continue
            for port, svc in SENSITIVE_PORTS.items():
                if from_p <= port <= to_p:
                    exposed_sensitive.append(f"{sg_id} ({svc}:{port})")

    findings.append(
        SecurityFinding(
            id="NET-001",
            title="No unrestricted 0.0.0.0/0 ingress on admin or database ports",
            category="Network & Perimeter",
            severity="critical",
            status="fail" if exposed_sensitive else "pass",
            resource=exposed_sensitive[0].split(" ")[0] if exposed_sensitive else f"ec2:sg:{region}",
            region=region,
            framework="CIS AWS 5.2",
            description="Security groups should never expose SSH, RDP, databases, or all ports to 0.0.0.0/0.",
            evidence=(
                f"Publicly exposed rules ({len(exposed_sensitive)}): {', '.join(exposed_sensitive[:6])}"
                if exposed_sensitive
                else f"No unrestricted admin/database ingress rules found across {len(groups)} security groups."
            ),
            remediation="Restrict ingress CIDR ranges to corporate VPN/bastion IPs or use AWS Systems Manager Session Manager.",
        )
    )
    findings.append(
        SecurityFinding(
            id="NET-002",
            title="Default VPC security groups restrict all traffic",
            category="Network & Perimeter",
            severity="low",
            status="warning" if permissive_default else "pass",
            resource=permissive_default[0] if permissive_default else f"ec2:default-sg:{region}",
            region=region,
            framework="CIS AWS 5.4",
            description="Default VPC security groups should have no active ingress rules to prevent accidental exposure.",
            evidence=(
                f"Default SGs with ingress rules ({len(permissive_default)}): {', '.join(permissive_default[:6])}"
                if permissive_default
                else "All default VPC security groups have empty ingress rule sets."
            ),
            remediation="Remove ingress rules from default security groups and assign purpose-built security groups to workloads.",
        )
    )


def _check_logging(
    cloudtrail: Any,
    region: str,
    findings: list[SecurityFinding],
    checks_executed: list[str],
    warnings: list[str],
) -> None:
    """Verify multi-region CloudTrail is configured and actively logging."""
    ok_ct, ct_resp = _safe_aws_call(
        "cloudtrail:DescribeTrails",
        lambda: cloudtrail.describe_trails(includeShadowTrails=True),
        checks_executed,
        warnings,
    )
    if not ok_ct:
        return

    trails = ct_resp.get("trailList", [])
    multi_region = [t for t in trails if t.get("IsMultiRegionTrail")]
    logging_active = False
    active_names: list[str] = []

    for trail in multi_region[:5]:
        arn = trail.get("TrailARN")
        if not arn:
            continue
        ok_st, status_resp = _safe_aws_call(
            "cloudtrail:GetTrailStatus",
            lambda a=arn: cloudtrail.get_trail_status(Name=a),
            checks_executed,
            warnings,
        )
        if ok_st and status_resp.get("IsLogging"):
            logging_active = True
            active_names.append(trail.get("Name", arn))

    findings.append(
        SecurityFinding(
            id="LOG-001",
            title="Multi-region CloudTrail enabled and actively logging",
            category="Logging & Audit",
            severity="high",
            status="pass" if logging_active else "fail",
            resource=active_names[0] if active_names else f"cloudtrail:{region}",
            region=region,
            framework="CIS AWS 3.1",
            description="A multi-region CloudTrail trail ensures API audit visibility across every AWS region.",
            evidence=(
                f"Active multi-region trails: {', '.join(active_names)}"
                if logging_active
                else f"Found {len(trails)} trails ({len(multi_region)} multi-region); none actively logging."
            ),
            remediation="Create or enable a multi-region CloudTrail trail with log file validation and S3 bucket logging.",
        )
    )


def _check_kubernetes(
    findings: list[SecurityFinding],
    checks_executed: list[str],
    warnings: list[str],
) -> bool:
    """Run read-only security checks on the active Kubernetes cluster if one is connected."""
    try:
        def inspect(tools: KubernetesReadOnlyTools, cluster_name: str):
            all_pods = tools.list_all_pods().items
            unhealthy = tools.get_unhealthy_pods().items
            return cluster_name, all_pods, unhealthy

        cluster_name, all_pods, unhealthy = active_cluster.read(inspect)
    except KubernetesToolError as exc:
        if exc.code != "NO_CLUSTER_CONNECTED":
            warnings.append(f"kubernetes: {exc.code}")
        return False

    checks_executed.extend(["k8s:list_all_pods", "k8s:get_unhealthy_pods"])
    default_ns_pods = [p.name for p in all_pods if p.namespace == "default"]
    findings.append(
        SecurityFinding(
            id="K8S-001",
            title="Workloads isolated outside the default namespace",
            category="Kubernetes & Workloads",
            severity="medium",
            status="warning" if default_ns_pods else "pass",
            resource=f"k8s:{cluster_name}/namespace/default",
            region="kubernetes",
            framework="CIS K8s 5.7.1",
            description="Production workloads should run in dedicated namespaces with scoped RBAC and NetworkPolicies.",
            evidence=(
                f"Pods in 'default' namespace ({len(default_ns_pods)}): {', '.join(default_ns_pods[:8])}"
                if default_ns_pods
                else f"No workloads running in 'default' namespace across {len(all_pods)} pods."
            ),
            remediation="Migrate workloads from the 'default' namespace into dedicated application namespaces with RBAC isolation.",
        )
    )

    unhealthy_names = [f"{p.namespace}/{p.name}" for p in unhealthy]
    findings.append(
        SecurityFinding(
            id="K8S-002",
            title="Cluster workloads healthy without crash-looping or config errors",
            category="Kubernetes & Workloads",
            severity="high" if unhealthy_names else "low",
            status="fail" if unhealthy_names else "pass",
            resource=f"k8s:{cluster_name}",
            region="kubernetes",
            framework="SOC2 CC7.1",
            description="Repeated pod failures or missing configs indicate broken deployments or runtime exposure.",
            evidence=(
                f"Unhealthy pods ({len(unhealthy_names)}): {', '.join(unhealthy_names[:8])}"
                if unhealthy_names
                else f"All {len(all_pods)} pods in cluster '{cluster_name}' are healthy."
            ),
            remediation="Inspect failing workloads in the Kubernetes Troubleshooting workspace to verify ConfigMaps, memory limits, and probes.",
        )
    )
    return True


def _build_scan_response(
    *,
    account_id: str,
    account_name: str,
    region: str,
    findings: list[SecurityFinding],
    checks_executed: list[str],
    warnings: list[str],
    k8s_included: bool,
) -> CloudSecurityScanResponse:
    """Aggregate findings into posture score, severity counts, and category breakdown."""
    passed = sum(1 for f in findings if f.status == "pass")
    failed = sum(1 for f in findings if f.status == "fail")
    warning_count = sum(1 for f in findings if f.status == "warning")

    non_passing = [f for f in findings if f.status != "pass"]
    sev_counts = SeverityCounts(
        critical=sum(1 for f in non_passing if f.severity == "critical"),
        high=sum(1 for f in non_passing if f.severity == "high"),
        medium=sum(1 for f in non_passing if f.severity == "medium"),
        low=sum(1 for f in non_passing if f.severity == "low"),
    )

    penalty = sum(
        SEVERITY_PENALTY[f.severity] if f.status == "fail" else max(1, SEVERITY_PENALTY[f.severity] // 2)
        for f in non_passing
    )
    posture_score = max(0, min(100, 100 - penalty))

    categories: list[CategoryPosture] = []
    for cat, tone in CATEGORY_TONES.items():
        cat_items = [f for f in findings if f.category == cat]
        if not cat_items:
            continue
        cat_passed = sum(1 for f in cat_items if f.status == "pass")
        cat_failed = sum(1 for f in cat_items if f.status == "fail")
        cat_warn = sum(1 for f in cat_items if f.status == "warning")
        cat_score = round(((cat_passed + 0.5 * cat_warn) / len(cat_items)) * 100)
        categories.append(
            CategoryPosture(
                category=cat,
                score=cat_score,
                passed=cat_passed,
                failed=cat_failed,
                warnings=cat_warn,
                tone=tone,
            )
        )

    sorted_findings = sorted(
        findings,
        key=lambda f: (STATUS_ORDER[f.status], SEVERITY_ORDER[f.severity], f.id),
    )

    return CloudSecurityScanResponse(
        accountId=account_id,
        accountName=account_name,
        region=region,
        scannedAt=datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M UTC"),
        postureScore=posture_score,
        passedChecks=passed,
        failedChecks=failed,
        warningChecks=warning_count,
        severityCounts=sev_counts,
        categories=categories,
        findings=sorted_findings,
        checksExecuted=list(dict.fromkeys(checks_executed)),
        permissionWarnings=warnings,
        kubernetesIncluded=k8s_included,
    )


def scan_cloud_security(req: CloudSecurityScanRequest | None = None) -> CloudSecurityScanResponse:
    """Run read-only AWS cloud security posture checks (and optional Kubernetes checks)."""
    payload = req or CloudSecurityScanRequest()
    region = payload.region or "us-east-1"

    session = build_boto_session(
        region=region,
        aws_access_key_id=payload.aws_access_key_id,
        aws_secret_access_key=payload.aws_secret_access_key,
        aws_session_token=payload.aws_session_token,
    )
    sts = session.client("sts")
    identity = sts.get_caller_identity()
    account_id = identity.get("Account", "unknown")
    arn = identity.get("Arn", "")
    account_name = arn.split(":")[-1] if ":" in arn else f"AWS Account {account_id}"

    findings: list[SecurityFinding] = []
    checks_executed: list[str] = ["sts:GetCallerIdentity"]
    warnings: list[str] = []

    _check_iam(session.client("iam"), findings, checks_executed, warnings)
    _check_storage(
        session.client("s3"),
        session.client("ec2", region_name=region),
        region,
        findings,
        checks_executed,
        warnings,
    )
    _check_network(session.client("ec2", region_name=region), region, findings, checks_executed, warnings)
    _check_logging(session.client("cloudtrail", region_name=region), region, findings, checks_executed, warnings)

    k8s_included = False
    if payload.include_kubernetes:
        k8s_included = _check_kubernetes(findings, checks_executed, warnings)

    return _build_scan_response(
        account_id=account_id,
        account_name=account_name,
        region=region,
        findings=findings,
        checks_executed=checks_executed,
        warnings=warnings,
        k8s_included=k8s_included,
    )
