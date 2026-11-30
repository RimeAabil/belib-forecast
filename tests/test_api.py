"""Tests for the API, with the Paris API replaced by fake data."""

import pytest
import requests
from fastapi.testclient import TestClient

from belib_forecast import api


@pytest.fixture
def client(monkeypatch, fake_records):
    """An API client whose data source returns the fake records."""
    monkeypatch.setattr(api, "fetch_records", lambda: fake_records)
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
