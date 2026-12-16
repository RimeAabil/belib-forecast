"""Tests for live forecasts: the features must be built exactly like in training."""

from datetime import datetime

import pandas as pd
import pytest

from belib_forecast.ml.predict import live_features, predict

BUSY = "Occupé (en charge)"
NOW = datetime.fromisoformat("2026-11-26T09:00:00+00:00")  # Thursday, 10:00 Paris


@pytest.fixture
def points():
    """Live status: station A has two points, station B one broken point."""
    return pd.DataFrame(
        {
            "id_pdc": ["p1", "p2", "p3"],
            "statut": [BUSY, BUSY, "En maintenance"],
            # p1: touched by the nightly update only; p2: really changed at 08:50
            "last_updated": [
                "2026-11-26T03:35:00+00:00",
                "2026-11-26T08:50:00+00:00",
                "2026-11-20T00:00:00+00:00",
            ],
            "adresse_station": ["Station A", "Station A", "Station B"],
            "arrondissement": ["75008", "75008", "75011"],
            "lat": [48.87, 48.87, 48.85],
            "lon": [2.32, 2.32, 2.37],
        }
    )


@pytest.fixture
def last_change():
    """Hourly table: p1 busy since yesterday 20:00, p2 free since 08:00."""
    return pd.DataFrame(
        {
            "id_pdc": ["p1", "p2"],
            "statut": [BUSY, "Disponible"],
            "since": ["2026-11-25T20:00:00+00:00", "2026-11-26T08:00:00+00:00"],
        }
    )


@pytest.fixture
def habits():
    return pd.DataFrame(
        {
            "adresse_station": ["Station A"],
            "is_weekend": [0],
            "hour": [10],
            "station_free_rate": [0.6],
        }
    )


def test_nightly_update_does_not_reset_the_charging_time(points, last_change, habits):
    feats = live_features(points, last_change, habits, NOW).set_index("adresse_station")
    a = feats.loc["Station A"]
    assert a["busy_minutes_max"] == 13 * 60  # p1: since 20:00, not since 03:35
    assert a["busy_minutes_min"] == 10  # p2: a real change at 08:50
    assert (a["n_free"], a["n_busy"]) == (0, 2)


def test_habits_are_attached_and_broken_stations_left_out(points, last_change, habits):
    feats = live_features(points, last_change, habits, NOW)
    assert list(feats["adresse_station"]) == ["Station A"]  # B has no working point
    assert feats["station_free_rate"].iloc[0] == 0.6
    assert feats["is_weekend"].iloc[0] == 0


def test_works_without_the_database_tables(points):
    empty_changes = pd.DataFrame(columns=["id_pdc", "statut", "since"])
    empty_habits = pd.DataFrame(
        columns=["adresse_station", "is_weekend", "hour", "station_free_rate"]
    )
    feats = live_features(points, empty_changes, empty_habits, NOW)
    assert len(feats) == 1
    assert feats["station_free_rate"].isna().all()


class FakeModel:
    """Stands in for LightGBM: remembers what it receives, answers n_free / 10."""

    def predict(self, x):
        self.received = x
        return (x["n_free"] / 10).to_numpy()


def test_predict_uses_the_training_features_and_categories(points, last_change, habits):
    feats = live_features(points, last_change, habits, NOW)
    info = {
        "features": ["horizon_min", "n_free", "arrondissement", "station_free_rate"],
        "categories": {"arrondissement": ["75001", "75008", "75011"]},
    }
    model = FakeModel()
    p = predict(model, info, feats, horizon_min=30)

    assert list(model.received.columns) == info["features"]  # same order as training
    assert list(model.received["arrondissement"].cat.categories) == [
        "75001",
        "75008",
        "75011",
    ]
    assert (model.received["horizon_min"] == 30).all()
    assert p.to_dict() == {"Station A": 0.0}
