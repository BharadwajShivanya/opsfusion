"""Pydantic schemas for AWS Cloud Cost Optimization."""

from typing import Literal, Optional
from pydantic import BaseModel, Field


class AwsConnectRequest(BaseModel):
    """Optional AWS credentials for connecting a real AWS account."""

    aws_access_key_id: Optional[str] = Field(default=None, description="AWS Access Key ID")
    aws_secret_access_key: Optional[str] = Field(default=None, description="AWS Secret Access Key")
    aws_session_token: Optional[str] = Field(default=None, description="Optional AWS Session Token")
    region: str = Field(default="us-east-1", description="AWS Region for Cost Explorer")


class AwsServiceSpend(BaseModel):
    name: str
    spend: float
    share: float
    change: str
    tone: Literal["sky", "violet", "amber", "emerald", "pink", "slate"]


class AwsRegionSpend(BaseModel):
    region: str
    spend: float
    share: float


class AwsTrendPoint(BaseModel):
    month: str
    spend: float


class AwsSavingsOpportunity(BaseModel):
    title: str
    detail: str
    priority: Literal["High", "Medium", "Low"]
    savings: str
    savingsValue: float


class AwsCostResponse(BaseModel):
    accountId: str
    accountName: str
    period: str
    monthlySpend: float
    previousMonthSpend: float
    forecast: float
    potentialSavings: float
    services: list[AwsServiceSpend]
    regions: list[AwsRegionSpend]
    trend: list[AwsTrendPoint]
    opportunities: list[AwsSavingsOpportunity]
