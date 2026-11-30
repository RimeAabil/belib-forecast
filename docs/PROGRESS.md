# Belib' Forecast — Progress

Forecasting the availability of Belib' EV charging points in Paris.
Goal: learn web development and MLOps through one end-to-end data science project.

**Started:** 25 Nov 2026 · **Target:** about 4 weeks · **Repo:** https://github.com/RimeAabil/belib-forecast · **Last update:** 30 Nov 2026

---

## Current status

| Part | Status | Details |
|---|---|---|
| Data collection (24/7) | Done | cron-job.org → GitHub Actions → `data` branch, every 5 minutes |
| Database loading (24/7) | Done | cron-job.org → GitHub Actions → Postgres on Neon, every hour at minute 7 |
| Database (Postgres on Neon) | Done | Tables `points`, `events`, `runs`; 45,198 events at first load |
| Backend (FastAPI) | Done | Live endpoints + history endpoint `/stations/activity` (verified on real data) |
| Frontend (React + Leaflet) | Done | Station map (399 stations), refreshes every minute, hourly activity chart in each popup |
| Docker | Done | `docker compose up --build` works; API container receives the database URLs through `env_file` |
| Tests and CI | Done | 17 pytest tests; CI on every push to `main` (lint, formatting, tests, frontend build); pre-commit hooks |
| Exploratory analysis | Done (second pass) | `notebooks/01_eda.ipynb`, rerun on 30 Nov with a full weekend; weekday vs weekend comparison |
| Model | Not started | Needs at least one full week of data (from Wed 2 Dec) |
| Deployment and monitoring | Not started | Week 4 |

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

### Week 3 — Modeling
- [ ] Define the target (likely: at least one point free at the station in 30 minutes)
- [ ] Training dataset (one row = one station at one moment)
- [ ] Train/test split by time (no leakage)
- [ ] Baseline 1: status in 30 minutes = status now
- [ ] Baseline 2: historical probability for this station at this hour
- [ ] LightGBM model beating both baselines
- [ ] Experiments tracked in MLflow
- [ ] Best model registered and served by the API (`/forecast`)

### Week 4 — Production
- [ ] Forecasts shown on the map
- [ ] Each forecast compared automatically with what actually happened
- [ ] Monitoring page: accuracy over time, data freshness, collector health
- [ ] Scheduled retraining
- [ ] Tests (pytest) for the API and the collector
- [ ] CI with GitHub Actions: lint, tests, build
- [ ] CD: automatic deploy on push
- [ ] App deployed online with a public URL
- [ ] README: architecture diagram, results, lessons learned
- [ ] Demo video
- [ ] Portfolio case study
- [ ] First blog post

### Stretch goals
- [ ] Add charger power (`puiss_max`) from the static Belib' dataset
- [ ] Show fast vs slow chargers on the map
- [ ] Add weather features
- [ ] Session-duration model ("when will this charger be free?")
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

### Reminders

| Item | Date |
|---|---|
| GitHub token expires (renew a few days before) | 23 Feb 2027 |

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
- [ ] Station popup with the hourly activity chart
- [ ] CI checks on a commit
- [ ] Model vs baselines results
- [ ] Monitoring page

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
- **pre-commit:** runs checks on every `git commit`; if a hook fixes a file, add it and commit again.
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
