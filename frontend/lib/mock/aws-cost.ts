/**
 * Illustrative AWS billing data for the AWS Cloud Cost workspace (FR-6).
 *
 * SRS 2.7 puts live AWS billing out of scope: the workspace is a preview that
 * shows sample data, and the UI labels it "SAMPLE DATA". Replace this module
 * with a Cost Explorer client (read-only IAM) to make it live.
 */

export type AwsServiceTone = "sky" | "violet" | "amber" | "emerald" | "pink" | "slate"

export type AwsServiceSpend = {
  name: string
  spend: number
  /** % of the monthly total */
  share: number
  /** change vs previous month, e.g. "+4.2%" or "-1.8%" */
  change: string
  tone: AwsServiceTone
}

export type AwsRegionSpend = { region: string; spend: number; share: number }
export type AwsTrendPoint = { month: string; spend: number }
export type AwsSavingsOpportunity = {
  title: string
  detail: string
  priority: "High" | "Medium" | "Low"
  /** display string, e.g. "$612/mo" */
  savings: string
  savingsValue: number
}

export type AwsCostSample = {
  accountId: string
  accountName: string
  period: string
  monthlySpend: number
  previousMonthSpend: number
  forecast: number
  potentialSavings: number
  services: AwsServiceSpend[]
  regions: AwsRegionSpend[]
  trend: AwsTrendPoint[]
  opportunities: AwsSavingsOpportunity[]
}

const services: Omit<AwsServiceSpend, "share">[] = [
  { name: "Amazon EC2", spend: 2394.75, change: "+6.1%", tone: "sky" },
  { name: "Amazon EKS", spend: 1368.43, change: "+3.4%", tone: "violet" },
  { name: "Amazon RDS", spend: 1231.59, change: "+1.2%", tone: "amber" },
  { name: "Amazon ElastiCache", spend: 684.22, change: "-0.8%", tone: "emerald" },
  { name: "AWS Data Transfer", spend: 616.79, change: "+9.7%", tone: "pink" },
  { name: "Amazon S3", spend: 546.37, change: "+2.3%", tone: "slate" },
]

const regions: Omit<AwsRegionSpend, "share">[] = [
  { region: "us-east-1", spend: 3763.18 },
  { region: "us-west-2", spend: 1847.38 },
  { region: "eu-west-1", spend: 1231.59 },
]

const opportunities: AwsSavingsOpportunity[] = [
  {
    title: "Commit to a Compute Savings Plan",
    detail: "Steady EC2 and EKS node usage over 6 months is covered on-demand. A 1-year no-upfront Savings Plan or Reserved Instances would discount the baseline.",
    priority: "High",
    savings: "$612/mo",
    savingsValue: 612,
  },
  {
    title: "Right-size idle EKS node groups",
    detail: "The batch node group averages under 15% CPU outside business hours. Scale it down on a schedule or move it to smaller instance types.",
    priority: "High",
    savings: "$448/mo",
    savingsValue: 448,
  },
  {
    title: "Add S3 Lifecycle policies",
    detail: "Logs and build artifacts older than 30 days stay in S3 Standard. Transition them to Infrequent Access and Glacier, then expire old versions.",
    priority: "Medium",
    savings: "$226/mo",
    savingsValue: 226,
  },
]

const round = (value: number) => Math.round(value * 100) / 100
const monthlySpend = round(services.reduce((total, item) => total + item.spend, 0)) // 6,842.15
const share = (value: number) => Math.round((value / monthlySpend) * 1000) / 10

export const awsCostSample: AwsCostSample = {
  accountId: "1234-5678-9012",
  accountName: "opsfusion-demo (sample)",
  period: "Current billing cycle",
  monthlySpend,
  previousMonthSpend: 6591.67, // -> +3.8% month over month
  forecast: 7214,
  potentialSavings: opportunities.reduce((total, item) => total + item.savingsValue, 0), // 1,286
  services: services.map((item) => ({ ...item, share: share(item.spend) })),
  regions: regions.map((item) => ({ ...item, share: share(item.spend) })),
  trend: [
    { month: "Jul", spend: 5620.3 },
    { month: "Aug", spend: 5884.9 },
    { month: "Sep", spend: 6012.45 },
    { month: "Oct", spend: 6233.1 },
    { month: "Nov", spend: 6591.67 },
    { month: "Dec", spend: monthlySpend },
  ],
  opportunities,
}
