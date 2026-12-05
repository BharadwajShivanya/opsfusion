"""AWS Cost Explorer service for fetching real AWS billing and optimization data."""

from datetime import date, datetime, timedelta
from typing import Any, Optional

from app.schemas.aws_cost import (
    AwsConnectRequest,
    AwsCostResponse,
    AwsRegionSpend,
    AwsSavingsOpportunity,
    AwsServiceSpend,
    AwsTrendPoint,
)

SERVICE_TONES: list[str] = ["sky", "violet", "amber", "emerald", "pink", "slate"]


def _build_boto_session(creds: Optional[AwsConnectRequest] = None):
    try:
        import boto3
    except ImportError as exc:
        raise RuntimeError(
            "boto3 is not installed on the backend. Install it with `pip install boto3`."
        ) from exc

    region = creds.region if creds and creds.region else "us-east-1"
    if creds and creds.aws_access_key_id and creds.aws_secret_access_key:
        return boto3.Session(
            aws_access_key_id=creds.aws_access_key_id,
            aws_secret_access_key=creds.aws_secret_access_key,
            aws_session_token=creds.aws_session_token or None,
            region_name=region,
        )
    return boto3.Session(region_name=region)


def _month_start(d: date) -> date:
    return d.replace(day=1)


def _add_months(d: date, months: int) -> date:
    year = d.year + (d.month - 1 + months) // 12
    month = (d.month - 1 + months) % 12 + 1
    return date(year, month, 1)


def _amount(group_or_total: dict[str, Any]) -> float:
    metrics = group_or_total.get("Metrics", {})
    unblended = metrics.get("UnblendedCost", {})
    return round(float(unblended.get("Amount", 0.0)), 2)


def fetch_aws_cost_data(creds: Optional[AwsConnectRequest] = None) -> AwsCostResponse:
    """Fetch real AWS Cost Explorer spend, trend, breakdown, and savings opportunities."""
    session = _build_boto_session(creds)
    sts = session.client("sts")
    ce = session.client("ce", region_name="us-east-1")

    identity = sts.get_caller_identity()
    account_id = identity.get("Account", "unknown")
    arn = identity.get("Arn", "")
    account_name = arn.split(":")[-1] if ":" in arn else f"AWS Account {account_id}"

    today = date.today()
    cur_start = _month_start(today)
    # Cost Explorer End date is exclusive; if today is the 1st, use tomorrow so Start < End
    cur_end = today + timedelta(days=1) if today == cur_start else today
    prev_start = _add_months(cur_start, -1)
    six_months_start = _add_months(cur_start, -5)

    # 1. 6-month trend (includes current month)
    trend_resp = ce.get_cost_and_usage(
        TimePeriod={"Start": six_months_start.isoformat(), "End": cur_end.isoformat()},
        Granularity="MONTHLY",
        Metrics=["UnblendedCost"],
    )
    trend: list[AwsTrendPoint] = []
    for item in trend_resp.get("ResultsByTime", []):
        start_str = item["TimePeriod"]["Start"]
        dt = datetime.strptime(start_str, "%Y-%m-%d")
        trend.append(
            AwsTrendPoint(
                month=dt.strftime("%b"),
                spend=round(float(item["Total"]["UnblendedCost"]["Amount"]), 2),
            )
        )

    monthly_spend = trend[-1].spend if trend else 0.0
    previous_month_spend = trend[-2].spend if len(trend) >= 2 else 0.0

    # 2. Forecast for current month
    forecast_val = monthly_spend
    next_month_start = _add_months(cur_start, 1)
    if cur_end < next_month_start:
        try:
            forecast_resp = ce.get_cost_forecast(
                TimePeriod={"Start": cur_end.isoformat(), "End": next_month_start.isoformat()},
                Metric="UNBLENDED_COST",
                Granularity="MONTHLY",
            )
            forecast_val = round(float(forecast_resp["Total"]["Amount"]), 2)
        except Exception:
            forecast_val = monthly_spend

    # 3. Spend by service (current month vs previous month)
    cur_svc_resp = ce.get_cost_and_usage(
        TimePeriod={"Start": cur_start.isoformat(), "End": cur_end.isoformat()},
        Granularity="MONTHLY",
        Metrics=["UnblendedCost"],
        GroupBy=[{"Type": "DIMENSION", "Key": "SERVICE"}],
    )
    prev_svc_resp = ce.get_cost_and_usage(
        TimePeriod={"Start": prev_start.isoformat(), "End": cur_start.isoformat()},
        Granularity="MONTHLY",
        Metrics=["UnblendedCost"],
        GroupBy=[{"Type": "DIMENSION", "Key": "SERVICE"}],
    )

    prev_svc_map: dict[str, float] = {}
    for res in prev_svc_resp.get("ResultsByTime", []):
        for g in res.get("Groups", []):
            prev_svc_map[g["Keys"][0]] = _amount(g)

    cur_services_raw: list[tuple[str, float]] = []
    for res in cur_svc_resp.get("ResultsByTime", []):
        for g in res.get("Groups", []):
            amt = _amount(g)
            if amt > 0:
                cur_services_raw.append((g["Keys"][0], amt))

    cur_services_raw.sort(key=lambda x: x[1], reverse=True)
    top_services = cur_services_raw[:6]
    total_for_share = monthly_spend if monthly_spend > 0 else sum(s[1] for s in top_services) or 1.0

    services: list[AwsServiceSpend] = []
    for idx, (name, spend) in enumerate(top_services):
        prev_amt = prev_svc_map.get(name, 0.0)
        if prev_amt > 0:
            pct = ((spend - prev_amt) / prev_amt) * 100
            change_str = f"{'+' if pct >= 0 else ''}{pct:.1f}%"
        else:
            change_str = "New"
        services.append(
            AwsServiceSpend(
                name=name,
                spend=spend,
                share=round((spend / total_for_share) * 100, 1),
                change=change_str,
                tone=SERVICE_TONES[idx % len(SERVICE_TONES)],  # type: ignore[arg-type]
            )
        )

    # 4. Spend by region
    reg_resp = ce.get_cost_and_usage(
        TimePeriod={"Start": cur_start.isoformat(), "End": cur_end.isoformat()},
        Granularity="MONTHLY",
        Metrics=["UnblendedCost"],
        GroupBy=[{"Type": "DIMENSION", "Key": "REGION"}],
    )
    regions_raw: list[tuple[str, float]] = []
    for res in reg_resp.get("ResultsByTime", []):
        for g in res.get("Groups", []):
            amt = _amount(g)
            if amt > 0:
                reg_name = g["Keys"][0] or "global"
                regions_raw.append((reg_name, amt))
    regions_raw.sort(key=lambda x: x[1], reverse=True)
    regions: list[AwsRegionSpend] = [
        AwsRegionSpend(
            region=reg,
            spend=amt,
            share=round((amt / total_for_share) * 100, 1),
        )
        for reg, amt in regions_raw[:5]
    ]

    # 5. Optimization opportunities (best-effort; may require Cost Explorer permissions/opt-in)
    opportunities: list[AwsSavingsOpportunity] = []
    try:
        sp_resp = ce.get_savings_plans_purchase_recommendation(
            SavingsPlansType="COMPUTE_SP",
            TermInYears="ONE_YEAR",
            PaymentOption="NO_UPFRONT",
            LookbackPeriodInDays="THIRTY_DAYS",
        )
        summary = sp_resp.get("SavingsPlansPurchaseRecommendation", {}).get(
            "SavingsPlansPurchaseRecommendationSummary", {}
        )
        est_savings = float(summary.get("EstimatedMonthlySavingsAmount", 0.0))
        if est_savings > 0:
            opportunities.append(
                AwsSavingsOpportunity(
                    title="Commit to a Compute Savings Plan",
                    detail="1-year No Upfront Compute Savings Plan based on your 30-day usage.",
                    priority="High",
                    savings=f"${round(est_savings)}/mo",
                    savingsValue=round(est_savings, 2),
                )
            )
    except Exception:
        pass

    try:
        rs_resp = ce.get_rightsizing_recommendation(Service="AmazonEC2")
        rs_summary = rs_resp.get("Summary", {})
        rs_savings = float(rs_summary.get("EstimatedTotalMonthlySavingsAmount", 0.0))
        if rs_savings > 0:
            count = rs_summary.get("TotalRecommendationCount", "EC2")
            opportunities.append(
                AwsSavingsOpportunity(
                    title=f"Right-size {count} EC2 instances",
                    detail="AWS Cost Explorer identified underutilized EC2 instances eligible for downsizing or termination.",
                    priority="High",
                    savings=f"${round(rs_savings)}/mo",
                    savingsValue=round(rs_savings, 2),
                )
            )
    except Exception:
        pass

    potential_savings = round(sum(o.savingsValue for o in opportunities), 2)

    return AwsCostResponse(
        accountId=account_id,
        accountName=account_name,
        period=f"{cur_start.strftime('%b %d')} – {today.strftime('%b %d, %Y')}",
        monthlySpend=monthly_spend,
        previousMonthSpend=previous_month_spend,
        forecast=forecast_val,
        potentialSavings=potential_savings,
        services=services,
        regions=regions,
        trend=trend,
        opportunities=opportunities,
    )
