"""The shapes of the data the API sends back (its contract with the frontend).

FastAPI checks every response against these models, and they appear in the
automatic documentation at /docs.
"""

from typing import Literal

from pydantic import BaseModel

Connector = Literal["Type 2", "CCS", "CHAdeMO", "Type 3", "Domestic"]


class Point(BaseModel):
    id_pdc: str
    statut: str
    last_updated: str
    adresse_station: str | None = None
    arrondissement: str | None = None
    lat: float | None = None
    lon: float | None = None


class ArrondissementStats(BaseModel):
    arrondissement: str
    free_points: int
    total_points: int


class Spec(BaseModel):
    power_kw: float | None = None
    connectors: list[str] = []


class Station(BaseModel):
    adresse: str
    arrondissement: str | None = None
    lat: float
    lon: float
    total: int
    available: int
    occupied: int
    out_of_service: int
    max_power_kw: float | None = None  # None: no static info for this station
    connectors: list[str] = []
    fast_total: int = 0  # points of 43 kW or more
    fast_available: int = 0
    out_of_service_share: float | None = None  # last 7 days; None: no history
    reliability: Literal["reliable", "sometimes", "often"] | None = None


class HourlyAvailability(BaseModel):
    hour: int
    p_free: float  # chance of at least one free charger (0 to 1)
    n_obs: int  # number of 15-minute moments behind this value


class StationProfile(BaseModel):
    adresse: str
    weekday: list[HourlyAvailability]
    weekend: list[HourlyAvailability]


class HourlyActivity(BaseModel):
    hour: int
    avg_arrivals: float


class StationForecast(BaseModel):
    """Chance of finding a free charger at a station when the driver arrives."""

    adresse: str
    horizon_min: int  # minutes from now: 15, 30 or 60
    p_free: float  # between 0 and 1


class ModelSummary(BaseModel):
    """The forecast model in use: when it was trained and how good it is."""

    trained_at: str
    data_until: str | None
    source: str  # "database" (nightly training) or "local file" (models/)
    test_from: str | None  # evaluation period (days the model had not seen)
    test_until: str | None
    brier: float | None  # average squared error on that period (lower is better)
    auc_full_now: float | None


class ModelHealth(BaseModel):
    """The model the API is using right now, and whether it is too old."""

    trained_at: str
    age_hours: float
    stale: bool  # older than the limit: a nightly training was probably missed
    source: str  # "database" or "local file"
    data_until: str | None
    brier: float | None
    auc_full_now: float | None


class DataHealth(BaseModel):
    """How fresh the collected data in Postgres is."""

    last_run_at: str | None  # newest collector run loaded into the database
    age_minutes: float | None
    stale: bool  # no new data for too long: the collect or load job is stuck
    last_run_error: str | None
    points_in_last_run: int | None
    runs_last_24h: int
    new_events_last_24h: int  # status changes recorded in the last 24 hours


class LiveHealth(BaseModel):
    """Whether the live Belib' feed answers."""

    ok: bool
    n_points: int
    age_seconds: float | None  # how old the live data the API serves is


class ModelVersionScores(BaseModel):
    """Scores of one nightly training, on days its evaluation model had not seen.

    LightGBM next to the two simple rules, so the gain over them can be drawn.
    """

    trained_at: str
    data_until: str | None
    final_rows: int | None
    n_trees: int | None
    brier_lightgbm: float | None
    brier_history: float | None
    brier_same_as_now: float | None
    auc_full_now: float | None
    auc_free_now: float | None


Alert = Literal["no_model", "model_stale", "data_stale", "database_down", "live_down"]


class Monitoring(BaseModel):
    """Everything the monitoring page shows, in one response."""

    checked_at: str
    alerts: list[Alert]
    model: ModelHealth | None
    data: DataHealth | None  # None when the database is not configured or down
    live: LiveHealth
    history: list[ModelVersionScores]  # oldest first
