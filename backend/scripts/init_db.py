import argparse
import os
import sys

# Ensure backend root is in sys.path when run as `python scripts/init_db.py`
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from sqlalchemy import create_engine, text
from sqlalchemy.engine.url import make_url
from app.config import get_settings
from app.database import Base, SessionLocal, engine
import app.models  # noqa: F401 - register all SQLAlchemy models
from scripts.seed_data import seed_database


def ensure_mysql_database_exists(database_url: str) -> None:
    if not database_url.startswith("mysql"):
        return
    url = make_url(database_url)
    db_name = url.database
    if not db_name:
        return
    server_url = url.set(database=None)
    tmp_engine = create_engine(server_url, future=True)
    with tmp_engine.connect() as conn:
        conn.execute(
            text(
                f"CREATE DATABASE IF NOT EXISTS `{db_name}` "
                "CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci"
            )
        )
        conn.commit()
    tmp_engine.dispose()


def main() -> None:
    parser = argparse.ArgumentParser(description="Initialize JagaRak database and seed data")
    parser.add_argument("--reset", action="store_true", help="Drop and recreate all tables before seeding")
    args = parser.parse_args()

    settings = get_settings()
    ensure_mysql_database_exists(settings.database_url)

    if args.reset:
        if settings.database_url.startswith("sqlite"):
            engine.dispose()
            db_path = make_url(settings.database_url).database
            if db_path and os.path.exists(db_path):
                os.remove(db_path)
        else:
            with engine.connect() as conn:
                conn.execute(text("SET FOREIGN_KEY_CHECKS=0"))
                Base.metadata.drop_all(bind=conn)
                conn.execute(text("SET FOREIGN_KEY_CHECKS=1"))
                conn.commit()
    Base.metadata.create_all(bind=engine)

    with SessionLocal() as db:
        result = seed_database(db)
        print("Init DB selesai:", result)


if __name__ == "__main__":
    main()
