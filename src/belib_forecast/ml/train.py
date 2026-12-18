"""Train the arrival model: chance of a free charger in 15, 30 or 60 minutes.

Usage:
    uv run belib-train ~/projects/belib-data
    uv run belib-train ~/projects/belib-data --publish  # also store it in Postgres

What it does, step by step:
1. builds the training table for 3 arrival times (15, 30, 60 minutes),
2. splits it by time (train on the past, test on the most recent days),
3. scores two simple baselines and a LightGBM model on the test period,
4. trains the production model on ALL the data with the same method,
5. records everything in MLflow, saves the model in models/, and with
   --publish stores it with its scores in Postgres for the deployed API.

One model covers all three arrival times: `horizon_min` is one of its inputs,
so it learns how the answer changes when the driver arrives later.
"""

import argparse
import json
import time
from datetime import UTC, datetime
from pathlib import Path

import lightgbm as lgb
import numpy as np
import pandas as pd
from sklearn.metrics import brier_score_loss, log_loss, roc_auc_score

from belib_forecast.config import MODELS_DIR, PROJECT, TZ
from belib_forecast.db import connect, create_tables
from belib_forecast.features import (
    HABIT_KEYS,
    build_dataset,
    daily_free_counts,
    load_data,
)
from belib_forecast.ml.model_store import publish, version_row

HORIZONS = [15, 30, 60]  # arrival times offered to drivers, in minutes

FEATURES = [
    "horizon_min",  # when the driver arrives: 15, 30 or 60 minutes from now
    "n_points",
    "n_working",
    "n_free",
    "n_busy",
    "share_free",
    "busy_minutes_min",
    "busy_minutes_mean",
    "busy_minutes_max",
    "minute_of_day",  # replaces `hour` (same information, more precise)
    "day_of_week",
    "is_weekend",
    "arrondissement",
    "station_free_rate",
]

PARAMS = {
    "n_estimators": 1000,  # upper limit: early stopping picks the right number
    "learning_rate": 0.05,
    "num_leaves": 63,
    "min_child_samples": 200,
    "subsample": 0.8,
    "subsample_freq": 1,
    "colsample_bytree": 0.8,
    "random_state": 0,
    "verbose": -1,
}


# 1. Data
def multi_horizon_dataset(
    events: pd.DataFrame, points: pd.DataFrame, runs: pd.DataFrame
) -> pd.DataFrame:
    """One table for all arrival times.

    The same station and moment appear once per horizon, with `horizon_min`
    telling the model how far ahead the answer is.
    """
    parts = []
    for h in HORIZONS:
        part = build_dataset(events, points, runs, freq="15min", horizon=f"{h}min")
        part["horizon_min"] = h
        parts.append(part)
    df = pd.concat(parts, ignore_index=True)
    df["is_weekend"] = df["is_weekend"].astype(int)
    df["arrondissement"] = df["arrondissement"].astype("category")
    return df


def add_station_habits(df: pd.DataFrame) -> pd.DataFrame:
    """Add `station_free_rate`: the station's usual chance of a free charger,
    learned only from the days BEFORE each row's day.

    WHAT IT DOES
        For every station, weekday or weekend, and hour, it counts on each day
        how many moments had at least one free point. Each row then gets the rate
        over all the previous days, never its own day or later ones.

    EXAMPLE
        Row: 12 Rue X, Wednesday 18:15.
        Weekdays before Wednesday at 18 h: free in 30 of 40 moments -> 0.75.
        Wednesday itself (and anything after) is not used.
        On the first day a station is seen, there is no past: the value is empty.

    WHY "PREVIOUS DAYS ONLY"
        This is exactly what the live app will know: the habits computed from
        the past. A training row must not get a habit that already contains its
        own moment and its own answer, or the model learns to trust a number that
        will be much less accurate in real use.

    WHAT IT RETURNS
        The same rows, same order and index, with one more column.
    """
    daily = daily_free_counts(df)
    # Running totals per station/day type/hour, minus the current day = the past
    totals = daily.groupby(HABIT_KEYS)[["free", "n"]].cumsum()
    past_free = totals["free"] - daily["free"]
    past_n = totals["n"] - daily["n"]
    daily["station_free_rate"] = (past_free / past_n).where(past_n > 0)

    out = df.assign(
        hour=df["minute_of_day"] // 60,
        day=df["time"].dt.tz_convert(TZ).dt.date,
    ).merge(
        daily[[*HABIT_KEYS, "day", "station_free_rate"]],
        on=[*HABIT_KEYS, "day"],
        how="left",
    )
    out.index = df.index
    return out.drop(columns=["hour", "day"])


def time_split(
    df: pd.DataFrame, test_share: float = 0.3
) -> tuple[pd.DataFrame, pd.DataFrame, pd.Timestamp]:
    """Train on the past, test on the most recent part of the period.

    A training row is kept only if its answer (time + horizon) is known before
    the cutoff, so no training target ever looks into the test period.
    """
    start, end = df["time"].min(), df["time"].max()
    cutoff = start + (end - start) * (1 - test_share)
    answer_time = df["time"] + pd.to_timedelta(df["horizon_min"], unit="min")
    train = df[answer_time <= cutoff]
    test = df[df["time"] >= cutoff]
    return train, test, cutoff


# 2. Baselines
def baseline_same_as_now(df: pd.DataFrame) -> np.ndarray:
    """'When you arrive, it will be like now': 1 if a point is free now, else 0."""
    return (df["n_free"] > 0).astype(float).to_numpy()


def baseline_history(train: pd.DataFrame, df: pd.DataFrame) -> np.ndarray:
    """Historical rate for the same situation, learned on train only.

    Situation = number of free points now (0, 1, 2, 3+), hour and horizon.
    Example: on train, when a station had 0 free points at 12 h, a point was
    free 30 minutes later 28% of the time -> predict 0.28 in that situation.
    """

    def keys(d):
        return pd.DataFrame(
            {
                "n_free": d["n_free"].clip(upper=3),
                "hour": d["minute_of_day"] // 60,
                "horizon_min": d["horizon_min"],
            }
        )

    k_train = keys(train)
    rates = train.groupby([k_train[c] for c in k_train])["target"].mean()
    k = keys(df)
    index = pd.MultiIndex.from_frame(k)
    p = rates.reindex(index).to_numpy()
    # A situation never seen on train: fall back to the overall rate
    return np.where(np.isnan(p), train["target"].mean(), p)


# 3. Model
def train_model(train: pd.DataFrame) -> lgb.LGBMClassifier:
    """LightGBM, with the last 15% of train used to decide when to stop."""
    fit, valid, _ = time_split(train, test_share=0.15)
    model = lgb.LGBMClassifier(**PARAMS)
    model.fit(
        fit[FEATURES],
        fit["target"],
        eval_X=valid[FEATURES],
        eval_y=valid["target"],
        eval_metric="binary_logloss",
        callbacks=[lgb.early_stopping(50, verbose=False)],
    )
    return model


def train_final_model(df: pd.DataFrame, n_trees: int) -> lgb.LGBMClassifier:
    """The production model: the same method, trained on ALL the data.

    WHY
        The evaluation model learned from the first 70% of the days only, so it
        has never seen the most recent ones. Once the evaluation has shown that
        the method works, the same method is trained again on everything, and
        that model is the one the API uses.

    THE NUMBER OF TREES
        With all the data used for training, there is no validation period left
        for early stopping, so the number of trees found during the evaluation
        is reused.
    """
    model = lgb.LGBMClassifier(**{**PARAMS, "n_estimators": n_trees})
    model.fit(df[FEATURES], df["target"])
    return model


# 4. Evaluation
def evaluate(df: pd.DataFrame, p: np.ndarray, name: str) -> pd.DataFrame:
    """Scores for one set of predictions, overall and per horizon.

    - brier: average squared error of the probability (lower is better).
      Works for every predictor, including the 0/1 "same as now".
    - log_loss: punishes confident mistakes hard (lower is better).
    - auc_full_now: among stations FULL now, how well the predictions rank
      the ones that will free up above the ones that won't (0.5 = random, 1 = perfect).
    - auc_free_now: among stations with a free point now, how well the
      predictions spot the ones that will become full.
    """
    rows = []
    groups = [("all", df.index)] + [
        (f"{h} min", df.index[df["horizon_min"] == h])
        for h in HORIZONS
        if (df["horizon_min"] == h).any()  # skip a horizon with no rows
    ]
    p = pd.Series(p, index=df.index)
    for label, idx in groups:
        y, q = df.loc[idx, "target"].astype(int), p.loc[idx].clip(1e-6, 1 - 1e-6)
        full = df.loc[idx, "n_free"] == 0
        row = {
            "predictor": name,
            "horizon": label,
            "brier": brier_score_loss(y, q),
            "log_loss": log_loss(y, q, labels=[0, 1]),
            "accuracy": ((q >= 0.5).astype(int) == y).mean(),
            "auc_full_now": _auc(y[full], q[full]),
            "auc_free_now": _auc(1 - y[~full], 1 - q[~full]),
        }
        rows.append(row)
    return pd.DataFrame(rows)


def _auc(y: pd.Series, q: pd.Series) -> float:
    """ROC AUC, or NaN when only one class is present (AUC undefined)."""
    return roc_auc_score(y, q) if y.nunique() == 2 else float("nan")


# 5. Saving and tracking
def save_model(model: lgb.LGBMClassifier, info: dict) -> Path:
    """Save the model and a small description next to it, in models/."""
    MODELS_DIR.mkdir(exist_ok=True)
    path = MODELS_DIR / "arrival_model.txt"
    model.booster_.save_model(str(path))
    (MODELS_DIR / "arrival_model.json").write_text(json.dumps(info, indent=2) + "\n")
    return path


def publish_model(model: lgb.LGBMClassifier, info: dict, results: pd.DataFrame) -> None:
    """Store the production model and its scores in Postgres (`model_versions`).

    This is how the deployed API gets the newest model, and where the quality
    chart finds the scores of every night. Only done with --publish, so a
    local experiment never replaces the model used by drivers.
    """
    row = version_row(info, results, model.booster_.model_to_string())
    with connect() as conn, conn.cursor() as cur:
        create_tables(cur)
        publish(cur, row)
    print(f"Model published to the database (trained at {info['trained_at']})")


def log_to_mlflow(info: dict, results: pd.DataFrame, importance: pd.DataFrame) -> None:
    """Record parameters, scores and files of this training run in MLflow.

    Skipped when MLflow is not installed: it is a development tool, absent from
    the nightly job on GitHub Actions (which stores its scores in Postgres).
    """
    try:
        import mlflow  # only needed for training, not for the API
    except ImportError:
        print("MLflow not installed: run not recorded in MLflow")
        return

    mlflow.set_tracking_uri(f"sqlite:///{PROJECT / 'mlflow.db'}")
    mlflow.set_experiment("arrival-model")
    with mlflow.start_run(run_name=info["trained_at"]):
        mlflow.log_params(
            {
                **{k: v for k, v in PARAMS.items() if k != "verbose"},
                "best_iteration": info["best_iteration"],
                "features": ",".join(FEATURES),
                "horizons": ",".join(map(str, HORIZONS)),
                "train_rows": info["train_rows"],
                "test_rows": info["test_rows"],
                "cutoff": info["cutoff"],
                "final_rows": info["final_rows"],
                "data_until": info["data_until"],
            }
        )
        for r in results.itertuples():
            prefix = f"{r.predictor}.{r.horizon.replace(' ', '')}"
            for metric in [
                "brier",
                "log_loss",
                "accuracy",
                "auc_full_now",
                "auc_free_now",
            ]:
                value = getattr(r, metric)
                if not np.isnan(value):
                    mlflow.log_metric(f"{prefix}.{metric}", float(value))
        results.to_csv(MODELS_DIR / "evaluation.csv", index=False)
        importance.to_csv(MODELS_DIR / "feature_importance.csv", index=False)
        for name in [
            "evaluation.csv",
            "feature_importance.csv",
            "arrival_model.txt",
            "arrival_model.json",
        ]:
            mlflow.log_artifact(str(MODELS_DIR / name))


def main(data_dir: Path, publish_to_db: bool = False) -> None:
    started = time.perf_counter()
    print("Building the dataset for 15, 30 and 60 minutes...")
    df = multi_horizon_dataset(*load_data(data_dir))
    df = add_station_habits(df)  # past days only, so safe before the split
    train, test, cutoff = time_split(df)
    print(f"Train: {len(train):,} rows · Test: {len(test):,} rows · cutoff {cutoff}")
    print(f"  dataset built in {time.perf_counter() - started:.0f} s")

    print("Training LightGBM...")
    step = time.perf_counter()
    model = train_model(train)
    print(
        f"  trained in {time.perf_counter() - step:.0f} s "
        f"({model.best_iteration_} trees kept by early stopping)"
    )

    results = pd.concat(
        [
            evaluate(test, baseline_same_as_now(test), "same_as_now"),
            evaluate(test, baseline_history(train, test), "history"),
            evaluate(test, model.predict_proba(test[FEATURES])[:, 1], "lightgbm"),
        ],
        ignore_index=True,
    )
    importance = (
        pd.DataFrame(
            {
                "feature": FEATURES,
                "gain": model.booster_.feature_importance(importance_type="gain"),
            }
        )
        .sort_values("gain", ascending=False)
        .assign(share=lambda d: d["gain"] / d["gain"].sum())
    )

    n_trees = int(model.best_iteration_ or PARAMS["n_estimators"])
    print(f"Training the production model on all {len(df):,} rows ({n_trees} trees)...")
    step = time.perf_counter()
    final = train_final_model(df, n_trees)
    print(f"  trained in {time.perf_counter() - step:.0f} s")

    lgbm_all = results[
        (results["predictor"] == "lightgbm") & (results["horizon"] == "all")
    ].iloc[0]
    info = {
        "trained_at": datetime.now(UTC).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "features": FEATURES,
        "horizons": HORIZONS,
        "categories": {"arrondissement": list(df["arrondissement"].cat.categories)},
        "best_iteration": n_trees,
        "train_rows": len(train),
        "test_rows": len(test),
        "cutoff": str(cutoff),
        # The saved model is the production one, trained on everything
        "trained_on": "all data",
        "final_rows": len(df),
        "data_until": str(df["time"].max()),
        # How good the method is: scores of the evaluation model on unseen days
        "evaluation": {
            "test_from": str(cutoff),
            "test_until": str(test["time"].max()),
            "brier": round(float(lgbm_all["brier"]), 4),
            "auc_full_now": round(float(lgbm_all["auc_full_now"]), 4),
            "auc_free_now": round(float(lgbm_all["auc_free_now"]), 4),
        },
    }
    save_model(final, info)
    log_to_mlflow(info, results, importance)
    if publish_to_db:
        publish_model(final, info, results)

    pd.set_option("display.width", 140)
    print("\nScores of the evaluation model on the test period")
    print("(brier, log_loss: lower is better · accuracy, AUC: higher is better)")
    print(results.round(4).to_string(index=False))
    print("\nFeature importance (share of total gain):")
    print(importance[["feature", "share"]].round(3).to_string(index=False))


def cli() -> None:
    """Command line: `belib-train data_dir [--publish]`."""
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("data_dir", type=Path, help="folder of the `data` branch")
    parser.add_argument(
        "--publish",
        action="store_true",
        help="store the model and its scores in Postgres for the deployed API",
    )
    args = parser.parse_args()
    main(args.data_dir.expanduser(), publish_to_db=args.publish)


if __name__ == "__main__":
    cli()
