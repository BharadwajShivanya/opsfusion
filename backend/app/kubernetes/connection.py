"""One-shot, read-only Kubernetes connection validation."""

from typing import Any

import yaml
from kubernetes import client, config
from kubernetes.client.exceptions import ApiException
from kubernetes.config.config_exception import ConfigException
from urllib3.exceptions import HTTPError


class ClusterConnectionError(Exception):
    def __init__(self, code: str, message: str, status_code: int = 400):
        super().__init__(message)
        self.code = code
        self.status_code = status_code


def create_api_client_from_kubeconfig(kubeconfig_text: str) -> client.ApiClient:
    """Parse a kubeconfig in memory and construct a client without file or exec access."""
    if not kubeconfig_text.strip():
        raise ClusterConnectionError("INVALID_KUBECONFIG", "Kubeconfig is empty.")
    try:
        raw = yaml.safe_load(kubeconfig_text)
    except yaml.YAMLError:
        raise ClusterConnectionError("MALFORMED_KUBECONFIG", "Kubeconfig YAML is malformed.") from None
    if not isinstance(raw, dict) or not all(key in raw for key in ("clusters", "contexts", "users")):
        raise ClusterConnectionError("MALFORMED_KUBECONFIG", "Kubeconfig must define clusters, contexts, and users.")

    # Never allow kubeconfig plugins or host file references to execute/read on our server.
    for entry in raw.get("users", []) or []:
        user = entry.get("user", {}) if isinstance(entry, dict) else {}
        if any(key in user for key in ("exec", "auth-provider", "client-certificate", "client-key", "tokenFile")):
            raise ClusterConnectionError(
                "UNSUPPORTED_KUBECONFIG_AUTH",
                "Use embedded certificate data or a bearer token; external auth plugins and file references are not accepted.",
            )
    for entry in raw.get("clusters", []) or []:
        cluster = entry.get("cluster", {}) if isinstance(entry, dict) else {}
        if any(key in cluster for key in ("certificate-authority", "proxy-url")):
            raise ClusterConnectionError(
                "UNSUPPORTED_KUBECONFIG_REFERENCE",
                "External certificate and proxy file references are not accepted; embed certificate-authority-data.",
            )
        if cluster.get("insecure-skip-tls-verify"):
            raise ClusterConnectionError(
                "INSECURE_TLS_CONFIGURATION",
                "Kubeconfig must verify the Kubernetes API server certificate.",
            )
    try:
        configuration = client.Configuration()
        config.load_kube_config_from_dict(raw, client_configuration=configuration)
        return client.ApiClient(configuration=configuration)
    except (ConfigException, KeyError, TypeError, ValueError):
        raise ClusterConnectionError("INVALID_KUBECONFIG", "Kubeconfig is invalid or incomplete.") from None


class KubernetesConnectionService:
    """Validate kubeconfig in memory and return non-sensitive cluster metadata."""

    def __init__(self, timeout_seconds: float = 5.0):
        self.timeout_seconds = timeout_seconds

    def connect(self, kubeconfig_text: str) -> dict[str, Any]:
        api_client = create_api_client_from_kubeconfig(kubeconfig_text)
        raw = yaml.safe_load(kubeconfig_text)

        try:
            version = client.VersionApi(api_client).get_code(_request_timeout=self.timeout_seconds)
            core = client.CoreV1Api(api_client)
            nodes = core.list_node(_request_timeout=self.timeout_seconds)
            namespaces = core.list_namespace(_request_timeout=self.timeout_seconds)
            # Avoid returning internal hostnames, endpoint, context, or any credentials.
            current_context = raw.get("current-context", "")
            contexts = {item.get("name"): item.get("context", {}) for item in raw.get("contexts", [])}
            context = contexts.get(current_context, {})
            cluster_names = {item.get("name"): item.get("context", {}).get("cluster") for item in raw.get("contexts", [])}
            cluster_name = cluster_names.get(context.get("cluster")) or "Kubernetes cluster"
            return {
                "name": str(cluster_name)[:128],
                "status": "connected",
                "version": getattr(version, "git_version", None),
                "node_count": len(nodes.items),
                "namespace_count": len(namespaces.items),
            }
        except ApiException as exc:
            if exc.status == 401:
                raise ClusterConnectionError("AUTHENTICATION_FAILED", "Kubernetes rejected the supplied credentials.", 401) from None
            if exc.status == 403:
                raise ClusterConnectionError("RBAC_PERMISSION_DENIED", "Credentials need permission to read nodes and namespaces.", 403) from None
            if exc.status in (408, 504):
                raise ClusterConnectionError("CLUSTER_TIMEOUT", "Kubernetes API request timed out.", 504) from None
            raise ClusterConnectionError("CLUSTER_UNREACHABLE", "Kubernetes API could not be reached.", 502) from None
        except (TimeoutError, HTTPError):
            raise ClusterConnectionError("CLUSTER_TIMEOUT", "Kubernetes API request timed out or could not be reached.", 504) from None
        except Exception as exc:
            # Client configuration and network exceptions may contain credential-bearing URLs.
            if "timeout" in type(exc).__name__.lower():
                raise ClusterConnectionError("CLUSTER_TIMEOUT", "Kubernetes API request timed out.", 504) from None
            raise ClusterConnectionError("CLUSTER_UNREACHABLE", "Kubernetes API could not be reached.", 502) from None
        finally:
            api_client.close()


def cluster_name_from_kubeconfig(kubeconfig_text: str) -> str | None:
    """Return the cluster name referenced by current-context (no secrets, no endpoint)."""
    try:
        raw = yaml.safe_load(kubeconfig_text)
    except yaml.YAMLError:
        return None
    if not isinstance(raw, dict):
        return None
    current = raw.get("current-context")
    for item in raw.get("contexts", []) or []:
        if isinstance(item, dict) and item.get("name") == current:
            cluster = (item.get("context") or {}).get("cluster")
            if isinstance(cluster, str) and cluster.strip():
                return cluster.strip()[:128]
    return None
