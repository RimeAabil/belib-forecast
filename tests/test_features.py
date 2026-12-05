"""Tests for the training dataset: correct features, correct target, no leakage."""

import pandas as pd
import pytest

from belib_forecast.features import (
    build_dataset,
    clean_events,
    collection_gaps,
    point_states,
)

DAY = "2026-11-26"  # a Thursday


def ts(hhmm):
    return f"{DAY}T{hhmm}:00+00:00"


@pytest.fixture
def points():
    return pd.DataFrame(
        {
            "id_pdc": ["p1", "p2", "p3", "p4"],
            "adresse_station": ["Station A", "Station A", "Station B", None],
            "arrondissement": ["08e Arrondissement"] * 3 + [None],
            "lat": [48.87, 48.87, 48.85, None],  # p4: planned charger, no location
            "lon": [2.32, 2.32, 2.35, None],
        }
    )


@pytest.fixture
def events():
    rows = [
        # p1: free, then a car arrives at 10:14 (seen at 10:17), leaves at 11:40
        ("p1", "Disponible", "09:00", "10:00"),
        ("p1", "Occupé (en charge)", "10:14", "10:17"),
        ("p1", "Occupé (en charge)", "10:40", "10:42"),  # noise: same status
        ("p1", "Disponible", "11:40", "11:42"),
        # p2: occupied since 08:00, all the time
        ("p2", "Occupé (en charge)", "08:00", "10:00"),
        # p3: broken all the time (Station B has no working point)
        ("p3", "En maintenance", "01:00", "10:00"),
        # p4: no location
        ("p4", "Disponible", "09:00", "10:00"),
    ]
    return pd.DataFrame(
        [(i, s, ts(t), ts(seen)) for i, s, t, seen in rows],
        columns=["id_pdc", "statut", "last_updated", "first_seen_at"],
    )


@pytest.fixture
def runs():
    # every 5 minutes, with a gap between 10:55 and 11:30
    before = pd.date_range(ts("10:00"), ts("10:55"), freq="5min")
    after = pd.date_range(ts("11:30"), ts("12:00"), freq="5min")
    return pd.DataFrame({"run_at": before.append(after)})


def test_clean_events_removes_noise_and_unlocated_points(events, points):
    ev = clean_events(events, points)
    assert "p4" not in set(ev["id_pdc"])
    assert len(ev[ev["id_pdc"] == "p1"]) == 3  # the same-status event is gone


def test_features_only_use_what_was_already_seen(events, points):
    ev = clean_events(events, points)
    at_1015 = pd.DatetimeIndex([pd.Timestamp(ts("10:15"))])

    seen = point_states(ev, at_1015, known_by="seen").set_index("id_pdc")
    true = point_states(ev, at_1015, known_by="t").set_index("id_pdc")

    # The car arrived at 10:14 but the collector only saw it at 10:17
    assert seen.loc["p1", "statut"] == "Disponible"
    assert true.loc["p1", "statut"] == "Occupé (en charge)"


def test_collection_gaps(runs):
    gaps = collection_gaps(runs)
    assert len(gaps) == 1
    assert gaps.loc[0, "start"] == pd.Timestamp(ts("10:55"))
    assert gaps.loc[0, "end"] == pd.Timestamp(ts("11:30"))


def test_dataset_rows_features_and_target(events, points, runs):
    df = build_dataset(events, points, runs)

    # Only Station A (Station B has no working point); rows touching the gap
    # are dropped; the last two times have no target 30 minutes later
    assert set(df["adresse_station"]) == {"Station A"}
    times = [t.strftime("%H:%M") for t in df["time"]]
    assert times == ["10:00", "10:15", "11:30"]

    row = df.set_index(df["time"].dt.strftime("%H:%M"))

    # 10:00: p1 free, p2 busy for 2 hours; at 10:30 both are busy
    assert (row.loc["10:00", "n_free"], row.loc["10:00", "n_busy"]) == (1, 1)
    assert row.loc["10:00", "busy_minutes_max"] == 120
    assert not row.loc["10:00", "target"]

    # 11:30: both busy; p1 is free again at 12:00
    assert row.loc["11:30", "n_free"] == 0
    assert row.loc["11:30", "target"]

    # Calendar features in Paris time (10:00 UTC = 11:00 in Paris, Thursday)
    assert row.loc["10:00", "hour"] == 11
    assert row.loc["10:00", "day_of_week"] == 3
    assert not row.loc["10:00", "is_weekend"]


def test_horizon_must_be_a_multiple_of_freq(events, points, runs):
    with pytest.raises(ValueError):
        build_dataset(events, points, runs, freq="15min", horizon="20min")
