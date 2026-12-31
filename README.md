# Belib' Forecast

[![CI](https://github.com/RimeAabil/belib-forecast/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/RimeAabil/belib-forecast/actions/workflows/ci.yml)

**Where can I find a charger that works for my car, when I get there?**

Belib' Forecast is a web app for electric-car drivers in Paris. It shows the roughly 400 stations of the public Belib' charging network on a live map, and predicts the chance of finding a free charger when you arrive, in 15, 30 or 60 minutes.

**Live app: https://belib-forecast.onrender.com** (hosted on a free plan: the first visit after a quiet period can take about a minute while the API wakes up). Pipeline and model health: https://belib-forecast.onrender.com/monitoring

It is also a learning project covering web development and MLOps end to end: collecting the data, storing it, analysing it, training and publishing a model, and serving it through an API and a map.

## Contents

- [What it does](#what-it-does)
- [Why it exists](#why-it-exists)
- [Project status](#project-status)
- [Run the project](#run-the-project)
- [Deployment](#deployment)
- [Commands](#commands)
- [Configuration](#configuration)
- [How it works](#how-it-works)
- [API](#api)
- [The forecast model](#the-forecast-model)
- [What the data shows](#what-the-data-shows)
- [Automation](#automation)
- [Tests and code quality](#tests-and-code-quality)
- [Repository layout](#repository-layout)
- [Troubleshooting](#troubleshooting)
- [Documentation](#documentation)
- [Data sources and credits](#data-sources-and-credits)

## What it does

| Driver's question | Feature |
|---|---|
| What is free right now? | Live map, refreshed every minute |
| Will a charger be free when I arrive? | Forecast for 15, 30 or 60 minutes ahead, as a percentage per station |
| Which stations suit my car? | Filters by one or several connectors (Type 2, CCS, CHAdeMO, Type 3, domestic) and by fast chargers (43 kW or more) |
| What is near my destination? | Search by address, place or station, or use your location, then see the 6 closest stations |
| Is this station reliable? | Share of time its chargers were out of service over the last 7 days |
| When is it easiest to charge here? | Chance of a free charger by hour, on weekdays and at weekends |
| How do I get there? | Directions in Google Maps or Waze from the station panel, and a link to share the station |
| Which stations do I use often? | Favourites, saved in the browser (no account needed) |
| Is the system working, and is the model still worth it? | Monitoring page: model age, data freshness, live feed, and the model's quality against simple rules after every nightly training |

The interface is available in French and English, in a dark or light theme.

Forecasts cover *any* charger at a station. The connector and fast-charger filters apply to the live counts only, and the app says so.

## Why it exists

The Paris open-data feed gives only the current status of each charging point, with no history. This project builds that history by collecting the feed every 5 minutes.

The original question was "will a charger be free in 30 minutes?". The data showed that a simple rule, "it will be like now", was already right 94% of the time. The real uncertainty lies in full stations and trips planned further ahead, so the project was redefined around what drivers need. [docs/PROJECT_V2.md](docs/PROJECT_V2.md) tells that story.

## Project status

| Part | Status |
|---|---|
| Data collection and hourly database loading | Done |
| Live map, filters, reliability, best times, place search | Done |
| Arrival forecasts (15, 30, 60 minutes) | Done |
| Nightly training that publishes the model to Postgres | Done |
| Public online deployment | Done: [belib-forecast.onrender.com](https://belib-forecast.onrender.com) |
| Monitoring page: model age, data freshness, quality over time | Done: [/monitoring](https://belib-forecast.onrender.com/monitoring) |
| Monitoring: each forecast compared with what really happened | Planned |
| "Wait or leave?" estimate for full stations | Planned |

## Run the project

### Requirements

- Git
- [uv](https://docs.astral.sh/uv/), which also installs Python 3.12 if needed
- Node.js 22 or later, with npm
- Optional: a Postgres database (the project uses [Neon](https://neon.tech)'s free plan)
- Optional: Docker with Docker Compose

What works depends on what you set up:

| Feature | API and map only | + a trained model | + Postgres |
|---|---|---|---|
| Live map, place search | Yes | Yes | Yes |
| Arrival forecasts | No | Yes, with less information | Yes |
| Power, connectors, filters, reliability, best times | No | No | Yes |

### 1. Start the live map

```bash
git clone https://github.com/RimeAabil/belib-forecast.git
cd belib-forecast
uv sync
uv run fastapi dev src/belib_forecast/api/main.py
```

The API runs at http://127.0.0.1:8000, with interactive documentation at http://127.0.0.1:8000/docs.

In a second terminal, from the repository root:

```bash
cd frontend
npm ci
npm run dev
```

Open http://localhost:5173. The live map needs no API key and no database.

### 2. Add forecasts

The collected history lives on the `data` branch. Open it in a folder next to the code, then train:

```bash
git worktree add ../belib-data data
uv run belib-train ../belib-data
```

This evaluates the method, trains the final model on all the data, and saves it in `models/`. Restart the API to use it straight away; otherwise it looks for a model at most once an hour.

To get newer data later: `git -C ../belib-data pull`.

### 3. Add the database

Create a `.env` file at the repository root. Git ignores it; never commit it.

```dotenv
DATABASE_URL=postgresql://USER:PASSWORD@HOST/DATABASE?sslmode=require
# Optional: pooled address for the API (DATABASE_URL is used if absent)
DATABASE_URL_POOLED=postgresql://USER:PASSWORD@POOLED-HOST/DATABASE?sslmode=require
```

Then fill the database. The tables are created automatically, and every command is safe to run again.

```bash
uv run belib-load-events ../belib-data     # event history
uv run belib-load-static                   # power and connectors
uv run belib-station-stats ../belib-data   # reliability, best times, forecast inputs
```

Restart the API. To store the model in Postgres as well, run `uv run belib-train ../belib-data --publish`. This replaces the model used by every API connected to that database.

### Run with Docker

Compose requires the `.env` file from step 3 (it can be empty for the live map only). Stop the development API first, as both use port 8000.

```bash
docker compose up --build
```

- Map: http://localhost:8080
- API: http://localhost:8000

The image does not contain the local `models/` folder: in Docker, forecasts need a model published to Postgres.

## Deployment

The public app runs on [Render](https://render.com)'s free plan, as two services built from this repository. Every push to `main` redeploys both.

| Service | Render type | Settings |
|---|---|---|
| API | Web service, Docker (root `Dockerfile`), Frankfurt | Variables `DATABASE_URL`, `PORT=8000`, `CORS_ORIGINS=https://belib-forecast.onrender.com`; health check `/health` |
| Map | Static site | Root directory `frontend`; build `npm ci && npm run build`; publish directory `dist`; variable `VITE_API_URL=https://belib-forecast-api.onrender.com`; rewrite rule `/*` → `/index.html` (Redirects/Rewrites, action Rewrite) |

- The database stays on Neon and the scheduled jobs on GitHub Actions; Render only serves the app.
- The API image installs `libgomp1`, the OpenMP library that LightGBM needs and that `python:3.12-slim` lacks.
- The free web service sleeps after 15 minutes without requests and takes about a minute to wake up. When it wakes, it loads the newest model.
- `VITE_API_URL` is fixed when the map is built, so changing it needs a new deploy. `CORS_ORIGINS` is read when the API starts and must match the map's address exactly, without a final slash.
- The rewrite rule lets addresses such as `/monitoring` open the app: the static site only contains `index.html` and its assets, so any other path is answered with `index.html` and the app shows the right page. Real files are always served first.

## Commands

| Command | What it does |
|---|---|
| `uv run belib-collect [DATA_DIR]` | Fetches the live feed once and records what changed (default folder: `data`) |
| `uv run belib-load-events DATA_DIR [--days N]` | Loads the history into Postgres; `--days` reads only the N latest daily files |
| `uv run belib-load-static` | Loads power and connectors into Postgres |
| `uv run belib-station-stats DATA_DIR` | Computes reliability, best times and forecast inputs |
| `uv run belib-train DATA_DIR [--publish]` | Evaluates and trains the model; `--publish` stores it in Postgres |
| `uv run mlflow ui --backend-store-uri sqlite:///mlflow.db` | Browses local training runs at http://127.0.0.1:5000 |
| `uv run jupyter lab` | Opens the analysis notebooks |

The notebooks expect the project and the data in `~/projects/belib-forecast` and `~/projects/belib-data`.

## Configuration

| Variable | Used by | Default |
|---|---|---|
| `DATABASE_URL` | Loading, statistics, publishing; fallback for the API | None |
| `DATABASE_URL_POOLED` | API | Falls back to `DATABASE_URL` |
| `CORS_ORIGINS` | API: allowed web origins, separated by commas | `http://localhost:5173,http://127.0.0.1:5173` |
| `PORT` | Render: the port the API listens on | `8000` (set on Render) |
| `VITE_API_URL` | Frontend, fixed at build time | `http://127.0.0.1:8000` |

## How it works

```mermaid
flowchart LR
    paris[Paris open data]
    subgraph jobs [GitHub Actions, started by cron-job.org]
        collect[Collect]
        load[Load and compute statistics]
        train[Train]
    end
    branch[(data branch: CSV files)]
    db[(Postgres)]
    api[FastAPI]
    map[React map]

    paris -->|live status| collect --> branch
    branch --> load --> db
    paris -->|power, connectors| load
    branch --> train -->|model and scores| db
    paris -->|live status, 60 s cache| api
    db --> api --> map
```

- **Changes, not snapshots.** The collector stores a row only when a point changes: about 14,000 rows a day instead of about 600,000.
- **Safe to rerun.** Loading the same files twice adds no duplicates.
- **Same code for training and serving.** Live forecasts reuse the functions in `features.py`, so the model receives the kind of inputs it learned from.
- **Keeps working when something fails.** If the Paris feed goes down, the API serves the last known data. If forecasts are unavailable, the map shows live status.

**Stack:** Python 3.12, FastAPI, pandas, LightGBM, scikit-learn, MLflow, Postgres, React, TypeScript, Vite, Leaflet, Docker and GitHub Actions.

## API

| Endpoint | Returns |
|---|---|
| `GET /health` | Whether the API is running |
| `GET /stations?min_power=&connector=` | Stations with live counts, power, connectors and reliability; repeat `connector` to accept several (`&connector=Type 2&connector=CCS`) |
| `GET /stations/profile?adresse=` | Chance of a free charger by hour, weekdays and weekends |
| `GET /forecast?horizon=15\|30\|60` | Chance of a free charger at each station on arrival |
| `GET /model` | Model in use, its training date and evaluation scores |
| `GET /monitoring` | Pipeline health in one call: model age, data freshness, live feed, alerts, and the scores of every nightly training |
| `GET /points?statut=&arrondissement=` | Individual charging points |
| `GET /points/{id_pdc}` | One charging point |
| `GET /stats` | Number of points by status |
| `GET /arrondissements` | Free and total points by arrondissement |
| `GET /stations/activity?adresse=` | Average arrivals by hour (no longer used by the map) |

```bash
curl "http://localhost:8000/forecast?horizon=30"
```

## The forecast model

One LightGBM model covers all three arrival times. It uses the station's current state, how long cars have been charging, the time and day, the arrondissement, and how often the station was free at that hour on previous days.

It is tested on the most recent 30% of the period, never on a random split, and compared with two simple rules. The final model is then retrained on all the data.

The model is retrained every night; `/model` on the live API shows the latest training date and scores. The detailed results below come from the 18 December run, on 11–18 December 2026, days the evaluated model had not seen. The Brier score is the average squared error of the probability, so lower is better:

| Arriving in | "Same as now" | Historical rate | LightGBM | LightGBM vs "same as now" |
|---|---|---|---|---|
| 15 min | 0.0419 | 0.0336 | **0.0327** | 22% lower |
| 30 min | 0.0580 | 0.0428 | **0.0413** | 29% lower |
| 60 min | 0.0769 | 0.0518 | **0.0495** | 36% lower |
| All | 0.0589 | 0.0427 | **0.0411** | 30% lower |

**Limits**

- Most of the gain comes from knowing what usually happens: the lead over the historical rate is about 4%.
- Full stations remain the hard case. The model's AUC there is 0.72, where 0.5 is a coin flip and 1 is perfect.
- On the holiday test period of the 31 December run (20–31 December), the model's error was only about 1% lower than the historical rate (Brier 0.024 for both, rounded): with fewer drivers, habits explain almost everything. The monitoring page shows this gap after every nightly training.
- Live forecasts are not yet checked against what actually happened.

## What the data shows

From the first 4.6 days of data (25–30 November 2026), including a single weekend:

- A typical charge lasts about **2 h 30**; 11% last more than 10 hours.
- On weekdays, the network is least busy around **8 in the morning**, not at night, and busiest around midday.
- Weekends run about two hours later than weekdays.
- Occupancy ranges from 36% in Paris centre to 62% in the 16th and 17th arrondissements.
- 22% of raw events were noise: a new timestamp without a change of status.

![Occupancy by day of the week and hour](docs/img/occupancy_heatmap.png)

## Automation

| Workflow | Schedule | Role |
|---|---|---|
| `collect.yml` | Every 5 minutes | Commits new events to the `data` branch |
| `load.yml` | Every hour, at minute 7 | Updates Postgres |
| `train.yml` | Every night at 04:20, Paris time | Trains and publishes the model |
| `ci.yml` | Pushes to `main` and pull requests | Checks the code |

The first three have no schedule of their own: [cron-job.org](https://cron-job.org) starts them through the GitHub API, or you can run them by hand from the Actions tab. To automate a fork:

1. Copy the `data` branch too, and enable Actions.
2. Add a `DATABASE_URL` repository secret, without quotes.
3. Create a fine-grained GitHub token limited to that repository, with the *Actions: read and write* permission.
4. For each workflow, create a cron-job.org job sending `POST https://api.github.com/repos/OWNER/REPO/actions/workflows/FILE.yml/dispatches` with the header `Authorization: Bearer TOKEN` and the body `{"ref":"main"}`. GitHub's answer should be a success (2xx).

## Tests and code quality

```bash
uv run pytest                          # 72 tests, no network or database needed
uv run ruff check src/ tests/
uv run ruff format --check src/ tests/
uv run pre-commit install              # run the checks on every commit

cd frontend
npm run lint
npm run build                          # includes the TypeScript check
```

## Repository layout

```
├── .github/workflows/     collection, loading, training, CI
├── docs/                  detailed documentation and figures
├── frontend/              React app
├── notebooks/             exploratory analysis, training dataset study
├── scripts/               one-off exploration of the Paris datasets
├── sql/schema.sql         database tables
├── src/belib_forecast/
│   ├── config.py          paths, data URLs, status names
│   ├── db.py              database helpers
│   ├── features.py        features shared by training and serving
│   ├── ingest/            collection and loading
│   ├── stats/             reliability, best times, forecast inputs
│   ├── ml/                training, live forecasts, model storage
│   └── api/               endpoints and response models
├── tests/
├── compose.yaml
└── Dockerfile
```

`.env`, `models/`, `mlflow.db` and `mlruns/` stay on your machine and are not committed.

## Troubleshooting

| Problem | Likely cause |
|---|---|
| "Prediction unavailable" on the map, or `/forecast` answers 503 | No model: train one (step 2), then restart the API |
| No station matches the filters, or charger details are missing | Postgres is not configured or not filled (step 3) |
| The map cannot load data | The API is not running, or the page's address is not in `CORS_ORIGINS` |
| `address already in use` | The development API and Docker both use port 8000 |
| Database changes do not appear | The API caches database tables for an hour: restart it |
| The online map takes about a minute to load | The free API was asleep; later visits are fast |
| `/model` shows an old `trained_at` | The nightly cron-job.org job is disabled or failing, or the API has not checked for a new model yet (at most once an hour) |
| The API crashes at start with `libgomp.so.1` | The Docker image lacks `libgomp1` (see Deployment) |
| `{"detail":"Not Found"}` at the API's root address | Normal: the API has no page at `/`; use `/docs` |
| `Not Found` when opening `/monitoring` on the online map | The static site's rewrite rule is missing (see Deployment) |
| The monitoring page says the data could not be loaded | The free API is waking up; the page tries again every minute |
| The monitoring page says the model is more than 36 hours old | A nightly training was missed: check the train job on cron-job.org and in the Actions tab |

## Documentation

| Document | Content |
|---|---|
| [PROJECT_GUIDE.md](docs/PROJECT_GUIDE.md) | Full explanation of every part, problems met and lessons learned |
| [PROJECT_V2.md](docs/PROJECT_V2.md) | Why and how the project was redefined |
| [NOTES.md](docs/NOTES.md) | Data-quality log, design decisions, infrastructure |
| [PROGRESS.md](docs/PROGRESS.md) | Roadmap, key numbers and daily log |
| [VISUAL_IDENTITY.md](docs/VISUAL_IDENTITY.md) | Colours, type, map styling, themes, the monitoring page's design, and the name and logo in progress |

## Data sources and credits

- Charging points: Ville de Paris open data, [live availability](https://opendata.paris.fr/explore/dataset/belib-points-de-recharge-pour-vehicules-electriques-disponibilite-temps-reel/) and [static data](https://opendata.paris.fr/explore/dataset/belib-points-de-recharge-pour-vehicules-electriques-donnees-statiques/)
- Map: © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors
- Address search: IGN Géoplateforme, which receives the text typed in the search box

This is an independent project, not affiliated with Belib' or the Ville de Paris. The repository does not include a licence yet.
