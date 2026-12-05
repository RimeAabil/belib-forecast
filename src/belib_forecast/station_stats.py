"""Station statistics for drivers: reliability and best times to charge.

Usage:
    uv run src/belib_forecast/station_stats.py ~/projects/belib-data

A batch job, run every hour after the data is loaded. It rebuilds the true
status of every point every 15 minutes from the whole history (the same code as
the training dataset), then computes and stores two tables:

- station_profiles: for each station, day type (weekday or weekend) and hour,
  the chance of finding at least one free charger;
- station_reliability: for each station, the share of charger-time out of
  service over the last 7 days.

The API reads these small tables instead of recomputing everything per request.
"""

import argparse
import os
from datetime import UTC, datetime
from pathlib import Path

import pandas as pd
import psycopg
from dotenv import load_dotenv

from belib_forecast.features import (
    BUSY,
    FREE,
    TZ,
    clean_events,
    collection_gaps,
    point_states,
)
from belib_forecast.load_to_db import SCHEMA_FILE, stage_and_insert

FREQ = "15min"
RELIABILITY_DAYS = 7

PROFILE_COLUMNS = ["adresse_station", "day_type", "hour", "p_free", "n_obs"]
RELIABILITY_COLUMNS = [
    "adresse_station",
    "out_of_service_share",
    "window_days",
    "computed_at",
]


def load_data(data_dir: Path) -> tuple[pd.DataFrame, pd.DataFrame, pd.DataFrame]:
    """Read the collector's CSV files: events, points and runs."""
    events = pd.concat(
        [pd.read_csv(f) for f in sorted((data_dir / "events").glob("*.csv"))],
        ignore_index=True,
    )
    return (
        events,
        pd.read_csv(data_dir / "points.csv"),
        pd.read_csv(data_dir / "runs.csv"),
    )


def true_states(
    events: pd.DataFrame, points: pd.DataFrame, runs: pd.DataFrame
) -> pd.DataFrame:
    """True status of every located point every 15 minutes, gaps removed.

    "True" (known_by="t"): here we describe what really happened, not what the
    collector knew at the time, because these statistics look at the past.
    """
    ev = clean_events(events, points)
    run_times = pd.to_datetime(runs["run_at"], utc=True)
    times = pd.date_range(
        run_times.min().ceil(FREQ), run_times.max().floor(FREQ), freq=FREQ
    )
    states = point_states(ev, times, known_by="t")

    # Moments inside a collection gap are unreliable: drop them
    for gap in collection_gaps(runs).itertuples():
        states = states[~((states["time"] > gap.start) & (states["time"] < gap.end))]

    return states.merge(points[["id_pdc", "adresse_station"]], on="id_pdc")


def availability_profiles(states: pd.DataFrame) -> pd.DataFrame:
    """Chance of at least one free charger, per station, day type and hour.

    Example: p_free = 0.92 for (station X, weekday, 18 h) means that on
    weekdays at 18 h, station X had at least one free charger 92% of the time.
    """
    by_moment = (
        states.assign(free=states["statut"] == FREE)
        .groupby(["adresse_station", "time"])["free"]
        .any()  # at least one free point at the station at that moment?
        .reset_index()
    )
    local = by_moment["time"].dt.tz_convert(TZ)
    by_moment["day_type"] = (local.dt.day_of_week >= 5).map(
        {True: "weekend", False: "weekday"}
    )
    by_moment["hour"] = local.dt.hour

    return (
        by_moment.groupby(["adresse_station", "day_type", "hour"])["free"]
        .agg(p_free="mean", n_obs="size")
        .reset_index()
    )


def reliability(states: pd.DataFrame, days: int = RELIABILITY_DAYS) -> pd.DataFrame:
    """Share of charger-time out of service per station, over the last `days`.

    Example: a station with 6 points, one of them broken all week and the
    others working, gets 1/6 = 0.17 (17% of its charger-time out of service).
    """
    end = states["time"].max()
    recent = states[states["time"] > end - pd.Timedelta(days=days)]
    out = ~recent["statut"].isin([FREE, BUSY])  # maintenance, unknown, ...

    result = (
        recent.assign(out=out)
        .groupby("adresse_station")["out"]
        .mean()
        .rename("out_of_service_share")
        .reset_index()
    )
    result["window_days"] = (
        recent["time"].max() - recent["time"].min()
    ).total_seconds() / 86400
    result["computed_at"] = datetime.now(UTC)
    return result


def save(profiles: pd.DataFrame, reliab: pd.DataFrame) -> None:
    """Write both tables to Postgres (upsert: existing rows are updated)."""

    def updates(columns):
        return ", ".join(f"{c} = EXCLUDED.{c}" for c in columns)

    with psycopg.connect(os.environ["DATABASE_URL"]) as conn, conn.cursor() as cur:
        cur.execute(SCHEMA_FILE.read_text())
        n_profiles = stage_and_insert(
            cur,
            "station_profiles",
            PROFILE_COLUMNS,
            profiles[PROFILE_COLUMNS].to_dict("records"),
            "ON CONFLICT (adresse_station, day_type, hour) DO UPDATE SET "
            + updates(["p_free", "n_obs"]),
        )
        n_reliability = stage_and_insert(
            cur,
            "station_reliability",
            RELIABILITY_COLUMNS,
            reliab[RELIABILITY_COLUMNS].to_dict("records"),
            "ON CONFLICT (adresse_station) DO UPDATE SET "
            + updates(RELIABILITY_COLUMNS[1:]),
        )
    print(f"Profiles upserted:    {n_profiles:,}")
    print(f"Reliability upserted: {n_reliability:,}")


def main(data_dir: Path) -> None:
    load_dotenv()
    states = true_states(*load_data(data_dir))
    save(availability_profiles(states), reliability(states))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("data_dir", type=Path, help="folder of the `data` branch")
    main(parser.parse_args().data_dir.expanduser())
