-- Static information about each charging point
CREATE TABLE IF NOT EXISTS points (
    id_pdc          TEXT PRIMARY KEY,
    adresse_station TEXT,
    arrondissement  TEXT,
    code_insee      TEXT,
    lat             DOUBLE PRECISION,
    lon             DOUBLE PRECISION
);

-- Every status change seen by the collector (event sourcing)
CREATE TABLE IF NOT EXISTS events (
    id_pdc        TEXT        NOT NULL,
    statut        TEXT        NOT NULL,
    last_updated  TIMESTAMPTZ NOT NULL,
    first_seen_at TIMESTAMPTZ NOT NULL,
    PRIMARY KEY (id_pdc, last_updated, statut)
);

-- Speeds up queries filtered by time ("events between X and Y")
CREATE INDEX IF NOT EXISTS events_time_idx ON events (last_updated);

-- Log of every collector run
CREATE TABLE IF NOT EXISTS runs (
    run_at       TIMESTAMPTZ PRIMARY KEY,
    n_points     INTEGER,
    n_new_events INTEGER,
    error        TEXT
);

-- Static specifications of each charging point (power, connectors), from the
-- Belib' static dataset. Refreshed with the hourly load.
CREATE TABLE IF NOT EXISTS point_specs (
    id_pdc          TEXT PRIMARY KEY,
    id_station      TEXT,
    power_kw        DOUBLE PRECISION,
    has_type2       BOOLEAN,
    has_ccs         BOOLEAN,
    has_chademo     BOOLEAN,
    has_type3       BOOLEAN,
    has_domestic    BOOLEAN,
    two_wheelers    BOOLEAN,
    accessibility   TEXT,
    commissioned_at TIMESTAMPTZ,
    updated_on      DATE
);

-- Chance of finding at least one free charger, per station, day type and hour
-- (computed from the history by station_stats.py, refreshed every hour)
CREATE TABLE IF NOT EXISTS station_profiles (
    adresse_station TEXT    NOT NULL,
    day_type        TEXT    NOT NULL,  -- 'weekday' or 'weekend'
    hour            INTEGER NOT NULL,  -- 0 to 23, Paris time
    p_free          DOUBLE PRECISION,  -- share of moments with at least one free point
    n_obs           INTEGER,           -- number of 15-minute moments observed
    PRIMARY KEY (adresse_station, day_type, hour)
);

-- Inputs for live forecasts (step 19), refreshed every hour by belib-station-stats

-- Each station's usual chance of a free charger, from the days BEFORE today
-- (same definition as the model's station_free_rate feature)
CREATE TABLE IF NOT EXISTS station_habits (
    adresse_station   TEXT    NOT NULL,
    is_weekend        INTEGER NOT NULL,  -- 0 or 1
    hour              INTEGER NOT NULL,  -- 0 to 23, Paris time
    station_free_rate DOUBLE PRECISION,
    n_obs             INTEGER,           -- number of 15-minute moments counted
    PRIMARY KEY (adresse_station, is_weekend, hour)
);

-- Each point's status and when it REALLY started (noise updates ignored)
CREATE TABLE IF NOT EXISTS point_last_change (
    id_pdc TEXT PRIMARY KEY,
    statut TEXT,
    since  TIMESTAMPTZ
);

-- One row per training run: evaluation scores (kept forever, for the quality
-- chart), the model's description, and the model itself (kept for the most
-- recent runs only, see ml/model_store.py)
CREATE TABLE IF NOT EXISTS model_versions (
    trained_at        TIMESTAMPTZ PRIMARY KEY,
    data_until        TIMESTAMPTZ,
    test_from         TIMESTAMPTZ,
    test_until        TIMESTAMPTZ,
    final_rows        INTEGER,
    n_trees           INTEGER,
    brier_lightgbm    DOUBLE PRECISION,
    brier_history     DOUBLE PRECISION,
    brier_same_as_now DOUBLE PRECISION,
    auc_full_now      DOUBLE PRECISION,
    auc_free_now      DOUBLE PRECISION,
    info              JSONB,
    model             TEXT
);

-- Share of charger-time out of service over the last days, per station
CREATE TABLE IF NOT EXISTS station_reliability (
    adresse_station      TEXT PRIMARY KEY,
    out_of_service_share DOUBLE PRECISION,
    window_days          DOUBLE PRECISION,
    computed_at          TIMESTAMPTZ
);
