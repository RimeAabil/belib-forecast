# Belib' Forecast — Project Guide

A complete explanation of the project: what it does, how every part works, why each decision was made, what the data shows, and what went wrong along the way.
Written as the reference for the README, the portfolio case study and the blog posts.

**Status:** 29 Nov 2026 · collection, database, API, map, Docker, tests and CI working · model starting once a full week of data is available.

---

## Contents

1. [The project in one page](#1-the-project-in-one-page)
2. [The problem](#2-the-problem)
3. [The data source](#3-the-data-source)
4. [Architecture](#4-architecture)
5. [Collecting the data](#5-collecting-the-data)
6. [Running the collection 24/7 for free](#6-running-the-collection-247-for-free)
7. [The database](#7-the-database)
8. [The API](#8-the-api)
9. [The map](#9-the-map)
10. [Docker](#10-docker)
11. [Tests and continuous integration](#11-tests-and-continuous-integration)
12. [What the data shows](#12-what-the-data-shows)
13. [Data quality](#13-data-quality)
14. [Security and secrets](#14-security-and-secrets)
15. [Problems met and how they were solved](#15-problems-met-and-how-they-were-solved)
16. [What comes next: the model and production](#16-what-comes-next-the-model-and-production)
17. [Lessons learned](#17-lessons-learned)
18. [Material for blog posts](#18-material-for-blog-posts)
19. [Glossary](#19-glossary)

---

## 1. The project in one page

**What it is.** A web application that shows the live availability of the 399 Belib' electric-vehicle charging stations in Paris on a map, with each station's typical busy hours, and that will forecast whether a charger will be free in the next 30 minutes.

**Why it exists.** It is a learning project to practise web development and MLOps on a real problem, end to end: collecting data, storing it, serving it through an API, showing it in a web interface, packaging and testing everything, and finally training, serving and monitoring a model.

**What makes it a real system rather than a notebook.**
- The data does not exist as a dataset: it is collected every 5 minutes, 24 hours a day, by automated jobs.
- The data keeps arriving after deployment, so the model will have to be retrained and monitored, which is the core of MLOps.
- The result is a working application that anyone can open, not a set of charts.

**Stack.**

| Layer | Tools |
|---|---|
| Collection | Python, requests, GitHub Actions, cron-job.org |
| Storage | CSV files on a Git branch, Postgres on Neon |
| Analysis | pandas, matplotlib, seaborn, Jupyter |
| Backend | FastAPI, Pydantic, psycopg |
| Frontend | React, TypeScript, Vite, Leaflet, OpenStreetMap |
| Packaging | Docker, Docker Compose, nginx |
| Quality | ruff, pytest, GitHub Actions CI |
| Environment | uv (Python), npm (JavaScript) |

**Cost.** Zero. Every service runs on a free tier, and none required a bank card.

---

## 2. The problem

Electric-car drivers in Paris depend on public charging points. A free charger now may be taken in ten minutes; a busy one may free up soon. Existing apps show the current status only. A driver planning a trip would rather know: *will there be a free charger at this station when I arrive?*

This is a forecasting problem with useful properties for learning:
- **The data is public and real-time**, so no users are needed to generate it.
- **It changes all the time**, so the system must keep collecting and the model must keep up.
- **The answer can be checked**: thirty minutes after a forecast, the real status is known. Accuracy can be measured continuously, in production.

**Why this subject rather than another.** Several ideas were considered: a food-price early-warning system, a research-paper recommender, a Vélib' bike forecaster. Bike-share forecasting is a classic, with many existing projects. Charging-point forecasting is much less explored, it needs no users, and the problem is richer: a charge lasts from minutes to many hours, so the question "when will this charger be free?" is genuinely interesting.

---

## 3. The data source

**Dataset.** "Belib' — Points de recharge pour véhicules électriques — Disponibilité temps réel", published by the Ville de Paris on its open-data portal.

**Access.** One HTTPS request returns the whole dataset as JSON, with no key and no pagination:

```
https://opendata.paris.fr/api/explore/v2.1/catalog/datasets/belib-points-de-recharge-pour-vehicules-electriques-disponibilite-temps-reel/exports/json
```

**One row is one charging point** (a plug), not a station. About 2,104 points in total.

| Field | Meaning |
|---|---|
| `id_pdc` | Charging point identifier, e.g. `FR*V75*E9006*02*2` |
| `statut_pdc` | Current status |
| `last_updated` | When the point last reported |
| `adresse_station` | Station address |
| `arrondissement` | e.g. `06e Arrondissement`, `Paris centre` |
| `coordonneesxy` | `{lat, lon}` |
| `code_insee_commune` | `75056` for Paris |
| `url_description_pdc` | Link to the static dataset (power, connector type) |

**Statuses seen:** Disponible, Occupé (en charge), Mise en service planifiée, En maintenance, Inconnu. On the first day: 1,016 available, 929 charging, 83 planned, 50 in maintenance, 26 unknown.

**The key constraint: there is no history.** The feed only shows the current state of each point. To study how the network behaves over time, or to train a model, the history has to be built by collecting the feed repeatedly. Everything in the first part of the project follows from this.

**Licence.** Open data from the Ville de Paris; the source must be credited.

---

## 4. Architecture

Three pipelines, each with its own schedule:

```
COLLECTION — every 5 minutes
cron-job.org ──POST──▶ GitHub API (workflow_dispatch)
                         └─▶ GitHub Actions: collect.yml
                               └─▶ collect_once.py ──GET──▶ Paris open-data API
                               └─▶ commit CSV files to the `data` branch

LOADING — every hour, at minute 7
cron-job.org ──POST──▶ GitHub API (workflow_dispatch)
                         └─▶ GitHub Actions: load.yml
                               └─▶ load_to_db.py --days 2
                               └─▶ Postgres on Neon

SERVING — on request
Browser (React + Leaflet map)
   └─▶ FastAPI
         ├─▶ live status: Paris open-data API (60-second cache)
         └─▶ history: Postgres
```

**Why three separate pipelines.** Each one has a different job and a different rhythm. Collection must be frequent so no change is missed. Loading the database can be hourly, because history does not need to be up to the minute. Serving happens whenever someone opens the map. Separating them means one can fail without breaking the others: if the database is down, collection continues; if collection stops for half an hour, the map still shows live data.

**Repository layout.**

```
belib-forecast/
├── .github/workflows/
│   ├── collect.yml          collection (every 5 minutes)
│   ├── load.yml             loading into Postgres (every hour)
│   └── ci.yml               lint, tests and frontend build on every push
├── docs/                    NOTES.md, PROGRESS.md, PROJECT_GUIDE.md, img/
├── frontend/                React app + Dockerfile
├── notebooks/               01_eda.ipynb
├── scripts/                 explore.py
├── sql/                     schema.sql
├── src/belib_forecast/      api.py, collect_once.py, load_to_db.py
├── tests/                   pytest suite
├── compose.yaml
├── Dockerfile
├── pyproject.toml
└── uv.lock
```

The rule behind it: `src/` contains what the application needs to run; `scripts/` and `notebooks/` contain one-off exploration and analysis; `tests/` contains tests; `docs/` contains documentation. The collected data lives on a separate Git branch, never mixed with the code.

---

## 5. Collecting the data

### 5.1 First look

The first script, `scripts/explore.py`, downloads the dataset once and prints the columns, an example row and the count of each status. Looking at the data before writing the collector revealed the shape of the problem: one row per plug, a status, a timestamp, nested coordinates, and some points with no location at all.

### 5.2 Event sourcing: store changes, not snapshots

The naive approach is to save the full table every 5 minutes. That is 2,104 rows × 288 fetches per day, about 600,000 rows a day, most of them identical to the previous fetch.

Instead, the collector stores **an event only when something changes**: a new status or a new `last_updated` for a point. This is **event sourcing**. The current state is not stored directly; it is rebuilt by replaying events.

A bank account is the classic analogy. Storing only the balance tells you the balance now. Storing every transaction tells you the balance at any moment in the past and why it changed. For one charging point, three events are enough to know its whole morning:

```
08:02  Disponible
08:47  Occupé (en charge)   ← a car plugs in
10:15  Disponible           ← it leaves after 1 h 28
```

From these events, the state at any moment, the duration of each session and the usage of each point can all be computed. In practice the collector writes about 14,000 events a day instead of 600,000 rows.

### 5.3 Idempotency

An operation is **idempotent** when running it twice gives the same result as running it once. Every step of this project is designed that way, because in real pipelines jobs crash, get retried, or run twice by mistake. If every step is idempotent, the answer to any incident is simply "run it again".

The first collector used SQLite with a primary key `(id_pdc, last_updated, statut)` and `INSERT OR IGNORE`: an event already stored is skipped. The current collector achieves the same result by comparing with the previous state (below), and the database loader uses `ON CONFLICT DO NOTHING`.

### 5.4 From a loop to a run-once job

The first collector was a Python script with a `while True` loop that slept 5 minutes between fetches. That only works while a laptop stays on.

The current collector, `collect_once.py`, **runs once and exits**. An external scheduler decides when it runs. Separating *when* (the scheduler) from *what* (the job) is how production pipelines are built; tools like Airflow work the same way.

Because the job does not stay in memory between runs, it saves the last known status of each point in `state/latest.csv`. At each run it:

1. fetches the current data from the Paris API,
2. compares each point with its previous state,
3. appends the changed points to `events/YYYY-MM-DD.csv` (one file per day keeps files small),
4. rewrites `state/latest.csv` and `points.csv` (static information: address, coordinates),
5. appends one line to `runs.csv`: time, number of points, number of new events, error if any.

`runs.csv` is the collector's own health log and the first piece of monitoring in the project.

### 5.5 Two timestamps

Each event has two times:
- `last_updated`: when the charging point reported the change (the true event time),
- `first_seen_at`: when the collector noticed it.

The gap between them is the polling delay, 1 to 5 minutes. Analyses always use `last_updated`.

### 5.6 Error handling

The collector catches only the errors it expects: network problems (`requests.RequestException`) and invalid JSON (`ValueError`). These are logged in `runs.csv` and the run ends cleanly. Any other error is a bug in the code and is allowed to crash, so the workflow turns red and GitHub sends an email. An earlier version caught every exception, which would have hidden real bugs behind a misleading "source unavailable" message; the linter flagged it.

---

## 6. Running the collection 24/7 for free

### 6.1 GitHub Actions and the `data` branch

GitHub Actions runs workflows (described in YAML) on temporary machines that GitHub provides. For a public repository, it is free and unlimited.

The collection workflow, `collect.yml`:
1. checks out the code from `main`,
2. checks out the `data` branch into a separate folder,
3. installs uv and runs `collect_once.py` on that folder,
4. commits and pushes the updated CSV files to the `data` branch.

The `data` branch is an **orphan branch**: it shares no history with `main`. Code and data live in the same repository but never mix. This pattern of collecting data on a schedule and committing it to Git is known as **git scraping**.

`concurrency` in the workflow guarantees that two collections never run at the same time.

### 6.2 Why cron-job.org

GitHub Actions has its own scheduler (`schedule:` with a cron expression). In this project it never triggered a single run. GitHub's scheduled workflows are known to be delayed or skipped, especially at short intervals.

The fix was to use **cron-job.org**, a free service whose only job is to call a URL on a schedule. Every 5 minutes it sends a request to the GitHub API that starts the workflow, exactly as if someone pressed the "Run workflow" button:

```
POST https://api.github.com/repos/RimeAabil/belib-forecast/actions/workflows/collect.yml/dispatches
Authorization: Bearer <token>
Accept: application/vnd.github+json
Body: {"ref":"main"}
```

GitHub answers `204 No Content` when it accepts the request. In the first 21 hours this produced 263 runs, all successful, with almost no gaps.

The split is clean: **cron-job.org is the clock; GitHub Actions is the worker.**

### 6.3 Why POST

HTTP methods carry meaning. `GET` reads and must never change anything; browsers and crawlers send GET requests freely and may repeat them. `POST` asks the server to *do* something. Starting a workflow creates a new run each time, so it is a POST. That is also why opening that URL in a browser returns a 404: the browser sends a GET without a token.

### 6.4 The token

The request is authorised with a **fine-grained GitHub token** limited to one repository and one permission: Actions, read and write. If it leaked, it could only start workflows in this repository. This is the **principle of least privilege**: every component gets only the access it needs. The token expires on 23 Feb 2027 and must be renewed before then.

### 6.5 The loading pipeline

A second cron-job.org job calls the `load.yml` workflow every hour at minute 7 (offset from the collection runs at :00, :05, :10…). That workflow reads the last two days of event files from the `data` branch and loads them into Postgres. Its permissions are `contents: read` only, because it never pushes anything.

---

## 7. The database

### 7.1 Why a database

CSV files on a Git branch are perfect for collecting, but an application cannot answer "how busy is this station on Mondays at 18:00?" from files in milliseconds. A database can.

### 7.2 Neon

**Neon** provides managed Postgres with a permanent free plan and no card required: 1 GB of storage and 100 compute-hours per month per project. The database "scales to zero": it sleeps after 5 minutes without queries and wakes up on the next connection. The project uses the Frankfurt region, the closest to Paris.

The compute limit drove one design decision. Loading every 5 minutes would keep the database awake permanently and exceed the free compute. Loading every hour lets it sleep most of the time. No data is lost: collection stays every 5 minutes, and every event keeps its exact timestamp; the database simply lags up to an hour behind, which does not matter for history.

### 7.3 Schema

`sql/schema.sql` defines three tables:

| Table | Content | Key |
|---|---|---|
| `points` | Static information per charging point | `id_pdc` |
| `events` | Every status change seen by the collector | `(id_pdc, last_updated, statut)` |
| `runs` | Log of every collector run | `run_at` |

Compared with SQLite, Postgres brings real types: `TIMESTAMPTZ` (time with time zone, so SQL can group by hour or convert to Paris time) and `DOUBLE PRECISION` for coordinates. An **index** on `events.last_updated` lets time-filtered queries jump straight to the right rows, like the index of a book.

### 7.4 The loader

`load_to_db.py` reads the CSV files and loads them in one **transaction**: everything is committed together at the end, or nothing at all if an error occurs, so the database is never half-loaded.

Loading tens of thousands of rows one by one over the internet would be slow. The loader uses a standard data-engineering pattern:

1. **`COPY`** streams all rows at once into a **temporary staging table**,
2. a single `INSERT ... SELECT ... ON CONFLICT` moves them into the real table.

Conflict handling differs by table:
- **events and runs:** `ON CONFLICT DO NOTHING`. Rows already loaded are skipped, so the loader is idempotent.
- **points:** `ON CONFLICT DO UPDATE` (an **upsert**). If a point exists, its address and coordinates are updated; when a planned charger gets its location, the database picks it up automatically.

The first load inserted 2,104 points, 45,198 events and 823 runs. Running it again with the same files added 0 events and 0 runs.

**Incremental loading.** With `--days 2`, the loader reads only the two most recent daily event files instead of the whole history. The hourly job stays fast however much history accumulates.

### 7.5 Connection strings

A Postgres connection string contains everything needed to connect:

```
postgresql://USER:PASSWORD@HOST/DATABASE?OPTIONS
```

Neon provides two versions: a **direct** one for long jobs that open one connection (the loader), and a **pooled** one (`-pooler` in the host) for applications that open many short connections (the API). A connection pooler shares a small number of database connections between many clients.

---

## 8. The API

### 8.1 FastAPI basics

`src/belib_forecast/api.py` is a FastAPI application. Each endpoint is a Python function attached to a URL:

```python
@app.get("/stations", response_model=list[Station])
def list_stations(): ...
```

**Pydantic models** (`Point`, `Station`, `ArrondissementStats`, `HourlyActivity`) describe exactly what each endpoint returns. FastAPI validates every response against them and generates interactive documentation automatically at `/docs`. The models are the **contract** between backend and frontend.

### 8.2 Endpoints

| Endpoint | Source | Returns |
|---|---|---|
| `GET /health` | — | `{"status": "ok"}` |
| `GET /points` | Paris API | All points; optional filters `statut`, `arrondissement` |
| `GET /points/{id_pdc}` | Paris API | One point, or 404 |
| `GET /stats` | Paris API | Count of points by status |
| `GET /arrondissements` | Paris API | Free and total points per arrondissement |
| `GET /stations` | Paris API | Points grouped by address (399 stations) |
| `GET /stations/activity?adresse=...` | Postgres | Average arrivals per hour of the day at a station |

### 8.3 Caching and graceful degradation

Without a cache, every visitor would trigger a call to the Paris API. The API keeps the last response for 60 seconds, so the source is called at most once a minute whatever the traffic. If the Paris API is down when a refresh is needed, the API serves the last known data instead of failing. Only if there is nothing cached does it return `503 Service Unavailable`. This is **graceful degradation**.

### 8.4 Grouping points into stations

Points at the same address have the same coordinates. Drawn one by one, their circles stack exactly on top of each other and only the top one is visible: a station with four free points and one occupied could look full. More importantly, a driver does not care about a specific plug; they care whether *the station* has a free charger.

`/stations` groups points by `adresse_station` and returns, for each station, the number of points available, charging and out of service. Grouping happens in the backend rather than the browser, so the logic lives in one place and the browser receives about 400 stations instead of 2,104 points (about 68 KB).

### 8.5 The history endpoint

`/stations/activity` answers "when is this station usually busy?" It computes, in SQL, the average number of cars plugging in during each hour of the day:

1. a **window function** (`LAG ... OVER (PARTITION BY id_pdc ORDER BY last_updated)`) attaches to each event the previous status of the same point,
2. an **arrival** is a real change to "Occupé (en charge)", so same-status noise is ignored,
3. times are converted to Paris time and grouped by hour,
4. `generate_series(0, 23)` with a `LEFT JOIN` guarantees all 24 hours appear, even those with no arrivals,
5. counts are divided by the number of days covered by the collection.

The address is passed as a **query parameter** (`%(adresse)s`), sent separately from the SQL text, which prevents SQL injection.

Example, 19 Rue Tronchet (8e), after three days: no arrivals between midnight and 5 h, first arrivals from 5 h, peaks around 9–10 h and 13 h, about 28 cars a day.

### 8.6 CORS

The map is served from one origin (for example `localhost:5173`) and calls the API on another (`localhost:8000`). Browsers block a page from reading responses from another origin unless the server explicitly allows it: this protection is called **CORS**. Without it, any website could call another site with your session and read the answer. The API allows only the frontend's origins and only GET requests. The allowed origins are read from an environment variable, `CORS_ORIGINS`, so the same code works in development and in Docker.

---

## 9. The map

### 9.1 Stack

The frontend is a React application written in TypeScript and built with Vite. The map uses **Leaflet** through **react-leaflet**, with **OpenStreetMap** tiles. A web map is made of small square images, called tiles, for each zoom level; Leaflet downloads only those visible on screen and draws the data on top.

### 9.2 What it shows

- One circle per station.
- **Colour:** green if at least one point is free, red if all working points are busy, grey if none is working.
- **Size:** the radius grows with the square root of the number of points, so the circle's *area* is proportional to the station's size.
- **Header:** total points available, number of stations, time of the last update.
- **Refresh:** the map reloads the stations every minute without reloading the page.
- **Popup:** address, points available, charging and out of service, and a bar chart of the station's typical arrivals per hour, with the current hour highlighted, like "popular times" on Google Maps.

### 9.3 How it works

- **`useState`** holds data that, when changed, makes React redraw the page.
- **`useEffect`** runs side work such as API calls. The function it returns runs when the component disappears; it is used to stop the refresh timer (`clearInterval`) and to cancel a pending request (`AbortController`).
- **Three states for every request:** loading, error, success. A good interface always handles all three.
- **The activity chart is its own component** and loads its data only when a popup opens, so the page makes a few small requests instead of 399 at load. Results are kept in a client-side cache for the whole visit, because history changes slowly.
- **`encodeURIComponent`** makes addresses with spaces and accents safe to put in a URL.
- **The TypeScript types mirror the Pydantic models**, so renaming a field in the API shows every place in the frontend that breaks.

---

## 10. Docker

### 10.1 Why

Running the app took two terminals, uv, Node and the right commands. With Docker, `docker compose up --build` starts everything, and the application runs the same way on any machine, including a server.

### 10.2 Concepts

- **Image:** a frozen package containing the code, its dependencies and the system around them, built from a recipe called a **Dockerfile**.
- **Container:** a running instance of an image, isolated from the host.
- **Layers and caching:** each instruction in a Dockerfile creates a cached layer. Dependencies are copied and installed *before* the code, so editing the code does not reinstall them: a rebuild takes seconds instead of a minute.

### 10.3 The two images

**API (`Dockerfile`):** Python 3.12, uv, dependencies installed exactly as locked in `uv.lock` (`uv sync --frozen`), then the code. It listens on `0.0.0.0`, because inside a container `127.0.0.1` only accepts connections from the container itself.

**Frontend (`frontend/Dockerfile`):** a **multi-stage build**. Stage one uses Node to turn the React code into static HTML, JavaScript and CSS. Stage two keeps only those files and serves them with **nginx**, a small web server. The final image contains no Node and no `node_modules`.

`.dockerignore` files keep the virtual environment, `node_modules`, Git history, data and secrets out of the images.

### 10.4 Docker Compose

`compose.yaml` builds both images and starts both containers:

- **Port mapping:** `"8080:80"` connects port 8080 on the laptop to port 80 in the frontend container; `"8000:8000"` does the same for the API.
- **Build-time vs run-time configuration:** the API address is baked into the frontend JavaScript at build time (`VITE_API_URL`), because that code runs in the user's browser. The API reads its settings when the container starts (`CORS_ORIGINS`, database URLs).
- **Secrets:** `env_file: .env` passes the database URLs to the API container when it starts. They are never copied into the image.
- **Browser vs container networking:** containers can reach each other by service name (`api`), but the frontend code runs in the browser, outside Docker, so it calls the API through the published port (`localhost:8000`).

---

## 11. Tests and continuous integration

### 11.1 The test suite

`tests/` contains 17 tests written with pytest. They never call the real Paris API or the real database: **`monkeypatch`** replaces the data source with fake data defined once in `tests/conftest.py`. Tests run in under a second, work offline and do not depend on any external service.

**Collector (6 tests):** the first run records every point; a second run with the same data adds nothing (idempotency); a status change is recorded exactly once; output files are sorted; a network error is logged rather than raised; a real bug crashes rather than being hidden.

**API (9 tests):** every endpoint returns the right data; unknown points give 404; stations exclude points without a location; a source outage with nothing cached gives 503; a source outage after a successful call still serves the last known data; the history endpoint without a database gives 503.

**Loader (2 tests):** empty CSV values become `NULL`; real values, including `"0"`, are kept.

Each test follows the same structure: prepare a situation, run the code, check the result.

### 11.2 Continuous integration

`.github/workflows/ci.yml` runs on every push to `main` and every pull request, on a clean machine, with two jobs in parallel:

- **Backend:** install the locked dependencies, run ruff (lint and formatting), run pytest.
- **Frontend:** install the locked packages, run `npm run build`, which also type-checks the TypeScript.

It runs only for `main`, not for the `data` branch, which receives a commit every 5 minutes. A newer push cancels the older run. If anything fails, the commit is marked with a red cross and GitHub sends an email.

### 11.3 Code quality

**ruff** checks and formats the Python code. Beyond style, it caught two real issues: unsorted imports and, more importantly, blanket `except Exception` blocks that would have hidden bugs.

---

## 12. What the data shows

First analysis on about 2.5 days (Wed 25 Nov evening → Sat 28 Nov afternoon), in `notebooks/01_eda.ipynb`.

### 12.1 Turning events into analysable data

- **Cleaning:** points without a location are removed, and so are events whose status did not change (see section 13).
- **Sessions:** a charging session starts with an "Occupé" event and ends at the next event of the same point. Sessions already running when collection started, and sessions still running now, are excluded: their duration is unknown. In statistics this is called **censored data**, and including it would bias durations downwards.
- **State over time:** events only record changes. To know the status of every point every 15 minutes, `merge_asof` takes, for each moment, the last event before it.
- **Occupancy** is the share of *working* points that are occupied. Broken points are neither free nor occupied, so they are left out.
- All analyses use Paris time, because people charge according to local time.

### 12.2 Charging sessions

13,772 complete sessions.

| Statistic | Duration |
|---|---|
| 10% shorter than | 24 min |
| 25% shorter than | 1 h 05 |
| Median | 2 h 26 |
| Mean | 3 h 55 |
| 25% longer than | 5 h 16 |
| 10% longer than | 10 h 12 |
| Longest | about 42 h |

Three groups appear: very short sessions under 10 minutes (glitches or failed attempts), normal charges from 30 minutes to 3 hours (most common around 1 hour), and stays longer than 10 hours (about 11%, most likely cars left overnight). The mean is far above the median because of those long stays, which is why the median is the better "typical" value.

### 12.3 Daily rhythm

| Time (Paris) | Occupancy | Interpretation |
|---|---|---|
| 00:00 – 07:00 | flat, about 45–48% | Cars charging overnight; nobody moves |
| around 08:00 | lowest, 41–45% | Overnight cars leave before new drivers arrive |
| 11:00 – 13:00 | highest, 60–63% (up to about 68% on Friday) | Daytime activity |
| around 17:00 | dip | Daytime drivers leave |
| 20:00 – 21:00 | second peak, 56–60% | Residents come home and plug in |

The least intuitive finding: **the network is least busy at 8 in the morning, not in the middle of the night.** Overnight chargers keep points occupied until morning.

**Saturday is different:** occupancy fell to about 30–35% on Saturday morning and rose only from late morning. This is a single observation, to be confirmed with more weekends.

### 12.4 Location

Average occupancy by arrondissement ranges from about 38% (19e, Paris centre) to 65% (17e), against a Paris average of 50%. The western arrondissements (15e, 16e, 17e) are the busiest; the north-east (18e, 19e, 20e) and the centre the least. One possible explanation is a higher number of electric cars per charging point in the western, mostly residential arrondissements; the data shows the difference, not its cause.

### 12.5 Reliability

Of about 2,017 points with a location, 1,690 (about 84%) were never broken, 66 were broken more than half the time, and 50 were broken the whole time. Those 50 match the 50 "En maintenance" points seen on the first day.

### 12.6 Network size

2,104 charging points; 2,017 with a location; 399 stations, about 5 points per station.

### 12.7 Figures

Saved in `docs/img/`:
- `session_durations.png`: distribution of charging durations with the median,
- `occupancy_over_time.png`: occupancy every 15 minutes, nights shaded,
- `occupancy_heatmap.png`: occupancy by day of week and hour,
- `occupancy_by_arrondissement.png`: average occupancy per arrondissement with the Paris average.

---

## 13. Data quality

Real data is never clean. Every issue found was logged with its impact and its handling.

| Issue | Impact | Handling |
|---|---|---|
| **22% of events were noise:** the status did not change, only `last_updated` did (9,114 of 41,612) | Each fake event would look like a new session, splitting sessions and distorting durations | Keep only events whose status differs from the previous one (`LAG` in SQL, `groupby` + `shift` in pandas) |
| **Nightly mass update:** on 26 Nov at 03:35 UTC, 2,048 of 2,104 points "changed" at once | About 2,000 fake events in one run | Same filter; most of the 22% comes from this |
| **Stale points:** some `last_updated` values are weeks old (e.g. an "Inconnu" point last updated on 9 Oct) | A time-based analysis starting at the first event showed months of meaningless data | Every analysis starts at the first collector run |
| **About 87 points without a location** | Cannot be mapped | Probably planned chargers; excluded from the map, stations and analysis |
| **Arrondissements 1–4 appear as "Paris centre"** | One entry instead of four | Normal since the 2020 merger; kept |
| **Sessions of 0 minutes; a peak under 10 minutes** | Not real charges | Sessions under 2 minutes treated as glitches |
| **A 42-hour session** | A car left for two days, or a point stuck on "Occupé" | To investigate |
| **`points.csv` written in a different order at almost every run** | The `data` branch grew much faster than needed (2,846 changed lines in one update) | Fixed: files sorted by `id_pdc` before writing |
| **Collection gaps:** 2 hours on 25 Nov during setup; 30 minutes on 29 Nov during a GitHub Actions incident | Changes inside a gap are partly lost; sessions crossing it look longer | Gaps visible in the `runs` table; exclude gaps over 15 minutes from duration analysis and training |

The gap check is a single SQL query:

```sql
SELECT run_at, run_at - LAG(run_at) OVER (ORDER BY run_at) AS gap_before
FROM runs ORDER BY gap_before DESC NULLS LAST LIMIT 5;
```

---

## 14. Security and secrets

**Secrets in this project:** the GitHub token used by cron-job.org, and the database connection strings.

**Rules applied:**
- Secrets never appear in code, commits or screenshots.
- On the laptop they live in `.env`, listed in `.gitignore` and `.dockerignore`. `git check-ignore .env` confirms Git ignores it, and `git status` is checked before every commit.
- In GitHub Actions, the database URL is an encrypted **repository secret**, hidden in logs. It is stored as the full URL without quotes, because GitHub does not interpret variables or strip quotes.
- In Docker, the API container receives the URLs at start-up through `env_file`; they are never written into an image.
- In production, each hosting platform stores secrets and passes them as environment variables. The code never changes: it always reads `os.environ`.

**Least privilege everywhere:**
- the GitHub token can only start workflows in one repository,
- the loading and CI workflows have read-only access to the repository,
- the API accepts only GET requests from known origins,
- planned: a read-only database user for the API.

**Incident and rotation.** During setup, the database connection string, including its password, was pasted into a conversation by mistake. The password was reset immediately in Neon, which made the exposed one useless. The rule: **a secret that has been shared anywhere must be rotated, not just deleted.**

---

## 15. Problems met and how they were solved

Each problem taught something specific.

| Problem | Cause | Solution | Lesson |
|---|---|---|---|
| GitHub's scheduled workflow never ran | GitHub's `schedule` trigger is unreliable at short intervals | External scheduler (cron-job.org) calling `workflow_dispatch` | Separate the clock from the worker |
| `src refspec main does not match any` on the first push | No commit had been made yet | Commit first, then push | A branch only exists once it has a commit |
| 404 when opening the dispatch URL in a browser | A browser sends GET without credentials; the endpoint needs an authenticated POST | Test with `curl -X POST` and the token | HTTP methods matter; GitHub hides resources behind 404 |
| "Failed to fetch" on the map | The page loaded before the API was running; later, CORS | Start the API first; configure CORS | Check the API logs: if no request arrived, the problem is before the API |
| `NameError` in the notebook | Cells run out of order; a computation cell was missing | Reorder cells; "Restart & Run All" | A notebook must run top to bottom |
| Charts saved outside the project | Relative paths depend on where the notebook runs | Absolute paths built from `Path.home()` | Prefer absolute paths for files |
| Occupancy curve starting in August | Stale points have very old `last_updated` values | Start the time grid at the first collector run | The first event is not the start of the data |
| `address already in use` with Docker | The development API was still using port 8000 | Stop it, or use `docker compose down` | Run either the dev servers or Docker, not both |
| Loader file "not found" | The downloaded file was never moved into the project | Create files directly from the terminal | Check with `ls` before running |
| Accidental empty `env` file committed | Created by mistake, added with `git add .` | `git rm env` | Read `git status` before every commit |
| GitHub "Internal server error" overnight | A GitHub Actions infrastructure problem, not the code | Nothing to fix; measured the gap (30 minutes) | Monitoring should detect gaps automatically |

---

## 16. What comes next: the model and production

### 16.1 The model (from Wed 2 Dec, with one full week of data)

- **Target:** at least one point free at a station 30 minutes from now. This matches the driver's question and is less noisy than predicting a single plug. With a median session of 2 h 26, a charge rarely starts and ends within 30 minutes, so the current state carries real information.
- **Training data:** one row per station per moment, built from the event history.
- **Features:** current status of each point, time already spent in that status, hour of day, day of week, the station's historical occupancy or arrondissement, recent reliability of its points.
- **Split by time:** train on the earlier weeks, test on the later ones. A random split would let the model see the future during training (**data leakage**) and make its scores meaningless.
- **Baselines to beat:** "the status in 30 minutes equals the status now", and "the historical probability for this station at this hour". A model only counts if it beats both.
- **Model:** LightGBM, experiments tracked in MLflow, best model served by a `/forecast` endpoint.
- **Exclusions:** points without a location, points broken the whole time, periods around collection gaps.

### 16.2 Production

- Forecasts shown on the map.
- **Live evaluation:** each forecast is compared automatically with what actually happened 30 minutes later.
- **Monitoring page:** forecast accuracy over time, data freshness, collector health; alerts when the last collection is more than 15 minutes old or the last load more than 2 hours old.
- **Scheduled retraining** on the latest data.
- **Continuous deployment** of the app to a public URL.
- **A read-only database user** for the API.

---

## 17. Lessons learned

1. **Look at the data before writing code.** The first exploration shaped every later decision.
2. **Store changes, not snapshots.** Event sourcing gives full history at a fraction of the storage.
3. **Make every step idempotent.** Then any failure is fixed by running the step again.
4. **Separate the scheduler from the job.** It makes jobs simpler, testable, and independent of any one machine.
5. **Free infrastructure is enough for a serious project** if the design respects its limits (hourly loading to fit the database's free compute).
6. **Real data needs a data-quality log.** 22% of the raw events were noise; without cleaning, every result would have been wrong.
7. **The obvious assumption is often wrong.** The network's quietest moment is 8 in the morning, not 3 at night.
8. **Catch only the errors you expect.** A blanket `except` turns bugs into silent, misleading log lines.
9. **Treat secrets as radioactive.** Environment variables, ignored files, platform secrets, least privilege, and immediate rotation after any exposure.
10. **Tests use fake data, not the real world.** Fast, reliable tests that also cover failure cases.
11. **Everything that runs unattended needs monitoring.** A 30-minute outage was only found the next morning.
12. **Write things down as they happen.** These notes are what make the README, the case study and the blog possible.

---

## 18. Material for blog posts

### Possible series

1. **"Collecting real-time open data 24/7 for free, without a server."** GitHub Actions, git scraping, an orphan data branch, why GitHub's scheduler failed and how cron-job.org fixed it, idempotency.
2. **"What three days of data say about Paris's EV chargers."** The daily rhythm, the 8 a.m. low, overnight chargers, the west/east contrast, quieter Saturday mornings. Charts: occupancy over time, heatmap, arrondissements, session durations.
3. **"22% of my data was noise."** The nightly mass update, stale timestamps, points without location, censored sessions: how real data differs from tutorial data.
4. **"From events to an API: Postgres, COPY and idempotent loading."** Event sourcing, staging tables, upserts, incremental loading, scale-to-zero databases and free-tier limits.
5. **"A live map with history: FastAPI + React + Leaflet."** Grouping into stations, CORS, caching, graceful degradation, the "popular times" chart.
6. **"Shipping it properly: Docker, tests and CI."** Multi-stage builds, build-time vs run-time configuration, monkeypatching external services, CI on every push.
7. **"Forecasting charger availability."** Target design, time-based splits, baselines, LightGBM, live evaluation. *(After the model.)*
8. **"Retrospective."** What worked, what broke, what I would do differently.

### Strong hooks and numbers

- 399 stations, 2,104 charging points, a snapshot every 5 minutes, 24/7, for €0.
- About 14,000 events a day instead of 600,000 snapshot rows.
- 22% of raw events were noise.
- Median charge: 2 h 26; 11% of sessions last more than 10 hours.
- Paris's chargers are least busy at 8 a.m.
- Occupancy ranges from 38% to 65% depending on the arrondissement.
- 263 collection runs in the first 21 hours, all successful.
- One 30-minute outage, caused by GitHub, detected only the next morning.

### Visuals to use

- The architecture diagram (section 4).
- The four charts in `docs/img/`.
- Screenshots: the station map, a popup with the hourly chart, the Actions tab with green runs, `runs.csv` with the 03:35 spike, the CI checks on a commit.

### Writing tips

- One main idea per post, 5 to 8 minutes of reading.
- Real numbers and at least one chart in every post.
- Include what went wrong; it is often the most useful part.
- Credit the data source (Ville de Paris open data).
- Never show tokens, connection strings or the cron-job.org headers.

---

## 19. Glossary

| Term | Meaning |
|---|---|
| **API** | An interface that lets programs request data or actions over HTTP |
| **Baseline** | A simple reference prediction a model must beat to be useful |
| **Caching** | Keeping a recent result to avoid recomputing or re-fetching it |
| **Censored data** | Observations whose start or end is unknown |
| **CI (continuous integration)** | Automatically checking every code change (lint, tests, build) |
| **Connection pooler** | A middleman sharing a few database connections between many clients |
| **Container** | A running instance of a Docker image |
| **CORS** | Browser rule blocking cross-origin reads unless the server allows them |
| **cron expression** | A schedule format: `*/5 * * * *` means every 5 minutes |
| **CTE** | A named step in a SQL query (`WITH name AS (...)`) |
| **Data leakage** | A model seeing information during training that it would not have in reality |
| **Event sourcing** | Storing every change and rebuilding state by replaying them |
| **Fixture (pytest)** | A ready-made ingredient passed to tests (fake data, a temporary folder) |
| **Git scraping** | Collecting data on a schedule and committing it to a Git repository |
| **Graceful degradation** | Serving the last known data when a source fails |
| **Idempotent** | Running an operation twice gives the same result as once |
| **Image (Docker)** | A frozen package of code, dependencies and system |
| **Index (database)** | A structure that lets the database find rows without scanning the table |
| **Least privilege** | Giving each component only the access it needs |
| **Monkeypatch** | Temporarily replacing a function or value during a test |
| **Multi-stage build** | A Dockerfile that builds in one image and ships only the result in another |
| **Orphan branch** | A Git branch with no shared history with the others |
| **Port mapping** | Connecting a host port to a container port |
| **Primary key** | The column(s) that uniquely identify a row |
| **Pydantic model** | A Python class describing and validating data shapes |
| **Scale to zero** | A database that sleeps when unused and costs no compute |
| **Staging table** | A temporary table used to load data before moving it into the real one |
| **Transaction** | A group of database changes committed together or not at all |
| **Upsert** | Insert a row, or update it if it already exists |
| **Window function** | A SQL function that uses other rows of the same group (`LAG`, `LEAD`) |
| **Worktree (Git)** | A second working folder for the same repository |
