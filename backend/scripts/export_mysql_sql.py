"""Export JagaRak v2 schema (33 tables) & seed data as a MySQL 8 / MariaDB / phpMyAdmin-compatible .sql dump."""

import json
import sys
from datetime import date, datetime
from decimal import Decimal
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent.parent
if str(ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(ROOT_DIR))

from sqlalchemy import select
from sqlalchemy.dialects import mysql
from sqlalchemy.schema import CreateIndex, CreateTable

from app.database import Base, SessionLocal, engine
import app.models  # noqa: F401 - register all 33 SQLAlchemy models
from scripts.seed_data import seed_database

OUTPUT_PATH = ROOT_DIR / "docs" / "jagarak_mysql_export.sql"
INSERT_CHUNK_SIZE = 200


def _escape_mysql_string(value: str) -> str:
    return (
        value.replace("\\", "\\\\")
        .replace("'", "\\'")
        .replace("\r", "\\r")
        .replace("\n", "\\n")
        .replace("\0", "\\0")
    )


def _format_sql_value(value) -> str:
    if value is None:
        return "NULL"
    if isinstance(value, bool):
        return "1" if value else "0"
    if isinstance(value, (int, float, Decimal)):
        return str(value)
    if isinstance(value, datetime):
        return f"'{value.strftime('%Y-%m-%d %H:%M:%S')}'"
    if isinstance(value, date):
        return f"'{value.strftime('%Y-%m-%d')}'"
    if isinstance(value, (dict, list)):
        dumped = json.dumps(value, ensure_ascii=False)
        return f"'{_escape_mysql_string(dumped)}'"
    if isinstance(value, str):
        return f"'{_escape_mysql_string(value)}'"
    return f"'{_escape_mysql_string(str(value))}'"


def generate_mysql_dump(output_path: Path = OUTPUT_PATH) -> dict:
    # Ensure local database exists and has deterministic seed data
    Base.metadata.create_all(bind=engine)
    with SessionLocal() as db:
        seed_database(db)

    mysql_dialect = mysql.dialect()
    sorted_tables = list(Base.metadata.sorted_tables)
    lines: list[str] = [
        "-- =============================================================================",
        "-- JagaRak v2 - MySQL Database Dump (phpMyAdmin / MySQL 8 / MariaDB Compatible)",
        "-- =============================================================================",
        "-- Cara import di phpMyAdmin:",
        "--   1. Buat database kosong (misal: jagarak) dengan collation utf8mb4_unicode_ci",
        "--   2. Pilih database tersebut -> tab Import -> pilih file ini -> klik Go / Import",
        "--",
        f"-- Total tabel : {len(sorted_tables)}",
        f"-- Generated at: {datetime.now().strftime('%Y-%m-%d %H:%M:%S')} WIB",
        "-- =============================================================================",
        "",
        'SET SQL_MODE = "NO_AUTO_VALUE_ON_ZERO";',
        "START TRANSACTION;",
        'SET time_zone = "+07:00";',
        "SET NAMES utf8mb4;",
        "SET FOREIGN_KEY_CHECKS = 0;",
        "",
    ]

    table_counts: dict[str, int] = {}
    total_rows = 0

    with SessionLocal() as db:
        for table in sorted_tables:
            lines.append("-- -----------------------------------------------------------------------------")
            lines.append(f"-- Table structure for table `{table.name}`")
            lines.append("-- -----------------------------------------------------------------------------")
            lines.append(f"DROP TABLE IF EXISTS `{table.name}`;")

            ddl = str(CreateTable(table).compile(dialect=mysql_dialect)).rstrip()
            lines.append(f"{ddl} ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;")

            for idx in sorted(table.indexes, key=lambda i: i.name or ""):
                idx_ddl = str(CreateIndex(idx).compile(dialect=mysql_dialect)).strip()
                lines.append(f"{idx_ddl};")

            lines.append("")

            rows = db.execute(select(table)).mappings().all()
            row_count = len(rows)
            table_counts[table.name] = row_count
            total_rows += row_count

            if row_count > 0:
                lines.append(f"-- Dumping data for table `{table.name}` ({row_count} rows)")
                col_names = [col.name for col in table.columns]
                cols_sql = ", ".join(f"`{c}`" for c in col_names)
                for i in range(0, row_count, INSERT_CHUNK_SIZE):
                    chunk = rows[i : i + INSERT_CHUNK_SIZE]
                    values_parts: list[str] = []
                    for row in chunk:
                        formatted = ", ".join(_format_sql_value(row[c]) for c in col_names)
                        values_parts.append(f"  ({formatted})")
                    lines.append(f"INSERT INTO `{table.name}` ({cols_sql}) VALUES")
                    lines.append(",\n".join(values_parts) + ";")
                lines.append("")

    lines.extend([
        "SET FOREIGN_KEY_CHECKS = 1;",
        "COMMIT;",
        "",
    ])

    output_path.parent.mkdir(parents=True, exist_ok=True)
    content = "\n".join(lines)
    output_path.write_text(content, encoding="utf-8", newline="\n")

    size_kb = round(output_path.stat().st_size / 1024, 1)
    return {
        "output_path": str(output_path),
        "tables": len(sorted_tables),
        "total_rows": total_rows,
        "size_kb": size_kb,
        "populated_tables": {k: v for k, v in table_counts.items() if v > 0},
    }


if __name__ == "__main__":
    summary = generate_mysql_dump()
    print(f"Exported: {summary['output_path']}")
    print(f"Tables  : {summary['tables']}")
    print(f"Rows    : {summary['total_rows']}")
    print(f"Size    : {summary['size_kb']} KB")
    print("Populated tables:")
    for tbl, cnt in summary["populated_tables"].items():
        print(f"  - {tbl}: {cnt}")
