"""Load the Belib' static dataset (power and connectors of each point) into Postgres.

Usage:
    uv run src/belib_forecast/load_static.py

The static data changes rarely; running this every hour is cheap (about 2,000
rows) and keeps new chargers up to date. Safe to run any number of times.
"""

import os

import psycopg
import requests
from dotenv import load_dotenv

from belib_forecast.load_to_db import SCHEMA_FILE, stage_and_insert

URL = (
    "https://opendata.paris.fr/api/explore/v2.1/catalog/datasets/"
    "belib-points-de-recharge-pour-vehicules-electriques-donnees-statiques/"
    "exports/json"
)

SPEC_COLUMNS = [
    "id_pdc",
    "id_station",
    "power_kw",
    "has_type2",
    "has_ccs",
    "has_chademo",
    "has_type3",
    "has_domestic",
    "two_wheelers",
    "accessibility",
    "commissioned_at",
    "updated_on",
]

# Static dataset column -> our column, for the connector flags
CONNECTORS = {
    "prise_type_2": "has_type2",
    "prise_type_combo_ccs": "has_ccs",
    "prise_type_chademo": "has_chademo",
    "prise_type_3": "has_type3",
    "prise_type_ef": "has_domestic",
}


def fetch_static() -> list[dict]:
    response = requests.get(URL, timeout=60)
    response.raise_for_status()
    return response.json()


def as_bool(value) -> bool | None:
    """The dataset stores booleans as text: 'True', 'true', 'FALSE'..."""
    if value is None or str(value).strip() == "":
        return None
    return str(value).strip().lower() == "true"


def as_float(value) -> float | None:
    try:
        return float(value)
    except (TypeError, ValueError):
        return None


def to_rows(records: list[dict]) -> list[dict]:
    """Keep the useful fields, with clean types, one row per charging point."""
    rows = []
    for r in records:
        if not r.get("id_pdc_local"):
            continue  # a few rows have no identifier: they cannot be joined
        row = {
            "id_pdc": r["id_pdc_local"],
            "id_station": r.get("id_station_local"),
            "power_kw": as_float(r.get("puissance_nominale")),
            "two_wheelers": as_bool(r.get("station_deux_roues")),
            "accessibility": r.get("accessibilite_pmr"),
            "commissioned_at": r.get("date_mise_en_service"),
            "updated_on": r.get("date_maj"),
        }
        for source, column in CONNECTORS.items():
            row[column] = as_bool(r.get(source))
        rows.append(row)
    return rows


def main() -> None:
    load_dotenv()
    rows = to_rows(fetch_static())

    updates = ", ".join(f"{c} = EXCLUDED.{c}" for c in SPEC_COLUMNS if c != "id_pdc")
    with psycopg.connect(os.environ["DATABASE_URL"]) as conn, conn.cursor() as cur:
        cur.execute(SCHEMA_FILE.read_text())
        n = stage_and_insert(
            cur,
            "point_specs",
            SPEC_COLUMNS,
            rows,
            f"ON CONFLICT (id_pdc) DO UPDATE SET {updates}",
        )
    print(f"Point specs upserted: {n:,} (of {len(rows):,} read)")


if __name__ == "__main__":
    main()
