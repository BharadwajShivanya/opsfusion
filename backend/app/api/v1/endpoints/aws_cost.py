"""API endpoints for real AWS Cloud Cost Optimization."""

from fastapi import APIRouter, HTTPException
from app.schemas.aws_cost import AwsConnectRequest, AwsCostResponse
from app.services.aws_cost import fetch_aws_cost_data

router = APIRouter()


@router.post("/cost", response_model=AwsCostResponse, summary="Fetch real AWS Cost Explorer data")
def get_aws_cost(payload: AwsConnectRequest | None = None) -> AwsCostResponse:
    """Connect to AWS Cost Explorer using provided credentials or default server credentials."""
    try:
        return fetch_aws_cost_data(payload)
    except RuntimeError as exc:
        raise HTTPException(status_code=501, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"AWS Cost Explorer error: {exc}") from exc
