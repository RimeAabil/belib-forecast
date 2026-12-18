"""Tests for the training helpers: time split, baselines and scores."""

import numpy as np
import pandas as pd
import pytest

from belib_forecast.ml.train import (
    add_station_habits,
    baseline_history,
    baseline_same_as_now,
    evaluate,
    time_split,
    train_final_model,
)


@pytest.fixture
def df():
    """10 hours of rows every 15 minutes, for horizons 15 and 60 minutes."""
    times = pd.date_range("2026-12-01T08:00Z", periods=40, freq="15min")
    rows = []
    for h in (15, 60):
        for i, t in enumerate(times):
            rows.append(
                {
                    "time": t,
                    "horizon_min": h,
                    "n_free": i % 3,  # 0, 1, 2, 0, 1, 2...
                    "minute_of_day": t.hour * 60 + t.minute,
                    "target": i % 3 != 0,
                }
            )
    return pd.DataFrame(rows)


def test_no_training_answer_falls_in_the_test_period(df):
    train, test, cutoff = time_split(df, test_share=0.3)
    answer_time = train["time"] + pd.to_timedelta(train["horizon_min"], unit="min")
    assert (answer_time <= cutoff).all()
    assert (test["time"] >= cutoff).all()
    # longer horizons lose more training rows near the cutoff
    assert (train["horizon_min"] == 60).sum() < (train["horizon_min"] == 15).sum()


def test_same_as_now_baseline():
    d = pd.DataFrame({"n_free": [0, 1, 4]})
    assert baseline_same_as_now(d).tolist() == [0.0, 1.0, 1.0]


def test_history_baseline_uses_rates_seen_on_train(df):
    train, _, _ = time_split(df, test_share=0.3)
    p = baseline_history(train, train)
    assert len(p) == len(train)
    assert ((p >= 0) & (p <= 1)).all()
    # in this data, 0 free points now always means not free later
    assert (p[train["n_free"].to_numpy() == 0] == 0).all()
    assert (p[train["n_free"].to_numpy() > 0] == 1).all()


def test_history_baseline_falls_back_on_unseen_situations(df):
    train = df[df["minute_of_day"] < 12 * 60]
    unseen = df[df["minute_of_day"] >= 15 * 60]  # hours never seen on train
    p = baseline_history(train, unseen)
    assert np.allclose(p, train["target"].mean())


def test_perfect_predictions_get_perfect_scores(df):
    scores = evaluate(df, df["target"].astype(float).to_numpy(), "perfect")
    overall = scores[scores["horizon"] == "all"].iloc[0]
    assert overall["brier"] < 1e-6
    assert overall["accuracy"] == 1.0
    assert set(scores["horizon"]) == {"all", "15 min", "60 min"}  # no 30 min rows


def test_station_habits_only_use_previous_days():
    # Station A, weekdays at 18:00 Paris time (17:00 UTC), three days in a row:
    # free on day 1, full on day 2, free on day 3. Each moment appears for 2 horizons.
    times = pd.to_datetime(
        ["2026-12-01T17:00Z", "2026-12-02T17:00Z", "2026-12-03T17:00Z"]
    ).repeat(2)
    df = pd.DataFrame(
        {
            "adresse_station": "A",
            "time": times,
            "horizon_min": [15, 60] * 3,
            "minute_of_day": 18 * 60,
            "is_weekend": 0,
            "n_free": [1, 1, 0, 0, 1, 1],
        },
        index=range(100, 106),
    )
    out = add_station_habits(df)
    rate = out["station_free_rate"]
    assert list(out.index) == list(range(100, 106))  # same rows, same order
    assert rate.iloc[:2].isna().all()  # day 1: no past
    assert (rate.iloc[2:4] == 1.0).all()  # day 2 sees only day 1 (free)
    assert (rate.iloc[4:6] == 0.5).all()  # day 3 sees days 1-2, not itself
    assert "hour" not in out.columns and "day" not in out.columns


def test_station_habits_keep_weekdays_and_weekends_apart():
    df = pd.DataFrame(
        {
            "adresse_station": "A",
            # Fri 4 Dec (weekday, full), Sat 5 Dec (weekend), at 18:00 Paris
            "time": pd.to_datetime(["2026-12-04T17:00Z", "2026-12-05T17:00Z"]),
            "horizon_min": 15,
            "minute_of_day": 18 * 60,
            "is_weekend": [0, 1],
            "n_free": [0, 3],
        }
    )
    out = add_station_habits(df)
    assert out["station_free_rate"].isna().all()  # Saturday ignores Friday


def test_final_model_uses_all_rows_and_the_given_number_of_trees(df, monkeypatch):
    import belib_forecast.ml.train as train_module

    monkeypatch.setattr(train_module, "FEATURES", ["n_free", "minute_of_day"])
    model = train_final_model(df, n_trees=7)
    assert model.get_params()["n_estimators"] == 7  # no early stopping
    assert model.n_features_in_ == 2
    p = model.predict_proba(df[["n_free", "minute_of_day"]])[:, 1]
    assert ((p >= 0) & (p <= 1)).all()
