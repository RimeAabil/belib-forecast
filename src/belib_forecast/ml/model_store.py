"""Keep trained models and their scores in Postgres, so the deployed API can use
the latest one and the monitoring page can show quality over time.

One row per training run (table `model_versions`): the evaluation scores, the
model's description, and the model itself. Scores are kept forever; the model
text is kept only for the most recent runs, to stay small.
"""

import json

import lightgbm as lgb
import pandas as pd

KEEP_MODELS = 7  # most recent models kept in full; older rows keep only scores

SCORE_COLUMNS = [
    "brier_lightgbm",
    "brier_history",
    "brier_same_as_now",
    "auc_full_now",
    "auc_free_now",
]


def version_row(info: dict, results: pd.DataFrame, model_text: str) -> dict:
    """Turn one training run into one row of `model_versions`.

    The scores are those of the evaluation model on unseen days ("all"
    horizons), for LightGBM and the two simple rules, so the gain over the
    rules can be drawn over time.
    """
    overall = results[results["horizon"] == "all"].set_index("predictor")
    return {
        "trained_at": info["trained_at"],
        "data_until": info["data_until"],
        "test_from": info["evaluation"]["test_from"],
        "test_until": info["evaluation"]["test_until"],
        "final_rows": info["final_rows"],
        "n_trees": info["best_iteration"],
        "brier_lightgbm": float(overall.loc["lightgbm", "brier"]),
        "brier_history": float(overall.loc["history", "brier"]),
        "brier_same_as_now": float(overall.loc["same_as_now", "brier"]),
        "auc_full_now": float(overall.loc["lightgbm", "auc_full_now"]),
        "auc_free_now": float(overall.loc["lightgbm", "auc_free_now"]),
        "info": json.dumps(info),
        "model": model_text,
    }


def publish(cur, row: dict) -> None:
    """Store a training run, then drop the model text of older runs.

    The scores of every run stay, for the chart of quality over time.
    """
    columns = list(row)
    cur.execute(
        f"INSERT INTO model_versions ({', '.join(columns)}) "
        f"VALUES ({', '.join('%(' + c + ')s' for c in columns)}) "
        "ON CONFLICT (trained_at) DO NOTHING",
        row,
    )
    cur.execute(
        """
        UPDATE model_versions SET model = NULL
        WHERE model IS NOT NULL AND trained_at NOT IN (
            SELECT trained_at FROM model_versions
            WHERE model IS NOT NULL
            ORDER BY trained_at DESC
            LIMIT %(keep)s
        )
        """,
        {"keep": KEEP_MODELS},
    )


def latest_trained_at(cur) -> str | None:
    """When the most recent stored model was trained (None if there is none)."""
    cur.execute("SELECT max(trained_at) FROM model_versions WHERE model IS NOT NULL")
    value = cur.fetchone()[0]
    return None if value is None else str(value)


def load_latest(cur) -> tuple[lgb.Booster, dict] | None:
    """The most recent stored model and its description (None if there is none)."""
    cur.execute(
        "SELECT model, info FROM model_versions WHERE model IS NOT NULL "
        "ORDER BY trained_at DESC LIMIT 1"
    )
    found = cur.fetchone()
    if found is None:
        return None
    model_text, info = found
    info = info if isinstance(info, dict) else json.loads(info)
    return lgb.Booster(model_str=model_text), info
