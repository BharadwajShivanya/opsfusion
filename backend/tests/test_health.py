"""Test suite for health endpoints, API versioning, and error handling."""

import pytest
from httpx import AsyncClient


@pytest.mark.asyncio
async def test_root_endpoint(async_client: AsyncClient):
    """Verify root GET / returns metadata and documentation routes."""
    response = await async_client.get("/")
    assert response.status_code == 200
    data = response.json()
    assert data["name"] == "OpsFusion"
    assert data["status"] == "online"
    assert data["health"] == "/api/health"
    assert data["docs"] == "/docs"


@pytest.mark.asyncio
async def test_api_health_endpoint(async_client: AsyncClient):
    """Verify required GET /api/health endpoint returns 200 with schema compliance."""
    response = await async_client.get("/api/health")
    assert response.status_code == 200
    data = response.json()
    assert data["status"] in ("healthy", "degraded")
    assert data["version"] == "0.1.0"
    assert "timestamp" in data
    assert "database" in data
    assert "components" in data
    assert "database" in data["components"]


@pytest.mark.asyncio
async def test_versioned_health_endpoint(async_client: AsyncClient):
    """Verify versioned GET /api/v1/health route is reachable."""
    response = await async_client.get("/api/v1/health")
    assert response.status_code == 200
    data = response.json()
    assert data["version"] == "0.1.0"


@pytest.mark.asyncio
async def test_root_health_probe(async_client: AsyncClient):
    """Verify root liveness probe GET /health returns 200."""
    response = await async_client.get("/health")
    assert response.status_code == 200


@pytest.mark.asyncio
async def test_clusters_endpoint_skeleton(async_client: AsyncClient):
    """Verify GET /api/v1/clusters returns list."""
    response = await async_client.get("/api/v1/clusters")
    assert response.status_code == 200
    assert isinstance(response.json(), list)


@pytest.mark.asyncio
async def test_incidents_endpoint_skeleton(async_client: AsyncClient):
    """Verify GET /api/v1/incidents returns list."""
    response = await async_client.get("/api/v1/incidents")
    assert response.status_code == 200
    assert isinstance(response.json(), list)


@pytest.mark.asyncio
async def test_recommendations_endpoint_skeleton(async_client: AsyncClient):
    """Verify GET /api/v1/recommendations returns list."""
    response = await async_client.get("/api/v1/recommendations")
    assert response.status_code == 200
    assert isinstance(response.json(), list)


@pytest.mark.asyncio
async def test_actions_endpoint_skeleton(async_client: AsyncClient):
    """Verify GET /api/v1/actions returns list."""
    response = await async_client.get("/api/v1/actions")
    assert response.status_code == 200
    assert isinstance(response.json(), list)


@pytest.mark.asyncio
async def test_audit_endpoint_skeleton(async_client: AsyncClient):
    """Verify GET /api/v1/audit returns list."""
    response = await async_client.get("/api/v1/audit")
    assert response.status_code == 200
    assert isinstance(response.json(), list)


@pytest.mark.asyncio
async def test_404_error_handling(async_client: AsyncClient):
    """Verify non-existent routes return centralized problem details error."""
    response = await async_client.get("/api/v1/non-existent-route")
    assert response.status_code == 404
    data = response.json()
    assert "error" in data
    assert data["error"]["code"] == "HTTP_ERROR"
