"""The web API: live station status, charger details and station statistics.

Run locally:
    uv run uvicorn belib_forecast.api.main:app --reload
"""

import math
import os
import time
from collections import Counter, defaultdict
from datetime import UTC, datetime
from typing import Annotated

import pandas as pd
import psycopg
import requests
from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware

from belib_forecast.api.schemas import (
    ArrondissementStats,
    Connector,
    DataHealth,
    HourlyActivity,
    HourlyAvailability,
    LiveHealth,
    ModelHealth,
    ModelSummary,
    ModelVersionScores,
    Monitoring,
    Point,
    Spec,
    Station,
    StationForecast,
    StationProfile,
)
from belib_forecast.db import database_url
from belib_forecast.ingest.collect import fetch_records
from belib_forecast.ml.model_store import latest_trained_at, load_latest
from belib_forecast.ml.predict import live_features, load_model, predict

# Read from .env locally; in production the platform sets the variables
DATABASE_URL = database_url(pooled=True)

app = FastAPI(title="Belib' Forecast API")

ALLOWED_ORIGINS = os.getenv(
    "CORS_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173"
).split(",")

# Allow only the local frontend (Vite dev server), and only read requests
app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_ORIGINS,
    allow_methods=["GET"],
    allow_headers=["*"],
)

CACHE_SECONDS = 60
_cache = {"fetched_at": 0.0, "points": []}

DB_CACHE_SECONDS = 3600  # specs and station stats change slowly: refresh hourly
_db_caches: dict[str, dict] = {}

# The forecast model: newest one from the database (checked every hour), or the
# local file in models/ when there is no database or no stored model yet
MODEL_CHECK_SECONDS = 3600
_model: dict = {"value": None, "version": None, "checked_at": 0.0}
FORECAST_HORIZONS = (15, 30, 60)  # minutes, as in training

FAST_KW = 43  # 43 and 50 kW points: fast DC charging

# Monitoring: when to raise an alert, and how often to ask the database
MODEL_STALE_HOURS = 36  # trained every night: older than this = a night was missed
DATA_STALE_MINUTES = 120  # loaded every hour: older than this = a job is stuck
MONITORING_CACHE_SECONDS = 60
HISTORY_LIMIT = 90  # nightly trainings shown on the chart (about 3 months)
_monitoring_cache: dict = {"fetched_at": 0.0, "rows": None}

# Connector column in Postgres -> name shown to drivers
CONNECTOR_NAMES = {
    "has_type2": "Type 2",
    "has_ccs": "CCS",
    "has_chademo": "CHAdeMO",
    "has_type3": "Type 3",
    "has_domestic": "Domestic",
}
# Average number of cars plugging in, per hour of the day (Paris time), at one
# station. An arrival = a real change to "Occupé (en charge)" (same-status noise
# is removed with LAG). Averaged over the number of days covered by the collector.
HOURLY_ACTIVITY_SQL = """
WITH changes AS (
    SELECT e.statut, e.last_updated,
           LAG(e.statut) OVER (PARTITION BY e.id_pdc ORDER BY e.last_updated) AS prev
    FROM events e
    JOIN points p USING (id_pdc)
    WHERE p.adresse_station = %(adresse)s
),
arrivals AS (
    SELECT EXTRACT(HOUR FROM last_updated AT TIME ZONE 'Europe/Paris') AS hour
    FROM changes
    WHERE prev IS NOT NULL AND prev <> statut AND statut = 'Occupé (en charge)'
),
period AS (
    SELECT GREATEST(EXTRACT(EPOCH FROM MAX(run_at) - MIN(run_at)) / 86400, 1) AS days
    FROM runs
)
SELECT h AS hour,
       ROUND((COUNT(a.hour) / (SELECT days FROM period))::numeric, 2)::float
           AS avg_arrivals
FROM generate_series(0, 23) AS h
LEFT JOIN arrivals a ON a.hour = h
GROUP BY h
ORDER BY h
"""


def to_point(r: dict) -> Point:
    coords = r.get("coordonneesxy") or {}
    return Point(
        id_pdc=r["id_pdc"],
        statut=r.get("statut_pdc") or "Inconnu",
        last_updated=r.get("last_updated") or "",
        adresse_station=r.get("adresse_station"),
        arrondissement=r.get("arrondissement"),
        lat=coords.get("lat"),
        lon=coords.get("lon"),
    )


def get_points() -> list[Point]:
    """Return the live points, calling the Belib' API at most once per minute."""
    if time.time() - _cache["fetched_at"] > CACHE_SECONDS:
        try:
            records = fetch_records()
        except (requests.RequestException, ValueError):
            if _cache["points"]:  # the source is down: serve the last known data
                return _cache["points"]
            raise HTTPException(
                status_code=503, detail="Belib' data source unavailable"
            ) from None
        _cache["points"] = [to_point(r) for r in records if r.get("id_pdc")]
        _cache["fetched_at"] = time.time()
    return _cache["points"]


def cached_rows(name: str, query: str) -> list[tuple] | None:
    """Run a query on Postgres and keep the result in memory for an hour.

    Returns None if the database is not configured. If the database is down,
    returns the last result kept (or None), so the map keeps working.
    """
    if not DATABASE_URL:
        return None
    cache = _db_caches.setdefault(name, {"fetched_at": 0.0, "rows": None})
    if time.time() - cache["fetched_at"] > DB_CACHE_SECONDS:
        try:
            with psycopg.connect(DATABASE_URL) as conn, conn.cursor() as cur:
                cur.execute(query)
                cache["rows"] = cur.fetchall()
                cache["fetched_at"] = time.time()
        except psycopg.Error:
            pass  # keep the last known rows
    return cache["rows"]


def get_specs() -> dict[str, Spec]:
    """Power and connectors of each point (from the point_specs table)."""
    rows = cached_rows(
        "specs",
        f"SELECT id_pdc, power_kw, {', '.join(CONNECTOR_NAMES)} FROM point_specs",
    )
    specs = {}
    for id_pdc, power_kw, *flags in rows or []:
        names = [n for n, f in zip(CONNECTOR_NAMES.values(), flags, strict=True) if f]
        specs[id_pdc] = Spec(power_kw=power_kw, connectors=names)
    return specs


def get_reliability() -> dict[str, float]:
    """Share of charger-time out of service per station, over the last 7 days."""
    rows = cached_rows(
        "reliability",
        "SELECT adresse_station, out_of_service_share FROM station_reliability",
    )
    return dict(rows or [])


def reliability_label(share: float | None) -> str | None:
    """Turn a share into a simple label for drivers."""
    if share is None:
        return None
    if share < 0.05:
        return "reliable"  # out of service less than 5% of the time
    if share < 0.20:
        return "sometimes"
    return "often"


def matches(
    spec: Spec | None, min_power: float | None, connectors: list[str] | None
) -> bool:
    """True if a point meets the driver's filters (no filter: every point).

    With several connectors, a point matches if it has at least one of them:
    a driver whose car takes Type 2 or CCS can use either.
    """
    if min_power is None and not connectors:
        return True
    if spec is None:
        return False  # unknown specs: cannot promise the driver anything
    if min_power is not None and (spec.power_kw or 0) < min_power:
        return False
    return not connectors or any(c in spec.connectors for c in connectors)


def newest_model_from_db():
    """Load the newest model from Postgres if it is not the one already in use.

    Returns (version, (model, info)) for a new model, ("same", None) when the
    model in use is still the newest, or (None, None) when the database has no
    model or cannot be reached.
    """
    if not DATABASE_URL:
        return None, None
    try:
        with psycopg.connect(DATABASE_URL) as conn, conn.cursor() as cur:
            version = latest_trained_at(cur)
            if version is None:
                return None, None
            if version == _model["version"]:
                return "same", None
            return version, load_latest(cur)
    except psycopg.Error:
        return None, None


def get_model():
    """The forecast model and its description (None if there is none at all).

    Checks the database at most once an hour, so the API switches to the new
    model a little while after each nightly training, without restarting.
    """
    if time.time() - _model["checked_at"] < MODEL_CHECK_SECONDS:
        return _model["value"]
    _model["checked_at"] = time.time()

    version, loaded = newest_model_from_db()
    if loaded is not None:
        _model["value"], _model["version"] = loaded, version
    elif version is None and _model["value"] is None:
        _model["value"], _model["version"] = load_model(), "local file"
    return _model["value"]


def get_last_changes() -> pd.DataFrame:
    """Each point's status and when it really started (hourly table)."""
    rows = cached_rows(
        "last_changes", "SELECT id_pdc, statut, since FROM point_last_change"
    )
    return pd.DataFrame(rows or [], columns=["id_pdc", "statut", "since"])


def get_habits() -> pd.DataFrame:
    """Each station's usual chance of a free charger, by day type and hour."""
    rows = cached_rows(
        "habits",
        "SELECT adresse_station, is_weekend, hour, station_free_rate "
        "FROM station_habits",
    )
    return pd.DataFrame(
        rows or [],
        columns=["adresse_station", "is_weekend", "hour", "station_free_rate"],
    )


def live_points_frame() -> pd.DataFrame:
    """The live points that have a location, as a table for the forecast code."""
    located = [
        p.model_dump()
        for p in get_points()
        if p.adresse_station and p.lat is not None and p.lon is not None
    ]
    return pd.DataFrame(located)


@app.get("/health")
def health():
    return {"status": "ok"}


@app.get("/points", response_model=list[Point])
def list_points(statut: str | None = None, arrondissement: str | None = None):
    points = get_points()
    if statut:
        points = [p for p in points if p.statut == statut]
    if arrondissement:
        points = [p for p in points if p.arrondissement == arrondissement]
    return points


@app.get("/points/{id_pdc}", response_model=Point)
def get_point(id_pdc: str):
    for p in get_points():
        if p.id_pdc == id_pdc:
            return p
    raise HTTPException(status_code=404, detail=f"Point {id_pdc} not found")


@app.get("/stats")
def stats():
    points = get_points()
    return {"total": len(points), "by_statut": Counter(p.statut for p in points)}


@app.get("/arrondissements", response_model=list[ArrondissementStats])
def list_arrondissements():
    points = [p for p in get_points() if p.arrondissement]
    total = Counter(p.arrondissement for p in points)
    free = Counter(p.arrondissement for p in points if p.statut == "Disponible")
    return [
        ArrondissementStats(
            arrondissement=a, free_points=free[a], total_points=total[a]
        )
        for a in sorted(total)
    ]


@app.get("/stations", response_model=list[Station])
def list_stations(
    min_power: float | None = None,
    connector: Annotated[list[Connector] | None, Query()] = None,
):
    """Stations with live availability, power and connectors.

    Optional filters: only count points with at least `min_power` kW and/or
    one of the given connectors (repeat the parameter for several:
    `?connector=Type 2&connector=CCS`). Stations with no matching point are
    left out.
    """
    specs = get_specs()
    reliab = get_reliability()
    groups: dict[str, list[Point]] = defaultdict(list)
    for p in get_points():
        if p.adresse_station is None or p.lat is None or p.lon is None:
            continue
        if matches(specs.get(p.id_pdc), min_power, connector):
            groups[p.adresse_station].append(p)

    stations = []
    for adresse, pts in groups.items():
        available = sum(p.statut == "Disponible" for p in pts)
        occupied = sum(p.statut == "Occupé (en charge)" for p in pts)
        known = [specs[p.id_pdc] for p in pts if p.id_pdc in specs]
        powers = [s.power_kw for s in known if s.power_kw is not None]
        fast = [
            p for p in pts if (specs.get(p.id_pdc, Spec()).power_kw or 0) >= FAST_KW
        ]
        stations.append(
            Station(
                adresse=adresse,
                arrondissement=pts[0].arrondissement,
                lat=pts[0].lat,
                lon=pts[0].lon,
                total=len(pts),
                available=available,
                occupied=occupied,
                out_of_service=len(pts) - available - occupied,
                max_power_kw=max(powers) if powers else None,
                connectors=sorted({c for s in known for c in s.connectors}),
                fast_total=len(fast),
                fast_available=sum(p.statut == "Disponible" for p in fast),
                out_of_service_share=reliab.get(adresse),
                reliability=reliability_label(reliab.get(adresse)),
            )
        )
    return sorted(stations, key=lambda s: s.adresse)


@app.get("/stations/activity", response_model=list[HourlyActivity])
def station_activity(adresse: str):
    """Typical arrivals per hour of the day at one station (history in Postgres)."""
    if not DATABASE_URL:
        raise HTTPException(status_code=503, detail="Database not configured")
    try:
        with psycopg.connect(DATABASE_URL) as conn, conn.cursor() as cur:
            cur.execute(
                "SELECT 1 FROM points WHERE adresse_station = %(adresse)s LIMIT 1",
                {"adresse": adresse},
            )
            if cur.fetchone() is None:
                raise HTTPException(
                    status_code=404, detail=f"Station {adresse} not found"
                )
            cur.execute(HOURLY_ACTIVITY_SQL, {"adresse": adresse})
            rows = cur.fetchall()
    except psycopg.OperationalError:
        raise HTTPException(status_code=503, detail="Database unavailable") from None
    return [HourlyActivity(hour=h, avg_arrivals=v) for h, v in rows]


@app.get("/stations/profile", response_model=StationProfile)
def station_profile(adresse: str):
    """Chance of a free charger by hour, on weekdays and at the weekend."""
    if not DATABASE_URL:
        raise HTTPException(status_code=503, detail="Database not configured")
    try:
        with psycopg.connect(DATABASE_URL) as conn, conn.cursor() as cur:
            cur.execute(
                "SELECT day_type, hour, p_free, n_obs FROM station_profiles "
                "WHERE adresse_station = %(adresse)s ORDER BY day_type, hour",
                {"adresse": adresse},
            )
            rows = cur.fetchall()
    except psycopg.OperationalError:
        raise HTTPException(status_code=503, detail="Database unavailable") from None
    if not rows:
        raise HTTPException(status_code=404, detail=f"No profile for {adresse}")

    by_type: dict[str, list[HourlyAvailability]] = {"weekday": [], "weekend": []}
    for day_type, hour, p_free, n_obs in rows:
        by_type[day_type].append(
            HourlyAvailability(hour=hour, p_free=round(p_free, 3), n_obs=n_obs)
        )
    return StationProfile(adresse=adresse, **by_type)


@app.get("/forecast", response_model=list[StationForecast])
def forecast(horizon: int = 30):
    """Chance of a free charger at each station in `horizon` minutes.

    Works without the database too (then without station habits and with
    less precise charging times), as long as a model has been trained.
    """
    if horizon not in FORECAST_HORIZONS:
        raise HTTPException(
            status_code=422, detail=f"horizon must be one of {FORECAST_HORIZONS}"
        )
    loaded = get_model()
    if loaded is None:
        raise HTTPException(status_code=503, detail="Forecast model not available")
    model, info = loaded

    feats = live_features(
        live_points_frame(), get_last_changes(), get_habits(), datetime.now(UTC)
    )
    p_free = predict(model, info, feats, horizon)
    return [
        StationForecast(adresse=adresse, horizon_min=horizon, p_free=round(p, 3))
        for adresse, p in sorted(p_free.items())
    ]


@app.get("/model", response_model=ModelSummary)
def model_summary():
    """Which forecast model is in use, what data it learned from, how good it is."""
    loaded = get_model()
    if loaded is None:
        raise HTTPException(status_code=503, detail="Forecast model not available")
    _, info = loaded
    evaluation = info.get("evaluation", {})
    return ModelSummary(
        trained_at=info["trained_at"],
        data_until=info.get("data_until"),
        source=_model["version"] if _model["version"] == "local file" else "database",
        test_from=evaluation.get("test_from"),
        test_until=evaluation.get("test_until"),
        brier=evaluation.get("brier"),
        auc_full_now=evaluation.get("auc_full_now"),
    )


# Monitoring
RUNS_HEALTH_SQL = """
SELECT
    (SELECT max(run_at) FROM runs),
    (SELECT error FROM runs ORDER BY run_at DESC LIMIT 1),
    (SELECT n_points FROM runs ORDER BY run_at DESC LIMIT 1),
    (SELECT count(*) FROM runs WHERE run_at > now() - interval '24 hours'),
    (SELECT coalesce(sum(n_new_events), 0) FROM runs
     WHERE run_at > now() - interval '24 hours')
"""

MODEL_HISTORY_SQL = """
SELECT trained_at, data_until, final_rows, n_trees, brier_lightgbm,
       brier_history, brier_same_as_now, auc_full_now, auc_free_now
FROM model_versions
ORDER BY trained_at DESC
LIMIT %(limit)s
"""


def read_monitoring_rows() -> tuple[tuple, list[tuple]] | None:
    """The runs summary and the model history from Postgres, kept for a minute.

    Returns None when the database is not configured or cannot be reached, so
    the page can say so instead of failing.
    """
    if not DATABASE_URL:
        return None
    if time.time() - _monitoring_cache["fetched_at"] < MONITORING_CACHE_SECONDS:
        return _monitoring_cache["rows"]
    try:
        with psycopg.connect(DATABASE_URL) as conn, conn.cursor() as cur:
            cur.execute(RUNS_HEALTH_SQL)
            runs = cur.fetchone()
            cur.execute(MODEL_HISTORY_SQL, {"limit": HISTORY_LIMIT})
            history = cur.fetchall()
        rows = (runs, history)
    except psycopg.Error:
        rows = None
    _monitoring_cache.update(fetched_at=time.time(), rows=rows)
    return rows


def clean_number(value) -> float | None:
    """A score ready for JSON: None instead of NaN (an AUC can be undefined)."""
    if value is None:
        return None
    value = float(value)
    return None if math.isnan(value) else round(value, 4)


def as_text(value) -> str | None:
    """A database timestamp as ISO text (None stays None)."""
    if value is None:
        return None
    return value.isoformat() if hasattr(value, "isoformat") else str(value)


def model_health(now: datetime) -> ModelHealth | None:
    """The model in use, its age and its scores (None if there is no model)."""
    loaded = get_model()
    if loaded is None:
        return None
    _, info = loaded
    trained = datetime.fromisoformat(info["trained_at"])
    age_hours = (now - trained).total_seconds() / 3600
    evaluation = info.get("evaluation", {})
    return ModelHealth(
        trained_at=info["trained_at"],
        age_hours=round(age_hours, 1),
        stale=age_hours > MODEL_STALE_HOURS,
        source=_model["version"] if _model["version"] == "local file" else "database",
        data_until=info.get("data_until"),
        brier=clean_number(evaluation.get("brier")),
        auc_full_now=clean_number(evaluation.get("auc_full_now")),
    )


def data_health(runs: tuple, now: datetime) -> DataHealth:
    """Freshness of the collected data, from the runs summary."""
    last_run_at, error, n_points, runs_24h, events_24h = runs
    age = None if last_run_at is None else (now - last_run_at).total_seconds() / 60
    return DataHealth(
        last_run_at=as_text(last_run_at),
        age_minutes=None if age is None else round(age, 1),
        stale=age is None or age > DATA_STALE_MINUTES,
        last_run_error=error,
        points_in_last_run=n_points,
        runs_last_24h=int(runs_24h or 0),
        new_events_last_24h=int(events_24h or 0),
    )


def live_health() -> LiveHealth:
    """Whether the Belib' feed answers (served from the one-minute cache)."""
    try:
        points = get_points()
    except HTTPException:
        return LiveHealth(ok=False, n_points=0, age_seconds=None)
    fetched_at = _cache["fetched_at"]
    age = round(time.time() - fetched_at, 1) if fetched_at else None
    return LiveHealth(ok=True, n_points=len(points), age_seconds=age)


@app.get("/monitoring", response_model=Monitoring)
def monitoring():
    """Health of the whole pipeline: model age, data freshness, live feed, and
    the quality of every nightly model over time."""
    now = datetime.now(UTC)
    model = model_health(now)
    rows = read_monitoring_rows()
    data = None if rows is None else data_health(rows[0], now)
    history = (
        []
        if rows is None
        else [
            ModelVersionScores(
                trained_at=as_text(r[0]),
                data_until=as_text(r[1]),
                final_rows=r[2],
                n_trees=r[3],
                brier_lightgbm=clean_number(r[4]),
                brier_history=clean_number(r[5]),
                brier_same_as_now=clean_number(r[6]),
                auc_full_now=clean_number(r[7]),
                auc_free_now=clean_number(r[8]),
            )
            for r in reversed(rows[1])  # oldest first, for the chart
        ]
    )
    live = live_health()

    alerts = []
    if model is None:
        alerts.append("no_model")
    elif model.stale:
        alerts.append("model_stale")
    if DATABASE_URL and rows is None:
        alerts.append("database_down")
    elif data is not None and data.stale:
        alerts.append("data_stale")
    if not live.ok:
        alerts.append("live_down")

    return Monitoring(
        checked_at=now.isoformat(timespec="seconds"),
        alerts=alerts,
        model=model,
        data=data,
        live=live,
        history=history,
    )
