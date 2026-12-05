"""Shared read-only boto3 session factory for AWS integrations."""

from typing import Optional


def build_boto_session(
    *,
    region: str = "us-east-1",
    aws_access_key_id: Optional[str] = None,
    aws_secret_access_key: Optional[str] = None,
    aws_session_token: Optional[str] = None,
):
    """Construct a boto3 Session using explicit credentials or default environment config."""
    try:
        import boto3
    except ImportError as exc:
        raise RuntimeError(
            "boto3 is not installed on the backend. Install it with `pip install boto3`."
        ) from exc

    resolved_region = region or "us-east-1"
    if aws_access_key_id and aws_secret_access_key:
        return boto3.Session(
            aws_access_key_id=aws_access_key_id,
            aws_secret_access_key=aws_secret_access_key,
            aws_session_token=aws_session_token or None,
            region_name=resolved_region,
        )
    return boto3.Session(region_name=resolved_region)
