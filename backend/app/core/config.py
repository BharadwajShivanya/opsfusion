"""Application configuration settings."""

import os
from typing import List, Union
from pydantic import AnyHttpUrl, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Core application settings loaded from environment or .env."""

    PROJECT_NAME: str = "OpsFusion"
    VERSION: str = "0.1.0"
    DESCRIPTION: str = "Agentic DevOps Platform — Kubernetes Troubleshooting Engine"
    API_V1_STR: str = "/api/v1"
    ENVIRONMENT: str = "development"
    DEBUG: bool = False
    LOG_LEVEL: str = "INFO"

    # OpenAI-compatible troubleshooting agent. The API key is server-only.
    LLM_API_KEY: str | None = None
    LLM_BASE_URL: str | None = None
    LLM_MODEL: str | None = None
    LLM_TIMEOUT_SECONDS: float = 30.0
    # FR-3.4 guardrail: when True the model gets ONE chance to rephrase a suggestion that
    # contains a mutation keyword before UNSAFE_SUGGESTION is raised. False = strict SRS
    # behaviour (terminate on the first unsafe suggestion).
    AGENT_GUARDRAIL_RETRY: bool = True

    # Database Configuration
    DATABASE_URL: str = "postgresql+asyncpg://opsfusion:opsfusion@localhost:5432/opsfusion"
    DB_ECHO: bool = False
    DB_POOL_SIZE: int = 10
    DB_MAX_OVERFLOW: int = 20

    # Security - never hardcode real keys here; set them in .env (see .env.example).
    SECRET_KEY: str | None = None
    # Fernet key (32 url-safe base64-encoded bytes) used for any persisted credential.
    CREDENTIAL_ENCRYPTION_KEY: str | None = None

    # CORS
    CORS_ORIGINS: List[str] = [
        "http://localhost:3000",
        "http://localhost:3001",
        "http://localhost:3002",
        "http://127.0.0.1:3000",
        "http://127.0.0.1:3001",
        "http://127.0.0.1:3002",
    ]

    @field_validator("CORS_ORIGINS", mode="before")
    @classmethod
    def assemble_cors_origins(cls, v: Union[str, List[str]]) -> List[str]:
        if isinstance(v, str) and not v.startswith("["):
            return [i.strip() for i in v.split(",") if i.strip()]
        elif isinstance(v, list):
            return v
        return []

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        case_sensitive=True,
        extra="ignore",
    )


settings = Settings()
