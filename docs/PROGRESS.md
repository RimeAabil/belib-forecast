# Belib' Forecast — Progress

Forecasting the availability of Belib' EV charging points in Paris.
Goal: learn web development and MLOps through one end-to-end data science project.

**Started:** 25 Nov 2026 · **Target:** ~4 weeks

---

## Roadmap

### Week 1 — Data collection & first API
- [x] Explore the Belib' real-time API (`explore.py`)
- [x] Local collector with SQLite and event-based storage (`collector.py`)
- [x] Run-once collector writing CSVs (`collect_once.py`)
- [x] GitHub Actions workflow saving data to the `data` branch
- [x] External trigger every 5 min with cron-job.org (GitHub's own `schedule` was unreliable)
- [x] FastAPI backend: `/health`, `/points`, `/points/{id_pdc}`, `/stats`
- [ ] `/arrondissements` endpoint tested and committed
- [ ] React + Leaflet map of live points
- [ ] CORS configured on the API
- [ ] Map refreshes every minute
- [ ] Points at the same address grouped by station

### Week 2 — Packaging, database, exploration
- [ ] Dockerfiles for the API and the frontend
- [ ] `docker compose up` starts the whole app
- [ ] Load the CSVs into Postgres on Neon (free plan, no card)
- [ ] Loading job: `data` branch → Postgres
- [ ] API reads from Postgres
- [ ] New endpoints: history of a point, occupancy by hour
- [ ] Notebook: events → state over time (`merge_asof`)
- [ ] Exploratory analysis: session durations, hourly/daily patterns, occupancy by arrondissement, broken points

### Week 3 — Modeling
- [ ] Training dataset (one row = one point at one moment, target = available in 30 min)
- [ ] Train/test split **by time**
- [ ] Baseline 1: status in 30 min = status now
- [ ] Baseline 2: historical probability for this point at this hour
- [ ] LightGBM model beating both baselines
- [ ] Experiments tracked in MLflow
- [ ] Best model registered and served by the API (`/forecast`)

### Week 4 — Production
- [ ] Forecasts shown on the map
- [ ] Each forecast compared automatically with what actually happened
- [ ] Monitoring page: accuracy over time, data freshness, collector health
- [ ] Scheduled retraining
- [ ] CI/CD with GitHub Actions: tests, build, deploy
- [ ] App deployed online with a public URL
- [ ] README with architecture diagram, results and lessons learned
- [ ] Demo video + portfolio case study

### Stretch goals
- [ ] Add charger power (`puiss_max`) from the static Belib' dataset
- [ ] Add weather features
- [ ] Session-duration model ("when will this charger be free?")
- [ ] Extend to the national IRVE dataset

---

## Key numbers

| Metric | Value | Date |
|---|---|---|
| Charging points | 2,104 | 25 Nov |
| Points without a location | ~87 | 26 Nov |
| New events per run, night | 1–10 | 26 Nov |
| New events per run, morning peak (08:00–09:30 Paris) | 80–106 | 26 Nov |
| Workflow runs, first ~21 h | 263, all successful | 26 Nov |
| GitHub token expires | **23 Feb 2027** (renew before) | — |

---

## Learning log

Write one line per concept, in your own words.

### Data engineering
- **Event sourcing:**
- **Idempotency (`INSERT OR IGNORE`, primary keys):**
- **Window functions (`LAG ... OVER (PARTITION BY ...)`):**
- **`executemany` and `?` placeholders (vs SQL injection):**

### MLOps / infrastructure
- **cron and cron expressions:**
- **GitHub Actions (`workflow_dispatch`, `concurrency`, checkout of two branches):**
- **Separating the scheduler (when) from the job (what):**
- **Fine-grained tokens and least privilege:**
- **Configuration through environment variables:**

### Web
- **HTTP methods (GET vs POST, safe and idempotent):**
- **HTTP status codes (200, 204, 401, 404, 422, 503):**
- **FastAPI routes, path and query parameters:**
- **Pydantic models as an API contract:**
- **Caching and graceful degradation:**
- **CORS:**

### Python
- **`collections.Counter`:**
- **uv, `pyproject.toml`, `uv.lock`:**

---

## Daily log

### 25 Nov 2026
Chose the project, explored the API, built the collector, moved collection to GitHub Actions + cron-job.org, started the FastAPI backend.

### 26 Nov 2026
Checked one day of data: collection healthy, clear daily pattern, two data-quality issues found (see `NOTES.md`). Next: the map.
