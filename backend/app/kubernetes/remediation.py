"""Narrow, verified Kubernetes mutations requiring an external human approval."""

from __future__ import annotations

import time
from datetime import datetime, timezone
from typing import Any, Callable

from kubernetes import client
from kubernetes.client.exceptions import ApiException
from urllib3.exceptions import HTTPError, TimeoutError as Urllib3TimeoutError


class RemediationError(Exception):
    def __init__(self, code: str, message: str, status_code: int = 502):
        super().__init__(message)
        self.code = code
        self.status_code = status_code


class KubernetesRemediationService:
    """Expose only pod deletion and a Deployment rolling restart."""

    def __init__(self, api_client: client.ApiClient, *, timeout_seconds: float = 5, verify_timeout: float = 60,
                 poll_interval: float = 2, sleep: Callable[[float], None] = time.sleep):
        self._api_client = api_client
        self._core = client.CoreV1Api(api_client)
        self._apps = client.AppsV1Api(api_client)
        self._authorization = client.AuthorizationV1Api(api_client)
        self._timeout = timeout_seconds
        self._verify_timeout = verify_timeout
        self._poll_interval = poll_interval
        self._sleep = sleep

    def close(self) -> None:
        self._api_client.close()

    def _authorize(self, verb: str, resource: str, namespace: str, name: str) -> None:
        review = client.V1SelfSubjectAccessReview(
            spec=client.V1SelfSubjectAccessReviewSpec(
                resource_attributes=client.V1ResourceAttributes(
                    verb=verb, resource=resource, namespace=namespace, name=name
                )
            )
        )
        try:
            result = self._authorization.create_self_subject_access_review(
                review, _request_timeout=self._timeout
            )
        except (ApiException, TimeoutError, Urllib3TimeoutError, HTTPError) as exc:
            self._raise_api_error(exc)
        status = getattr(result, "status", None)
        if not getattr(status, "allowed", False):
            raise RemediationError(
                "RBAC_PERMISSION_DENIED",
                "The connected Kubernetes identity is not allowed to perform this action.",
                403,
            )

    @staticmethod
    def _raise_api_error(exc: Exception) -> None:
        if isinstance(exc, (TimeoutError, Urllib3TimeoutError)) or "timeout" in type(exc).__name__.lower():
            raise RemediationError("KUBERNETES_TIMEOUT", "The Kubernetes API request timed out.", 504) from None
        if isinstance(exc, HTTPError):
            raise RemediationError("KUBERNETES_UNREACHABLE", "The Kubernetes API could not be reached.", 502) from None
        if not isinstance(exc, ApiException):
            raise RemediationError("KUBERNETES_API_ERROR", "The Kubernetes API request failed.", 502) from None
        if exc.status == 401:
            raise RemediationError("AUTHENTICATION_FAILED", "Kubernetes rejected the connected credentials.", 401) from None
        if exc.status == 403:
            raise RemediationError("RBAC_PERMISSION_DENIED", "The connected identity lacks permission for this action.", 403) from None
        if exc.status == 404:
            raise RemediationError("RESOURCE_NOT_FOUND", "The requested Kubernetes resource was not found.", 404) from None
        if exc.status in (408, 504):
            raise RemediationError("KUBERNETES_TIMEOUT", "The Kubernetes API request timed out.", 504) from None
        raise RemediationError("KUBERNETES_API_ERROR", "The Kubernetes API rejected the remediation request.", 502) from None

    def delete_pod(self, namespace: str, pod_name: str) -> dict[str, Any]:
        """Delete one named pod and verify its original UID is gone."""
        self._authorize("get", "pods", namespace, pod_name)
        self._authorize("delete", "pods", namespace, pod_name)
        try:
            before = self._core.read_namespaced_pod(pod_name, namespace, _request_timeout=self._timeout)
            uid = before.metadata.uid
            self._core.delete_namespaced_pod(
                pod_name, namespace, body=client.V1DeleteOptions(grace_period_seconds=30),
                _request_timeout=self._timeout,
            )
        except (ApiException, TimeoutError, Urllib3TimeoutError, HTTPError) as exc:
            self._raise_api_error(exc)

        deadline = time.monotonic() + self._verify_timeout
        while True:
            try:
                current = self._core.read_namespaced_pod(pod_name, namespace, _request_timeout=self._timeout)
                if current.metadata.uid != uid:
                    return {"status": "SUCCESS", "verified": True, "verification": "Original pod UID is absent; replacement pod may exist.", "resource": f"pod/{namespace}/{pod_name}"}
            except (ApiException, TimeoutError, Urllib3TimeoutError, HTTPError) as exc:
                if isinstance(exc, ApiException) and exc.status == 404:
                    return {"status": "SUCCESS", "verified": True, "verification": "Pod no longer exists.", "resource": f"pod/{namespace}/{pod_name}"}
                self._raise_api_error(exc)
            if time.monotonic() >= deadline:
                return {"status": "FAILED", "verified": False, "verification": "Pod deletion was not observed before the verification timeout.", "resource": f"pod/{namespace}/{pod_name}"}
            self._sleep(self._poll_interval)

    def restart_deployment(self, namespace: str, deployment_name: str) -> dict[str, Any]:
        """Trigger and verify a Deployment rollout using its pod-template annotation."""
        self._authorize("get", "deployments", namespace, deployment_name)
        self._authorize("patch", "deployments", namespace, deployment_name)
        try:
            current = self._apps.read_namespaced_deployment(deployment_name, namespace, _request_timeout=self._timeout)
            desired = int(getattr(getattr(current, "spec", None), "replicas", 1) or 0)
            generation = int(getattr(getattr(current, "metadata", None), "generation", 0) or 0)
            restarted_at = datetime.now(timezone.utc).isoformat()
            self._apps.patch_namespaced_deployment(
                deployment_name,
                namespace,
                {"spec": {"template": {"metadata": {"annotations": {"opsfusion.io/restartedAt": restarted_at}}}}},
                _request_timeout=self._timeout,
            )
        except (ApiException, TimeoutError, Urllib3TimeoutError, HTTPError) as exc:
            self._raise_api_error(exc)

        deadline = time.monotonic() + self._verify_timeout
        while True:
            try:
                deployment = self._apps.read_namespaced_deployment(deployment_name, namespace, _request_timeout=self._timeout)
            except (ApiException, TimeoutError, Urllib3TimeoutError, HTTPError) as exc:
                self._raise_api_error(exc)
            metadata = getattr(deployment, "metadata", None)
            spec = getattr(deployment, "spec", None)
            status = getattr(deployment, "status", None)
            template = getattr(spec, "template", None)
            annotations = getattr(getattr(template, "metadata", None), "annotations", None) or {}
            observed = int(getattr(status, "observed_generation", 0) or 0)
            updated = int(getattr(status, "updated_replicas", 0) or 0)
            ready = int(getattr(status, "ready_replicas", 0) or 0)
            available = int(getattr(status, "available_replicas", 0) or 0)
            current_generation = int(getattr(metadata, "generation", 0) or 0)
            verified = (
                annotations.get("opsfusion.io/restartedAt") == restarted_at
                and observed >= max(generation + 1, current_generation)
                and updated >= desired
                and ready >= desired
                and available >= desired
            )
            if verified:
                return {"status": "SUCCESS", "verified": True, "verification": "Restart annotation observed and all desired replicas are updated, ready, and available.", "resource": f"deployment/{namespace}/{deployment_name}", "desired_replicas": desired, "ready_replicas": ready}
            if time.monotonic() >= deadline:
                return {"status": "FAILED", "verified": False, "verification": "Deployment rollout did not reach the desired ready state before the verification timeout.", "resource": f"deployment/{namespace}/{deployment_name}", "desired_replicas": desired, "ready_replicas": ready}
            self._sleep(self._poll_interval)
