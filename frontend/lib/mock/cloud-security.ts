/**
 * Illustrative Cloud Security posture data for the Cloud Security Agent workspace.
 * Derived cleanly so the Agent Hub card and the /security Sample Data tab match.
 */

export type SecurityCategory =
  | "IAM & Identity"
  | "Storage & Encryption"
  | "Network & Perimeter"
  | "Logging & Audit"
  | "Kubernetes & Workloads"

export type FindingSeverity = "critical" | "high" | "medium" | "low"
export type FindingStatus = "fail" | "warning" | "pass"
export type SecurityTone = "sky" | "violet" | "amber" | "emerald" | "pink" | "slate"

export type SecurityFinding = {
  id: string
  title: string
  category: SecurityCategory
  severity: FindingSeverity
  status: FindingStatus
  resource: string
  region: string
  framework: string
  description: string
  evidence: string
  remediation: string
}

export type CategoryPosture = {
  category: SecurityCategory
  score: number
  passed: number
  failed: number
  warnings: number
  tone: SecurityTone
}

export type SeverityCounts = {
  critical: number
  high: number
  medium: number
  low: number
}

export type CloudSecurityScan = {
  accountId: string
  accountName: string
  region: string
  scannedAt: string
  postureScore: number
  passedChecks: number
  failedChecks: number
  warningChecks: number
  severityCounts: SeverityCounts
  categories: CategoryPosture[]
  findings: SecurityFinding[]
  checksExecuted: string[]
  permissionWarnings: string[]
  kubernetesIncluded: boolean
}

const findings: SecurityFinding[] = [
  {
    id: "NET-001",
    title: "No unrestricted 0.0.0.0/0 ingress on admin or database ports",
    category: "Network & Perimeter",
    severity: "critical",
    status: "fail",
    resource: "sg-08a4f2c91b77d019e",
    region: "us-east-1",
    framework: "CIS AWS 5.2",
    description: "Security groups should never expose SSH, RDP, databases, or all ports to 0.0.0.0/0.",
    evidence: "Publicly exposed rules (2): sg-08a4f2c91b77d019e (SSH:22), sg-0c11b82e9f1a0441d (PostgreSQL:5432)",
    remediation: "Restrict ingress CIDR ranges to corporate VPN/bastion IPs or use AWS Systems Manager Session Manager.",
  },
  {
    id: "STG-001",
    title: "S3 Block Public Access enabled on all buckets",
    category: "Storage & Encryption",
    severity: "critical",
    status: "fail",
    resource: "s3://opsfusion-build-artifacts-raw",
    region: "global",
    framework: "CIS AWS 2.1.4",
    description: "S3 buckets should block public ACLs and public bucket policies unless explicitly intended.",
    evidence: "Buckets without full Block Public Access (1): opsfusion-build-artifacts-raw (RestrictPublicBuckets=false)",
    remediation: "Enable all four S3 Block Public Access settings at the account and bucket level.",
  },
  {
    id: "IAM-004",
    title: "MFA enabled for all console IAM users",
    category: "IAM & Identity",
    severity: "high",
    status: "fail",
    resource: "iam:users",
    region: "global",
    framework: "CIS AWS 1.10",
    description: "Every IAM user with AWS Management Console access should have MFA enabled.",
    evidence: "Users missing MFA (2): ci-deploy-operator, staging-debugger",
    remediation: "Require virtual or hardware MFA for all console IAM users, or migrate them to AWS IAM Identity Center (SSO).",
  },
  {
    id: "STG-003",
    title: "EBS volumes encrypted at rest",
    category: "Storage & Encryption",
    severity: "high",
    status: "fail",
    resource: "vol-04e91c22d8a7b6610",
    region: "us-east-1",
    framework: "CIS AWS 2.2.1",
    description: "EBS volumes attached or unattached in the region should be encrypted at rest.",
    evidence: "Unencrypted EBS volumes (1/8): vol-04e91c22d8a7b6610 (attached to legacy-worker)",
    remediation: "Enable EBS encryption by default in EC2 settings and snapshot/copy unencrypted volumes into encrypted volumes.",
  },
  {
    id: "IAM-005",
    title: "IAM access keys rotated within 90 days",
    category: "IAM & Identity",
    severity: "medium",
    status: "warning",
    resource: "iam:access-keys",
    region: "global",
    framework: "CIS AWS 1.14",
    description: "Long-lived static IAM access keys increase blast radius if leaked.",
    evidence: "Active keys > 90 days (1): terraform-runner (142d)",
    remediation: "Rotate IAM access keys older than 90 days and prefer temporary STS role credentials.",
  },
  {
    id: "K8S-001",
    title: "Workloads isolated outside the default namespace",
    category: "Kubernetes & Workloads",
    severity: "medium",
    status: "warning",
    resource: "k8s:opsfusion-demo/namespace/default",
    region: "kubernetes",
    framework: "CIS K8s 5.7.1",
    description: "Production workloads should run in dedicated namespaces with scoped RBAC and NetworkPolicies.",
    evidence: "Pods in 'default' namespace (1): debug-toolbox-7f98d",
    remediation: "Migrate workloads from the 'default' namespace into dedicated application namespaces with RBAC isolation.",
  },
  {
    id: "IAM-001",
    title: "Root account MFA enabled",
    category: "IAM & Identity",
    severity: "critical",
    status: "pass",
    resource: "arn:aws:iam::root",
    region: "global",
    framework: "CIS AWS 1.5",
    description: "The AWS account root user should be protected with hardware or virtual MFA.",
    evidence: "AccountMFAEnabled=1, AccountAccessKeysPresent=0",
    remediation: "Enable MFA on the AWS root user in IAM Security Credentials and remove root access keys.",
  },
  {
    id: "IAM-003",
    title: "Strong IAM password policy configured",
    category: "IAM & Identity",
    severity: "medium",
    status: "pass",
    resource: "iam:account-password-policy",
    region: "global",
    framework: "CIS AWS 1.8",
    description: "IAM password policy should enforce length >= 14 and character complexity.",
    evidence: "MinimumPasswordLength=16, RequireSymbols=true, RequireNumbers=true, RequireUppercase=true",
    remediation: "Update IAM password policy to require at least 14 characters with symbols, numbers, and uppercase letters.",
  },
  {
    id: "STG-002",
    title: "S3 default server-side encryption enabled",
    category: "Storage & Encryption",
    severity: "medium",
    status: "pass",
    resource: "s3:all-buckets",
    region: "global",
    framework: "CIS AWS 2.1.1",
    description: "S3 buckets should enforce SSE-S3 or SSE-KMS default encryption at rest.",
    evidence: "All 6 scanned S3 buckets have default encryption configured.",
    remediation: "Configure default bucket encryption with AWS KMS (SSE-KMS) or AES-256 (SSE-S3).",
  },
  {
    id: "NET-002",
    title: "Default VPC security groups restrict all traffic",
    category: "Network & Perimeter",
    severity: "low",
    status: "pass",
    resource: "ec2:default-sg:us-east-1",
    region: "us-east-1",
    framework: "CIS AWS 5.4",
    description: "Default VPC security groups should have no active ingress rules to prevent accidental exposure.",
    evidence: "All default VPC security groups have empty ingress rule sets.",
    remediation: "Remove ingress rules from default security groups and assign purpose-built security groups to workloads.",
  },
  {
    id: "LOG-001",
    title: "Multi-region CloudTrail enabled and actively logging",
    category: "Logging & Audit",
    severity: "high",
    status: "pass",
    resource: "opsfusion-org-trail",
    region: "us-east-1",
    framework: "CIS AWS 3.1",
    description: "A multi-region CloudTrail trail ensures API audit visibility across every AWS region.",
    evidence: "Active multi-region trails: opsfusion-org-trail (IsLogging=true)",
    remediation: "Create or enable a multi-region CloudTrail trail with log file validation and S3 bucket logging.",
  },
  {
    id: "K8S-002",
    title: "Cluster workloads healthy without crash-looping or config errors",
    category: "Kubernetes & Workloads",
    severity: "low",
    status: "pass",
    resource: "k8s:opsfusion-demo",
    region: "kubernetes",
    framework: "SOC2 CC7.1",
    description: "Repeated pod failures or missing configs indicate broken deployments or runtime exposure.",
    evidence: "All 14 pods in cluster 'opsfusion-demo' are healthy.",
    remediation: "Inspect failing workloads in the Kubernetes Troubleshooting workspace to verify ConfigMaps, memory limits, and probes.",
  },
]

const categorySpecs: Array<{ category: SecurityCategory; tone: SecurityTone }> = [
  { category: "IAM & Identity", tone: "violet" },
  { category: "Storage & Encryption", tone: "sky" },
  { category: "Network & Perimeter", tone: "amber" },
  { category: "Logging & Audit", tone: "emerald" },
  { category: "Kubernetes & Workloads", tone: "pink" },
]

const nonPassing = findings.filter((f) => f.status !== "pass")
const passedChecks = findings.filter((f) => f.status === "pass").length
const failedChecks = findings.filter((f) => f.status === "fail").length
const warningChecks = findings.filter((f) => f.status === "warning").length

const categories: CategoryPosture[] = categorySpecs.map(({ category, tone }) => {
  const items = findings.filter((f) => f.category === category)
  const passed = items.filter((f) => f.status === "pass").length
  const failed = items.filter((f) => f.status === "fail").length
  const warnings = items.filter((f) => f.status === "warning").length
  const score = Math.round(((passed + 0.5 * warnings) / items.length) * 100)
  return { category, score, passed, failed, warnings, tone }
})

export const cloudSecuritySample: CloudSecurityScan = {
  accountId: "1234-5678-9012",
  accountName: "opsfusion-demo (sample)",
  region: "us-east-1",
  scannedAt: "Sample posture snapshot",
  postureScore: 40, // 100 - (18*2 + 10*2 + 2*2) = 40
  passedChecks,
  failedChecks,
  warningChecks,
  severityCounts: {
    critical: nonPassing.filter((f) => f.severity === "critical").length,
    high: nonPassing.filter((f) => f.severity === "high").length,
    medium: nonPassing.filter((f) => f.severity === "medium").length,
    low: nonPassing.filter((f) => f.severity === "low").length,
  },
  categories,
  findings,
  checksExecuted: [
    "sts:GetCallerIdentity",
    "iam:GetAccountSummary",
    "iam:GetAccountPasswordPolicy",
    "iam:ListUsers",
    "iam:ListMFADevices",
    "iam:ListAccessKeys",
    "s3:ListBuckets",
    "s3:GetPublicAccessBlock",
    "s3:GetBucketEncryption",
    "ec2:DescribeVolumes",
    "ec2:DescribeSecurityGroups",
    "cloudtrail:DescribeTrails",
    "cloudtrail:GetTrailStatus",
    "k8s:list_all_pods",
  ],
  permissionWarnings: [],
  kubernetesIncluded: true,
}
