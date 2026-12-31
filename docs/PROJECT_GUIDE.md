# Belib' Forecast — Project Guide

A complete explanation of the project: what it does, how every part works, why each decision was made, what the data shows, and what went wrong along the way.
Written as the reference for the README, the portfolio case study and the blog posts.

**Status:** 31 Dec 2026 · collection, database, API, map, Docker, tests and CI working · project redefined around drivers' needs (v2) · charger details, reliability, best times and place search on the map · arrival model with station habits, tracked in MLflow · model retrained every night on all the data and published to Postgres · **online at https://belib-forecast.onrender.com** · monitoring page at `/monitoring` · midnight-violet design with light and dark themes, French and English · new name and logo in progress (`VISUAL_IDENTITY.md`).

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
14. [Building the training dataset](#14-building-the-training-dataset)
15. [Redefining the project (v2)](#15-redefining-the-project-v2)
16. [Driver features: chargers, reliability, best times](#16-driver-features-chargers-reliability-best-times)
17. [The arrival model](#17-the-arrival-model)
18. [Serving the forecasts](#18-serving-the-forecasts)
19. [Organising the code](#19-organising-the-code)
20. [Deploying online](#20-deploying-online)
21. [Monitoring the pipeline and the model](#21-monitoring-the-pipeline-and-the-model)
22. [Security and secrets](#22-security-and-secrets)
23. [Problems met and how they were solved](#23-problems-met-and-how-they-were-solved)
24. [What comes next](#24-what-comes-next)
25. [Lessons learned](#25-lessons-learned)
26. [Material for blog posts](#26-material-for-blog-posts)
27. [Glossary](#27-glossary)

---

## 1. The project in one page

**What it is.** A web application that helps electric-car drivers in Paris answer one question: **"Where can I find a charger that works for my car, when I get there?"** It shows the 399 Belib' charging stations on a live map, with each station's power and connectors, its reliability and its best times to charge, and it forecasts the chance of a free charger when the driver arrives (in 15, 30 or 60 minutes).

**Where to see it.** https://belib-forecast.onrender.com (free hosting: the first visit after a quiet period can take about a minute). The health of the pipeline and the model is at https://belib-forecast.onrender.com/monitoring.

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
| Machine learning | scikit-learn (metrics), LightGBM, MLflow |
| Backend | FastAPI, Pydantic, psycopg |
| Frontend | React, TypeScript, Vite, Leaflet, OpenStreetMap |
| Packaging | Docker, Docker Compose, nginx |
| Hosting | Render (API and map), Neon (database), GitHub Actions (scheduled jobs) |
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

**What changed after the first analysis.** The training data showed that the live status already predicts the next 30 minutes very well, so the project was refocused on the situations where drivers really need help: fast chargers and connectors, reliability, best times, arrival forecasts and waiting times. Sections 14 and 15 tell that story.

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

**A second dataset: static information.** "Belib' — données statiques" describes each point's power, connectors and official station. It is joined on the point identifier and loaded every hour (section 16.1).

**Licence.** Open data from the Ville de Paris; the source must be credited.

---

## 4. Architecture

Four pipelines, each with its own schedule:

```
COLLECTION — every 5 minutes
cron-job.org ──POST──▶ GitHub API (workflow_dispatch)
                         └─▶ GitHub Actions: collect.yml
                               └─▶ belib-collect ──GET──▶ Paris open-data API (live)
                               └─▶ commit CSV files to the `data` branch

LOADING AND STATISTICS — every hour, at minute 7
cron-job.org ──POST──▶ GitHub API (workflow_dispatch)
                         └─▶ GitHub Actions: load.yml
                               ├─▶ belib-load-events --days 2   (event history)
                               ├─▶ belib-load-static            (power, connectors)
                               └─▶ belib-station-stats          (reliability, best times)
                               └─▶ Postgres on Neon

TRAINING — every night at 04:20 Paris
cron-job.org ──POST──▶ GitHub API (workflow_dispatch)
                         └─▶ GitHub Actions: train.yml
                               └─▶ belib-train --publish
                                     ├─▶ evaluation (70% train, 30% test)
                                     ├─▶ production model on all the data
                                     └─▶ Postgres: model_versions (scores, model)

SERVING — on request (online on Render)
Browser (React + Leaflet map, Render static site)
   └─▶ FastAPI (Render web service, Docker)
         ├─▶ live status: Paris open-data API (60-second cache)
         ├─▶ charger details, reliability, best times: Postgres (1-hour cache)
         ├─▶ forecasts: live status + serving tables + newest model (Postgres)
         └─▶ monitoring: model age, data freshness, scores of every training (60-second cache)
```

**Why separate pipelines.** Each one has a different job and a different rhythm. Collection must be frequent so no change is missed. Loading the database and computing statistics can be hourly, because history does not need to be up to the minute. Training is slower still: a model is rebuilt when there is enough new data to matter. Serving happens whenever someone opens the map. Separating them means one can fail without breaking the others: if the database is down, collection continues; if collection stops for half an hour, the map still shows live data.

**Repository layout.**

```
belib-forecast/
├── .github/workflows/
│   ├── collect.yml          collection (every 5 minutes)
│   ├── load.yml             loading and station statistics (every hour)
│   ├── train.yml            nightly training and publishing
│   └── ci.yml               lint, tests and frontend build on every push
├── docs/                    NOTES.md, PROGRESS.md, PROJECT_GUIDE.md, PROJECT_V2.md, img/
├── frontend/                React app + Dockerfile
├── notebooks/               01_eda.ipynb, 02_dataset.ipynb
├── scripts/                 explore.py, explore_static.py
├── sql/                     schema.sql
├── src/belib_forecast/      config.py, db.py, features.py, ingest/, stats/, ml/, api/ (section 19)
├── tests/                   pytest suite (72 tests)
├── compose.yaml
├── Dockerfile
├── pyproject.toml           dependencies and commands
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

The current collector, `ingest/collect.py` (command `belib-collect`), **runs once and exits**. An external scheduler decides when it runs. Separating *when* (the scheduler) from *what* (the job) is how production pipelines are built; tools like Airflow work the same way.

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
3. installs uv and runs `belib-collect` on that folder (with `--no-dev`, so only runtime dependencies are installed),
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

A second cron-job.org job calls the `load.yml` workflow every hour at minute 7 (offset from the collection runs at :00, :05, :10…). That workflow reads the last two days of event files from the `data` branch and loads them into Postgres, refreshes the static information (power, connectors), then recomputes the station statistics (section 16.5). Its permissions are `contents: read` only, because it never pushes anything.

---

## 7. The database

### 7.1 Why a database

CSV files on a Git branch are perfect for collecting, but an application cannot answer "how busy is this station on Mondays at 18:00?" from files in milliseconds. A database can.

### 7.2 Neon

**Neon** provides managed Postgres with a permanent free plan and no card required: 1 GB of storage and 100 compute-hours per month per project. The database "scales to zero": it sleeps after 5 minutes without queries and wakes up on the next connection. The project uses the Frankfurt region, the closest to Paris.

The compute limit drove one design decision. Loading every 5 minutes would keep the database awake permanently and exceed the free compute. Loading every hour lets it sleep most of the time. No data is lost: collection stays every 5 minutes, and every event keeps its exact timestamp; the database simply lags up to an hour behind, which does not matter for history.

### 7.3 Schema

`sql/schema.sql` defines nine tables:

| Table | Content | Key |
|---|---|---|
| `points` | Address and coordinates per charging point | `id_pdc` |
| `events` | Every status change seen by the collector | `(id_pdc, last_updated, statut)` |
| `runs` | Log of every collector run | `run_at` |
| `point_specs` | Power and connectors per charging point (static dataset) | `id_pdc` |
| `station_profiles` | Chance of a free charger per station, day type and hour | `(adresse_station, day_type, hour)` |
| `station_reliability` | Share of time out of service per station, last 7 days | `adresse_station` |
| `station_habits` | Chance of a free charger per station, day type and hour, from the days before today (section 18.4) | `(adresse_station, is_weekend, hour)` |
| `point_last_change` | Each point's status and when it really started (section 18.4) | `id_pdc` |
| `model_versions` | One row per training run: scores, description and model (section 18.9) | `trained_at` |

Compared with SQLite, Postgres brings real types: `TIMESTAMPTZ` (time with time zone, so SQL can group by hour or convert to Paris time) and `DOUBLE PRECISION` for coordinates. An **index** on `events.last_updated` lets time-filtered queries jump straight to the right rows, like the index of a book.

### 7.4 The loader

`ingest/load_events.py` (command `belib-load-events`) reads the CSV files and loads them in one **transaction**: everything is committed together at the end, or nothing at all if an error occurs, so the database is never half-loaded.

Loading tens of thousands of rows one by one over the internet would be slow. The loader uses a standard data-engineering pattern:

1. **`COPY`** streams all rows at once into a **temporary staging table**,
2. a single `INSERT ... SELECT ... ON CONFLICT` moves them into the real table.

Conflict handling differs by table:
- **events and runs:** `ON CONFLICT DO NOTHING`. Rows already loaded are skipped, so the loader is idempotent.
- **points:** `ON CONFLICT DO UPDATE` (an **upsert**). If a point exists, its address and coordinates are updated; when a planned charger gets its location, the database picks it up automatically.

The `COPY` + staging + `ON CONFLICT` helper lives in `db.py` and is shared by every job that writes to the database.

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

`src/belib_forecast/api/main.py` is a FastAPI application. Each endpoint is a Python function attached to a URL:

```python
@app.get("/stations", response_model=list[Station])
def list_stations(): ...
```

**Pydantic models** (`Point`, `Station`, `Spec`, `StationProfile`, ..., in `api/schemas.py`) describe exactly what each endpoint returns. FastAPI validates every response against them and generates interactive documentation automatically at `/docs`. The models are the **contract** between backend and frontend.

### 8.2 Endpoints

| Endpoint | Source | Returns |
|---|---|---|
| `GET /health` | — | `{"status": "ok"}` |
| `GET /points` | Paris API | All points; optional filters `statut`, `arrondissement` |
| `GET /points/{id_pdc}` | Paris API | One point, or 404 |
| `GET /stats` | Paris API | Count of points by status |
| `GET /arrondissements` | Paris API | Free and total points per arrondissement |
| `GET /stations?min_power=&connector=` | Paris API + Postgres | Points grouped by address (399 stations), with power, connectors, free fast chargers and reliability; optional filters; `connector` can be repeated to accept several |
| `GET /stations/profile?adresse=...` | Postgres | Chance of a free charger by hour, weekdays and weekend |
| `GET /forecast?horizon=15\|30\|60` | Paris API + Postgres + model | Chance of a free charger at each station at arrival (section 18) |
| `GET /model` | Postgres or `models/` | The model in use, the data it learned from, and its evaluation scores |
| `GET /monitoring` | Model in use + Postgres + Paris API | Alerts, model age, data freshness, live feed status, scores of every nightly training (section 21) |
| `GET /stations/activity?adresse=...` | Postgres | Average arrivals per hour (first history endpoint, no longer used by the map) |

### 8.3 Caching and graceful degradation

Without a cache, every visitor would trigger a call to the Paris API. The API keeps the last response for 60 seconds, so the source is called at most once a minute whatever the traffic. If the Paris API is down when a refresh is needed, the API serves the last known data instead of failing. Only if there is nothing cached does it return `503 Service Unavailable`. This is **graceful degradation**.

### 8.4 Grouping points into stations

Points at the same address have the same coordinates. Drawn one by one, their circles stack exactly on top of each other and only the top one is visible: a station with four free points and one occupied could look full. More importantly, a driver does not care about a specific plug; they care whether *the station* has a free charger.

`/stations` groups points by `adresse_station` and returns, for each station, the number of points available, charging and out of service. Grouping happens in the backend rather than the browser, so the logic lives in one place and the browser receives about 400 stations instead of 2,104 points (about 68 KB).

### 8.5 The first history endpoint

The first history feature (28 Nov), `/stations/activity`, answers "when is this station usually busy?" It computes, in SQL, the average number of cars plugging in during each hour of the day:

1. a **window function** (`LAG ... OVER (PARTITION BY id_pdc ORDER BY last_updated)`) attaches to each event the previous status of the same point,
2. an **arrival** is a real change to "Occupé (en charge)", so same-status noise is ignored,
3. times are converted to Paris time and grouped by hour,
4. `generate_series(0, 23)` with a `LEFT JOIN` guarantees all 24 hours appear, even those with no arrivals,
5. counts are divided by the number of days covered by the collection.

The address is passed as a **query parameter** (`%(adresse)s`), sent separately from the SQL text, which prevents SQL injection.

Example, 19 Rue Tronchet (8e), after three days: no arrivals between midnight and 5 h, first arrivals from 5 h, peaks around 9–10 h and 13 h, about 28 cars a day.

In v2 the map switched to `/stations/profile`, which reads precomputed tables and answers the driver's question more directly (section 16.4).

### 8.6 CORS

The map is served from one origin (for example `localhost:5173`) and calls the API on another (`localhost:8000`). Browsers block a page from reading responses from another origin unless the server explicitly allows it: this protection is called **CORS**. Without it, any website could call another site with your session and read the answer. The API allows only the frontend's origins and only GET requests. The allowed origins are read from an environment variable, `CORS_ORIGINS`, so the same code works in development and in Docker.

---

## 9. The map

### 9.1 Stack

The frontend is a React application written in TypeScript and built with Vite. The map uses **Leaflet** through **react-leaflet**, with **OpenStreetMap** tiles. A web map is made of small square images, called tiles, for each zoom level; Leaflet downloads only those visible on screen and draws the data on top.

### 9.2 What it shows

The page has two parts: a sidebar (search, arrival time, filters, details) and a full-height map. On a phone, the sidebar becomes a sheet at the bottom of the screen.

- **Pins:** one per station. Zoomed in, each pin shows a figure: the number of free points, or the chance in % in forecast mode.
- **Colour:** green if at least one point is free, red if all working points are busy, grey if none is working.
- **Size:** pins grow with the station's number of points and with the zoom level.
- **Refresh:** the map reloads the stations every minute without reloading the page.
- **Search:** an address, a place or a station, or the device's location. The sidebar then lists the 6 closest stations, with straight-line distance and walking time. Addresses come from the IGN Géoplateforme service, called directly by the browser.
- **Arrival time:** Now, in 15 min, in 30 min, in 1 hour; the colours then show the chance of a free charger at arrival (section 18.6).
- **Filters:** one or several connector types (a station counts if a point has any of them), and "Fast only (43 kW+)".
- **Overview (nothing selected):** key figures for Paris and the best options for the chosen arrival time.
- **Station panel (a station selected):** the forecast or the live count, with rings for 15, 30 and 60 minutes; points available, charging and out of service; maximum power, connectors and free fast chargers; reliability; the chance of a free charger by hour, with weekday and weekend tabs (section 16); and three actions: directions in Google Maps, directions in Waze, and copy a link to the station.
- **Favourites:** a star saves a station in the browser; favourites appear first in the overview. There are no accounts: nothing about the visitor is stored on the server.
- **Shareable links:** the selected station is kept in the address (`?station=...`), so a link opens the map on that station.
- **Languages and themes:** French or English, dark or light; both choices are saved in the browser, and the first visit follows the device's light or dark setting.
- **Monitoring:** a small icon in the top bar opens the monitoring page (section 21).

### 9.3 How it works

- **`useState`** holds data that, when changed, makes React redraw the page.
- **`useEffect`** runs side work such as API calls. The function it returns runs when the component disappears; it is used to stop the refresh timer (`clearInterval`) and to cancel a pending request (`AbortController`).
- **Three states for every request:** loading, error, success. A good interface always handles all three.
- **The availability chart is its own component** and loads its data only when a station is selected, so the page makes a few small requests instead of about 400 at load. Results are kept in a client-side cache for the whole visit, because history changes slowly.
- **`encodeURIComponent`** and **`URLSearchParams`** make addresses and filter values safe to put in a URL.
- **Changing a filter** triggers a new request with the filter values; the regular refresh keeps them.
- **The TypeScript types mirror the Pydantic models**, so renaming a field in the API shows every place in the frontend that breaks.
- **Preferences live in the browser:** theme, language and favourites are saved in `localStorage`; the selected station is kept in the address with `history.replaceState`, which changes the address without filling the back button.
- **Texts in two languages** come from one dictionary per language, chosen through a React context; numbers are formatted per language (`34 %` and `0,024` in French).
- **Two pages, one app:** the code shows the monitoring page when the address is `/monitoring` and the map otherwise, without a router library.

### 9.4 Look and feel

A dark, map-first interface in midnight violet. Violet marks the brand, selections and forecasts; green, amber and rose are kept for availability, so a colour on the map always answers the driver's question. The OpenStreetMap tiles are darkened with a CSS filter and tinted violet by a layer placed between the tiles and the pins, so the pins keep their true colours. A light theme mirrors the dark one, and a small script in `index.html` applies the saved theme before the page draws, so there is no flash. Colours, type, components, the monitoring page's design and the brand work in progress are described in `docs/VISUAL_IDENTITY.md`.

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

`tests/` contains 72 tests written with pytest (17 at first, on 29 Nov). They never call the real Paris API or the real database: **`monkeypatch`** replaces the data source with fake data defined once in `tests/conftest.py`. Tests run in a few seconds, work offline and do not depend on any external service.

**Collector (6 tests):** the first run records every point; a second run with the same data adds nothing (idempotency); a status change is recorded exactly once; output files are sorted; a network error is logged rather than raised; a real bug crashes rather than being hidden.

**API (9 tests):** every endpoint returns the right data; unknown points give 404; stations exclude points without a location; a source outage with nothing cached gives 503; a source outage after a successful call still serves the last known data; the history endpoint without a database gives 503.

**Database helpers (2 tests):** empty CSV values become `NULL`; real values, including `"0"`, are kept.

Added with v2 and the model:
- **Training dataset (5 tests):** a small hand-written scenario of four points checks the cleaning, the status every 15 minutes, the station features, the target, the removal of gaps, and that features never use information from the future.
- **Static data (3 tests):** text booleans, missing values, rows without identifier.
- **Station statistics (3 tests):** profiles by hour and day type, reliability over the last days.
- **API, new behaviour:** charger details, filters, `422` for an unknown connector, reliability labels, `503` for profiles without a database.
- **Training helpers (7 tests):** the time split keeps no training row whose answer is after the cutoff; the baselines; the scores per horizon; station habits use only the previous days and keep weekdays and weekends apart.
- **Serving inputs (2 tests):** habits exclude today; the nightly update does not reset a point's start time.
- **Model storage (3 tests + 4 API tests):** the right overall scores are stored; a model still works after its round trip through the database; the API prefers the database model, falls back to the local file, checks at most once an hour; `/model` answers.
- **Live forecasts (4 tests + 3 API tests):** live charging times ignore the nightly update and follow real changes; habits are attached and broken stations left out; forecasts work with empty tables; the model receives the training columns in order with the saved categories; `503` without a model, one probability per station, `422` for other horizons.
- **Several connectors (3 API tests):** two connectors keep the points that have either; points with neither are excluded; an unknown connector in the list returns `422`.
- **Monitoring (5 API tests):** a healthy pipeline raises no alert and returns the history oldest first, with `NaN` scores turned into `null`; an old model and old data raise their two alerts; a missing model and an unreachable database are reported; a live feed that does not answer is reported; without a database the page still works.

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
| **60 located points missing from the static dataset** (identifiers starting with `E900`) | No power or connectors | Shown without charger details |
| **Connector does not mean speed:** CCS on every 22 kW point, missing on half of the 50 kW points | "Has CCS" would wrongly label slow chargers as fast | "Fast" defined by power, 43 kW or more |
| **Collection gaps:** 2 hours on 25 Nov during setup; 30 minutes on 29 Nov during a GitHub Actions incident | Changes inside a gap are partly lost; sessions crossing it look longer | Gaps visible in the `runs` table; exclude gaps over 15 minutes from duration analysis and training |

The gap check is a single SQL query:

```sql
SELECT run_at, run_at - LAG(run_at) OVER (ORDER BY run_at) AS gap_before
FROM runs ORDER BY gap_before DESC NULLS LAST LIMIT 5;
```

---

## 14. Building the training dataset

Notebook `notebooks/02_dataset.ipynb`, code in `src/belib_forecast/features.py`, data up to 4 Dec.

### 14.1 The question as data

A model learns from examples. Each example here is **one station at one moment**, every 15 minutes:
- the **features** describe what the station looked like at that moment: how many points are free, busy or working, how long they have been in their current status, the time of day, the day of the week, the arrondissement;
- the **target** is the answer: was at least one point free at the station a given time later (30 minutes in the first version)?

The function `build_dataset` turns the event history into this table, in four steps: clean the events, rebuild the status of every point every 15 minutes (`merge_asof`), group the points into stations, and attach the target.

### 14.2 Point-in-time correctness

Each event has two times (section 5.5): `last_updated`, when the change really happened, and `first_seen_at`, when the collector saw it, up to 5 minutes later. The dataset uses them differently:
- **features** are built from `first_seen_at`: what the system actually knew at that moment, exactly as it will be in live use;
- the **target** is built from `last_updated`: the truth.

Using `last_updated` for the features would give the model information a few minutes before the system could have had it. The scores would look better than they will be in reality. This is a subtle form of **data leakage**, and the tests check that it cannot happen.

### 14.3 Gaps and exclusions

- Rows whose features or target fall inside a collection gap (section 13) are removed: the status there is unknown.
- Stations with no working point are removed: there is nothing to forecast.
- Points without a location are excluded, as everywhere else.

### 14.4 What the dataset showed

| Measure | Value |
|---|---|
| Rows (one station every 15 minutes) | 320,220 |
| Stations | 395 |
| Rows with a free point 30 minutes later | 90.5% |
| Rule "it will be like now", accuracy | 94.0% |
| Rows where the situation changes within 30 minutes | 6.0% |
| Full now → a point frees up within 30 minutes | 33.5% |
| Free now → full within 30 minutes | 3.3% |

Most of the time the answer is obviously "yes", and the live status, already visible in existing apps, predicts the next 30 minutes very well. The real uncertainty sits in a few situations: a full station, a trip planned further ahead, a station about to fill up. This finding led to the redefinition of the project (section 15).

### 14.5 Studying the features before training

Features were not chosen blindly. Two checks:
- **Mutual information** measures how much knowing a feature reduces uncertainty about the target, including non-linear links. The most informative: `n_free` (0.145), `share_free` (0.140), `n_busy` (0.075).
- **Redundancy:** `hour` and `minute_of_day` carry the same information (correlation 1.00), so `hour` was dropped.

---

## 15. Redefining the project (v2)

Full record: `docs/PROJECT_V2.md`.

The original question, "will a charger be free in 30 minutes?", turned out to add little for drivers: a simple rule already answers it right 94% of the time. So on 4–5 Dec the project was redefined around **what a driver actually needs when looking for a charger**:

> **"Where can I find a charger that works for my car, when I get there?"**

| Driver's situation | Their question | v2 feature |
|---|---|---|
| "I need a fast charge" | Which stations have fast chargers with my connector? | Power and connectors, with filters |
| "I don't want a bad surprise" | Is this charger reliable? | Reliability badge |
| "I plan my week" | When is it easiest to charge here? | Chance of a free charger by hour |
| "I'll get there in 20 minutes" | Will a charger be free when I arrive? | Arrival forecast (15, 30, 60 minutes) |
| "The station is full, I'm in front of it" | Should I wait, or leave? | Waiting-time estimate |

Two of these features need no machine learning at all, and they were built first: they give drivers value immediately, and they also produce data that can improve the models. Nothing built before was discarded; v2 extends it.

The lesson: **a model that is accurate is not necessarily useful.** Checking a strong simple baseline early showed where the real problem was.

---

## 16. Driver features: chargers, reliability, best times

### 16.1 The static dataset

A second Paris open-data dataset, "Belib' — données statiques", describes every charging point: power, connectors, accessibility, official station identifier. It is joined to the live data on the point identifier and loaded every hour into the `point_specs` table (`ingest/load_static.py`).

- 1,958 of the 2,018 located points (97%) match; 60 points (identifiers starting with `E900`) have no static information and are shown without charger details.
- The dataset stores connector flags as text ("True", "FALSE" or empty), converted to true, false or `NULL`.
- The official station identifier agrees with the address grouping used since the start (0 conflicts), so address grouping was kept.

| Power | Points | Share |
|---|---|---|
| 3–4 kW | 186 | 9% |
| 7 kW | 1,588 | 81% |
| 22 kW | 136 | 7% |
| 43–50 kW (fast DC) | 51 | 3% |

Only 51 points in Paris are really fast.

### 16.2 What "fast" means

A connector does not tell the speed: every 22 kW point has a CCS connector, while half of the 50 kW points do not. So **"fast" is defined by power (43 kW or more)**, and connectors are used only for compatibility with the driver's car.

Each station now shows its maximum power, its connectors, and how many fast points are free. The map has two filters: connector type, and "fast chargers only". Filters are applied **by the API** (`/stations?min_power=43&connector=CCS`): counts then include only matching points, stations without any matching point disappear, and less data is sent to the browser. An unknown connector name returns `422`, because the allowed values are part of the API contract.

### 16.3 Reliability badge

A broken charger is worse than a busy one: the driver arrives and cannot charge at all. For each station, the share of point-time spent out of service (any status other than "Disponible" or "Occupé") over the **last 7 days** gives a label:

| Share of time out of service | Label shown |
|---|---|
| under 5% | Reliable |
| 5% to 20% | Sometimes out of service |
| 20% or more | Often out of service |

The last 7 days are used rather than the whole history, because recent behaviour matters most: a point repaired yesterday should not stay labelled "often out of service".

### 16.4 Best times to charge

The station panel shows a 24-bar chart: **the chance of finding at least one free charger at each hour**, with separate tabs for weekdays and the weekend (opening on today's type), the current hour marked, and two figures: "Best time" and "Busiest time". When the chance is about the same all day, one line says so instead. Hours with no data appear as grey bars.

This chart replaced the first one, which showed the average number of arrivals per hour. Arrivals describe activity; the chance of a free charger answers the driver's question directly. Weekdays and weekends are separated because their shapes differ (section 12.3).

### 16.5 A batch job instead of computing per request

Rebuilding the status of every point every 15 minutes over the whole history takes seconds. Doing it for every map click would be slow and would keep the database awake. Instead, a **batch job** (`stats/station_stats.py`) runs every hour after loading, computes the profiles and the reliability of all stations, and stores them in two small tables (`station_profiles`, `station_reliability`). The API only reads these tables, with a one-hour cache.

The job reuses the dataset code (`features.py`), so the "status every 15 minutes" is computed exactly the same way for the charts and for the model.

---

## 17. The arrival model

Code: `src/belib_forecast/ml/train.py`, run with `uv run belib-train ~/projects/belib-data`.

### 17.1 One model for three horizons

The driver chooses when they will arrive: in 15, 30 or 60 minutes. Instead of three models, there is **one model with the horizon as an input** (`horizon_min`). The dataset is built once per horizon and stacked, so the same station and moment appear three times, each with its own target.

Why one model: the three questions are closely related (what makes a station free up in 30 minutes also matters at 15 and 60), the model learns these patterns from three times more rows, and there is a single model to train, track and serve.

The horizon changes the answer in a predictable way. The further ahead, the less the current state tells, and the more the forecast drifts towards the station's usual chance at that hour: for a full station the chance **rises** with the horizon (more time for someone to leave), for a free station it **falls** (more time for cars to arrive).

### 17.2 Splitting by time

The model is trained on the past and tested on the most recent period, because that is how it will be used: trained on everything up to today, then used on days it has never seen.

The **cutoff** is placed 70% of the way through the period: `cutoff = start + (end - start) × 0.7`. Like asking at what time 70% of a film from 14:00 to 16:00 has been watched: 2 hours × 0.7 = 1 h 24, so 15:24.

A random split would be wrong here. Rows 15 minutes apart are almost identical, so the model would "predict" a test row by remembering its neighbours in training. There is a second, subtler trap: a training row at 23:30 with a 60-minute horizon has its answer at 00:30. If the cutoff is at midnight, that answer belongs to the test period. So a training row is kept only if **its time plus its horizon is before the cutoff**. The rows in between are dropped, which leaves a gap as long as the horizon.

### 17.3 Baselines

A model is only worth its complexity if it beats simple rules:
- **"Same as now":** a point will be free when you arrive if one is free now (probability 1 or 0).
- **History:** the share of past situations with the same number of free points (0, 1, 2, or 3 and more), the same hour and the same horizon where a point was free at arrival, computed on the training period only.

### 17.4 Scoring probabilities

The model gives a probability ("70% chance of a free charger"), so it is judged on probabilities, not on yes/no answers.

- **Brier score:** the average of (probability − outcome)², where the outcome is 1 if a charger was free and 0 if not. 0 is perfect; lower is better. Squaring makes confident mistakes expensive: saying 90% and being wrong costs 0.81; saying 20% and being wrong costs 0.04.
- **Why squared and not absolute error:** with the absolute error, exaggerating wins. If a charger is truly free 70% of the time, always saying 100% gives an average absolute error of 0.30, against 0.42 for the honest 70%. With the squared error the honest forecast wins (0.21 against 0.30). The Brier score rewards giving the true chance.
- **Log loss:** like Brier, but much harsher on confident mistakes. Probabilities are clipped slightly away from 0 and 1, otherwise a single wrong "100%" gives an infinite score.
- **Accuracy is misleading here:** a charger is free 90% of the time, so a lazy forecast that always says "yes" is right 90% of the time and is useless. Accuracy also ignores confidence.
- **AUC on the hard cases:** averages over all rows are dominated by easy cases (free now, still free later). So the AUC is also computed on two subsets: stations **full now** (which ones will free up?) and stations **free now** (which ones will become full?). AUC is the share of pairs (one that happened, one that did not) where the model gives the higher probability to the one that happened: 0.5 is a coin flip, 1 is perfect sorting. "Same as now" gives every full station 0%, so it cannot sort them: its AUC there is exactly 0.5.

### 17.5 LightGBM and early stopping

**LightGBM** builds hundreds of small decision trees one after another; each new tree corrects the remaining errors of the previous ones (**gradient boosting**). A small learning rate (0.05) makes each correction cautious.

After a while, the remaining errors are mostly noise, and new trees start memorising the training data (**overfitting**). To stop in time, the last 15% of the training period is held back as a **validation set**. After each tree, the score on it is checked; when it has not improved for 50 trees, training stops and the best version is kept. The model never learns from the validation set: it only decides when to stop. The test period stays untouched until the final evaluation.

The arrondissement is passed as a **category**, not a number: 75015 is not "more" than 75001. As a category, trees can group arrondissements by behaviour ("is it in {8e, 16e, 17e}?"). The list of categories is saved with the model, so live forecasts encode them the same way.

### 17.6 Tracking experiments with MLflow

Every training run is recorded in **MLflow**, a logbook of experiments: the settings (parameters, features, cutoff, number of trees kept), the scores (one metric per predictor, horizon and score), and the files (score table, feature importance, the model itself). The logbook is a local SQLite file (`mlflow.db`) and is browsed at http://127.0.0.1:5000 with `uv run mlflow ui --backend-store-uri sqlite:///mlflow.db`.

The first run is the **reference**. Every later experiment, such as a new feature, is compared with it, so a change is kept only if it measurably helps. The trained model is also saved in `models/` with a small description file (date, features, horizons, categories); both `models/` and `mlflow.db` stay out of Git because they can be recreated.

### 17.7 First results (8 Dec)

Training rows: 1,004,417; test rows: 426,644 (3 horizons stacked); cutoff 4 Dec 19:27 UTC. Building the dataset took 15 seconds, training 6 seconds; early stopping kept 213 trees.

| Predictor | Brier | Log loss | Accuracy | AUC full now | AUC free now |
|---|---|---|---|---|---|
| Same as now | 0.0619 | 0.855 | 0.938 | 0.50 | 0.50 |
| History | 0.0448 | 0.155 | 0.941 | 0.70 | 0.87 |
| LightGBM | **0.0438** | **0.149** | **0.942** | **0.72** | **0.89** |

| Horizon | Same as now | History | LightGBM | LightGBM vs same as now |
|---|---|---|---|---|
| 15 min | 0.0444 | 0.0354 | 0.0348 | 22% lower Brier |
| 30 min | 0.0609 | 0.0449 | 0.0439 | 28% lower Brier |
| 60 min | 0.0807 | 0.0543 | 0.0528 | 35% lower Brier |

What it shows:
- **History does most of the work.** Knowing what usually happens at this hour with this many free chargers removes most of the error of "same as now". LightGBM adds about 2% on top, consistently, on every horizon and every score.
- **The gain grows with the horizon**, as expected: the further ahead, the less "it will stay like now" holds.
- **Accuracy hides everything.** It ranges from 0.938 to 0.942, while the log loss of "same as now" is six times worse, because it is 100% sure even when wrong.
- **Full stations remain the hard case** (AUC 0.72): better than a coin flip, far from perfect, and it is the question that matters most to a driver standing at a full station.
- **What the model relies on:** the number of free points carries two thirds of the gain, then the share of free points and the time of day. `is_weekend` is unused: the training period contains a single weekend.

### 17.8 The next experiment

The model knows the arrondissement but not **which station** it is looking at, while every station has its own habits (offices full at noon, residential stations full at night). The next feature was each station's historical chance of a free charger at that hour. Section 18 tells how its first version leaked, and how it was fixed.

---

## 18. Serving the forecasts

Steps 18b and 19, 10–16 Dec. Code: `ml/predict.py`, `/forecast` in `api/main.py`, the arrival-time selector in `frontend/src/App.tsx`.

### 18.1 Training/serving skew

In training, each row's features were built from the event history. In the app, the model receives one row per station **for right now**, and it expects the same features, **computed exactly the same way**. If one feature is computed slightly differently, the model receives numbers it never learned from. It still answers confidently, but wrongly, and nothing crashes to warn anyone. This is **training/serving skew**, one of the most common silent bugs in production machine learning, and it shaped every choice of this step.

The clearest example in this project is the charging time ("how long have the busy points been busy?"). The tempting live shortcut is "now minus `last_updated`". But the Paris system updates almost every point at 03:35 without any real change (section 13). A car plugged in at 18:00 would appear, at 09:00, to have arrived at 03:35: 5 h 25 instead of 15 hours. In training, those fake updates were cleaned away, so the model learned from true durations. Fed the shortcut, it would believe the car had just arrived.

### 18.2 A failed experiment: station habits that leaked

The first model knew the arrondissement but not **which station** it was looking at. The new feature, `station_free_rate`, gives each station's usual chance of a free charger by day type and hour.

The first version computed it from all the training days. That looked safe, since nothing came from the test period. Yet the model got **worse**, on the same data and cutoff:

| LightGBM, all horizons | Reference | Habits, first version |
|---|---|---|
| Brier | 0.0503 | 0.0564 |
| AUC full now | 0.736 | 0.653 |

It was even worse than the simple history baseline (0.0517). The cause: a training row at Wednesday 18:15 received a habit computed from all training weekdays **including that same Wednesday at 18 h**, so including its own moment and often its own answer. With about six weekdays of history, that one day weighed a lot. In training, the feature quietly contained part of the answer; the model learned to trust it (10% of its gain). In the test, the habit was only an average of other days, and the model, still trusting it, was wrong more often.

This is an **in-sample leak**: no test data was used, but the feature meant something different in training (the habit including today) than in real use (the habit from other days).

### 18.3 The fix: previous days only

Each row now gets the habit computed **only from the days before its own day**. Wednesday 18:15 uses the weekdays before Wednesday; the first day a station is seen has no habit (an empty value, which LightGBM handles). This is exactly what the live app knows: the habits up to yesterday. The feature now means the same thing in training, in the test and in production.

| LightGBM, all horizons | Reference | Previous days only |
|---|---|---|
| Brier | 0.0503 | **0.0500** |
| Log loss | 0.1695 | **0.1681** |
| AUC full now | 0.7359 | **0.7362** |
| AUC free now | 0.8851 | **0.8894** |

The gain is small but consistent on every score and horizon, largest at 60 minutes and on stations about to fill up. The feature's importance fell from 10% to 2%: the leaky version was only "important" because it contained the answer. It was kept, because it never hurts, makes sense, and should grow in value as each station's history lengthens.

Two habits came out of this experiment. **Compare runs on the same data:** new data moved the cutoff and made every score worse, baselines included, because the new test period was harder; only runs with the same cutoff can be compared, so a reference run comes first. **A failed run is kept:** MLflow holds all three runs, and the failure with its diagnosis is as instructive as the success.

### 18.4 Preparing the serving inputs

Two things the API cannot compute quickly by itself are prepared every hour by the statistics job:

- **`station_habits`:** each station's habit by day type and hour, from the days **before today**. The counting is one shared function in `features.py` (`daily_free_counts`), used by training and by this job, so the two cannot drift apart. Moving the code changed nothing: retraining gave exactly the same scores, which is the check for a pure reorganisation.
- **`point_last_change`:** each point's status and when it **really** started, after the usual cleaning removed the updates that change nothing.

Both are written with an **upsert**: a row whose key is new is inserted, an existing one is replaced, even with the same values.

### 18.5 Building the features for right now

When the API is asked for a forecast, `ml/predict.py`:

1. **Rebuilds a tiny history for each point** from two sources: the table (status and true start) and the live data (status now). The usual cleaning keeps the live status only if it differs from the table. Same status: the true start is kept (18:00, not 03:35). Different status: a real, recent change, timed by the live data.
2. **Describes each station at the current time** with the training functions (`clean_events`, `point_states`, `station_features`), then adds the habits. Stations with no working point are left out.
3. **Calls the model** with the columns in the training order and the arrondissements encoded with the categories saved at training time (an arrondissement never seen in training is passed as unknown).

The API loads the model once, at the first request, and accepts only the horizons the model learned (15, 30, 60 minutes; anything else gets `422`). It degrades gracefully: without the database, forecasts still work with less information; without a trained model, it answers `503`.

### 18.6 On the map

A selector "Arriving: Now · In 15 min · In 30 min · In 1 hour" sits in the sidebar. "Now" keeps the live colours. The other choices fetch `/forecast` (refreshed every minute) and colour each station by the chance of a free charger at arrival: green for 80% or more, orange for 50 to 80%, red under 50%, grey without a forecast. The overview counts the stations very likely to have a free charger, and the station panel leads with the forecast, for example "If you arrive in 30 min: 84%, very likely".

Two honest details. The model learned on whole stations, so forecasts ignore the connector and fast-charger filters, and the station panel says so when a filter is active. If forecasts are unavailable, a message says so and the map keeps the live colours.

### 18.7 Known limits (16 Dec)

- The served model learned from the first 70% of the data (the training part of the evaluation split); a production model must be retrained on everything.
- The model file lived in `models/` on the laptop: the Docker image and a deployed API did not have it.
- Forecasts are not yet compared with what actually happened.

The first two were solved on 18 Dec (sections 18.8 and 18.9).

### 18.8 Evaluation model, then production model

Until 18 Dec, `belib-train` saved the model it had just evaluated, trained on the first 70% of the days. The API therefore used a model that had never seen the most recent days, the closest to today.

The usual practice has two steps. First **evaluate**: train on 70%, test on 30%, to know whether the method works; these are the honest scores. Then **train the same method on 100% of the data**: that is the production model. In terms of the teacher's practice exams, the hidden exams prove that the revision method works; once it is proven, the student revises with every exam before the real one.

The production model has no test period of its own, so its quality is the evaluation score of the method, reported with its period (for example: "evaluated on 11–18 Dec, days the model had not seen: Brier 0.041, against 0.059 for 'same as now'"). Without a validation period, early stopping cannot run, so the production model reuses the number of trees found during the evaluation (248 on 18 Dec).

On 18 Dec, with data from 25 Nov, the production model learned from 2.5 million rows in 15 seconds. The evaluation showed the lead over the history rule growing with more data (about 2.7% on 10 Dec, 3.7% on 18 Dec).

### 18.9 Retraining every night, models in Postgres

Every night at 04:20 Paris, cron-job.org starts `train.yml` on GitHub Actions: get the data, evaluate, train the production model, and publish it. The GitHub machine is erased after each job, so the model must go somewhere that lasts.

It does not go into Git: the repository would grow by about 1 GB a year, CI would run every night without any code change, code and generated outputs would be mixed, and the nightly job would need the right to write to `main`. Instead, each run becomes one row of the `model_versions` table in Postgres: the evaluation scores of LightGBM and of the two simple rules, the model's description, and the model as text. The scores are kept for every night, for the quality chart; the model text only for the seven most recent, which also allows going back to the previous night.

Publishing is deliberate: only `belib-train --publish` writes to the table, so an experiment on the laptop never replaces the model drivers use. The API checks the table at most once an hour and switches to a newer model without restarting; `/model` tells which model is in use, what data it learned from and how well its method scored. Without a database, it falls back to the local `models/` folder.

Reading the quality over time needs care: when new data made the test period harder (10 Dec), every score got worse, including the simple rules. The line to watch is the **gap between the model and the simple rules** on the same period.

---

## 19. Organising the code

On 8 Dec, with seven modules and more coming, the code was reorganised by **stage of the pipeline**:

```
src/belib_forecast/
├── config.py        paths, Paris URLs, status names, time zone
├── db.py            database address, connection, table creation, COPY + upsert helper
├── features.py      reading the CSV files, building the dataset (shared by training and serving)
├── ingest/          collect.py, load_events.py, load_static.py
├── stats/           station_stats.py
├── ml/              train.py, predict.py (live forecasts), model_store.py (models in Postgres)
└── api/             main.py (endpoints), schemas.py (response models)
```

- **One folder per question:** how does data get in (`ingest/`), what do we compute from it (`stats/`, `ml/`), how is it served (`api/`).
- **One source of truth:** settings and database helpers that several files repeated now live in `config.py` and `db.py`. If Paris renames a dataset or a status, one file changes.
- **Schemas apart from endpoints:** the response models are the contract with the frontend; keeping them in their own file keeps the endpoints short.
- **Commands instead of file paths:** `pyproject.toml` declares `belib-collect`, `belib-load-events`, `belib-load-static`, `belib-station-stats` and `belib-train`. Workflows and Docker call these names, so files can move without breaking automation. Each command points to a function callable with no arguments: `cli()` reads the command line and calls `main()`, which does the work and can also be called directly from a notebook or a test.
- **Scheduled jobs install only what they need** (`uv run --no-dev`), not the notebook and plotting tools.

How the move was done safely: `git mv` to keep each file's history, the move committed alone with no new feature, and the 45 tests of the time run before committing. If all tests pass after a move, nothing was broken by it.

---

## 20. Deploying online

On 31 Dec the app went online at **https://belib-forecast.onrender.com**. Until then, the API and the map only ran on the laptop; the data jobs already ran in the cloud.

### 20.1 What runs where

| Part | Where | Why there |
|---|---|---|
| Collection, loading, training | GitHub Actions, started by cron-job.org | Unchanged: free, no server (sections 6 and 18.9) |
| Database and models | Postgres on Neon | Unchanged (section 7) |
| API | Render web service, Docker, Frankfurt | Runs a program 24/7 and builds from the existing Dockerfile |
| Map | Render static site | Only files built once: always on, no server code |

**Render** is a hosting platform: it rents machines that run the code and gives each service a public HTTPS address. Connected to the GitHub repository, it rebuilds and redeploys both parts on every push to `main`: that is **continuous deployment**.

### 20.2 The free plan

The free web service has 512 MB of memory and a fraction of a CPU, enough for the API with pandas and LightGBM. It **sleeps after 15 minutes without requests**, and the next visitor waits about a minute while it starts again (a **cold start**). The map is a static site, so it never sleeps; it shows its loading state until the API answers. When the API wakes, it loads the newest model from Postgres, so the first visitor after a nightly training gets the fresh model.

### 20.3 Configuration online

The code did not change; only its configuration did, exactly as with Docker (section 10.4):

| Variable | Service | Read at | Value |
|---|---|---|---|
| `DATABASE_URL` | API | Start | The Neon connection string, stored as a secret in Render |
| `PORT` | API | Start | `8000`, the port in the Dockerfile command |
| `CORS_ORIGINS` | API | Start | `https://belib-forecast.onrender.com`, the map's exact address |
| `VITE_API_URL` | Map | Build | `https://belib-forecast-api.onrender.com` |

`VITE_API_URL` is written into the JavaScript when the map is built, because that code runs in each visitor's browser; changing it needs a new build. `CORS_ORIGINS` is read when the API starts; without the map's address in it, the browser refuses to let the map read the API's answers. The API also has a **health check**: Render calls `/health` to know it is alive. Opening the API's root address returns `404 Not Found`, which is normal: it only answers on its endpoints.

### 20.4 What the deployment revealed

- **A missing system library.** The first deploy crashed at start with `libgomp.so.1: cannot open shared object file`. LightGBM loads the OpenMP library (`libgomp`) to use several CPU cores. It was installed on the laptop, so the problem never appeared there, but the `python:3.12-slim` image does not include it. One line in the Dockerfile installs it (`apt-get install libgomp1`).
- **A training job that never ran.** Online, `/model` showed a model from 23 Dec, eight days old. The workflow had run only once, by hand: the cron-job.org job existed, with the right address and schedule, but its "Enable job" switch was off. Nothing turned red, because a job that is never started cannot fail, and the app kept answering with the old model. Once the job was enabled and tested, a new model was published; the API picked it up after a restart instead of waiting for its hourly check.

The second problem is the stronger lesson: the most dangerous failures are the silent ones. Monitoring must check the outcome (the age of the served model), not only that each piece exists. Section 21 describes the monitoring page built for that.

### 20.5 The model trained on 31 Dec

Data up to 31 Dec 08:45 UTC, evaluated on 20–31 Dec: Brier 0.0241, AUC on full stations 0.73. The score is much lower than on 18 Dec (0.0411), but not because the model got better: the holiday test period has fewer drivers, so free chargers are easier to predict for every method. As in section 18.9, the line to watch is the gap with the simple rules on the same period.

### 20.6 Opening `/monitoring` directly

The map is a single-page app: the static site contains only `index.html` and its assets. Opening `/monitoring` online first answered "Not Found", because no file has that name. A **rewrite rule** on the static site (`/*` → `/index.html`, action Rewrite) fixes it: any address that is not a real file is answered with `index.html`, the address stays `/monitoring`, and the app reads it and shows the monitoring page. A redirect would not work: the address would change to `/index.html` and the app could no longer tell which page was asked for. Real files are always served first, so the rule never hides the scripts, styles or favicon.

---

## 21. Monitoring the pipeline and the model

On 31 Dec, the 23–31 Dec training gap showed that nothing in the system noticed a problem by itself. The monitoring page answers two questions every time it is opened: **is anything broken?** and **is the model still worth it?**

### 21.1 One endpoint: `GET /monitoring`

The API gathers everything the page needs in one response:

| Part | Source | Alert |
|---|---|---|
| Model in use: training time, age, data used, evaluation scores | The model the API has loaded | No model; model older than **36 hours** (one missed night plus a margin) |
| Data freshness: newest collector run in Postgres, runs and new events in the last 24 hours, last error | `runs` table | Newest data older than **2 hours** (loading is hourly); database unreachable |
| Live feed: does the Paris API answer, how many points | The API's one-minute cache | Feed not answering |
| Quality over time: each training's Brier score for LightGBM and the two rules, AUC, rows, trees | `model_versions` table (latest 90 trainings) | None: read by a person |

Database results are kept for 60 seconds, so reloading the page never keeps Neon awake. A score that cannot be computed (an AUC with a single class) is stored as `NaN`, which JSON cannot carry; it is sent as `null` and shown as a dash.

Thresholds come from the schedules plus a margin. Too tight, and every small delay raises a false alarm; too loose, and a real stop goes unnoticed for a day.

### 21.2 The page

The page at `/monitoring` is part of the same React app, in both languages and both themes. It reads like a short report:

1. **A verdict in one sentence:** "Everything is running. The model in use was trained 9 hours ago, and the newest data arrived 23 minutes ago." When something fails, it names the checks: "2 checks need attention: the model and the data."
2. **The quality chart**, the main element. Its title is the finding, written from the data, for example "On its latest test days, the model's error was 1% lower than the best simple rule." Each training sits at its real date, so a missing night shows as a gap. The **band between the model line and the better rule is shaded**: violet where the model is better, rose where it is worse. That band is what the model adds.
3. **Three checks** in a narrow column: model, data (with the runs of the last 24 hours against the 288 expected), live feed. A failing check says what to do, for example which job to look at on cron-job.org and in GitHub Actions.
4. **A training log:** each night's scores for the model and both rules, the gain, the AUC, the rows and the trees. Clicking a row selects that night on the chart, and hovering the chart highlights the row.

It refreshes every minute. The design deliberately avoids the usual dashboard kit (identical cards, an icon in every block, gradients, glows): hierarchy comes from type and spacing, and violet appears only for the model.

### 21.3 What it showed on day one

With real data on 31 Dec: three trainings stored (18, 23 and 31 Dec), the gap of the disabled nights visible, 284 of 288 collector runs in the last 24 hours, and a model only **1% better than the history rule** on the holiday test period (3–4% on the earlier runs). With fewer drivers, a station's habits explain almost everything; whether the lead comes back in January is the next thing to watch.

### 21.4 Limits

- The page shows problems only when someone opens it; no email or message is sent yet.
- The data check sees new collector runs only after the hourly load, so a stopped collector is noticed after about 2 hours, not 15 minutes.
- Live forecasts are not yet compared with what actually happened.

---

## 22. Security and secrets

**Secrets in this project:** the GitHub token used by cron-job.org, and the database connection strings.

**Rules applied:**
- Secrets never appear in code, commits or screenshots.
- On the laptop they live in `.env`, listed in `.gitignore` and `.dockerignore`. `git check-ignore .env` confirms Git ignores it, and `git status` is checked before every commit.
- In GitHub Actions, the database URL is an encrypted **repository secret**, hidden in logs. It is stored as the full URL without quotes, because GitHub does not interpret variables or strip quotes.
- In Docker, the API container receives the URLs at start-up through `env_file`; they are never written into an image.
- In production, Render stores the database URL as an environment variable of the API service and passes it at start-up. The code never changes: it always reads `os.environ`.

**Least privilege everywhere:**
- the GitHub token can only start workflows in one repository,
- the loading and CI workflows have read-only access to the repository,
- the API accepts only GET requests from known origins,
- planned: a read-only database user for the API.

**Incident and rotation.** During setup, the database connection string, including its password, was pasted into a conversation by mistake. The password was reset immediately in Neon, which made the exposed one useless. The rule: **a secret that has been shared anywhere must be rotated, not just deleted.**

---

## 23. Problems met and how they were solved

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
| First CI run failed | Files missing their final newline | ruff format; pre-commit hooks | Automate checks before the commit |
| A commit "did nothing" | A pre-commit hook fixed files and cancelled the commit | `git add -A`, commit again | When a hook modifies files, the commit did not happen |
| Hooks failed with "Permission denied" | Two files had arrived read-only | `chmod u+w` | Check file permissions after unpacking an archive |
| The first model seemed "not useful" | A simple rule was already right 94% of the time | Redefined the project around drivers' needs | Compare with a strong baseline early |
| LightGBM warning about `eval_set` | Argument renamed in a newer version | `eval_X` and `eval_y` | Read deprecation warnings; libraries change |
| Duplicate `[project.scripts]` in `pyproject.toml` | A section left by `uv init` | One section only | TOML allows each section once |
| All scores worse after pulling new data | The cutoff moved; the new test period was harder | A new reference run on the same data before testing a feature | Only compare runs with the same cutoff |
| A new feature made the model worse | In-sample leak: each station's habit included the row's own day | Habits from previous days only | A feature must mean the same thing in training and in real use |
| Live charging times would be wrong | The nightly update resets `last_updated` without any change | Last real status change kept in `point_last_change`, combined with the live status | Check every live feature against how it was built in training |
| Empty tables broke a merge | Empty columns have a different type than text columns | Same column types on both sides before merging | Test the "no data yet" case |
| A commit made before replacing a file | Commit run too early | A new commit with the file, no `--amend` after a push | Never rewrite commits already pushed |
| The served model had never seen the last days | It was the evaluation model (70% of the data) | Production model retrained on 100% with the same method | Evaluate, then retrain on everything |
| The API crashed at start online | LightGBM needs `libgomp1`, absent from `python:3.12-slim` and already present on the laptop | Install it in the Dockerfile | Production images can lack what a laptop provides |
| The nightly model was 8 days old | The cron-job.org training job had been created disabled | Enabled it and ran a test | A job that never starts raises no error: monitor the outcome |
| The new model did not appear in `/model` | The API checks for a new model at most once an hour | Restart the service, or wait | Know the delays built into your own system |
| Old documentation copied by mistake | The browser named the new downloads `PROGRESS(2).md`; the copy command took the old `PROGRESS.md` | Checked the "Last update" line, copied the right files, cleared old copies | Verify what was copied, not just that the command ran |
| Build error "Property 'search' is missing" | Only some of the redesign files had been copied; the old `App.tsx` did not match the new top bar | Copied the complete set of files | Files changed together must be copied together |
| `/monitoring` answered "Not Found" online | The static site has no file called `monitoring` | Rewrite rule `/*` → `/index.html` | A single-page app needs its host to send every page address to `index.html` |
| `address already in use` when starting the API | An old API process still held port 8000 | `fuser -k 8000/tcp`, then start again | Stop old servers before starting new ones |
| Ruff flagged `.replace("Z", "+00:00")` | Since Python 3.11, `fromisoformat` reads the "Z" itself | Removed the replacement | Linters also teach what the language now does for you |

---

## 24. What comes next

### 24.1 Models
- **More data:** several weekends, so the model can learn weekend behaviour, and longer station habits.
- **Charger power as a feature:** a 50 kW point frees up faster than a 7 kW one.
- **Forecasts that respect the filters** (connector, fast chargers).
- **Wait or leave?** A second model for full stations, estimating the time until a charger frees up (step 20).
- **Faster dataset building:** compute the features once and attach the three targets, instead of rebuilding everything per horizon.

### 24.2 Serving and production (step 21)
- **Refuse a bad nightly model:** keep the previous one if the new evaluation does not beat the simple rules.
- **Live evaluation:** each forecast compared automatically with what actually happened; calibration checked (does "70%" come true about 70% of the time?), shown on the monitoring page.
- **Pushed alerts:** send an email or message when a check fails, instead of waiting for someone to open the monitoring page; detect a stopped collector within 15 minutes.
- **Watch the model's lead after the holidays:** about 1% over the history rule on 20–31 Dec.
- **A read-only database user** for the API.
- **User research:** short conversations with electric-car drivers about which features they would use.

### 24.3 Identity
- **Choose the wordmark** among the three options and apply the new name (working name LIBRE) and the cursive-L logo: page title, top bar, favicon, social preview. The infrastructure keeps its names (`VISUAL_IDENTITY.md`, section 12).

---

## 25. Lessons learned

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
13. **Check a simple baseline before building a model.** "It will be like now" was right 94% of the time, which changed the whole project.
14. **Useful beats accurate.** Drivers needed charger details, reliability and best times before they needed a forecast.
15. **Split by time, and leave a gap as long as the horizon.** Otherwise the test is not a test.
16. **Judge probabilities with probability scores.** Accuracy could not tell the predictors apart; Brier score, log loss and AUC on the hard cases could.
17. **Track every experiment.** A first run in MLflow is the reference that every idea must beat.
18. **Reorganise in its own commit, with tests as the safety net.**
19. **Compare runs on the same data.** New data changes every score; a reference run comes first.
20. **A feature must mean the same thing in training and in real use.** A habit that includes the row's own day is a leak, even without any test data.
21. **A surprising drop is a clue, not just a failure.** Diagnosing why the habits made things worse taught more than the success.
22. **Serving is where skew hides.** Build live features with the training code, and check each one against how it was built in training.
23. **Evaluate on part of the data, serve a model trained on all of it.** Report the evaluation score with its period.
24. **Generated models do not belong in Git.** Store them with their scores where the serving side can reach them, and publish on purpose.
25. **Deploying reveals what the laptop hid.** A system library missing from the production image crashed the API at start.
26. **Silent failures are the dangerous ones.** A disabled scheduler raised no error for eight days; check the outcome, not just the setup.
27. **Monitor the gap, not the score.** A quieter test period lowered every score; only the gap with a simple rule said that the model's lead had shrunk to 1%.
28. **A monitoring page answers in order of urgency.** First "is anything broken?", then "is the model still worth it?", then the details.
29. **Borrowing a brand has a cost.** The project's name used the City's network brand, and the first replacement already existed in the same field: check names before designing a logo.

---

## 26. Material for blog posts

### Possible series

1. **"Collecting real-time open data 24/7 for free, without a server."** GitHub Actions, git scraping, an orphan data branch, why GitHub's scheduler failed and how cron-job.org fixed it, idempotency.
2. **"What three days of data say about Paris's EV chargers."** The daily rhythm, the 8 a.m. low, overnight chargers, the west/east contrast, quieter Saturday mornings. Charts: occupancy over time, heatmap, arrondissements, session durations.
3. **"22% of my data was noise."** The nightly mass update, stale timestamps, points without location, censored sessions: how real data differs from tutorial data.
4. **"From events to an API: Postgres, COPY and idempotent loading."** Event sourcing, staging tables, upserts, incremental loading, scale-to-zero databases and free-tier limits.
5. **"A live map with history: FastAPI + React + Leaflet."** Grouping into stations, CORS, caching, graceful degradation, the "popular times" chart.
6. **"Shipping it properly: Docker, tests and CI."** Multi-stage builds, build-time vs run-time configuration, monkeypatching external services, CI on every push.
7. **"My model was 94% accurate and useless."** The training dataset, the "same as now" baseline, and how it led to redefining the project around drivers.
8. **"Is this charger fast, reliable, and free at 6 p.m.?"** The static dataset, why a connector does not mean speed, the reliability badge, the best-times chart, batch jobs instead of per-request computing.
9. **"Scoring a forecast that says 70%."** Brier score, why absolute error rewards exaggerating, log loss, AUC on the hard cases, time splits with a gap.
10. **"One model, three horizons."** LightGBM, early stopping, MLflow, and why the gain over "same as now" grows from 22% to 35%.
11. **"My new feature made the model worse."** The station habits leak: no test data used, yet the feature contained the answer in training; the fix with previous days only; why only same-cutoff runs can be compared.
12. **"From notebook to map: serving a model without lying to it."** Training/serving skew, the 03:35 trap, precomputed serving tables, the arrival-time selector.
13. **"A model that learns every night, for free."** Evaluation vs production model, why models stay out of Git, Postgres as a small model store, hot reload in the API.
14. **"Shipping an ML app for €0."** Render, Neon and GitHub Actions; build-time vs run-time configuration; the missing `libgomp`; the training job that was off for eight days.
15. **"Is anything broken, and is the model still worth it?"** A monitoring page for a one-person ML system: outcome checks, freshness thresholds, and a chart that shades what the model adds over a simple rule.
16. **"Retrospective."** What worked, what broke, what I would do differently.

### Strong hooks and numbers

- 399 stations, 2,104 charging points, a snapshot every 5 minutes, 24/7, for €0.
- About 14,000 events a day instead of 600,000 snapshot rows.
- 22% of raw events were noise.
- Median charge: 2 h 26; 11% of sessions last more than 10 hours.
- Paris's chargers are least busy at 8 a.m.
- Occupancy ranges from 38% to 65% depending on the arrondissement.
- 263 collection runs in the first 21 hours, all successful.
- One 30-minute outage, caused by GitHub, detected only the next morning.
- "It will be like now" is right 94% of the time.
- Only 51 of Paris's 2,104 public charging points are really fast.
- LightGBM cuts the forecast error of "same as now" by 22% at 15 minutes and 35% at 60 minutes.
- Accuracy: 0.938 vs 0.942. Log loss: 0.855 vs 0.149. Same predictors.
- One leaky feature: from "2% better than the baseline" to "worse than the baseline".
- A car plugged in for 15 hours would have looked like it arrived 5 hours ago.
- Retrained every night on 2.5 million rows, in 15 seconds, on a free GitHub machine.
- Live for €0: map, API, database and three scheduled jobs on free plans.
- One switch left off: eight days without a new model, and no error anywhere.
- Over the holidays, the model beat the simple history rule by only 1%.

### Visuals to use

- The architecture diagram (section 4).
- The four charts in `docs/img/`.
- Screenshots: the map in forecast mode ("In 30 min"), the MLflow comparison of the three habits runs, the station map with filters, a popup with the reliability badge and the best-times chart, the MLflow run page, the score table, the Actions tab with green runs, `runs.csv` with the 03:35 spike, the CI checks on a commit.

### Writing tips

- One main idea per post, 5 to 8 minutes of reading.
- Real numbers and at least one chart in every post.
- Include what went wrong; it is often the most useful part.
- Credit the data source (Ville de Paris open data).
- Never show tokens, connection strings or the cron-job.org headers.

---

## 27. Glossary

| Term | Meaning |
|---|---|
| **API** | An interface that lets programs request data or actions over HTTP |
| **AUC** | Share of (positive, negative) pairs where the positive gets the higher probability; 0.5 is random |
| **Baseline** | A simple reference prediction a model must beat to be useful |
| **Batch job** | A job that computes results for everything at once on a schedule, instead of per request |
| **Brier score** | Average squared gap between a probability and the outcome (0 or 1) |
| **Caching** | Keeping a recent result to avoid recomputing or re-fetching it |
| **Calibration** | Whether forecast probabilities come true as often as they say |
| **Censored data** | Observations whose start or end is unknown |
| **CI (continuous integration)** | Automatically checking every code change (lint, tests, build) |
| **Connection pooler** | A middleman sharing a few database connections between many clients |
| **Cold start** | The delay while a sleeping service starts again for the first request |
| **Container** | A running instance of a Docker image |
| **Continuous deployment (CD)** | Building and putting each change online automatically after a push |
| **CORS** | Browser rule blocking cross-origin reads unless the server allows them |
| **cron expression** | A schedule format: `*/5 * * * *` means every 5 minutes |
| **CTE** | A named step in a SQL query (`WITH name AS (...)`) |
| **Cutoff** | The moment separating training data from test data in a time split |
| **Data leakage** | A model seeing information during training that it would not have in reality |
| **Early stopping** | Stopping training when the score on a validation set stops improving |
| **Entry point (command)** | A short command declared in `pyproject.toml` that runs a Python function |
| **Event sourcing** | Storing every change and rebuilding state by replaying them |
| **Feature** | An input of a model, describing the situation |
| **Freshness** | How recent the newest data is; an alert fires when it is older than a threshold |
| **Fixture (pytest)** | A ready-made ingredient passed to tests (fake data, a temporary folder) |
| **Git scraping** | Collecting data on a schedule and committing it to a Git repository |
| **Graceful degradation** | Serving the last known data when a source fails |
| **Gradient boosting** | Many small trees built one after another, each correcting the previous ones |
| **Health check** | A small endpoint the platform calls to know the service is alive |
| **Hosting platform** | A service that runs code on its machines and gives it a public address |
| **Horizon** | How far ahead a forecast looks (15, 30 or 60 minutes) |
| **Hot reload** | Switching to a new model without restarting the service |
| **Idempotent** | Running an operation twice gives the same result as once |
| **Image (Docker)** | A frozen package of code, dependencies and system |
| **In-sample leak** | A feature computed from the same rows it describes, so it partly contains their answer |
| **Index (database)** | A structure that lets the database find rows without scanning the table |
| **Least privilege** | Giving each component only the access it needs |
| **localStorage** | Small key–value storage kept by the browser for one site; used for preferences |
| **Log loss** | A probability score that punishes confident mistakes very hard |
| **MLflow** | A tool that records the parameters, scores and files of each training run |
| **Model version** | One stored training run of a model, with its scores, so it can be compared or restored |
| **Monitoring** | Checking continuously that a system works and that its results stay good |
| **Monkeypatch** | Temporarily replacing a function or value during a test |
| **Multi-stage build** | A Dockerfile that builds in one image and ships only the result in another |
| **Orphan branch** | A Git branch with no shared history with the others |
| **Overfitting** | A model memorising noise in its training data |
| **Point-in-time features** | Features built only from what was known at that moment |
| **Port mapping** | Connecting a host port to a container port |
| **Primary key** | The column(s) that uniquely identify a row |
| **Production model** | The model actually served, trained on all the data with the evaluated method |
| **Pydantic model** | A Python class describing and validating data shapes |
| **Retraining** | Rebuilding a model regularly with the newest data |
| **Rewrite rule** | A host setting that answers some addresses with another file without changing the address; lets a single-page app open on any page |
| **Scale to zero** | A database that sleeps when unused and costs no compute |
| **Serving** | Using a trained model to answer live requests |
| **Single-page app** | A web app made of one HTML page whose code shows different pages depending on the address |
| **Static site** | A site made only of files built once, served without running server code |
| **Staging table** | A temporary table used to load data before moving it into the real one |
| **Target** | What a model predicts |
| **Time split** | Training on the past and testing on the most recent period |
| **Training/serving skew** | A feature computed differently in production than in training |
| **Transaction** | A group of database changes committed together or not at all |
| **Upsert** | Insert a row, or update it if it already exists |
| **Validation set** | Data held back from training to choose settings such as the number of trees |
| **Window function** | A SQL function that uses other rows of the same group (`LAG`, `LEAD`) |
| **Worktree (Git)** | A second working folder for the same repository |
