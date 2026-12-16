"""Build the training dataset for the forecast model.

The big picture:
The model must answer one question:
    "Will at least one charging point be free at this station in 30 minutes?"

To learn that, it needs examples: one row per station, every 15 minutes, with
    - what the station looked like at that moment (the FEATURES),
    - whether a point was free 30 minutes later (the TARGET, True or False).

The functions below build those rows step by step:

    raw events ──clean_events──▶ real changes only
               ──point_states──▶ status of every point every 15 minutes
               ──station_features──▶ one row per station every 15 minutes
               ──build_dataset──▶ features + target, ready for the model

collection_gaps finds the periods when the collector was down, so the rows
around them can be removed.
"""

from pathlib import Path

import pandas as pd

from belib_forecast.config import BUSY, FREE, TZ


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


def clean_events(events: pd.DataFrame, points: pd.DataFrame) -> pd.DataFrame:
    """Remove the noise from the raw events.

    WHAT IT DOES
    Takes every event the collector ever saved and keeps only the useful ones:
    1. events of charging points that have a location (planned chargers
       without coordinates are dropped),
    2. events where the status REALLY changed. If a point says "Occupé" and
       then "Occupé" again (for example during the nightly mass update), the
       second one is noise and is removed.

    EXAMPLE for one point
        before:  Disponible 08:00 · Occupé 08:40 · Occupé 04:35 · Disponible 10:15
        after:   Disponible 08:00 · Occupé 08:40 ·              · Disponible 10:15

    WHAT IT RETURNS
    One row per real change, with two times:
        t     = when the change happened (last_updated)
        seen  = when our collector noticed it (first_seen_at, up to 5 min later)
    """
    located = points.dropna(subset=["lat", "lon"])["id_pdc"]
    ev = events[events["id_pdc"].isin(located)].copy()
    ev["t"] = pd.to_datetime(ev["last_updated"], utc=True)
    ev["seen"] = pd.to_datetime(ev["first_seen_at"], utc=True)
    ev = ev.sort_values(["id_pdc", "t"])
    prev = ev.groupby("id_pdc")["statut"].shift(1)
    ev = ev[prev.isna() | (ev["statut"] != prev)]
    return ev[["id_pdc", "statut", "t", "seen"]].reset_index(drop=True)


def point_states(
    ev: pd.DataFrame, times: pd.DatetimeIndex, known_by: str
) -> pd.DataFrame:
    """Give the status of every charging point at every moment of a time grid.

    WHAT IT DOES
    Events only say WHEN something changed. This function answers:
    "at 10:00, at 10:15, at 10:30... what was each point's status?"
    For each point and each moment, it looks back and takes the last change
    before that moment.

    EXAMPLE for one point whose events are  Disponible 09:00 · Occupé 10:14
        10:00 → Disponible
        10:15 → Occupé
        10:30 → Occupé

    THE known_by PARAMETER (important to avoid cheating)
    A change has two times: when it happened (t) and when we saw it (seen).
        known_by="seen" → what our system KNEW at that moment.
                          Used for the features: in real use, the app only
                          knows what the collector has already seen.
        known_by="t"    → what was really TRUE at that moment.
                          Used for the target (the real answer).
    In the example, if the 10:14 change was only seen at 10:17:
        known_by="seen" at 10:15 → Disponible (not seen yet)
        known_by="t"    at 10:15 → Occupé (true, but we couldn't know it yet)

    WHAT IT RETURNS
    One row per (point, moment) with the status and minutes_in_status
    (how long the point has been in that status, capped at 24 hours).
    """
    grid = pd.MultiIndex.from_product(
        [ev["id_pdc"].unique(), times], names=["id_pdc", "time"]
    ).to_frame(index=False)
    known = ev[["id_pdc", "statut", "t"]].assign(key=ev[known_by]).sort_values("key")
    states = pd.merge_asof(
        grid.sort_values("time"),
        known,
        left_on="time",
        right_on="key",
        by="id_pdc",
        direction="backward",
    ).drop(columns="key")
    states["minutes_in_status"] = (
        (states["time"] - states["t"]).dt.total_seconds() / 60
    ).clip(upper=24 * 60)
    return states


def station_features(states: pd.DataFrame, points: pd.DataFrame) -> pd.DataFrame:
    """Turn point statuses into one summary row per station and moment.

    WHAT IT DOES
    A driver cares about a station, not a single plug. This function groups
    the points of each station (same address) and describes the station at
    each moment.

    EXAMPLE: a station with 3 points at 10:00
        point 1: Disponible
        point 2: Occupé for 40 minutes
        point 3: Occupé for 3 hours
    becomes one row:
        n_points=3, n_working=3, n_free=1, n_busy=2, share_free=0.33,
        busy_minutes_min=40, busy_minutes_mean=110, busy_minutes_max=180,
        hour=10, day_of_week=3 (Thursday), is_weekend=False

    THE COLUMNS (these are the model's features)
        n_points          points at the station
        n_working         points in service (free or charging)
        n_free / n_busy   free points / charging points
        share_free        n_free divided by n_working
        busy_minutes_*    how long the charging cars have been there
                          (min = most recent arrival, max = oldest)
        hour, minute_of_day, day_of_week, is_weekend   calendar, Paris time
        arrondissement    location
    """
    s = states.merge(
        points[["id_pdc", "adresse_station", "arrondissement"]], on="id_pdc"
    )
    s["free"] = s["statut"] == FREE
    s["busy"] = s["statut"] == BUSY
    s["working"] = s["free"] | s["busy"]
    s["busy_minutes"] = s["minutes_in_status"].where(s["busy"])

    df = (
        s.groupby(["adresse_station", "time"])
        .agg(
            arrondissement=("arrondissement", "first"),
            n_points=("id_pdc", "size"),
            n_working=("working", "sum"),
            n_free=("free", "sum"),
            n_busy=("busy", "sum"),
            busy_minutes_min=("busy_minutes", "min"),
            busy_minutes_mean=("busy_minutes", "mean"),
            busy_minutes_max=("busy_minutes", "max"),
        )
        .reset_index()
    )
    df["share_free"] = df["n_free"] / df["n_working"].where(df["n_working"] > 0)

    local = df["time"].dt.tz_convert(TZ)
    df["hour"] = local.dt.hour
    df["minute_of_day"] = local.dt.hour * 60 + local.dt.minute
    df["day_of_week"] = local.dt.day_of_week
    df["is_weekend"] = df["day_of_week"] >= 5
    return df


HABIT_KEYS = ["adresse_station", "is_weekend", "hour"]


def daily_free_counts(moments: pd.DataFrame) -> pd.DataFrame:
    """Count, for each station, day type, hour and day, how many moments had at
    least one free point, out of how many moments.

    WHAT IT IS FOR
    The station habits feature ("how often is this station free at this hour?")
    is built from these counts, both for training and for live forecasts.
    Sharing this one function guarantees the two are computed the same way.

    EXAMPLE
        Station A, weekday, 18 h, Tuesday 1 Dec: free at 18:00, 18:15, 18:30,
        full at 18:45  ->  free=3, n=4

    WHAT IT RETURNS
    One row per (adresse_station, is_weekend, hour, day) with `free` and `n`.
    `moments` needs adresse_station, time, minute_of_day, is_weekend, n_free;
    a moment that appears several times (once per horizon) is counted once.
    """
    m = moments.drop_duplicates(["adresse_station", "time"])
    m = m.assign(
        hour=m["minute_of_day"] // 60,
        day=m["time"].dt.tz_convert(TZ).dt.date,
        is_weekend=m["is_weekend"].astype(int),
        free=(m["n_free"] > 0).astype(int),
    )
    return (
        m.groupby([*HABIT_KEYS, "day"], as_index=False)
        .agg(free=("free", "sum"), n=("free", "size"))
        .sort_values([*HABIT_KEYS, "day"])
        .reset_index(drop=True)
    )


def collection_gaps(runs: pd.DataFrame, max_gap: str = "15min") -> pd.DataFrame:
    """Find the periods when the collector was not running.

    WHAT IT DOES
    The collector normally runs every 5 minutes. This function looks at the
    run log and returns every period longer than 15 minutes with no run
    (for example the GitHub incident of 29 Nov). During those periods the
    data is incomplete.

    EXAMPLE
        runs at 03:56, 04:01, 04:31, 04:36  →  one gap: start 04:01, end 04:31

    WHAT IT RETURNS
    One row per gap, with its start and end.
    """
    t = pd.to_datetime(runs["run_at"], utc=True).sort_values().reset_index(drop=True)
    gaps = pd.DataFrame({"start": t.shift(1), "end": t})
    return gaps[(gaps["end"] - gaps["start"]) > pd.Timedelta(max_gap)].reset_index(
        drop=True
    )


def build_dataset(
    events: pd.DataFrame,
    points: pd.DataFrame,
    runs: pd.DataFrame,
    freq: str = "15min",
    horizon: str = "30min",
) -> pd.DataFrame:
    """Build the final training table: features + target, one row per station
    every 15 minutes.

    WHAT IT DOES, STEP BY STEP
    1. Cleans the events (clean_events).
    2. Makes a time grid: every 15 minutes, from the first to the last
       collector run.
    3. FEATURES: describes each station at each moment, using only what the
       collector had already SEEN (point_states with known_by="seen",
       then station_features). This is all the app will know in real use.
    4. TARGET: looks at what was really TRUE 30 minutes later, and sets
       target = True if at least one point was free then.
    5. Removes rows that can't be trusted:
       - stations with no working point (nothing to predict),
       - rows whose 30-minute window touches a collection gap,
       - the last 30 minutes of data (their future isn't known yet).

    EXAMPLE of one finished row
        station "19 Rue Tronchet", time 10:00,
        n_free=1, n_busy=4, busy_minutes_min=25, hour=10, is_weekend=False, ...
        n_free_future=0  →  target=False  (no free point at 10:30)

    WHAT IT RETURNS
    The table the model will learn from: the features as inputs,
    `target` as the answer to predict.
    """
    step, ahead = pd.Timedelta(freq), pd.Timedelta(horizon)
    if ahead % step != pd.Timedelta(0):
        raise ValueError("horizon must be a multiple of freq")

    ev = clean_events(events, points)
    run_times = pd.to_datetime(runs["run_at"], utc=True)
    times = pd.date_range(
        run_times.min().ceil(freq), run_times.max().floor(freq), freq=freq
    )

    # Features: what was already seen at each moment
    features = station_features(point_states(ev, times, known_by="seen"), points)

    # Target: what was really true 30 minutes later. Shifting the truth's time
    # back by 30 minutes lines up "10:30 truth" with the "10:00 features" row.
    truth = station_features(point_states(ev, times, known_by="t"), points)
    target = truth[["adresse_station", "time", "n_free"]].copy()
    target["time"] = target["time"] - ahead
    target = target.rename(columns={"n_free": "n_free_future"})

    df = features.merge(target, on=["adresse_station", "time"], how="inner")
    df["target"] = df["n_free_future"] > 0

    # Remove rows that can't be trusted
    df = df[df["n_working"] > 0]
    for gap in collection_gaps(runs).itertuples():
        overlaps = (df["time"] < gap.end) & (df["time"] + ahead > gap.start)
        df = df[~overlaps]

    return df.sort_values(["time", "adresse_station"]).reset_index(drop=True)
