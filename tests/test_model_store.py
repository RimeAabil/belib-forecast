"""Tests for storing models and their scores (no real database needed)."""

import json

import lightgbm as lgb
import numpy as np
import pandas as pd

from belib_forecast.ml.model_store import load_latest, version_row

INFO = {
    "trained_at": "2026-12-18T03:20:00Z",
    "data_until": "2026-12-18 03:00:00+00:00",
    "final_rows": 1000,
    "best_iteration": 5,
    "evaluation": {
        "test_from": "2026-12-11 13:30:00+00:00",
        "test_until": "2026-12-18 03:00:00+00:00",
    },
}


def results():
    """Scores as printed by belib-train: one row per predictor and horizon."""
    rows = []
    for name, brier in [
        ("same_as_now", 0.059),
        ("history", 0.043),
        ("lightgbm", 0.041),
    ]:
        for horizon in ["all", "15 min"]:
            rows.append(
                {
                    "predictor": name,
                    "horizon": horizon,
                    "brier": brier if horizon == "all" else 0.5,
                    "auc_full_now": 0.72 if name == "lightgbm" else 0.5,
                    "auc_free_now": 0.90 if name == "lightgbm" else 0.5,
                }
            )
    return pd.DataFrame(rows)


def test_version_row_keeps_the_overall_scores_of_all_three_predictors():
    row = version_row(INFO, results(), model_text="tree text")
    assert row["brier_lightgbm"] == 0.041
    assert row["brier_history"] == 0.043
    assert row["brier_same_as_now"] == 0.059  # not the 15-minute rows
    assert row["auc_full_now"] == 0.72
    assert row["n_trees"] == 5
    assert json.loads(row["info"])["trained_at"] == INFO["trained_at"]
    assert row["model"] == "tree text"


class FakeCursor:
    """Answers a SELECT with a fixed row, like a database would."""

    def __init__(self, row):
        self.row = row

    def execute(self, query, params=None):
        self.query = query

    def fetchone(self):
        return self.row


def tiny_model_text():
    rng = np.random.default_rng(0)
    x = rng.normal(size=(200, 2))
    y = (x[:, 0] > 0).astype(int)
    booster = lgb.train(
        {"objective": "binary", "verbose": -1}, lgb.Dataset(x, y), num_boost_round=3
    )
    return booster.model_to_string()


def test_load_latest_rebuilds_the_model_from_its_text():
    loaded = load_latest(FakeCursor((tiny_model_text(), INFO)))
    model, info = loaded
    assert info["trained_at"] == INFO["trained_at"]
    p = model.predict(np.array([[2.0, 0.0], [-2.0, 0.0]]))
    assert p[0] > p[1]  # the model still works after the round trip


def test_load_latest_accepts_info_stored_as_text_and_handles_no_model():
    model_text = tiny_model_text()
    _, info = load_latest(FakeCursor((model_text, json.dumps(INFO))))
    assert info["final_rows"] == 1000
    assert load_latest(FakeCursor(None)) is None
