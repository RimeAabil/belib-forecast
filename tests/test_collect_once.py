"""Tests for the collector: change detection, idempotency, error handling."""

import csv

import pytest
import requests

from belib_forecast import collect_once


def read(path):
    with path.open(newline="", encoding="utf-8") as f:
        return list(csv.DictReader(f))


def run_collector(monkeypatch, tmp_path, records):
    """Run the collector once with fake API data instead of the real API."""
    monkeypatch.setattr(collect_once, "fetch_records", lambda: records)
    collect_once.main(tmp_path)


def events_written(tmp_path):
    rows = []
    for f in sorted((tmp_path / "events").glob("*.csv")):
        rows.extend(read(f))
    return rows


def test_first_run_records_every_point(monkeypatch, tmp_path, fake_records):
    run_collector(monkeypatch, tmp_path, fake_records)

    assert len(events_written(tmp_path)) == 3
    runs = read(tmp_path / "runs.csv")
    assert runs[-1]["n_points"] == "3"
    assert runs[-1]["n_new_events"] == "3"
    assert runs[-1]["error"] == ""


def test_second_run_with_same_data_adds_nothing(monkeypatch, tmp_path, fake_records):
    run_collector(monkeypatch, tmp_path, fake_records)
    run_collector(monkeypatch, tmp_path, fake_records)

    assert len(events_written(tmp_path)) == 3  # idempotent: no duplicates
    assert read(tmp_path / "runs.csv")[-1]["n_new_events"] == "0"


def test_a_status_change_is_recorded_once(monkeypatch, tmp_path, fake_records):
    run_collector(monkeypatch, tmp_path, fake_records)

    changed = [dict(r) for r in fake_records]
    changed[1]["statut_pdc"] = "Occupé (en charge)"
    changed[1]["last_updated"] = "2026-11-28T10:20:00+00:00"
    run_collector(monkeypatch, tmp_path, changed)

    events = events_written(tmp_path)
    assert len(events) == 4
    assert events[-1]["id_pdc"] == "FR*V75*B*01*1"
    assert events[-1]["statut"] == "Occupé (en charge)"


def test_points_and_state_are_sorted_by_id(monkeypatch, tmp_path, fake_records):
    run_collector(monkeypatch, tmp_path, fake_records)

    for name in ["points.csv", "state/latest.csv"]:
        ids = [r["id_pdc"] for r in read(tmp_path / name)]
        assert ids == sorted(ids), name


def test_network_error_is_logged_not_raised(monkeypatch, tmp_path):
    def broken():
        raise requests.ConnectionError("Paris API unreachable")

    monkeypatch.setattr(collect_once, "fetch_records", broken)
    collect_once.main(tmp_path)  # must not crash

    run = read(tmp_path / "runs.csv")[-1]
    assert "unreachable" in run["error"]
    assert not (tmp_path / "events").exists()


def test_a_real_bug_is_not_hidden(monkeypatch, tmp_path):
    def buggy():
        raise KeyError("this is a bug in our code, not a network problem")

    monkeypatch.setattr(collect_once, "fetch_records", buggy)
    with pytest.raises(KeyError):
        collect_once.main(tmp_path)
