"""Security and credential encryption helpers (NFR-SEC-2).

Kubeconfigs are kept in memory only (DC-4). If a credential ever has to be
persisted, it must go through ``encrypt_credential`` using the Fernet key from
``CREDENTIAL_ENCRYPTION_KEY``. There is no hardcoded fallback key.
"""

from functools import lru_cache

from cryptography.fernet import Fernet

from app.core.config import settings
from app.core.logging import logger


class CredentialKeyMissing(RuntimeError):
    """Raised when encryption is needed but no key is configured."""


@lru_cache(maxsize=1)
def _get_fernet() -> Fernet:
    key = settings.CREDENTIAL_ENCRYPTION_KEY
    if key:
        return Fernet(key.encode())
    if settings.ENVIRONMENT.lower() in {"production", "prod", "staging"}:
        raise CredentialKeyMissing(
            "CREDENTIAL_ENCRYPTION_KEY must be set outside development. Generate one with: "
            'python -c "from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())"'
        )
    logger.warning("CREDENTIAL_ENCRYPTION_KEY is not set; using an ephemeral development key.")
    return Fernet(Fernet.generate_key())


def encrypt_credential(plain_text: str) -> str:
    """Encrypt a sensitive token or kubeconfig string before saving to database."""
    if not plain_text:
        return ""
    return _get_fernet().encrypt(plain_text.encode()).decode()


def decrypt_credential(cipher_text: str) -> str:
    """Decrypt stored ciphertext back into plain string."""
    if not cipher_text:
        return ""
    return _get_fernet().decrypt(cipher_text.encode()).decode()
