"""Environment configuration. All integrations are optional until configured."""
from pathlib import Path

from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    app_name: str = "Project Progeny"
    # PostgreSQL in deployment: postgresql+psycopg2://user:pass@db:5432/progeny
    database_url: str = "sqlite:///./progeny.db"
    demo_mode: bool = True
    demo_interval_seconds: int = 15
    jwt_secret: str = "change-me-in-production"
    token_ttl_hours: int = 12
    mqtt_host: str | None = None
    mqtt_port: int = 1883
    mqtt_username: str | None = None
    mqtt_password: str | None = None
    mqtt_topic_prefix: str = "progeny/v1"
    modbus_host: str | None = None
    modbus_port: int = 502
    modbus_unit_id: int = 1
    plc_register_map: str = "hardware/plc_registers.example.json"
    model_inference_url: str | None = None
    sms_gateway_url: str | None = None
    upload_dir: Path = Path("uploads")
    offline_node_seconds: int = 900
    cors_origins: str = "http://localhost:5173,http://127.0.0.1:5173"
    rate_limit_per_minute: int = 300
    rate_limit_exempt_paths: str = "/health,/docs,/redoc,/openapi.json"
    trust_proxy_headers: bool = False
    session_cookie_name: str = "progeny_session"
    # Cross-origin deployments (Firebase -> external API) need SameSite=None + Secure.
    # Leave secure false for local HTTP; it is auto-promoted for HTTPS requests.
    session_cookie_secure: bool = False
    session_cookie_samesite: str = "lax"

    @field_validator("database_url", mode="before")
    @classmethod
    def normalize_postgres_scheme(cls, value: str) -> str:
        # Many hosts hand out postgres:// URLs; SQLAlchemy 2 needs postgresql://.
        if isinstance(value, str) and value.startswith("postgres://"):
            return "postgresql://" + value[len("postgres://") :]
        return value

    @property
    def origins(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]

    @property
    def rate_limit_exempt(self) -> set[str]:
        return {path.strip() for path in self.rate_limit_exempt_paths.split(",") if path.strip()}


settings = Settings()
settings.upload_dir.mkdir(parents=True, exist_ok=True)
