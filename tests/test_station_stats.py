"""Tests for the station statistics: best times to charge and reliability."""

from datetime import date

import pandas as pd
import pytest

from belib_forecast.stats.station_stats import (
    availability_profiles,
    last_changes,
    reliability,
    station_habits,
    true_states,
)

DAY = "2026-11-26"  # a Thursday; 10:00 UTC = 11:00 in Paris


def ts(hhmm):
    return f"{DAY}T{hhmm}:00+00:00"


@pytest.fixture
def points():
    return pd.DataFrame(
        {
            "id_pdc": ["p1", "p2", "p3"],
            "adresse_station": ["Station A", "Station A", "Station B"],
            "lat": [48.87, 48.87, 48.85],
            "lon": [2.32, 2.32, 2.35],
        }
    )


@pytest.fixture
def events():
    rows = [
        # Station A: p1 free until 10:30 (Paris 11:30), then busy; p2 always busy
        ("p1", "Disponible", "09:00"),
        ("p1", "Occupé (en charge)", "10:30"),
        ("p2", "Occupé (en charge)", "08:00"),
        # Station B: its only point is broken all the time
        ("p3", "En maintenance", "01:00"),
    ]
    return pd.DataFrame(
        [(i, s, ts(t), ts(t)) for i, s, t in rows],
        columns=["id_pdc", "statut", "last_updated", "first_seen_at"],
    )


@pytest.fixture
def runs():
    return pd.DataFrame(
        {"run_at": pd.date_range(ts("10:00"), ts("11:45"), freq="5min")}
    )


def test_profiles_give_the_chance_of_a_free_charger(events, points, runs):
    profiles = availability_profiles(true_states(events, points, runs))
    a = profiles[profiles["adresse_station"] == "Station A"].set_index("hour")

    # Paris 11 h: free at 11:00 and 11:15 (p1), busy from 11:30 -> 2 of 4 moments
    assert a.loc[11, "p_free"] == 0.5
    assert a.loc[11, "n_obs"] == 4
    # Paris 12 h: all moments busy
    assert a.loc[12, "p_free"] == 0.0
    assert set(profiles["day_type"]) == {"weekday"}


def test_broken_station_never_has_a_free_charger(events, points, runs):
    profiles = availability_profiles(true_states(events, points, runs))
    b = profiles[profiles["adresse_station"] == "Station B"]
    assert (b["p_free"] == 0).all()


def test_reliability_is_the_share_of_time_out_of_service(events, points, runs):
    result = reliability(true_states(events, points, runs)).set_index("adresse_station")
    assert result.loc["Station A", "out_of_service_share"] == 0.0
    assert result.loc["Station B", "out_of_service_share"] == 1.0


def test_habits_count_only_the_days_before_today():
    # Station A at 18:00 Paris (17:00 UTC), weekdays: free Tue, full Wed, free Thu
    moments = pd.DataFrame(
        {
            "adresse_station": "Station A",
            "time": pd.to_datetime(
                ["2026-12-01T17:00Z", "2026-12-02T17:00Z", "2026-12-03T17:00Z"]
            ),
            "minute_of_day": 18 * 60,
            "is_weekend": False,
            "n_free": [2, 0, 1],
        }
    )
    habits = station_habits(moments, today=date(2026, 12, 3))  # Thursday
    row = habits.iloc[0]
    assert len(habits) == 1
    assert row["station_free_rate"] == 0.5  # Tue and Wed only, not Thursday
    assert row["n_obs"] == 2
    assert row["is_weekend"] == 0


def test_last_change_ignores_updates_that_change_nothing(points):
    events = pd.DataFrame(
        [
            # Busy since 20:00; the nightly update at 03:35 changes nothing
            ("p1", "Occupé (en charge)", "2026-11-25T20:00:00+00:00"),
            ("p1", "Occupé (en charge)", "2026-11-26T03:35:00+00:00"),
            ("p2", "Disponible", "2026-11-26T08:00:00+00:00"),
        ],
        columns=["id_pdc", "statut", "last_updated"],
    ).assign(first_seen_at=lambda d: d["last_updated"])
    changes = last_changes(events, points).set_index("id_pdc")
    assert changes.loc["p1", "since"] == pd.Timestamp("2026-11-25T20:00Z")
    assert changes.loc["p1", "statut"] == "Occupé (en charge)"
    assert changes.loc["p2", "statut"] == "Disponible"
