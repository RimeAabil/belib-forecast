"""Load the collector's CSV files (from the `data` branch) into Postgres.

Usage:
    uv run belib-load-events ~/projects/belib-data
    uv run belib-load-events ~/projects/belib-data --days 2

Safe to run any number of times: rows already in the database are skipped.
"""

import argparse
import csv
from pathlib import Path

from belib_forecast.db import connect, create_tables, stage_and_insert

POINT_COLUMNS = [
    "id_pdc",
    "adresse_station",
    "arrondissement",
    "code_insee",
    "lat",
    "lon",
]
EVENT_COLUMNS = ["id_pdc", "statut", "last_updated", "first_seen_at"]
RUN_COLUMNS = ["run_at", "n_points", "n_new_events", "error"]


def read_csv(path: Path) -> list[dict]:
    with path.open(newline="", encoding="utf-8") as f:
        return list(csv.DictReader(f))


def main(data_dir: Path, days: int | None = None) -> None:
    points = read_csv(data_dir / "points.csv")
    runs = read_csv(data_dir / "runs.csv")
    # Events are stored in one file per day. With --days N, only the N most recent
    # files are read (incremental load); without it, the whole history is loaded.
    event_files = sorted((data_dir / "events").glob("*.csv"))
    if days is not None:
        event_files = event_files[-days:]
    events = []
    for f in event_files:
        events.extend(read_csv(f))

    # One transaction: committed when the `with` block ends, rolled back on any error
    with connect() as conn, conn.cursor() as cur:
        create_tables(cur)

        n_points = stage_and_insert(
            cur,
            "points",
            POINT_COLUMNS,
            points,
            """ON CONFLICT (id_pdc) DO UPDATE SET
                   adresse_station = EXCLUDED.adresse_station,
                   arrondissement  = EXCLUDED.arrondissement,
                   code_insee      = EXCLUDED.code_insee,
                   lat             = EXCLUDED.lat,
                   lon             = EXCLUDED.lon""",
        )
        n_events = stage_and_insert(
            cur, "events", EVENT_COLUMNS, events, "ON CONFLICT DO NOTHING"
        )
        n_runs = stage_and_insert(
            cur, "runs", RUN_COLUMNS, runs, "ON CONFLICT DO NOTHING"
        )

    print(f"Points upserted: {n_points:,} (of {len(points):,} read)")
    print(f"New events:      {n_events:,} (of {len(events):,} read)")
    print(f"Event files:     {len(event_files)}")
    print(f"New runs:        {n_runs:,} (of {len(runs):,} read)")


def cli() -> None:
    """Command line: `belib-load-events data_dir [--days N]`."""
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("data_dir", type=Path, help="folder of the `data` branch")
    parser.add_argument(
        "--days", type=int, default=None, help="only load the N most recent event files"
    )
    args = parser.parse_args()
    main(args.data_dir.expanduser(), args.days)


if __name__ == "__main__":
    cli()
