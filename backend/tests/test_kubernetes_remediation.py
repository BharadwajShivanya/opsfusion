from types import SimpleNamespace as Obj
from unittest.mock import Mock

import pytest
from kubernetes.client.exceptions import ApiException

from app.kubernetes.remediation import KubernetesRemediationService, RemediationError


def service(timeout=1):
    instance = object.__new__(KubernetesRemediationService)
    instance._api_client = Mock()
    instance._core = Mock()
    instance._apps = Mock()
    instance._authorization = Mock()
    instance._timeout = 1
    instance._verify_timeout = timeout
    instance._poll_interval = 0
    instance._sleep = lambda _: None
    instance._authorization.create_self_subject_access_review.return_value = Obj(status=Obj(allowed=True))
    return instance


def test_delete_pod_reports_success_only_after_pod_is_gone():
    instance = service()
    instance._core.read_namespaced_pod.side_effect = [
        Obj(metadata=Obj(uid="old-pod")),
        ApiException(status=404),
    ]

    result = instance.delete_pod("payments", "api-123")

    assert result["status"] == "SUCCESS"
    assert result["verified"] is True
    assert instance._authorization.create_self_subject_access_review.call_count == 2
    instance._core.delete_namespaced_pod.assert_called_once()


def test_delete_pod_reports_failed_when_pod_remains():
    instance = service(timeout=0)
    instance._core.read_namespaced_pod.return_value = Obj(metadata=Obj(uid="same-pod"))

    result = instance.delete_pod("payments", "api-123")

    assert result["status"] == "FAILED"
    assert result["verified"] is False


def test_restart_deployment_reports_success_after_updated_replicas_are_ready():
    instance = service()
    metadata = Obj(generation=5)
    template_metadata = Obj(annotations={})
    deployment = Obj(
        metadata=metadata,
        spec=Obj(replicas=2, template=Obj(metadata=template_metadata)),
        status=Obj(observed_generation=6, updated_replicas=2, ready_replicas=2, available_replicas=2),
    )

    def patch(*args, **kwargs):
        body = args[2]
        template_metadata.annotations.update(body["spec"]["template"]["metadata"]["annotations"])
        metadata.generation = 6

    instance._apps.read_namespaced_deployment.return_value = deployment
    instance._apps.patch_namespaced_deployment.side_effect = patch

    result = instance.restart_deployment("payments", "api")

    assert result["status"] == "SUCCESS"
    assert result["verified"] is True
    assert result["ready_replicas"] == 2
    assert instance._authorization.create_self_subject_access_review.call_count == 2


def test_restart_deployment_never_reports_success_when_rollout_is_unready():
    instance = service(timeout=0)
    deployment = Obj(
        metadata=Obj(generation=2),
        spec=Obj(replicas=2, template=Obj(metadata=Obj(annotations={}))),
        status=Obj(observed_generation=2, updated_replicas=1, ready_replicas=1, available_replicas=1),
    )
    instance._apps.read_namespaced_deployment.return_value = deployment

    result = instance.restart_deployment("payments", "api")

    assert result["status"] == "FAILED"
    assert result["verified"] is False


def test_permission_denial_blocks_kubernetes_mutation():
    instance = service()
    instance._authorization.create_self_subject_access_review.return_value = Obj(status=Obj(allowed=False))

    with pytest.raises(RemediationError) as caught:
        instance.delete_pod("payments", "api-123")

    assert caught.value.code == "RBAC_PERMISSION_DENIED"
    instance._core.delete_namespaced_pod.assert_not_called()
