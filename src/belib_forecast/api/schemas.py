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
