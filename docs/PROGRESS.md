# Belib' Forecast — Progress

Helping electric-car drivers in Paris find a Belib' charger that works for their car, when they get there.
Goal: learn web development and MLOps through one end-to-end data science project.

**Started:** 25 Nov 2026 · **Target:** about 4 weeks · **Repo:** https://github.com/RimeAabil/belib-forecast · **Live app:** https://belib-forecast.onrender.com · **Last update:** 31 Dec 2026

Since 4–5 Dec the project follows the **v2 definition** (see `docs/PROJECT_V2.md`): instead of one 30-minute forecast, it answers four driver questions (fast chargers and connectors, reliability and best times, arrival forecast, wait or leave).

---

## Current status

| Part | Status | Details |
|---|---|---|
| Data collection (24/7) | Done | cron-job.org → GitHub Actions → `data` branch, every 5 minutes |
| Database loading (24/7) | Done | cron-job.org → GitHub Actions → Postgres on Neon, every hour at minute 7: events, static data, station statistics |
| Database (Postgres on Neon) | Done | Tables `points`, `events`, `runs`, `point_specs`, `station_profiles`, `station_reliability`, `station_habits`, `point_last_change`, `model_versions` |
| Backend (FastAPI) | Done | Live stations with power, connectors and reliability; filters; `/stations/profile` (chance of a free charger by hour); `/forecast?horizon=15/30/60` (arrival forecasts); `/model` (model in use and its scores); `/monitoring` (pipeline health and quality over time); several connectors at once; newest model loaded from the database every hour |
| Frontend (React + Leaflet) | Done | Map-first layout: sidebar on desktop, bottom sheet on phones; place search with the 6 closest stations; pins that show a figure when zoomed in; filters (one or several connectors, fast only), reliability, "best times" chart, arrival-time selector (Now, 15, 30, 60 min) with forecast colours; midnight-violet design with light and dark themes; French and English; favourites; shareable links; directions (Google Maps, Waze); monitoring page |
| Docker | Done | `docker compose up --build` works; with the database URL, the API container loads the model from Postgres |
| Nightly training | Done | cron-job.org → GitHub Actions (`train.yml`) every night at 04:20 Paris: evaluation, production model on all the data, published to Postgres. The cron-job.org job had been created disabled; enabled on 31 Dec |
| Tests and CI | Done | 72 pytest tests; CI on every push to `main`; pre-commit hooks |
| Exploratory analysis | Done | `notebooks/01_eda.ipynb` (behaviour), `notebooks/02_dataset.ipynb` (training data, baseline, feature study) |
| Project redefinition (v2) | Done | `docs/PROJECT_V2.md`, 4–5 Dec |
| v2 feature 1: fast chargers and connectors | Done | Step 16 |
| v2 feature 2: reliability and best times | Done | Step 17 |
| v2 feature 3: arrival forecast | Done, online | Steps 18, 18b, 19 and 21 parts 1–3: model with station habits, retrained every night on all the data, served by `/forecast`, shown on the map, deployed on 31 Dec |
| v2 feature 4: wait or leave | Not started | Step 20 |
| Code organisation | Done | Package organised by pipeline stage (`ingest/`, `stats/`, `ml/`, `api/`), shared `config.py` and `db.py`, short commands (`belib-train`...) |
| Online deployment | Done | 31 Dec, Render free plan: API (Docker web service) and map (static site), redeployed on every push to `main` |
| Monitoring | In progress | Step 21 part 4: monitoring page done (model age, data freshness, live feed, quality over time); forecasts compared with reality planned |
| Visual identity | In progress | Midnight-violet interface done; new name (working name LIBRE) and cursive-L logo explored, not yet applied (`docs/VISUAL_IDENTITY.md`) |

---

## Roadmap

### Week 1 — Data collection, API, map
- [x] Explore the Belib' real-time API (`scripts/explore.py`)
- [x] Local collector with SQLite and event-based storage (prototype, since removed)
- [x] Run-once collector writing CSVs (`src/belib_forecast/collect_once.py`)
- [x] GitHub Actions workflow saving data to the `data` branch
- [x] External trigger every 5 minutes with cron-job.org (GitHub's own `schedule` never ran)
- [x] FastAPI backend: `/health`, `/points`, `/points/{id_pdc}`, `/stats`
- [x] `/arrondissements` endpoint
- [x] CORS configured on the API (frontend origins only, GET only)
- [x] React + Leaflet map of live points
- [x] `/stations` endpoint (points grouped by address)
- [x] Map shows one circle per station ("3 / 5 available")
- [x] Map refreshes every minute
- [x] Code formatted with ruff

### Week 2 — Packaging, database, exploration
- [x] CORS origins configurable through the `CORS_ORIGINS` environment variable
- [x] Dockerfile for the API (uv, locked dependencies, cached layers)
- [x] Dockerfile for the frontend (multi-stage: Node build, nginx serve)
- [x] `compose.yaml` for the whole app
- [x] `docker compose up --build` verified end to end (http://localhost:8080)
- [x] Project structure cleaned up (`docs/`, `scripts/`, `notebooks/`, `tests/`)
- [x] Data branch checked out locally as a Git worktree (`~/projects/belib-data`)
- [x] Notebook: load events, remove same-status events
- [x] Events to state over time every 15 minutes (`merge_asof`)
- [x] Exploratory analysis, first pass:
  - [x] Distribution of charging-session durations
  - [x] Occupancy over time
  - [x] Broken points: how many, for how long
  - [x] Occupancy by hour and day of week (heatmap, first version)
  - [x] Occupancy by arrondissement (bar chart)
  - [x] Weekday vs weekend (Mon 30 Nov, with a full weekend)
- [x] Postgres database on Neon (free plan, no card, Frankfurt region)
- [x] Schema: `points`, `events`, `runs`, time index (`sql/schema.sql`)
- [x] Idempotent loader with `COPY` and staging tables (`src/belib_forecast/load_to_db.py`)
- [x] Full history loaded: 2,104 points, 45,198 events, 823 runs; second run adds nothing
- [x] Incremental loading (`--days 2`)
- [x] Hourly loading workflow (`.github/workflows/load.yml`) with a `DATABASE_URL` secret
- [x] Hourly trigger from cron-job.org (minute 7), tested: 204
- [x] Collector writes `points.csv` and `state/latest.csv` sorted by `id_pdc`
- [x] Lint fixes: sorted imports, specific exceptions instead of `except Exception`
- [x] API reads from Postgres: `/stations/activity` (arrivals per hour at a station)
- [x] `/stations/activity` verified on real data (`/docs` and curl, local and Docker)
- [x] `env_file: .env` added to the API service in `compose.yaml`
- [x] Station activity shown in the map popup: 24-bar chart, current hour highlighted (step 11)

### Week 2 (continued) — Quality
- [x] Test suite with pytest: 17 tests (collector, API, loader helpers), fake data through `monkeypatch`
- [x] CI workflow (`.github/workflows/ci.yml`): backend lint, formatting and tests; frontend type check and build
- [x] First CI failure fixed (files missing their final newline)
- [x] pre-commit hooks (`.pre-commit-config.yaml`): ruff check and format, end-of-file and whitespace fixes, YAML check, large-file and private-key detection
- [ ] CI badge in the README

### Week 3 — Training dataset and project redefinition
- [x] Target defined: at least one point free at the station at the arrival time
- [x] Training dataset builder (`features.py`): one row = one station at one moment, every 15 minutes
- [x] Point-in-time features: built from what was known at the time (`first_seen_at`), target from the truth (`last_updated`)
- [x] Rows overlapping collection gaps removed; stations with no working point removed
- [x] Tests for the dataset builder, including leakage checks
- [x] Notebook `02_dataset.ipynb`: dataset, time split, first baseline, feature study (mutual information, redundancy)
- [x] Finding: "same as now" is right 94% of the time; the uncertainty is concentrated in full stations and trips planned ahead
- [x] Project redefined around drivers' needs (v2, `docs/PROJECT_V2.md`)

### v2 — Driver features
- [x] Step 16: static dataset (power, connectors) loaded hourly into `point_specs` (`load_static.py`)
- [x] Step 16: stations show maximum power, connectors and free fast chargers (43 kW or more)
- [x] Step 16: filters by connector and "fast chargers only", applied by the API
- [x] Step 17: station statistics batch job (`station_stats.py`), run hourly after loading
- [x] Step 17: reliability badge (share of time out of service, last 7 days)
- [x] Step 17: "chance of a free charger by hour" chart, weekdays and weekend, with best and busiest times
- [x] Step 18: arrival model, one LightGBM model for 15, 30 and 60 minutes (`ml/train.py`)
- [x] Step 18: time split with a gap equal to the horizon; early stopping on a validation period
- [x] Step 18: two baselines ("same as now", historical rate) and scores per horizon (Brier, log loss, AUC on full and free stations)
- [x] Step 18: experiments tracked in MLflow; model saved in `models/` with its description
- [x] Step 18b: station habits feature (`station_free_rate`), compared with a reference run on the same data in MLflow
- [x] Step 18b: first version leaked inside the training data (habit included the row's own day): worse scores; diagnosed and fixed with "previous days only"
- [x] Step 18b: fixed version kept: small gain on every score and horizon (Brier 0.0503 → 0.0500)
- [x] Step 19 part 2: hourly job prepares the serving inputs: `station_habits` (days before today) and `point_last_change` (when each status really started)
- [x] Step 19 part 2: habit counting shared by training and serving (`features.daily_free_counts`); refactor checked by identical scores
- [x] Step 19 part 3: `ml/predict.py` builds live features with the training functions and calls the model; `/forecast?horizon=15|30|60`
- [x] Step 19 part 3: works without the database (less precise); 503 without a model; 422 for other horizons; unseen arrondissements passed as unknown
- [x] Step 19 part 4: arrival-time selector on the map (Now, 15, 30, 60 min), forecast colours (80%+, 50–80%, under 50%), forecast line in each popup
- [x] Frontend v3 (19–23 Dec): place search (addresses from IGN Géoplateforme, stations, device location) with the 6 closest stations, distance and walking time
- [x] Frontend v3: map-first layout (sidebar on desktop, bottom sheet on phones), overview with the best options, pins sized by zoom with a figure when zoomed in
- [x] Frontend v3: "best times" chart shows one line when the chance is the same all day (best and busiest time were both 00:00 at 100%)
- [ ] Step 20: wait-or-leave model for full stations
- [ ] User research: short conversations with electric-car drivers

### Code organisation (8 Dec)
- [x] Package organised by pipeline stage: `ingest/`, `stats/`, `ml/`, `api/`
- [x] Shared settings in `config.py` (paths, Paris URLs, status names, time zone)
- [x] Shared database helpers in `db.py` (connection, table creation, `stage_and_insert`)
- [x] API models in `api/schemas.py`
- [x] Short commands in `pyproject.toml`: `belib-collect`, `belib-load-events`, `belib-load-static`, `belib-station-stats`, `belib-train`
- [x] Workflows and Dockerfile updated to the new layout; collector runs with `--no-dev`
- [ ] Compute features once for all horizons (dataset building currently repeats them three times)
- [ ] Remove the unused `/stations/activity` endpoint

### Step 21 — Production
- [x] Part 1: production model trained on all the data with the same method, after the evaluation; number of trees taken from the evaluation (`train_final_model`)
- [x] Part 1: model description records the data used (`trained_on`, `final_rows`, `data_until`) and the evaluation scores
- [x] Part 2: models and their scores stored in Postgres (`model_versions`); scores kept for every run, model text for the 7 most recent
- [x] Part 2: `belib-train --publish` sends the production model to the database; local runs without `--publish` never replace it
- [x] Part 2: nightly training workflow (`train.yml`), triggered by cron-job.org at 04:20 Paris
- [x] Part 2: the API loads the newest model from the database, checks every hour, falls back to `models/`; `/model` endpoint
- [x] Part 2: MLflow optional (skipped on GitHub Actions, where scores go to Postgres)
- [x] Part 3: app deployed online with a public URL (API and map), 31 Dec
- [x] Part 3: API image installs `libgomp1` (LightGBM crashed at start without it)
- [x] Part 3: nightly training job enabled in cron-job.org; first scheduled-style run and model published on 31 Dec
- [x] Part 3: page title, description and social preview tags in `frontend/index.html`
- [ ] Part 4: each forecast compared automatically with what actually happened
- [x] Part 4: monitoring page: quality over time (gain over the simple rules), data freshness, collector health (31 Dec)
- [x] Part 4: `GET /monitoring` endpoint with alerts, and 5 tests
- [x] Part 4: rewrite rule on the Render static site so `/monitoring` opens directly
- [x] CD: automatic deploy on push (Render)
- [x] App deployed online with a public URL
- [x] Alert when the served model is more than 36 hours old (on the monitoring page; not pushed by email yet)
- [ ] README: architecture diagram, results, lessons learned, CI badge
- [ ] Demo video
- [ ] Portfolio case study
- [ ] First blog post

### Frontend v4 and visual identity (31 Dec)
- [x] Dark midnight-violet design: violet for the brand and forecasts, status colours kept for availability; map tinted violet
- [x] Light and dark themes, following the device on the first visit, saved in the browser, without a flash at load
- [x] French and English interface
- [x] Favourites saved in the browser, without accounts
- [x] Shareable station links and directions in Google Maps or Waze
- [x] Several connectors at once (API and map), with 3 new tests
- [x] Monitoring page redesigned as a report: verdict, quality band, checks, training log
- [x] Name and logo exploration: EVIO dropped (existing EV charging brand), LIBRE kept as working name, cursive L chosen as symbol
- [ ] Choose the wordmark and apply the new name and logo in the app
- [ ] `docs/VISUAL_IDENTITY.md` kept up to date when the identity changes

### Stretch goals
- [ ] Charger power as a model feature
- [ ] Forecasts that respect the connector and fast-charger filters (the model currently forecasts any charger at the station)
- [ ] Weather features
- [ ] Extend to the national IRVE dataset

---

## Key numbers

### Collection

| Metric | Value | Date |
|---|---|---|
| Charging points | 2,104 | 25 Nov |
| Points with a location | about 2,017 | 28 Nov |
| Points without a location | about 87 (probably planned chargers) | 26 Nov |
| Statuses at first look | 1,016 Disponible · 929 Occupé · 83 Mise en service planifiée · 50 En maintenance · 26 Inconnu | 25 Nov |
| New events per run, night (02:00–05:00 Paris) | 1–10 | 26 Nov |
| New events per run, morning (08:00–09:30 Paris) | 80–106 | 26 Nov |
| New events per run, daytime | 50–90 | 26 Nov |
| Workflow runs, first ~21 hours | 263, all successful | 26 Nov |
| Number of stations | 399 (about 5 points per station) | 28 Nov |

### First exploratory analysis (Wed 25 Nov evening → Sat 28 Nov midday)

| Metric | Value |
|---|---|
| Events loaded (located points) | 41,612 |
| Same-status events removed | 9,114 (22%) |
| Complete charging sessions | 13,772 |
| Session duration, 10th percentile | 24 min |
| Session duration, 25th percentile | 1 h 05 |
| Session duration, median | 2 h 26 |
| Session duration, mean | 3 h 55 |
| Session duration, 75th percentile | 5 h 16 |
| Session duration, 90th percentile | 10 h 12 |
| Sessions longer than 10 hours | about 11% |
| Longest session | about 42 h |
| Occupancy, daily high | 60–63% around 12:00–13:00 |
| Occupancy, evening peak | 56–60% around 20:00–21:00 |
| Occupancy, daily low | 41–45% around 08:00 (35% on Saturday morning) |
| Points never broken | 1,690 (about 84%) |
| Points broken more than half the time | 66 |
| Points broken the whole time | 50 |

### Database (first load, 28 Nov)

| Metric | Value |
|---|---|
| Points | 2,104 |
| Events | 45,198 |
| Collector runs | 823 |
| Second load of the same files | 0 new events, 0 new runs |

### Second exploratory pass (28 Nov)

| Metric | Value |
|---|---|
| Busiest arrondissements | 17e (65%), 16e (64%), 15e (57%) |
| Least busy arrondissements | 19e (38%), Paris centre (38%), 18e (41%) |
| Paris average occupancy | 50% |
| Weekday main peak | 11–13 h (up to about 68% on Friday) |
| Saturday morning | about 30–35% (vs 41–45% on weekdays) |

### Weekday vs weekend (30 Nov, data from 25 Nov to 30 Nov)

| | Weekdays | Weekend |
|---|---|---|
| Night (0–7 h) | flat, about 45% | falling, from about 43% to 36% |
| Daily low | 8 h, about 42% | 9 h, about 33% |
| Occupancy at 10 h | about 58% | about 36% (largest gap, more than 20 points) |
| Midday peak | 12–13 h, about 62% | 14 h, about 54% |
| 16–19 h | dip, about 47% at 18 h | as busy or slightly busier |
| Evening peak | 21 h, about 57% | 21 h, about 52% |

### Rerun on 30 Nov (Wed 25 Nov 18:30 → Mon 30 Nov 09:15, about 4.6 days)

| Metric | 28 Nov (2.5 days) | 30 Nov (4.6 days) |
|---|---|---|
| Events loaded (all points) | — | 67,421 |
| Events (located points) | 41,612 | 66,919 |
| Same-status events removed | 9,114 (22%) | 14,894 (22%) |
| Complete sessions | 13,772 | 23,151 |
| Session duration, 10th percentile | 24 min | 26 min |
| Session duration, 25th percentile | 1 h 05 | 1 h 09 |
| Session duration, median | 2 h 26 | 2 h 29 (2 h 31 without sessions under 2 min) |
| Session duration, mean | 3 h 55 | 4 h 00 |
| Session duration, 75th percentile | 5 h 16 | 5 h 05 |
| Session duration, 90th percentile | 10 h 12 | 10 h 18 |
| Sessions longer than 10 hours | about 11% | 2,489 (11%) |
| Longest session | about 42 h | about 66 h |
| Highest occupancy | 63% (Fri) | 63%, Fri 27 Nov 11:30 |
| Lowest occupancy | about 35% (Sat morning) | about 29%, Sun 29 Nov around 9 h |
| Points never broken | 1,690 (about 84%) | 1,601 (about 79%) |
| Points broken more than half the time | 66 | 64 |
| Points broken the whole time | 50 | 50 |
| Paris average occupancy | 50% | 47% |
| Busiest arrondissements | 17e 65%, 16e 64%, 15e 57% | 17e 62%, 16e 62%, 15e 55% |
| Least busy | 19e, Paris centre 38% | Paris centre 36%, 19e 38%, 18e and 20e 39% |
| Collector runs, gaps over 15 min | — | 2 (25 Nov setup, 29 Nov GitHub incident) |

### Training dataset (notebook `02_dataset.ipynb`, data up to 4 Dec)

| Metric | Value |
|---|---|
| Rows (one station every 15 minutes, 30-minute horizon) | 320,220 |
| Stations | 395 |
| Period | 25 Nov 19:30 → 4 Dec 09:15 UTC |
| Rows with a free point 30 minutes later | 90.5% |
| Baseline "same as now", accuracy | 94.0% |
| Rows where the situation changes within 30 minutes | 6.0% |
| Full now → a point frees up within 30 minutes | 33.5% |
| Free now → full within 30 minutes | 3.3% |
| Most informative features (mutual information) | `n_free` 0.145, `share_free` 0.140, `n_busy` 0.075 |
| Redundant pair removed | `hour` and `minute_of_day` (correlation 1.00): `hour` dropped |

### Static dataset (step 16)

| Metric | Value |
|---|---|
| Located points matched by identifier | 1,958 of 2,018 (97%) |
| Points without static information | 60 (identifiers starting with `E900`) |
| 3–4 kW | 186 points (9%) |
| 7 kW | 1,588 points (81%) |
| 22 kW | 136 points (7%) |
| 43–50 kW (fast DC) | 51 points (3%) |

### Arrival model, first run (8 Dec)

Data up to 8 Dec; time split at 4 Dec 19:27 UTC (70% train, 30% test).

| Metric | Value |
|---|---|
| Rows (3 horizons stacked) | 1,004,417 train · 426,644 test |
| Time to build the dataset | 15 s |
| Time to train | 6 s |
| Trees kept by early stopping | 213 (of 1,000 allowed) |

Scores on the test period, all horizons (Brier and log loss: lower is better; AUC: higher is better):

| Predictor | Brier | Log loss | Accuracy | AUC full now | AUC free now |
|---|---|---|---|---|---|
| Same as now | 0.0619 | 0.855 | 0.938 | 0.50 | 0.50 |
| History | 0.0448 | 0.155 | 0.941 | 0.70 | 0.87 |
| LightGBM | **0.0438** | **0.149** | **0.942** | **0.72** | **0.89** |

Brier score by horizon:

| Horizon | Same as now | History | LightGBM | LightGBM vs same as now |
|---|---|---|---|---|
| 15 min | 0.0444 | 0.0354 | 0.0348 | 22% lower |
| 30 min | 0.0609 | 0.0449 | 0.0439 | 28% lower |
| 60 min | 0.0807 | 0.0543 | 0.0528 | 35% lower |

Feature importance (share of total gain): `n_free` 66%, `share_free` 11%, `minute_of_day` 7%, `arrondissement` 3%, all others 2% or less; `is_weekend` about 0%.

What it means:
- The historical rate already removes most of the error of "same as now"; LightGBM adds about 2% more.
- The gain grows with the horizon, as expected: the further ahead, the less the current state tells.
- Accuracy barely separates the predictors, while Brier and log loss do: accuracy is not a useful metric here.
- Full stations remain the hard case (AUC 0.72).
- The training period contains a single weekend, so the model cannot learn weekend behaviour yet.
- The model knows the arrondissement but not the station; adding each station's habits is the next experiment.

### Arrival model with station habits (10–11 Dec)

New reference run on more data: time split at 6 Dec 06:58 UTC; 1,170,834 training rows, 497,320 test rows. The test period (6–10 Dec) is harder than the 8 Dec one, so these scores must not be compared with the first run: only runs on the same data are comparable.

| LightGBM, all horizons | Reference (no habits) | Habits, leaky version | Habits, previous days only (kept) |
|---|---|---|---|
| Brier | 0.0503 | 0.0564 | **0.0500** |
| Log loss | 0.1695 | 0.1865 | **0.1681** |
| AUC full now | 0.7359 | 0.6528 | **0.7362** |
| AUC free now | 0.8851 | 0.8836 | **0.8894** |
| Importance of `station_free_rate` | — | 10.5% | 1.9% |

Same test period, baselines: "same as now" Brier 0.0719, history 0.0517.

Brier by horizon, reference → kept version: 15 min 0.0400 → 0.0399; 30 min 0.0503 → 0.0501; 60 min 0.0608 → 0.0602.

What it means:
- The leaky version computed each station's habit from all training days, including the row's own day; the feature partly contained the answer, the model trusted it, and failed on the test (worse than the history baseline).
- Computed from previous days only, the feature means the same thing in training, test and production; the gain is small but consistent, largest at 60 minutes and on stations about to fill up.
- With only about six past weekdays per station, the habit is still rough; its value should grow with more data.

### Production model (18 Dec)

Data from 25 Nov to 18 Dec. Evaluation: trained up to 11 Dec 13:30 UTC, tested on 11 → 18 Dec (767,571 unseen rows). Production model: same method on all 2,526,435 rows, 248 trees (from early stopping during the evaluation), trained in 15 seconds.

| Predictor | Brier | vs "same as now" | AUC full now | AUC free now |
|---|---|---|---|---|
| Same as now | 0.0589 | — | 0.50 | 0.50 |
| History | 0.0427 | 28% lower | 0.70 | 0.87 |
| LightGBM | **0.0411** | **30% lower** | **0.72** | **0.90** |

By horizon, LightGBM vs "same as now": 15 min 0.0419 → 0.0327 (22% lower); 30 min 0.0580 → 0.0413 (29%); 60 min 0.0769 → 0.0495 (36%).

What it means:
- The lead over the history rule grows with more data: about 2.7% on 10 Dec, 3.7% on 18 Dec.
- The station habits weigh a little more (importance 1.9% → 2.5%), as expected with longer histories.
- Scores are not compared with earlier runs directly (different test period); the gap with the simple rules is.
- Published to Postgres and served: `/model` reports source "database", Brier 0.0411.

### Model trained on 31 Dec (first scheduled-style run online)

Data from 25 Nov to 31 Dec 08:45 UTC; evaluation on 20 → 31 Dec; read by the deployed API from Postgres.

| Metric | Value |
|---|---|
| Brier (LightGBM, all horizons) | 0.0241 |
| AUC full now | 0.7312 |

What it means:
- The Brier score is much lower than on 18 Dec (0.0411), but the test period changed: 20–31 Dec is a holiday period with fewer drivers, so free chargers are easier to predict for every method. The gap with the simple rules on the same period is what counts.
- The model had not been retrained between 23 and 31 Dec: the nightly job existed in cron-job.org but was disabled, and the app kept serving the 23 Dec model without any error.

### Deployment (31 Dec)

| Part | Where | Address |
|---|---|---|
| Map | Render static site (always on) | https://belib-forecast.onrender.com |
| API | Render web service, Docker, Frankfurt, free plan (512 MB, sleeps after 15 min idle) | https://belib-forecast-api.onrender.com |
| Database | Neon (unchanged) | — |
| Scheduled jobs | GitHub Actions started by cron-job.org (unchanged) | — |

### Monitoring page, first look with real data (31 Dec, 18:27 Paris)

| Check | Value |
|---|---|
| Model in use | Trained 8 hours earlier, on data up to 31 Dec 09:45 |
| Collector runs in the last 24 hours | 284 (288 expected) |
| Status changes recorded in the last 24 hours | 12,384 |
| Charging points in the live feed | 2,119 |
| Trainings stored in `model_versions` | 3 (18, 23 and 31 Dec) |

| Training | LightGBM Brier | Better than the best rule by | Rows | Trees |
|---|---|---|---|---|
| 18 Dec | 0.041 | 4% | 2,526,435 | 248 |
| 23 Dec | 0.039 | 3% | 3,109,415 | 182 |
| 31 Dec | 0.024 | 1% | 4,050,197 | 231 |

What it means:
- The gap between 23 and 31 Dec is visible: those are the nights the training job was disabled.
- On the holiday test period, the model's lead over the history rule fell to about 1%: habits explain almost everything when traffic is low. To recheck in January.

### Serving inputs (12 Dec, first load from local data)

| Table | Rows |
|---|---|
| `station_profiles` | 19,152 |
| `station_reliability` | 399 |
| `station_habits` | 18,924 |
| `point_last_change` | 2,017 |

### Reminders

| Item | Date |
|---|---|
| GitHub token expires (renew around 15 Feb, then update all three cron-job.org jobs: collect, load, train) | 23 Feb 2027 |

---

## Screenshots and figures (for README and blog)

- [ ] First green GitHub Actions run
- [ ] `runs.csv` showing the 03:35 UTC spike
- [ ] First map with all points
- [ ] Map with stations
- [x] Session duration histogram (`docs/img/session_durations.png`)
- [x] Occupancy over time (`docs/img/occupancy_over_time.png`)
- [x] Occupancy by day and hour (`docs/img/occupancy_heatmap.png`)
- [x] Occupancy by arrondissement (`docs/img/occupancy_by_arrondissement.png`)
- [x] Weekday vs weekend (`docs/img/weekday_vs_weekend.png`)
- [ ] Station popup with the "best time to come" chart and reliability badge
- [ ] Map filters (connector, fast chargers only)
- [ ] CI checks on a commit
- [ ] Map in forecast mode ("In 30 min"), with a popup showing the forecast line
- [ ] Model vs baselines results (score table)
- [ ] MLflow comparison of the three habits runs (reference, leaky, fixed)
- [ ] First green nightly training run in GitHub Actions
- [ ] MLflow run page
- [ ] Monitoring page (healthy and with alerts)
- [ ] Light and dark themes, desktop and phone
- [ ] Logo explorations (geometric L, cursive L, three wordmarks)
- [ ] Live app on Render, desktop and phone
- [ ] Place search with the closest stations

---

## Learning log

Short reference definitions. Rewrite them in your own words when you can.

### Data engineering
- **Event sourcing:** store every change instead of only the current state; the state at any moment is rebuilt by replaying the events. Gives full history with less storage.
- **Idempotency:** running an operation twice gives the same result as running it once. A primary key with `INSERT OR IGNORE` means a re-run never creates duplicates.
- **Primary key:** the column or columns that uniquely identify a row, e.g. `(id_pdc, last_updated, statut)`.
- **Window functions (`LAG ... OVER (PARTITION BY ... ORDER BY ...)`):** compute a value from other rows of the same group without collapsing them; `LAG` gives the previous row's value.
- **`executemany` and `?` placeholders:** run one SQL statement for many rows; values are sent separately from the SQL, which prevents SQL injection.
- **Static vs dynamic data:** static data (address, coordinates) in one table, changing data (status over time) in another, joined by a key.
- **Data-quality log:** a written record of anomalies found in the data and how they are handled.

### Databases (Postgres)
- **Connection string:** `postgresql://USER:PASSWORD@HOST/DATABASE?OPTIONS`; it contains the password, so it is a secret.
- **Direct vs pooled connection:** direct for one long job (the loader); pooled (`-pooler` host) for many short connections (the API).
- **Postgres types:** `TIMESTAMPTZ` (date and time with time zone, usable in SQL), `DOUBLE PRECISION` (coordinates).
- **Index:** like a book index; lets Postgres find rows by a column (here the time) without reading the whole table.
- **`COPY` and staging tables:** stream many rows at once into a temporary table, then move them into the real table with one `INSERT ... SELECT`.
- **Upsert (`ON CONFLICT DO UPDATE`):** insert a row, or update it if it already exists.
- **`ON CONFLICT DO NOTHING`:** skip rows already present; makes loading idempotent.
- **Transaction:** everything is committed together at the end, or nothing at all if an error happens.
- **Incremental loading:** load only recent data (`--days 2`) instead of the whole history every time.
- **CTE (`WITH ... AS`):** a named intermediate result that makes a query readable step by step.
- **`generate_series` + `LEFT JOIN`:** guarantees every hour (0–23) appears, even with no data.
- **Parameterized queries (`%(name)s`):** values are sent separately from the SQL, preventing SQL injection.
- **Free tier limits (Neon):** 1 GB storage and 100 compute-hours per month; the database sleeps after 5 minutes without queries, so hourly loading keeps compute low.

### Data analysis (pandas)
- **`groupby(...).shift(1)` / `shift(-1)`:** previous or next value within each group; the pandas equivalent of `LAG` / `LEAD`.
- **`groupby(...).cumcount()`:** numbers the rows of each group 0, 1, 2…; `== 0` marks the first row.
- **`merge_asof`:** for each row of one table, takes the last matching row of another table at or before a given time; used to rebuild the state of every point every 15 minutes.
- **Censored data:** observations whose start or end is unknown (sessions running when collection started, or still running now); excluded so durations aren't biased.
- **Median vs mean:** the median is robust to extreme values; here the mean is pulled up by long overnight stays.
- **Percentiles:** the value below which a given share of observations falls.
- **Time zones:** data stored in UTC, analysed in local time (`Europe/Paris`) because behaviour follows local time.
- **`clip`:** caps extreme values so one outlier doesn't stretch a chart.
- **`pivot_table`:** reshapes data into a grid (days × hours) with an aggregate in each cell.
- **`groupby(...).agg(name=(column, function))`:** several named summaries at once.

### Visualization
- **seaborn:** a matplotlib-based library with cleaner default styles (`sns.set_theme`).
- **Readable charts:** title on the left, units on the axes (hours, percentages), reference lines (median), annotations, shading for context (nights), `despine()`.
- **Saving figures:** `fig.savefig(path, dpi=150)` for the README and blog.
- **Heatmaps:** `sns.heatmap` with white gaps between cells; empty cells mean "no data".
- **Bar charts for comparisons:** sorted bars, value labels, a reference line (average) drawn behind the bars (`zorder`).

### Testing and code quality
- **pytest:** finds functions named `test_...` in `tests/` and runs them; `assert` checks a result.
- **Arrange, Act, Assert:** prepare a situation, run the code, check the result.
- **Fixtures:** ready-made ingredients passed to tests; `tmp_path` (a temporary folder), `monkeypatch` (temporary replacements), `fake_records` (our fake API data in `conftest.py`).
- **Unit tests with fake data:** the real API and database are replaced, so tests are fast, offline and reliable.
- **Testing failure cases:** network errors are logged, real bugs crash (`pytest.raises`), a source outage still serves cached data.
- **`TestClient`:** sends requests to the FastAPI app without starting a server.
- **Continuous integration:** every push to `main` is checked on a clean machine; a red check blocks bad changes early.
- **CI branch filter:** CI runs only on `main`, not on the `data` branch that changes every 5 minutes.
- **pre-commit:** runs checks on every `git commit`; if a hook fixes a file, the commit is cancelled: `git add -A` and commit again.
- **Forgot a file in a commit:** make a new commit with it; never `git commit --amend` after a push, because it rewrites a commit already on GitHub.
- **Final newline:** every text file ends with a newline; a missing one failed the first CI run.
- **Local hooks vs CI:** hooks can be skipped locally; CI is the safety net.

### Notebooks and project hygiene
- **Execution order:** a notebook must run from top to bottom; "Restart & Run All" is the test. A `NameError` means a cell defining the variable is missing or placed below.
- **Imports and settings in the first cell:** defined once, in a standard order (standard library first, then third-party packages).
- **Relative vs absolute paths:** relative paths depend on where the code runs; absolute paths (built from `Path.home()`) are reliable.
- **Project layout:** `src/` for the app, `scripts/` for one-off scripts, `notebooks/` for analysis, `docs/` for documentation, `tests/` for tests.
- **`tree -I '...'`:** shows the project structure while hiding heavy folders.

### MLOps / infrastructure
- **cron and cron expressions:** run a task on a schedule; `*/5 * * * *` means every 5 minutes.
- **GitHub Actions:** GitHub runs a workflow (YAML) on temporary machines; triggers such as `schedule` and `workflow_dispatch`; `concurrency` prevents overlapping runs.
- **Scheduler vs job:** the scheduler decides when (cron-job.org), the job decides what (the workflow and script). Same split as Airflow.
- **Git scraping:** collect data on a schedule and store it as files committed to a Git repository.
- **Orphan branch:** a branch with no shared history with `main`; used to keep data separate from code.
- **Git worktree:** a second working folder for the same repository, here used to open the `data` branch next to the code.
- **Fine-grained tokens and least privilege:** a token limited to one repository and one permission (Actions: write); each component gets only what it needs.
- **Configuration through environment variables:** paths, URLs and allowed origins come from the environment (`BELIB_DB`, `CORS_ORIGINS`, `VITE_API_URL`), so the same code runs locally, on a server or in Docker.
- **Shell variable vs environment variable:** `read -s X` creates a variable for the current shell only; `export X` passes it to launched programs.
- **Secrets in CI:** GitHub repository secrets (`secrets.DATABASE_URL`) are encrypted and hidden in logs; stored without quotes.
- **Secrets in production:** each platform stores secrets and passes them as environment variables; `.env` is only for the laptop.
- **Rotating a leaked secret:** if a password is exposed (pasted in a chat, committed, shown in a screenshot), reset it immediately.
- **Workflow permissions:** `contents: read` for a workflow that never pushes (least privilege).
- **Two schedules, one token:** the same fine-grained token triggers both workflows (collect every 5 minutes, load every hour).

### Machine learning: data and evaluation
- **Target:** what the model predicts; here, whether at least one point is free at the station at the arrival time.
- **Data leakage:** the model sees, during training or testing, information it would not have in real use; scores then look better than reality.
- **Point-in-time features:** features built only from what was known at that moment (`first_seen_at`), never from later corrections.
- **Time split:** train on the past, test on the most recent period, because in real use the model predicts days it has never seen. A random split would put almost identical neighbouring rows (15 minutes apart) on both sides.
- **Cutoff:** the moment that separates training from testing; `start + (end - start) × (1 - test_share)`, e.g. 70% of the way through the period.
- **Gap (embargo) equal to the horizon:** a training row is kept only if its answer (time + horizon) is known before the cutoff.
- **Baseline:** a simple rule the model must beat; without one, a score means nothing.
- **Imbalanced target:** 90% "free"; a lazy forecast is right 90% of the time, so accuracy is misleading.
- **Brier score:** average squared gap between the probability and the outcome (1 or 0); 0 is perfect. Squaring makes confident mistakes costly, and the best score is obtained by giving the true chance (unlike the absolute error, which rewards exaggerating towards 0 or 100%).
- **Log loss:** like Brier but much harsher on confident mistakes; infinite for a 0% or 100% forecast that is wrong, hence clipping probabilities.
- **AUC:** over all pairs (one positive, one negative), the share where the positive gets the higher probability; 0.5 is a coin flip, 1 is perfect sorting. Measures ranking, not the size of the probabilities.
- **Scores on subsets:** AUC on "full now" and "free now" rows, because the average over all rows is dominated by easy cases.
- **Mutual information:** how much knowing a feature reduces uncertainty about the target, including non-linear links.
- **Redundant features:** two features carrying the same information (`hour` and `minute_of_day`); keep one.

### Machine learning: models
- **Decision tree:** a sequence of yes/no questions on the features, ending in a prediction.
- **Gradient boosting (LightGBM):** hundreds of small trees built one after another, each correcting the errors of the previous ones; the learning rate sets how much each tree corrects.
- **Overfitting:** the model memorises noise in the training data; the training score keeps improving while the score on unseen data stops improving or gets worse.
- **Validation set and early stopping:** the last part of the training period is held back; training stops when its score has not improved for 50 trees, and the best number of trees is kept. Validation chooses settings; the test gives the final grade.
- **Multi-horizon model:** one model for 15, 30 and 60 minutes, with `horizon_min` as a feature; the same situation appears once per horizon. Related questions share patterns, and there is one model to maintain.
- **Drift towards the usual level:** the further ahead, the closer the forecast gets to the station's usual chance at that hour; a full station's chance rises with the horizon, a free station's chance falls.
- **Categorical features (`astype("category")`):** labels such as arrondissements are not quantities; as categories, trees can group them freely ("is it in {8e, 16e, 17e}?"). The list of categories is saved with the model so the API encodes them the same way.
- **Feature importance (gain):** the share of the model's improvement that comes from splits on each feature.
- **Training/serving skew:** differences between how features are built for training and for live forecasts; avoided by sharing `features.py`.

### MLOps: experiment tracking
- **MLflow:** a logbook of training runs; each run records its parameters, its metrics and its files (artifacts), so experiments can be compared.
- **Tracking store:** where MLflow keeps the logbook; here a local SQLite file (`mlflow.db`), not committed to Git.
- **Reference run:** the first run, against which every later experiment is compared.
- **Generated outputs stay out of Git:** `models/`, `mlflow.db`, `mlruns/` and `mlartifacts/` can be recreated, so they are in `.gitignore`.
- **Measure before optimising:** time each stage (dataset building 15 s, training 6 s) to know where the cost really is.

### Python packaging and project structure
- **Organising by pipeline stage:** one folder per stage (`ingest/`, `stats/`, `ml/`, `api/`), so each folder answers one question.
- **Single source of truth (`config.py`, `db.py`):** shared settings and helpers written once; a change is made in one place.
- **Package `__init__.py`:** marks a folder as a Python package; it can also re-export names (`app`) so old import paths keep working.
- **Entry points (`[project.scripts]`):** short commands such as `uv run belib-train`; they need a `[build-system]` and stay valid when files move.
- **`main` vs `cli`:** `main` does the work with Python values; `cli` reads the command line and calls `main`. The command must point to a function callable with no arguments.
- **`git mv`:** moves a file and keeps its history.
- **One change per commit:** a reorganisation is committed alone, so any breakage is clearly caused by the move; the tests confirm it is safe.
- **`--no-dev` in automation:** installs only runtime dependencies, keeping scheduled jobs fast.
- **File permissions:** a read-only file (`chmod u+w` to fix) makes pre-commit hooks fail.

### Serving a model
- **Training/serving skew:** a feature computed differently in production than in training; the model still answers confidently, but wrongly, and nothing crashes. The main risk when serving a model.
- **Same code on both sides:** the live features are built with the training functions (`clean_events`, `point_states`, `station_features`), and the habit counting is one shared function (`daily_free_counts`).
- **The nightly update trap:** `last_updated` is reset at 03:35 without any real change; "now − last_updated" would say a car arrived 4 hours ago instead of 15. Live charging times use the last real change (`point_last_change`), and a live status that differs from it counts as a new real change.
- **In-sample leak:** a feature computed from the same rows it describes (a habit including the row's own day) contains part of the answer in training but not in real use; the model learns to trust it and fails on new data.
- **Previous days only:** each row's habit uses only the days before its own day, exactly what the live app will know.
- **Compare runs on the same data:** new data moves the cutoff and changes all scores; a feature is judged against a reference run trained and tested on the same period.
- **Refactor check:** after moving code without changing the calculation, the scores must be exactly the same.
- **Precomputed serving inputs:** heavy history computations are done hourly by a batch job; the API only reads small tables.
- **Upsert:** insert the row if its key is new, otherwise replace it, even with the same values; never deletes. `ON CONFLICT DO NOTHING` (events) skips existing rows instead.
- **Loading a model once:** the model file is read at the first request and kept in memory.
- **Same feature order and categories:** the model receives the columns in the training order, and arrondissements with the codes saved at training time; an unseen value is passed as unknown.
- **Graceful degradation:** without the database, forecasts still work with less information; without a model, the API answers 503 and the map falls back to the live status.
- **Validating inputs:** only the horizons the model learned (15, 30, 60) are accepted; others get 422.
- **A served model must be retrained on all the data:** the evaluation model learned from the first 70% only.

### MLOps: production model and retraining
- **Evaluation model vs production model:** the evaluation (70% train, 30% test) measures whether the method works; the production model applies the same method to 100% of the data and is the one served. The evaluation model is discarded after scoring.
- **Which score to report:** the evaluation score on unseen days, with its period; the production model has no test period of its own.
- **Number of trees without validation:** the production model reuses the number found by early stopping during the evaluation.
- **Retraining:** rebuilding the model regularly with the newest data; here every night, so the model learns recent days, weekends and changes (holidays, new chargers).
- **Where a model lives:** not in Git (it grows the repository, triggers CI, mixes code and outputs, and would need write access to `main`); here in Postgres, with its description and scores, the most recent seven kept in full.
- **Model versions:** each run is a row; the API takes the newest, and an older one can be restored if a night goes wrong.
- **Publishing on purpose:** `--publish` is required to replace the served model, so experiments stay local.
- **Hot reload:** the API checks the database every hour and switches to a new model without restarting.
- **Reading quality over time:** a worse score can mean a harder test period; the gap with the simple rules on the same period is the line to watch.

### Deployment
- **Hosting platform (Render):** rents a machine that runs the code 24/7 and gives it a public HTTPS address; connected to GitHub, it rebuilds on every push.
- **Web service vs static site:** a web service runs a program (the API); a static site only serves files built once (the map's HTML, CSS and JavaScript), so it is cheap and always on.
- **Sleeping free service and cold start:** the free API stops after 15 minutes without requests; the next visitor waits about a minute while it starts again.
- **Continuous deployment (CD):** every push to `main` is built and put online automatically.
- **`PORT` and health check:** the platform must know which port the app listens on, and calls `/health` to check it is alive.
- **System libraries in slim images:** `python:3.12-slim` lacks some Linux libraries that Python packages load at run time; LightGBM needs `libgomp1` (OpenMP). A laptop hides the problem because the library is already installed.
- **Build-time vs run-time, online:** `VITE_API_URL` is written into the map when it is built (change it, then redeploy); `CORS_ORIGINS` is read when the API starts and must match the map's address exactly.
- **`404 Not Found` at the API's root:** normal; the API only answers on its endpoints (`/health`, `/model`, `/docs`).
- **A disabled job fails silently:** nothing turns red when a scheduler never starts a job; check the outcome (here `trained_at` in `/model`), not only that the job exists.
- **Hot reload, in practice:** after a new model is published, the API switches within an hour, or at once after a restart.

### Monitoring
- **Check the outcome, not the setup:** the age of the served model says whether training works; a job that exists but never runs raises no error.
- **Freshness threshold:** how old data may get before it counts as a problem; set from the schedule plus a margin (hourly loading → 2 hours, nightly training → 36 hours).
- **Expected count:** with a run every 5 minutes, a day has 288 runs; "284 of 288" says more than "284".
- **Quality over time:** a score alone moves with the test period; the gap with a simple rule on the same period is the signal.
- **`NaN` and JSON:** JSON has no `NaN`; an undefined score is sent as `null` and shown as a dash.
- **A page answers in order of urgency:** first "is anything broken?", then "is the model still worth it?", then the details.

### Frontend: pages, preferences, design
- **Single-page app and rewrite rule:** the app is one HTML page; a static host must answer every unknown path with `index.html` (rewrite, not redirect) so the code can read the address and show the right page.
- **`localStorage`:** small key–value storage kept by the browser for one site; good for preferences, not shared between devices.
- **State in the address:** `?station=...` makes a view shareable; `history.replaceState` changes the address without adding a back-button entry.
- **`prefers-color-scheme`:** the device's light or dark setting, readable by CSS and JavaScript.
- **No flash of the wrong theme:** set the theme in a tiny script in `index.html`, before React and the styles load.
- **Internationalisation (i18n):** all texts in one dictionary per language, chosen through a React context; numbers formatted per language.
- **Repeated query parameters:** `?connector=Type 2&connector=CCS` sends a list; FastAPI reads it as `list[...]`.
- **Visual hierarchy:** size, weight and spacing tell the reader what matters; boxes, icons and gradients on everything flatten it.

### Docker
- **Image vs container:** an image is a frozen package (code, dependencies, system); a container is a running instance of it.
- **Dockerfile:** the recipe used to build an image.
- **Layers and caching:** each instruction creates a cached layer; copying dependency files before the code makes rebuilds fast.
- **Locked installs:** `uv sync --frozen` and `npm ci` install exactly the versions in the lock files.
- **Multi-stage build:** build with Node, then keep only the static files served by nginx; a much smaller final image.
- **`.dockerignore`:** keeps unneeded files (`.venv`, `node_modules`, `.git`, data) out of the image.
- **Listening on `0.0.0.0`:** inside a container, `127.0.0.1` only accepts connections from the container itself.
- **Port mapping (`"8080:80"`):** connects a port on the host to a port in the container.
- **Docker Compose:** builds and starts several containers with one command.
- **Build-time vs run-time configuration:** `VITE_API_URL` is baked into the frontend at build time; `CORS_ORIGINS` is read by the API when it starts.
- **Browser vs container networking:** frontend code runs in the browser, so it calls the API through the host's published port (`localhost:8000`), not the Compose service name (`api`).

### Web
- **HTTP methods:** GET reads (safe, idempotent); POST creates or triggers an action (side effects, not idempotent).
- **HTTP status codes:** 200 OK · 204 OK with no content · 401 bad credentials · 404 not found (also used by GitHub to hide resources) · 422 invalid input · 503 service unavailable.
- **FastAPI routes:** `@app.get("/path")` maps a URL to a function.
- **Path vs query parameters:** `/points/{id_pdc}` (part of the path) vs `/points?statut=Disponible` (after `?`).
- **Pydantic models as an API contract:** describe and validate exactly what an endpoint returns; documented automatically in `/docs`.
- **Caching:** call the source at most once per minute whatever the traffic.
- **Graceful degradation:** if the source is down, serve the last known data instead of failing.
- **CORS:** browsers block a page from reading responses from another origin unless the server allows it.
- **Map tiles:** the map is cut into small square images per zoom level; Leaflet downloads only those on screen.
- **Leaflet / react-leaflet:** Leaflet draws interactive maps; react-leaflet wraps it as React components.
- **React `useState` / `useEffect`:** state that re-renders the page when it changes; effects run side work such as API calls.
- **Effect cleanup:** the function returned by `useEffect` runs when the component unmounts; used to `clearInterval`.
- **Loading / error / success states:** a good interface always handles all three.
- **Debugging a request:** API logs (did the request arrive?), browser Console (error message) and Network tab (URL, status).
- **Response headers:** information about a response (`content-length`, `content-type`, `vary`), separate from the body.

### Python
- **`collections.Counter`:** counts occurrences; a missing key returns 0.
- **`collections.defaultdict(list)`:** a dictionary where a missing key starts as an empty list.
- **`sum(condition for x in items)`:** counts matches, since `True` equals 1.
- **uv, `pyproject.toml`, `uv.lock`:** project metadata, dependencies and exact locked versions; `uv run` uses the right environment; `--dev` for development-only tools.
- **PEP 8 and ruff:** Python style conventions and a tool that checks and formats code.
- **Specific exceptions:** catch only the errors you expect (`requests.RequestException`, `ValueError`); `except Exception` hides real bugs.
- **`raise ... from None`:** raise a clean error without showing the original one.
- **`argparse`:** command-line arguments and options (`--days 2`).
- **python-dotenv:** reads `.env` into environment variables; supports `${VAR}` substitution.

---

## Daily log

### 25 Nov 2026
- Compared project ideas; chose Belib' EV charging availability forecasting.
- Explored the Belib' API: 2,104 points, fields and statuses.
- Built a local SQLite collector with event-based storage; checked the first 30 minutes of data with SQL (`LAG`).
- Moved collection to GitHub Actions with a `data` branch; GitHub's `schedule` did not run, so added cron-job.org calling `workflow_dispatch` (tested with curl: 204).
- Started the FastAPI backend.

### 26 Nov 2026
- Checked the first day of data: 263 successful runs, clear daily pattern (quiet nights, morning peak 08:00–09:30 Paris).
- Found data-quality issues: mass update at 03:35 UTC, about 87 points without a location, "Paris centre" (see `NOTES.md`).
- Created `PROGRESS.md` and `NOTES.md`.
- Added `/arrondissements` and CORS.
- Built the React + Leaflet map; working end to end (Paris API → FastAPI → React).
- Debugged a "Failed to fetch": the page had loaded before the API was started.

### 27 Nov 2026
- Worked on grouping points into stations (`/stations`) and on refreshing the map every minute.

### 28 Nov 2026
- Wrote the Docker setup: API image (uv), frontend image (Node build + nginx), `compose.yaml`, `.dockerignore` files; made CORS origins configurable.
- Cleaned up the project structure: `docs/`, `scripts/`, `notebooks/`, `tests/`; removed the old loop collector and the Vite template assets.
- Checked out the `data` branch as a Git worktree.
- First exploratory analysis (`notebooks/01_eda.ipynb`):
  - 22% of events were same-status noise and were removed.
  - 13,772 complete sessions; median 2 h 26; about 11% longer than 10 hours.
  - Daily occupancy cycle with peaks at 12:00–13:00 and 20:00–21:00 and a low at 08:00.
  - 50 points broken the whole time; about 84% never broken.
- Fixed notebook issues: analysis window starting at the first collector run, missing cells (`NameError`), figures saved outside the project (switched to absolute paths).
- Saved two figures in `docs/img/`.
- Station map confirmed: 399 stations, refreshes every minute; Docker verified end to end.
- Lint: ruff fixes (sorted imports, `datetime.UTC`, specific exceptions).
- Second analysis pass: heatmap by day and hour, occupancy by arrondissement (west/east contrast, quieter Saturday mornings).
- Created the Postgres database on Neon; reset the database password after it was exposed.
- Wrote the schema and an idempotent loader (`COPY` + staging + `ON CONFLICT`); loaded 45,198 events.
- Automated loading: `load.yml` workflow, `DATABASE_URL` GitHub secret, hourly cron-job.org trigger (204).
- Collector now writes sorted `points.csv` and `state/latest.csv`.
- Added the first history endpoint: `/stations/activity`.
- Removed an empty `env` file pushed by mistake.
- Added the hourly activity chart to each station popup (loaded on open, cached per station).
- Passed the database URLs to the API container with `env_file`; verified `/stations/activity` in Docker.

### 29 Nov 2026
- Found GitHub Actions "Internal server error" failures overnight: a GitHub infrastructure problem, not the code. Measured the gap with SQL: 30 minutes (03:01–03:31 UTC). Collection resumed on its own.
- Wrote the test suite (17 tests) and the CI workflow.
- Created `docs/PROJECT_GUIDE.md`: full explanation of the project for the README and the blog.

### 30 Nov 2026
- First CI run failed on formatting: files missing their final newline. Fixed with ruff.
- Added pre-commit hooks; the first run fixed 15 files across the project.
- Reran the notebook with a full weekend.
- Weekday vs weekend comparison: the weekend is shifted about 2 hours later and is flatter; largest gap at 10 h (−21.9 points); weekend slightly busier between 16 h and 18 h.
- Updated the notebook: all interpretations rewritten with the 4.6-day results; new section on collection gaps; new cell on very short and very long sessions; weekday vs weekend as section 8; summary moved to the end; absolute image path; deprecated `dayofweek` replaced by `day_of_week`.
- Key results of the rerun: 22% noise again (structural); median session stable at about 2 h 30; longest session 66 h; quietest moment Sunday 9 h (about 29%); Saturday evening busy, Sunday evening quiet; arrondissement ranking unchanged; 79% of points never broken.

### 1–4 Dec 2026
- Wrote the training dataset builder (`features.py`) with point-in-time features, the target from the truth, gap removal and tests.
- Notebook `02_dataset.ipynb`: 320,220 rows, 395 stations; time split; baseline "same as now" right 94% of the time; feature study (mutual information, redundancy).
- Concluded that the 30-minute forecast alone adds little for drivers.

### 4–5 Dec 2026
- Redefined the project (v2): four driver features; wrote `docs/PROJECT_V2.md`.
- Step 16: explored the static Belib' dataset (97% of located points matched; only 51 fast points); loaded it hourly into `point_specs`; power, connectors, fast chargers and filters in the API and on the map.
- Step 17: station statistics job (reliability over the last 7 days, chance of a free charger by hour on weekdays and weekends), run hourly; reliability badge and "best time to come" chart in each popup, with plain wording for drivers.
- Step 18: wrote the training script (`train.py`): one LightGBM model for three horizons, time split with a gap, two baselines, scores per horizon, MLflow tracking.

### 8 Dec 2026
- Studied the concepts behind step 18 one at a time: why the split is by time, how probabilities are scored (Brier, log loss, AUC), the hard cases (full stations), multi-horizon modelling, boosting and early stopping, the cutoff formula, categorical features.
- First training run on real data (up to 8 Dec): LightGBM beats both baselines on every horizon and every score; about 2% better than the historical rate; gain over "same as now" grows from 22% (15 min) to 35% (60 min); full stations remain the hard case (AUC 0.72).
- Reorganised the code by pipeline stage, with `config.py`, `db.py`, API schemas and short commands; updated workflows and the Dockerfile; all 45 tests pass.
- Learned two Git lessons: pre-commit cancels the commit when it fixes files; read-only files make hooks fail.
- Next: add each station's habits as a feature, computed from the training period only, and compare with the first run in MLflow.

### 10 Dec 2026
- New reference run on data up to 10 Dec (cutoff 6 Dec): LightGBM Brier 0.0503 against 0.0517 (history) and 0.0719 (same as now); scores not comparable with the 8 Dec run because the test period changed.
- Added the station habits feature; first version computed habits from all training days.

### 11 Dec 2026
- The habits feature made the model worse (Brier 0.0564, AUC full now 0.65): an in-sample leak, the habit included the row's own day.
- Fixed with "previous days only": Brier 0.0500, small gain on every score and horizon; feature kept. Three runs compared in MLflow.

### 12 Dec 2026
- Step 19 part 2: hourly job now fills `station_habits` and `point_last_change`; habit counting moved to a shared function (`daily_free_counts`) used by training and serving.
- Learned what training/serving skew is, with the example of the nightly update that would reset charging times.

### 16 Dec 2026
- Installed step 19 part 2: identical training scores (refactor check), new tables filled in Neon (18,924 habits, 2,017 points).
- Step 19 part 3: `ml/predict.py` and `/forecast`; first real forecasts from the API.
- Step 19 part 4: arrival-time selector and forecast colours on the map.
- 56 tests pass.
- Next: retrain the served model on all the data, make the model available outside the laptop, then deploy (step 21); wait-or-leave model (step 20).

### 18 Dec 2026
- Step 21 part 1: `belib-train` now evaluates (70/30), then trains the production model on all the data (2,526,435 rows, 248 trees); evaluation Brier 0.0411 against 0.0427 (history) and 0.0589 (same as now).
- Step 21 part 2: `model_versions` table, `--publish`, nightly `train.yml` triggered by cron-job.org at 04:20 Paris; the API loads the newest model from Postgres every hour; `/model` endpoint.
- First model published by hand; `/model` answers with source "database".
- 64 tests pass.
- Lesson: duplicate names in the Downloads folder (`PROGRESS(2).md`) can make a copy command take an old file; clear old copies before downloading.
- Next: deploy the API and the map online (step 21 part 3).

### 19–23 Dec 2026
- Place search: addresses and places from IGN Géoplateforme (free, no key), stations by name, or the device's location; the sidebar lists the 6 closest stations with straight-line distance, walking time and live or predicted status.
- Map-first layout: sidebar next to a full-height map on desktop, bottom sheet on phones; overview with key figures and the best options; pins small when zoomed out, with a figure inside when zoomed in.
- Fixed the "best times" chart showing 00:00 as both best and busiest time at 100%: when every hour has about the same chance, one line says so.

### 30 Dec 2026
- Wrote the complete `README.md`; its setup, training and forecast steps were tested in a clean clone.
- Fixed the API Docker image: it crashed at startup because LightGBM needs `libgomp1`, absent from `python:3.12-slim`.
- Added `.env` to `.dockerignore`, as the documentation already said.
- Updated the guide for the sidebar, the place search and the station panel.
- Found that `train.yml` had run only once (23 Dec): the nightly cron-job.org trigger must be checked.

### 31 Dec 2026
- Deployed the app on Render (free plan): the API as a Docker web service, the map as a static site; both redeploy on every push to `main`. Live at https://belib-forecast.onrender.com.
- First deploy crashed at start: `libgomp.so.1` missing; the `libgomp1` line in the Dockerfile fixed it once pushed.
- Configured `DATABASE_URL`, `PORT` and `CORS_ORIGINS` on the API, `VITE_API_URL` on the map.
- `/model` online showed a model from 23 Dec: the cron-job.org training job was disabled ("Enable job" off). Enabled and tested it; after restarting the API, `/model` showed the new model (trained 09:16 UTC, Brier 0.0241 on the holiday test period 20–31 Dec).
- Lesson: a scheduler that never starts a job raises no error, and the app keeps working on an old model; monitoring must check the model's age.
- Redesigned the map: midnight-violet theme, violet wash on the map, light theme (first visit follows the device), French and English, favourites, shareable links, Google Maps and Waze directions; page title and description set.
- Several connectors at once: `connector` can be repeated; a point matches if it has any of them; 3 new tests.
- Brand review: "Belib'" belongs to the City's network; EVIO dropped because an EV charging brand with that name already exists; LIBRE kept as working name; cursive L chosen as the symbol; three wordmark options drawn (choice pending).
- Step 21 part 4: `GET /monitoring` (model age, data freshness, live feed, alerts, scores of every training) and the monitoring page; 5 new tests, 72 in total. Ruff caught an unneeded `.replace("Z", "+00:00")` (Python 3.11+ reads the "Z" itself).
- The online `/monitoring` answered "Not Found": the static site needed a rewrite rule (`/*` → `/index.html`).
- First real look: 3 trainings stored (18, 23, 31 Dec); the model is only 1% better than the history rule on the holiday period.
- Redesigned the monitoring page as a report: a verdict sentence, the chart with the model's gap over the best rule shaded, the checks in a ruled column, a training log linked to the chart.
- Wrote `docs/VISUAL_IDENTITY.md`.
- Lesson: an old API process kept port 8000 busy (`address already in use`); `fuser -k 8000/tcp` frees it.
- Next: choose the wordmark and apply the new identity; wait-or-leave (step 20); renew the GitHub token around 15 Feb.
