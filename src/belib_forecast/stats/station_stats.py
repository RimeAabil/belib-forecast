"""Station statistics for drivers, and inputs for live forecasts.

Usage:
    uv run belib-station-stats ~/projects/belib-data

A batch job, run every hour after the data is loaded. It rebuilds the true
status of every point every 15 minutes from the whole history (the same code as
the training dataset), then computes and stores two tables:

- station_profiles: for each station, day type (weekday or weekend) and hour,
  the chance of finding at least one free charger;
- station_reliability: for each station, the share of charger-time out of
  service over the last 7 days;
- station_habits: each station's usual chance of a free charger by day type and
  hour, from the days before today (the model's station_free_rate feature);
- point_last_change: each point's status and when it really started, so live
  forecasts compute "how long has this car been here?" exactly like training.

The API reads these small tables instead of recomputing everything per request.
"""

import argparse
from datetime import UTC, date, datetime
from pathlib import Path
from zoneinfo import ZoneInfo

import pandas as pd

from belib_forecast.config import BUSY, FREE, TZ
from belib_forecast.db import connect, create_tables, stage_and_insert
from belib_forecast.features import (
    HABIT_KEYS,
    clean_events,
    collection_gaps,
    daily_free_counts,
    load_data,
    point_states,
    station_features,
)

FREQ = "15min"
RELIABILITY_DAYS = 7

PROFILE_COLUMNS = ["adresse_station", "day_type", "hour", "p_free", "n_obs"]
HABIT_COLUMNS = [*HABIT_KEYS, "station_free_rate", "n_obs"]
LAST_CHANGE_COLUMNS = ["id_pdc", "statut", "since"]
RELIABILITY_COLUMNS = [
    "adresse_station",
    "out_of_service_share",
    "window_days",
    "computed_at",
]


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


def seen_moments(
    events: pd.DataFrame, points: pd.DataFrame, runs: pd.DataFrame
) -> pd.DataFrame:
    """Each station every 15 minutes, described from what the collector had SEEN.

    The same description as the training rows (known_by="seen"), keeping only
    working stations and moments outside collection gaps. Used for the habits,
    so the live feature matches what the model learned from.
    """
    ev = clean_events(events, points)
    run_times = pd.to_datetime(runs["run_at"], utc=True)
    times = pd.date_range(
        run_times.min().ceil(FREQ), run_times.max().floor(FREQ), freq=FREQ
    )
    moments = station_features(point_states(ev, times, known_by="seen"), points)
    moments = moments[moments["n_working"] > 0]
    for gap in collection_gaps(runs).itertuples():
        inside = (moments["time"] > gap.start) & (moments["time"] < gap.end)
        moments = moments[~inside]
    return moments


def station_habits(moments: pd.DataFrame, today: date) -> pd.DataFrame:
    """Each station's chance of a free charger by day type and hour, from the
    days BEFORE `today` only.

    EXAMPLE
        Today is Friday. Station A, weekday, 18 h: free in 30 of 40 moments on
        the previous weekdays -> station_free_rate = 0.75, n_obs = 40.
        Friday's own moments are not counted, exactly as in training.
    """
    daily = daily_free_counts(moments)
    past = daily[daily["day"] < today]
    habits = past.groupby(HABIT_KEYS, as_index=False)[["free", "n"]].sum()
    habits["station_free_rate"] = habits["free"] / habits["n"]
    return habits.rename(columns={"n": "n_obs"})[HABIT_COLUMNS]


def last_changes(events: pd.DataFrame, points: pd.DataFrame) -> pd.DataFrame:
    """Each point's current status and when it REALLY started.

    EXAMPLE
        A car plugged in yesterday at 20:00; the nightly update touched the point
        at 03:35 without changing anything. since = yesterday 20:00, not 03:35.
    """
    ev = clean_events(events, points)  # noise removed: real changes only
    last = ev.groupby("id_pdc").tail(1)
    return last.rename(columns={"t": "since"})[LAST_CHANGE_COLUMNS]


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


def save(
    profiles: pd.DataFrame,
    reliab: pd.DataFrame,
    habits: pd.DataFrame,
    changes: pd.DataFrame,
) -> None:
    """Write the four tables to Postgres (upsert: existing rows are updated)."""

    def updates(columns):
        return ", ".join(f"{c} = EXCLUDED.{c}" for c in columns)

    with connect() as conn, conn.cursor() as cur:
        create_tables(cur)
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
        n_habits = stage_and_insert(
            cur,
            "station_habits",
            HABIT_COLUMNS,
            habits.to_dict("records"),
            "ON CONFLICT (adresse_station, is_weekend, hour) DO UPDATE SET "
            + updates(["station_free_rate", "n_obs"]),
        )
        n_changes = stage_and_insert(
            cur,
            "point_last_change",
            LAST_CHANGE_COLUMNS,
            changes.to_dict("records"),
            "ON CONFLICT (id_pdc) DO UPDATE SET " + updates(["statut", "since"]),
        )
    print(f"Profiles upserted:    {n_profiles:,}")
    print(f"Reliability upserted: {n_reliability:,}")
    print(f"Habits upserted:      {n_habits:,}")
    print(f"Last changes upserted: {n_changes:,}")


def main(data_dir: Path) -> None:
    events, points, runs = load_data(data_dir)
    states = true_states(events, points, runs)
    today = datetime.now(ZoneInfo(TZ)).date()
    save(
        availability_profiles(states),
        reliability(states),
        station_habits(seen_moments(events, points, runs), today),
        last_changes(events, points),
    )


def cli() -> None:
    """Command line: `belib-station-stats data_dir`."""
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("data_dir", type=Path, help="folder of the `data` branch")
    main(parser.parse_args().data_dir.expanduser())


if __name__ == "__main__":
    cli()
