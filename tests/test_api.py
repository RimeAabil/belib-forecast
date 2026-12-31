"""Tests for the API, with the Paris API replaced by fake data."""

from datetime import UTC, datetime, timedelta

import pandas as pd
import pytest
import requests
from fastapi.testclient import TestClient

from belib_forecast.api import main as api


@pytest.fixture
def client(monkeypatch, fake_records):
    """An API client whose data source returns the fake records."""
    monkeypatch.setattr(api, "fetch_records", lambda: fake_records)
    monkeypatch.setattr(api, "get_specs", dict)  # no database in tests
    monkeypatch.setattr(api, "get_reliability", dict)
    monkeypatch.setitem(api._cache, "fetched_at", 0.0)  # empty cache for each test
    monkeypatch.setitem(api._cache, "points", [])
    return TestClient(api.app)


def test_health(client):
    response = client.get("/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok"}


def test_points_returns_all_points(client):
    assert len(client.get("/points").json()) == 3


def test_points_can_be_filtered_by_status(client):
    points = client.get("/points", params={"statut": "Disponible"}).json()
    assert [p["id_pdc"] for p in points] == ["FR*V75*B*01*1"]


def test_unknown_point_returns_404(client):
    assert client.get("/points/does-not-exist").status_code == 404


def test_stations_group_points_and_skip_points_without_location(client):
    stations = client.get("/stations").json()

    assert len(stations) == 1  # the planned charger has no location
    station = stations[0]
    assert station["adresse"] == "1 Rue Test 75008 Paris"
    assert (station["total"], station["available"], station["occupied"]) == (2, 1, 1)
    assert station["out_of_service"] == 0


def test_arrondissements(client):
    rows = client.get("/arrondissements").json()
    assert rows == [
        {"arrondissement": "08e Arrondissement", "free_points": 1, "total_points": 2}
    ]


def test_source_down_and_no_cache_returns_503(client, monkeypatch):
    def down():
        raise requests.ConnectionError("down")

    monkeypatch.setattr(api, "fetch_records", down)
    assert client.get("/stations").status_code == 503


def test_source_down_serves_last_known_data(client, monkeypatch):
    assert client.get("/stations").status_code == 200  # fills the cache

    def down():
        raise requests.ConnectionError("down")

    monkeypatch.setattr(api, "fetch_records", down)
    monkeypatch.setitem(api._cache, "fetched_at", 0.0)  # force a new fetch
    response = client.get("/stations")

    assert response.status_code == 200  # graceful degradation
    assert len(response.json()) == 1


def test_activity_without_database_returns_503(client, monkeypatch):
    monkeypatch.setattr(api, "DATABASE_URL", None)
    response = client.get("/stations/activity", params={"adresse": "anything"})
    assert response.status_code == 503


@pytest.fixture
def client_with_specs(client, monkeypatch):
    """Same client, with power and connectors for the two located points."""
    specs = {
        "FR*V75*B*01*1": api.Spec(power_kw=50, connectors=["CCS", "CHAdeMO", "Type 2"]),
        "FR*V75*B*01*2": api.Spec(power_kw=7, connectors=["Domestic", "Type 2"]),
    }
    monkeypatch.setattr(api, "get_specs", lambda: specs)
    return client


def test_stations_without_specs_have_no_power_info(client):
    station = client.get("/stations").json()[0]
    assert station["max_power_kw"] is None
    assert station["connectors"] == []
    assert station["fast_total"] == 0


def test_stations_show_power_connectors_and_fast_points(client_with_specs):
    station = client_with_specs.get("/stations").json()[0]
    assert station["max_power_kw"] == 50
    assert station["connectors"] == ["CCS", "CHAdeMO", "Domestic", "Type 2"]
    assert (station["fast_total"], station["fast_available"]) == (1, 1)


def test_connector_filter_counts_only_matching_points(client_with_specs):
    stations = client_with_specs.get("/stations", params={"connector": "CCS"}).json()
    assert len(stations) == 1
    assert (stations[0]["total"], stations[0]["available"]) == (1, 1)


def test_several_connectors_keep_points_with_any_of_them(client_with_specs):
    # Point 1 has CCS, point 2 has Domestic: both count
    stations = client_with_specs.get(
        "/stations", params=[("connector", "CCS"), ("connector", "Domestic")]
    ).json()
    assert (stations[0]["total"], stations[0]["available"]) == (2, 1)


def test_several_connectors_still_leave_out_points_with_none_of_them(client_with_specs):
    # Only point 1 has CHAdeMO, and neither point has Type 3
    stations = client_with_specs.get(
        "/stations", params=[("connector", "CHAdeMO"), ("connector", "Type 3")]
    ).json()
    assert (stations[0]["total"], stations[0]["occupied"]) == (1, 0)


def test_one_unknown_connector_among_several_is_rejected(client_with_specs):
    response = client_with_specs.get(
        "/stations", params=[("connector", "CCS"), ("connector", "Tesla")]
    )
    assert response.status_code == 422


def test_power_filter_can_exclude_every_station(client_with_specs):
    assert client_with_specs.get("/stations", params={"min_power": 100}).json() == []


def test_unknown_connector_is_rejected(client_with_specs):
    response = client_with_specs.get("/stations", params={"connector": "Tesla"})
    assert response.status_code == 422


@pytest.mark.parametrize(
    ("share", "label"),
    [
        (None, None),
        (0.0, "reliable"),
        (0.04, "reliable"),
        (0.10, "sometimes"),
        (0.5, "often"),
    ],
)
def test_reliability_labels(share, label):
    assert api.reliability_label(share) == label


def test_stations_show_reliability(client, monkeypatch):
    monkeypatch.setattr(
        api, "get_reliability", lambda: {"1 Rue Test 75008 Paris": 0.25}
    )
    station = client.get("/stations").json()[0]
    assert station["out_of_service_share"] == 0.25
    assert station["reliability"] == "often"


def test_profile_without_database_returns_503(client, monkeypatch):
    monkeypatch.setattr(api, "DATABASE_URL", None)
    response = client.get("/stations/profile", params={"adresse": "anything"})
    assert response.status_code == 503


@pytest.fixture
def forecast_client(client, monkeypatch):
    """The API client, with no database tables (empty) for forecasts."""
    monkeypatch.setattr(
        api,
        "get_last_changes",
        lambda: pd.DataFrame(columns=["id_pdc", "statut", "since"]),
    )
    monkeypatch.setattr(
        api,
        "get_habits",
        lambda: pd.DataFrame(
            columns=["adresse_station", "is_weekend", "hour", "station_free_rate"]
        ),
    )
    return client


def test_forecast_without_a_trained_model_returns_503(forecast_client, monkeypatch):
    monkeypatch.setattr(api, "get_model", lambda: None)
    assert forecast_client.get("/forecast").status_code == 503


def test_forecast_gives_one_probability_per_station(forecast_client, monkeypatch):
    class FakeModel:
        def predict(self, x):
            return [0.8] * len(x)

    info = {"features": ["n_free"], "categories": {"arrondissement": []}}
    monkeypatch.setattr(api, "get_model", lambda: (FakeModel(), info))

    response = forecast_client.get("/forecast", params={"horizon": 60})
    assert response.status_code == 200
    assert response.json() == [
        {"adresse": "1 Rue Test 75008 Paris", "horizon_min": 60, "p_free": 0.8}
    ]


def test_forecast_rejects_other_horizons(forecast_client):
    assert forecast_client.get("/forecast", params={"horizon": 45}).status_code == 422


@pytest.fixture
def fresh_model_state(monkeypatch):
    """Forget any model loaded by an earlier test."""
    monkeypatch.setattr(
        api, "_model", {"value": None, "version": None, "checked_at": 0.0}
    )


def test_model_comes_from_the_database_when_there_is_one(
    fresh_model_state, monkeypatch
):
    from_db = ("model", {"trained_at": "2026-12-18T03:20:00Z"})
    monkeypatch.setattr(
        api, "newest_model_from_db", lambda: ("2026-12-18 03:20:00+00", from_db)
    )
    monkeypatch.setattr(api, "load_model", lambda: ("local", {}))
    assert api.get_model() == from_db


def test_model_falls_back_to_the_local_file_without_database(
    fresh_model_state, monkeypatch
):
    local = ("local model", {"trained_at": "2026-12-17T10:00:00Z"})
    monkeypatch.setattr(api, "newest_model_from_db", lambda: (None, None))
    monkeypatch.setattr(api, "load_model", lambda: local)
    assert api.get_model() == local
    assert api._model["version"] == "local file"


def test_model_is_checked_at_most_once_an_hour(fresh_model_state, monkeypatch):
    calls = []

    def newest():
        calls.append(1)
        return None, None

    monkeypatch.setattr(api, "newest_model_from_db", newest)
    monkeypatch.setattr(api, "load_model", lambda: None)
    api.get_model()
    api.get_model()
    assert len(calls) == 1


def test_model_summary_endpoint(client, fresh_model_state, monkeypatch):
    info = {
        "trained_at": "2026-12-18T03:20:00Z",
        "data_until": "2026-12-18 03:00:00+00:00",
        "evaluation": {
            "test_from": "2026-12-11 13:30:00+00:00",
            "test_until": "2026-12-18 03:00:00+00:00",
            "brier": 0.0411,
            "auc_full_now": 0.7193,
        },
    }
    monkeypatch.setattr(api, "newest_model_from_db", lambda: ("v1", ("m", info)))
    body = client.get("/model").json()
    assert body["source"] == "database"
    assert body["brier"] == 0.0411
    assert body["trained_at"] == "2026-12-18T03:20:00Z"


# Monitoring


def iso(dt):
    return dt.strftime("%Y-%m-%dT%H:%M:%SZ")


@pytest.fixture
def monitoring_client(client, monkeypatch):
    """A client with an empty monitoring cache and a model trained 3 hours ago."""
    monkeypatch.setitem(api._monitoring_cache, "fetched_at", 0.0)
    trained = datetime.now(UTC) - timedelta(hours=3)
    info = {
        "trained_at": iso(trained),
        "evaluation": {"brier": 0.05, "auc_full_now": 0.8},
    }
    monkeypatch.setattr(api, "get_model", lambda: ("model", info))
    monkeypatch.setitem(api._model, "version", "v1")
    return client


def fake_rows(run_age_minutes=10):
    now = datetime.now(UTC)
    runs = (now - timedelta(minutes=run_age_minutes), None, 2000, 288, 5400)
    history = [  # newest first, as the query returns them
        (
            now - timedelta(hours=3),
            now,
            900_000,
            250,
            0.050,
            0.081,
            0.120,
            float("nan"),
            0.79,
        ),
        (now - timedelta(days=1), now, 850_000, 240, 0.053, 0.082, 0.121, 0.81, 0.78),
    ]
    return runs, history


def test_monitoring_without_database(monitoring_client, monkeypatch):
    monkeypatch.setattr(api, "DATABASE_URL", None)
    body = monitoring_client.get("/monitoring").json()

    assert body["alerts"] == []
    assert body["data"] is None and body["history"] == []
    assert body["model"]["stale"] is False and body["model"]["source"] == "database"
    assert body["live"] == {
        "ok": True,
        "n_points": 3,
        "age_seconds": body["live"]["age_seconds"],
    }


def test_monitoring_healthy_pipeline(monitoring_client, monkeypatch):
    monkeypatch.setattr(api, "DATABASE_URL", "postgres://test")
    monkeypatch.setattr(api, "read_monitoring_rows", lambda: fake_rows())
    body = monitoring_client.get("/monitoring").json()

    assert body["alerts"] == []
    assert body["data"]["stale"] is False
    assert body["data"]["new_events_last_24h"] == 5400
    history = body["history"]
    assert history[0]["n_trees"] == 240  # oldest first, for the chart
    assert history[1]["auc_full_now"] is None  # NaN in the database becomes null


def test_monitoring_raises_alerts_for_an_old_model_and_old_data(
    monitoring_client, monkeypatch
):
    old = {"trained_at": iso(datetime.now(UTC) - timedelta(hours=40)), "evaluation": {}}
    monkeypatch.setattr(api, "get_model", lambda: ("model", old))
    monkeypatch.setattr(api, "DATABASE_URL", "postgres://test")
    monkeypatch.setattr(
        api, "read_monitoring_rows", lambda: fake_rows(run_age_minutes=180)
    )

    assert monitoring_client.get("/monitoring").json()["alerts"] == [
        "model_stale",
        "data_stale",
    ]


def test_monitoring_reports_a_missing_model_and_an_unreachable_database(
    monitoring_client, monkeypatch
):
    monkeypatch.setattr(api, "get_model", lambda: None)
    monkeypatch.setattr(api, "DATABASE_URL", "postgres://test")
    monkeypatch.setattr(api, "read_monitoring_rows", lambda: None)
    body = monitoring_client.get("/monitoring").json()

    assert body["alerts"] == ["no_model", "database_down"]
    assert body["model"] is None


def test_monitoring_reports_the_live_feed_down(monitoring_client, monkeypatch):
    def down():
        raise requests.ConnectionError("down")

    monkeypatch.setattr(api, "fetch_records", down)
    monkeypatch.setattr(api, "DATABASE_URL", None)
    body = monitoring_client.get("/monitoring").json()

    assert body["alerts"] == ["live_down"]
    assert body["live"]["ok"] is False
