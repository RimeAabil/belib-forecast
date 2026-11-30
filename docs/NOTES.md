# Belib' Forecast — Notes

Data source, data-quality issues, analysis findings, design decisions, open questions and infrastructure.
These notes feed the README, the cleaning step and future blog posts.

---

## Data source

- **Dataset:** Paris open data, `belib-points-de-recharge-pour-vehicules-electriques-disponibilite-temps-reel`
- **Portal page:** https://opendata.paris.fr/explore/dataset/belib-points-de-recharge-pour-vehicules-electriques-disponibilite-temps-reel/
- **Endpoint used:** `https://opendata.paris.fr/api/explore/v2.1/catalog/datasets/belib-points-de-recharge-pour-vehicules-electriques-disponibilite-temps-reel/exports/json` (whole dataset, no pagination, no key)
- **Licence:** open data from the Ville de Paris; credit the source in the README and posts
- **One row = one charging point** (a plug), not a station

### Fields

| Field | Meaning | Notes |
|---|---|---|
| `id_pdc` | Charging point ID, e.g. `FR*V75*E9006*02*2` | Main key |
| `statut_pdc` | Current status | Target of the forecast |
| `last_updated` | When the point last reported | True event time |
| `adresse_station` | Station address | Used to group points into stations |
| `arrondissement` | e.g. `06e Arrondissement`, `Paris centre` | |
| `coordonneesxy` | `{lat, lon}` | Nested; flattened by the collector |
| `code_insee_commune` | `75056` (Paris) | |
| `url_description_pdc` | Link to the static dataset | Charger power, connector type |

### Statuses seen

Disponible · Occupé (en charge) · Mise en service planifiée · En maintenance · Inconnu
(Documented but not seen yet: Pas implémenté, En cours de mise en service, Supprimé, Réservé)

### Key facts

- **No history provided:** the feed only shows the current state, so we collect it ourselves.
- **Update rate:** points report within minutes; with 5-minute polling, `first_seen_at` is 1–5 minutes after `last_updated`.
- **Time zone:** times are stored in UTC; analyses use Paris time (`Europe/Paris`).

---

## Data-quality log

| Date found | Issue | Impact | Handling |
|---|---|---|---|
| 25 Nov | Some points have a `last_updated` weeks old (e.g. `Inconnu` since 9 Oct) | Broken or unsupervised points | Flag stale points; exclude from training |
| 25 Nov | Some events repeat the same status with a new `last_updated` | Not real transitions | Keep only events whose status differs from the previous one (`LAG` in SQL, `groupby` + `shift` in pandas) |
| 26 Nov | Mass update at 03:35 UTC: 2,048 of 2,104 points "changed" at once | About 2,000 fake events per occurrence | Same filter. Check whether it repeats every night |
| 26 Nov | About 87 points with no address, arrondissement or coordinates (IDs like `FR*V75*EPX18*65*6*1`) | Cannot be mapped | Probably the "Mise en service planifiée" points. Hidden on the map, excluded from `/stations` and from analysis |
| 26 Nov | Arrondissements 1–4 appear as one value: "Paris centre" | `/arrondissements` returns one entry for them | Normal since 2020; kept as is |
| 26 Nov | Short states exist (e.g. a 13-minute session, then a new car 4 minutes later) | Very short states can fall between two polls | Accepted with 5-minute polling |
| 26 Nov | Two extra rows in `runs.csv` (01:02, 09:22) | None | Manual runs; harmless |
| 28 Nov | **22% of events are same-status noise** (9,114 of 41,612) | Without cleaning, sessions would be split and durations distorted | Removed in the notebook before any analysis |
| 28 Nov | Event times can be months before collection started (first event of stale points) | A time-based analysis starting at the first event shows months of meaningless data | Every time-based analysis starts at the first collector run (`runs.csv`) |
| 28 Nov | Sessions of 0 minutes; a peak of sessions under 10 minutes | Not real charges: glitches or failed attempts | Sessions under 2 minutes treated as glitches; investigate further |
| 28 Nov | Longest session about 42 hours (66 hours on 30 Nov) | Car left for days, or point stuck on "Occupé" | Notebook lists the five longest sessions; investigate; flag sessions over 24 h |
| 28 Nov | `points.csv` rewritten in a different order at almost every run (2,846 changed lines in one pull) | The `data` branch grows much faster than needed | Fixed: collector sorts `points.csv` and `state/latest.csv` by `id_pdc` |
| 29 Nov | 2-hour gap on 25 Nov (17:21 → 19:25 UTC) while moving collection to GitHub Actions | Changes during the gap are partly lost; sessions crossing it look longer | Analyses start after the setup period |
| 29 Nov | GitHub Actions infrastructure errors ("Internal server error", Correlation ID): collection stopped from about 03:01 to 03:31 UTC on 29 Nov (about 6 failed runs) | Same as above; low impact (night, low activity) | Not caused by our code; collection resumed on its own. Exclude gaps over 15 minutes when computing session durations and building training data |

---

## Analysis findings (rerun on 30 Nov)

Data window: Wed 25 Nov 18:30 → Mon 30 Nov 09:15 (about 4.6 days, one full weekend). First pass on 28 Nov with 2.5 days. Notebook: `notebooks/01_eda.ipynb`.

### Noise and completeness
- 14,894 of 66,919 events (22%) are same-status noise, the same share as in the first pass: the noise is structural.
- Two collection gaps over 15 minutes: 25 Nov 18:21 → 20:25 (setup) and 29 Nov 04:01 → 04:31 (GitHub incident).

### Charging sessions
- 23,151 complete sessions (13,772 in the first pass); sessions running at the start of collection or still running now are excluded.
- Median 2 h 29 (2 h 31 without sessions under 2 min); mean 4 h 00; 10% under 26 min; 10% over 10 h 18. Stable between passes.
- Three groups: under 10 minutes (the tallest histogram bar: glitches or failed attempts), 30 minutes to 3 hours (normal charges, peak around 1 hour), over 10 hours (2,489 sessions, 11%, probably cars left overnight or over the weekend).
- Longest session about 66 hours (42 hours in the first pass).

### Occupancy (share of working points occupied, every 15 minutes)
| Time (Paris) | Occupancy | Interpretation |
|---|---|---|
| 00:00 – 07:00 | flat, about 45–48% | Cars charging overnight |
| around 08:00 | lowest, 41–45% | Overnight cars leave before new drivers arrive |
| 12:00 – 13:00 | highest, 60–63% | Daytime activity |
| around 17:00 – 18:00 | dip, about 45–47% | Daytime drivers leave |
| 20:00 – 21:00 | second peak, 56–60% | Residents come home |

- The daily low is in the morning, not at night.
- Highest occupancy of the period: 63%, Friday 27 Nov 11:30.
- Lowest: about 29%, Sunday 29 Nov around 9 h.
- Saturday evening is busy (about 57%); Sunday evening is quiet (about 48%).
- Monday morning starts low (about 38%), carrying over the quiet weekend nights.

### Reliability
- About 2,017 located points: 1,601 never broken (about 79%; 84% in the first pass), 64 broken more than half the time, 50 broken the whole time.
- "Never broken" fell because the window is longer: short breakdowns are common, long ones rare.
- The same 50 always-broken points as on the first day.

### Occupancy by day and hour (heatmap)
- Weekdays follow a work schedule: low at 8 h, main peak at 11–13 h (up to about 68% on Friday), dip around 17 h, evening peak at 20–21 h.
- Saturday and Sunday mornings are much quieter, Sunday even more (about 30% at 8–9 h).
- Saturday evening is busy; Sunday evening is not.
- Friday night is busier than Thursday night; Monday morning looks like an extended weekend morning (about 40%).
- Each row is still a single day; Wednesday (evening only) and Monday (morning only) are incomplete.

### Occupancy by arrondissement
- Strong variation: from 36% (Paris centre, 162 points) to 62% (17e, 128 points; 16e, 232 points); Paris average 47% (50% in the first pass, before the weekend).
- West/east contrast, stable between passes: 17e, 16e, 15e busiest; 13e, 12e, 18e, 20e, 19e and Paris centre least busy.
- Not a small-sample effect: some of the busiest and least busy arrondissements have the most points.
- Possible explanation (hypothesis only): more electric cars per charging point in the western, mostly residential arrondissements.

### Weekday vs weekend (rerun on 30 Nov, one full weekend)

| | Weekdays | Weekend |
|---|---|---|
| Night (0–7 h) | flat, about 45% | falling, from about 43% to 36% |
| Daily low | 8 h, about 42% | 9 h, about 33% |
| Morning rise | sharp, 42% → 58% between 8 h and 10 h | slow, starts after 9 h |
| Midday peak | 12–13 h, about 62% | 14 h, about 54% |
| 16–19 h | dip (about 47% at 18 h) | as busy or slightly busier |
| Evening peak | 21 h, about 57% | 21 h, about 52% |

- Weekdays follow a work schedule; the weekend is shifted about 2 hours later and is flatter.
- Weekend minus weekdays: −21.9 points at 10 h, −19.0 at 11 h, −16.7 at 9 h, −15.1 at 12 h; the only positive hours are 16–18 h (+1.3 to +2.0).
- In the late afternoon the weekend is slightly busier than weekdays (leisure and shopping trips, as a hypothesis).
- Fewer cars charge overnight on weekend nights.
- Based on one weekend (2 days) and about 3.5 weekdays; to confirm over several weeks, and to compare Saturday with Sunday.

### Implications for the model
- Forecasting "at least one point free at a station in 30 minutes" makes sense: with a median of 2 h 26, a charge rarely starts and ends within 30 minutes.
- Promising features: current status, time already spent in that status, hour of day, day of week (or `is_weekend`), arrondissement or station historical occupancy, recent reliability of the point.
- Day type changes the shape of the whole day, not only its level: the model needs `hour` and day type together (tree models such as LightGBM learn the combination). Saturday and Sunday behave differently and should stay separate.
- Exclude windows around collection gaps over 15 minutes from training.
- Exclude points without a location and points broken the whole time.

---

## Design decisions

| Date | Decision | Why |
|---|---|---|
| 25 Nov | Belib' EV charging instead of Vélib' or a paper recommender | Little existing work; no users needed; real-time data; useful topic |
| 25 Nov | Event-based storage (store changes, not snapshots) | About 14k rows/day instead of about 600k; full history can be rebuilt |
| 25 Nov | Primary key `(id_pdc, last_updated, statut)` + `INSERT OR IGNORE` | Idempotent collection, no duplicates |
| 25 Nov | `runs.csv` log of every collector run | First monitoring: detect errors and silent stops |
| 25 Nov | Poll every 5 minutes | Compromise between missing short states and API call limits |
| 25 Nov | Use `last_updated` as event time, not `first_seen_at` | `first_seen_at` includes the polling delay |
| 25 Nov | uv for environments and dependencies | Fast, lock file, standard in modern projects |
| 25 Nov | Collection on GitHub Actions, data on an orphan `data` branch | Free, no server, no card; code and data separated |
| 25 Nov | Run-once script + external scheduler (instead of a `while True` loop) | Scheduler decides when, job decides what |
| 25 Nov | One events file per day (`events/YYYY-MM-DD.csv`) | Small files, easy to load |
| 25 Nov | Trigger from cron-job.org via `workflow_dispatch` | GitHub's `schedule` never ran |
| 25 Nov | Public repository | Unlimited Actions minutes; portfolio project |
| 26 Nov | API cache of 60 s + serve last known data if the source fails | Protects the source; graceful degradation |
| 26 Nov | CORS allows only the frontend's origins and GET | Least privilege |
| 26 Nov | React + Vite + Leaflet with OpenStreetMap tiles | Free, light, standard |
| 27 Nov | Group points into stations by `adresse_station` | Drivers care about a station; stacked circles hid information; less data sent |
| 27 Nov | Keep `/points` alongside `/stations` | Points differ (power, connector); detail still needed |
| 27 Nov | Station color: green if at least one free, red if all working points busy, grey if none working | Answers the driver's question at a glance |
| 27 Nov | Circle radius proportional to the square root of the number of points | Circle area grows proportionally to station size |
| 27 Nov | Grouping done in the backend | One place for the logic; reusable by other clients |
| 28 Nov | CORS origins read from `CORS_ORIGINS` | Same code works locally (port 5173) and in Docker (port 8080) |
| 28 Nov | API image built with uv and `--frozen`; dependencies copied before code | Reproducible installs; fast rebuilds through layer caching |
| 28 Nov | Frontend image: multi-stage build, served by nginx | Small final image without Node |
| 28 Nov | `VITE_API_URL` passed as a build argument | Frontend configuration is fixed at build time |
| 28 Nov | Project layout: `src/`, `scripts/`, `notebooks/`, `docs/`, `tests/`, `frontend/` | Separates the app, one-off scripts, analysis and documentation |
| 28 Nov | `data` branch opened as a Git worktree (`~/projects/belib-data`) | Code and data side by side without switching branches |
| 28 Nov | Analyses in Paris time | Behaviour follows local time |
| 28 Nov | State rebuilt every 15 minutes with `merge_asof` | Turns events into regular snapshots for occupancy analysis |
| 28 Nov | Occupancy computed among working points only | Broken points are neither free nor occupied |
| 28 Nov | Exclude censored sessions (running at start of collection or still running) | Their durations are unknown and would bias statistics downwards |
| 28 Nov | Absolute paths in the notebook (built from `Path.home()`) | Figures saved in the right place wherever the notebook runs |
| 28 Nov | Likely forecast target: at least one point free at the station in 30 minutes | Useful to drivers, less noisy than a single point, consistent with session durations |
| 28 Nov | Catch only `requests.RequestException` and `ValueError` (not `Exception`) | Real bugs crash loudly instead of being logged as "source unavailable" |
| 28 Nov | Postgres on Neon, Frankfurt region | Free plan without card; closest region to Paris |
| 28 Nov | Same event schema and primary key in Postgres as in SQLite | Idempotent loading; consistent model |
| 28 Nov | Loading with `COPY` into temporary staging tables, then `INSERT ... ON CONFLICT` | Fast bulk loading over the network, duplicates skipped |
| 28 Nov | Points upserted (`ON CONFLICT DO UPDATE`); events and runs skipped if present | Planned chargers get their coordinates automatically when they appear |
| 28 Nov | One transaction per load | The database is never left half-loaded |
| 28 Nov | Direct URL for the loader, pooled URL for the API | Bulk job vs many short connections |
| 28 Nov | Load every hour (minute 7), not every 5 minutes | Keeps Neon compute within the free plan; the collection stays every 5 minutes, so no data is lost |
| 28 Nov | Incremental load of the last 2 event files (`--days 2`) | Hourly runs don't reread the whole history |
| 28 Nov | Separate `load.yml` workflow with `contents: read` | Loading separated from collection; least privilege |
| 28 Nov | `DATABASE_URL` stored as a GitHub secret (full URL, no quotes) | Secrets never in code; same code locally and in CI |
| 28 Nov | Database password reset after being exposed | A shared secret must be rotated immediately |
| 28 Nov | Skipped Neon's AI-agent setup prompt | Built for JavaScript apps; manual setup teaches more |
| 28 Nov | Collector writes sorted `points.csv` and `state/latest.csv` | Git stores only real changes |
| 28 Nov | First history endpoint: average arrivals per hour of the day at a station | A "popular times" view built from the event history |
| 28 Nov | API container receives the database URLs through `env_file: .env` in `compose.yaml`; full URLs in `.env` (no `${...}`) | The secret is passed to the running container, never copied into the image |
| 28 Nov | Station activity shown in the map popup as a 24-bar chart, current hour highlighted | Live status and history in one place, like "popular times" |
| 28 Nov | History loaded only when a popup opens (`ActivityChart` component) | A few small requests instead of 399 at page load |
| 28 Nov | Client-side cache per station (`Map`) and `AbortController` on close | History changes slowly; no repeated calls; no updates to closed popups |
| 28 Nov | Bars scaled to the station's busiest hour, with the daily total as a caption | Every station's pattern is readable whatever its volume |
| 28 Nov | Run either the development servers or Docker, not both | Both use port 8000 for the API |
| 29 Nov | Unit tests with pytest; the Paris API and the database replaced by fake data (`monkeypatch`, `conftest.py`) | Fast, offline, reliable tests that also cover failure cases |
| 29 Nov | Tests for failure behaviour: network errors logged, real bugs raised, cached data served when the source is down | These are the behaviours most likely to break silently |
| 29 Nov | Loader tested only on its helper; database tests left for later | A full test needs a temporary Postgres (possible as a CI service) |
| 29 Nov | CI with two parallel jobs: backend (ruff, pytest) and frontend (`npm run build`) | Every push to `main` checked on a clean machine |
| 29 Nov | CI runs on `main` and pull requests only | The `data` branch receives a commit every 5 minutes |
| 29 Nov | CI installs locked dependencies (`uv sync --frozen`, `npm ci`); `contents: read`; newer push cancels older run | Reproducible, least privilege, no wasted runs |
| 30 Nov | pre-commit hooks: ruff check (`ruff-check`) and format, end-of-file fixer, trailing whitespace, YAML check, large files, private keys | Problems fixed before the commit; CI stays green |
| 29 Nov | `docs/PROJECT_GUIDE.md` as the complete written explanation; `NOTES.md` stays the working log | Separate the reference document from day-to-day notes |

---

## Open questions

- [ ] Does the mass update happen every night? At what time?
  - 26 Nov: yes, 03:35 UTC (2,048 events)
  - 27 and 28 Nov: check `runs.csv` around 03:30–03:40 UTC
- [ ] Are the points without a location exactly the "Mise en service planifiée" ones? (check one ID in `state/latest.csv`)
- [x] How are points grouped into stations? By `adresse_station` (same coordinates)
- [ ] Do all points at an address belong to one station? (two stations at the same address?)
- [ ] Are short sessions (under 15 minutes) fast charges or failed attempts? (needs charger power from the static dataset)
- [ ] What explains sessions of 0 minutes and the very long sessions (up to 66 h)?
- [x] How many points stay broken for long periods? 50 the whole time, 66 more than half the time
- [ ] Which forecast horizon is most useful: 15, 30 or 60 minutes?
- [x] Weekday vs weekend: how different are the patterns? The weekend is shifted about 2 hours later and is flatter; largest gap at 10 h (see Analysis findings)
- [ ] Do Saturday and Sunday differ from each other? First signal on 30 Nov: Sunday morning quieter (about 29% vs 35%), Saturday evening busier (about 57% vs 48%). Needs several weekends.
- [ ] What are the five longest sessions (up to 66 h): cars left for days, or points stuck on "Occupé"? (notebook cell lists them)
- [ ] Do the arrondissement differences hold over more days? Are they related to the number of points per arrondissement?
- [ ] Is "arrivals per hour" the right history metric for the popup, or should it be occupancy per hour?
  - 28 Nov: first test on 19 Rue Tronchet (8e): no arrivals 0–4 h, activity from 5 h, peaks at 9–10 h and 13 h, about 28 arrivals per day. Values are coarse (multiples of about 0.33) with only 3 days of data.
- [ ] Should the popup separate weekdays and weekends once enough data is available?
- [ ] How often do GitHub Actions infrastructure errors interrupt collection? (first occurrence: 29 Nov, 30 minutes)
- [ ] Does the Paris API have call limits? (matters if polling becomes more frequent)

---

## Infrastructure

### Pipelines

```
Collection (every 5 minutes)
cron-job.org
  → POST GitHub API workflow_dispatch (token)
    → .github/workflows/collect.yml
      → src/belib_forecast/collect_once.py
        → Paris open-data API
      → commit CSVs to the `data` branch

Loading (every hour, minute 7)
cron-job.org
  → POST GitHub API workflow_dispatch (same token)
    → .github/workflows/load.yml
      → src/belib_forecast/load_to_db.py data-branch --days 2
        → Postgres on Neon (DATABASE_URL secret)

Serving (on request)
React map → FastAPI
  → live status: Paris open-data API (60 s cache)
  → history: Postgres (pooled URL)
```

### Database tables (Postgres on Neon)

| Table | Content | Key |
|---|---|---|
| `points` | Static info per charging point | `id_pdc` |
| `events` | Every status change seen by the collector | `(id_pdc, last_updated, statut)`; index on `last_updated` |
| `runs` | Log of every collector run | `run_at` |

Schema: `sql/schema.sql`. Freshness check (Neon SQL Editor):

```sql
SELECT MAX(first_seen_at) AS latest_event, (SELECT MAX(run_at) FROM runs) AS latest_run FROM events;
```

### Files on the `data` branch

| File | Content | Written |
|---|---|---|
| `events/YYYY-MM-DD.csv` | New events: `id_pdc, statut, last_updated, first_seen_at` | Appended each run |
| `state/latest.csv` | Last known status of each point (sorted by `id_pdc`) | Rewritten each run |
| `points.csv` | Static info: address, arrondissement, coordinates (sorted by `id_pdc`) | Rewritten each run |
| `runs.csv` | Run log: time, points fetched, new events, error | Appended each run |

Local copy: `~/projects/belib-data` (Git worktree). Update with `git -C ~/projects/belib-data pull`.

### Project structure

```
belib-forecast/
├── .github/workflows/
│   ├── collect.yml                 data collection (every 5 minutes)
│   ├── load.yml                    loading into Postgres (every hour)
│   └── ci.yml                      lint, tests, frontend build (every push to main)
├── docs/                           NOTES.md, PROGRESS.md, PROJECT_GUIDE.md, img/
├── frontend/                       React app + Dockerfile
├── notebooks/                      01_eda.ipynb
├── scripts/                        explore.py
├── sql/                            schema.sql
├── src/belib_forecast/             api.py, collect_once.py, load_to_db.py
├── tests/                          conftest.py, test_api.py, test_collect_once.py, test_load_to_db.py
├── .pre-commit-config.yaml         checks run on every commit
├── compose.yaml
├── Dockerfile
├── pyproject.toml
├── README.md
└── uv.lock
```

### Running the app locally

| Mode | Command | URL |
|---|---|---|
| Development: API | `uv run fastapi dev src/belib_forecast/api.py` | http://127.0.0.1:8000 (docs: `/docs`) |
| Development: frontend | `cd frontend && npm run dev` | http://localhost:5173 |
| Docker: whole app | `docker compose up --build` (stop the development API first: same port 8000) | http://localhost:8080 (API on port 8000) |
| Notebook | `uv run jupyter lab` | http://localhost:8888 |
| Load data into Postgres (manual) | `uv run src/belib_forecast/load_to_db.py ~/projects/belib-data` | — |
| Tests | `uv run pytest -v` | — |
| All pre-commit checks | `uv run pre-commit run --all-files` | — |

### Configuration

| Variable | Used by | Read at | Default / value |
|---|---|---|---|
| `CORS_ORIGINS` | API | Run time | `http://localhost:5173,http://127.0.0.1:5173`; `http://localhost:8080` in Docker |
| `VITE_API_URL` | Frontend | Build time | `http://127.0.0.1:8000`; `http://localhost:8000` in Docker |
| `DATABASE_URL` | Loader (and API as fallback) | Run time | Direct connection string; `.env` locally, GitHub secret in Actions |
| `DATABASE_URL_POOLED` | API | Run time | Pooled connection string; `.env` locally |

### Continuous integration and pre-commit

| Check | Where | When |
|---|---|---|
| ruff check (lint) | pre-commit, CI | every commit, every push to `main` |
| ruff format | pre-commit (fixes), CI (`--check`) | every commit, every push to `main` |
| End-of-file, trailing whitespace, YAML, large files, private keys | pre-commit | every commit |
| pytest (17 tests) | CI (and locally with `uv run pytest`) | every push to `main` |
| TypeScript check + frontend build | CI | every push to `main` |

If pre-commit reports "files were modified by this hook": `git add -A`, then commit again.

### Secrets

| Secret | Stored in | Notes |
|---|---|---|
| GitHub token | cron-job.org headers (both jobs) | Fine-grained, `belib-forecast` only, Actions: read and write |
| Database URL | `.env` (laptop), GitHub secret `DATABASE_URL` (Actions) | Full URL; no quotes in the GitHub secret |

Rules: never commit, paste in a chat or show in a screenshot; rotate immediately if exposed; `.env` is listed in `.gitignore` and `.dockerignore`; check `git status` before every commit.

### API endpoints

| Endpoint | Source | Returns |
|---|---|---|
| `GET /health` | — | `{"status": "ok"}` |
| `GET /points` | Paris API (cached 60 s) | All points; filters `statut`, `arrondissement` |
| `GET /points/{id_pdc}` | Paris API (cached 60 s) | One point, or 404 |
| `GET /stats` | Paris API (cached 60 s) | Count of points by status |
| `GET /arrondissements` | Paris API (cached 60 s) | Free and total points per arrondissement |
| `GET /stations` | Paris API (cached 60 s) | Points grouped by address (399 stations) |
| `GET /stations/activity?adresse=...` | Postgres | Average arrivals per hour of the day (24 rows), or 404 |

Example: `curl -s -G http://localhost:8000/stations/activity --data-urlencode "adresse=19 Rue Tronchet 75008 Paris"`

### Token

- Fine-grained, repository `belib-forecast` only, permission Actions: read and write.
- Used by both cron-job.org jobs (collection and loading).
- Expires 23 Feb 2027. Renew a few days before and update the header in both jobs.

### Weekly check

- `runs.csv` has recent rows, about every 5 minutes
- the `error` column is empty
- `n_new_events` is not stuck at 0
- cron-job.org history shows 204 responses for both jobs
- the "Load data into Postgres" workflow ran about every hour, all green
- the freshness query in Neon returns times within the last hour
- no unexpected gap between collector runs (normal gap: about 5 minutes):

```sql
SELECT run_at, run_at - LAG(run_at) OVER (ORDER BY run_at) AS gap_before
FROM runs ORDER BY gap_before DESC NULLS LAST LIMIT 5;
```

Known gaps: 25 Nov 17:21 → 19:25 UTC (setup); 29 Nov 03:01 → 03:31 UTC (GitHub incident).

### Planned monitoring

- Alert when the latest collector run is more than 15 minutes old.
- Alert when the latest load into Postgres is more than 2 hours old.
