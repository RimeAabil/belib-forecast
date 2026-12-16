"""Live arrival forecasts: describe each station right now, exactly like the
training rows, then ask the model for the chance of a free charger.

The API calls these functions. They reuse the training code (`features.py`),
so the model receives the same kind of numbers it learned from.
"""

import json
from datetime import datetime

import lightgbm as lgb
import pandas as pd

from belib_forecast.config import MODELS_DIR
from belib_forecast.features import (
    HABIT_KEYS,
    clean_events,
    point_states,
    station_features,
)

MODEL_FILE = MODELS_DIR / "arrival_model.txt"
INFO_FILE = MODELS_DIR / "arrival_model.json"


def load_model() -> tuple[lgb.Booster, dict] | None:
    """Load the trained model and its description from models/.

    Returns None if no model has been trained yet, so the API can say so
    instead of crashing.
    """
    if not (MODEL_FILE.exists() and INFO_FILE.exists()):
        return None
    model = lgb.Booster(model_file=str(MODEL_FILE))
    info = json.loads(INFO_FILE.read_text())
    return model, info


def live_events(
    points: pd.DataFrame, last_change: pd.DataFrame, now: datetime
) -> pd.DataFrame:
    """Rebuild a tiny event history for each point, from two sources.

    WHAT IT DOES
        - From the hourly table: the point's status and when it REALLY started.
        - From the live data: the point's status right now.
        Both become events. The usual cleaning (clean_events) then removes the
        live one if the status is the same, so the true start is kept.

    EXAMPLE
        Table: busy since yesterday 20:00. Live: busy, last_updated 03:35 (the
        nightly update). Same status -> the live event is noise -> the car has
        been here since 20:00, as in training.
        Table: free since 08:00. Live: busy, last_updated 09:50. Different
        status -> a real change -> busy since 09:50.

    WHAT IT RETURNS
        Events in the collector's format: id_pdc, statut, last_updated,
        first_seen_at.
    """
    from_table = pd.DataFrame(
        {
            "id_pdc": last_change["id_pdc"],
            "statut": last_change["statut"],
            "last_updated": pd.to_datetime(last_change["since"], utc=True),
        }
    )
    from_table["first_seen_at"] = from_table["last_updated"]

    from_live = pd.DataFrame(
        {
            "id_pdc": points["id_pdc"],
            "statut": points["statut"],
            "last_updated": pd.to_datetime(points["last_updated"], utc=True),
            "first_seen_at": pd.Timestamp(now),  # we see it now
        }
    )
    # Skip an empty table (no database yet) and keep the same text types everywhere
    frames = [f for f in (from_table, from_live) if len(f)]
    events = pd.concat(frames, ignore_index=True)
    return events.astype({"id_pdc": "str", "statut": "str"})


def live_features(
    points: pd.DataFrame,
    last_change: pd.DataFrame,
    habits: pd.DataFrame,
    now: datetime,
) -> pd.DataFrame:
    """Describe every working station right now, with the training features.

    Uses the same functions as the training dataset (clean_events,
    point_states, station_features), then adds the station habits from the
    hourly table. Stations with no working point are left out: there is
    nothing to forecast.
    """
    ev = clean_events(live_events(points, last_change, now), points)
    times = pd.DatetimeIndex([pd.Timestamp(now)])
    states = point_states(ev, times, known_by="seen")
    feats = station_features(states, points)
    feats = feats[feats["n_working"] > 0].copy()

    feats["is_weekend"] = feats["is_weekend"].astype(int)
    feats["hour"] = feats["minute_of_day"] // 60
    # Same column types on both sides, even when the habits table is empty
    habits = habits[[*HABIT_KEYS, "station_free_rate"]].astype(
        {
            "adresse_station": "str",
            "is_weekend": "int64",
            "hour": "int64",
            "station_free_rate": "float64",
        }
    )
    feats = feats.merge(habits, on=HABIT_KEYS, how="left")
    return feats.drop(columns="hour")


def predict(
    model: lgb.Booster, info: dict, feats: pd.DataFrame, horizon_min: int
) -> pd.Series:
    """Chance of a free charger at each station, `horizon_min` minutes from now.

    The arrondissement is encoded with the categories saved at training time,
    so 75008 gets the same code as when the model learned; an arrondissement
    never seen in training is passed as unknown. Returns one
    probability per station, indexed by station address.
    """
    x = feats.assign(horizon_min=horizon_min)
    known = info["categories"]["arrondissement"]
    # An arrondissement never seen in training becomes "unknown" (empty)
    arr = x["arrondissement"].where(x["arrondissement"].isin(known))
    x["arrondissement"] = pd.Categorical(arr, categories=known)
    p = model.predict(x[info["features"]])
    return pd.Series(p, index=feats["adresse_station"].to_numpy(), name="p_free")
