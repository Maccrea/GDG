from functools import lru_cache
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    app_name: str = "JagaRak Backend"
    environment: str = "development"
    database_url: str = "sqlite:///./jagarak_dev.db"

    jwt_secret_key: str = "dev-secret-key-jagarak-agentic-scm-2026"
    jwt_algorithm: str = "HS256"
    jwt_expire_minutes: int = 1440

    webhook_secret: str = "jagarak-supplier-webhook-secret"
    approval_po_threshold: int = 5000000
    demo_mode: bool = True
    auto_init_db: bool = True

    telegram_bot_token: str = ""
    telegram_chat_id: str = ""

    enable_supplier_simulator: bool = True
    supplier_sim_delay_seconds: float = 2.0

    supplier_weight_price: float = 0.4
    supplier_weight_lead_time: float = 0.3
    supplier_weight_reliability: float = 0.2
    supplier_weight_moq_fit: float = 0.1

    cors_origins: str = "http://localhost:5173,http://127.0.0.1:5173,http://localhost:3000"

    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]

    @property
    def supplier_weights(self) -> dict[str, float]:
        return {
            "price": self.supplier_weight_price,
            "lead_time": self.supplier_weight_lead_time,
            "reliability": self.supplier_weight_reliability,
            "moq_fit": self.supplier_weight_moq_fit,
        }


@lru_cache
def get_settings() -> Settings:
    return Settings()
