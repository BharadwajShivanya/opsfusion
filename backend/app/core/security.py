"""Security and credential encryption helpers."""

import base64
import os
from cryptography.fernet import Fernet
from app.core.config import settings
from app.core.logging import logger


def _get_fernet() -> Fernet:
    """Derive a valid Fernet key from settings or generate a deterministic one."""
    key = settings.CREDENTIAL_ENCRYPTION_KEY.encode()
    # Fernet requires a 32-byte base64-encoded key
    if len(key) < 44:
        key = base64.urlsafe_b64encode(settings.SECRET_KEY.ljust(32)[:32].encode())
    return Fernet(key)


def encrypt_credential(plain_text: str) -> str:
    """Encrypt a sensitive token or kubeconfig string before saving to database."""
    if not plain_text:
        return ""
    try:
        f = _get_fernet()
        return f.encrypt(plain_text.encode()).decode()
    except Exception as e:
        logger.error(f"Failed to encrypt credential: {e}")
        raise


def decrypt_credential(cipher_text: str) -> str:
    """Decrypt stored ciphertext back into plain string."""
    if not cipher_text:
        return ""
    try:
        f = _get_fernet()
        return f.decrypt(cipher_text.encode()).decode()
    except Exception as e:
        logger.error(f"Failed to decrypt credential: {e}")
        raise
