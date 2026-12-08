"""Postgres helpers shared by every job that reads or writes the database."""

import os

import psycopg
from dotenv import load_dotenv

from belib_forecast.config import SCHEMA_FILE


def database_url(pooled: bool = False) -> str | None:
    """The database address, read from .env locally or from the environment.

    pooled=True prefers DATABASE_URL_POOLED (used by the API, which opens many
    short connections). Returns None when no address is configured.
    """
    load_dotenv()
    if pooled and os.getenv("DATABASE_URL_POOLED"):
        return os.getenv("DATABASE_URL_POOLED")
    return os.getenv("DATABASE_URL")


def connect() -> psycopg.Connection:
    """Open a connection for a batch job, or stop with a clear message."""
    url = database_url()
    if not url:
        raise SystemExit("DATABASE_URL is not set (in .env or in the environment)")
    return psycopg.connect(url)


def create_tables(cur) -> None:
    """Create the tables if they don't exist yet (sql/schema.sql)."""
    cur.execute(SCHEMA_FILE.read_text())


def none_if_empty(value):
    """CSV stores missing values as empty strings; the database needs NULL."""
    return value if value not in ("", None) else None


def stage_and_insert(cur, table, columns, rows, conflict_clause) -> int:
    """Copy rows into a temporary table, then insert them into the real table.

    COPY is Postgres's fastest way to load many rows. The temporary staging table
    lets us use ON CONFLICT, so rows already in the database are skipped or updated.
    Returns the number of rows inserted or updated in the real table.
    """
    cols = ", ".join(columns)
    stage = f"{table}_stage"
    cur.execute(
        f"CREATE TEMP TABLE {stage} (LIKE {table} INCLUDING DEFAULTS) ON COMMIT DROP"
    )
    with cur.copy(f"COPY {stage} ({cols}) FROM STDIN") as copy:
        for row in rows:
            copy.write_row([none_if_empty(row[c]) for c in columns])
    cur.execute(
        f"INSERT INTO {table} ({cols}) SELECT {cols} FROM {stage} {conflict_clause}"
    )
    return cur.rowcount
