# Belib' Forecast — Notes

Data sources, data-quality issues, analysis findings, design decisions, technical choices explained, open questions and infrastructure. Last update: 31 Dec 2026.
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

### Static dataset (added 4–5 Dec)

- **Dataset:** Paris open data, `belib-points-de-recharge-pour-vehicules-electriques-donnees-statiques`
- **Endpoint used:** the same `/exports/json` pattern as the live dataset (URLs kept in `config.py`)
- **One row = one charging point**, joined to the live data on `id_pdc_local` = `id_pdc`
- **Fields used:** power (`puissance_nominale`, kW), connectors (`prise_type_2`, `prise_type_combo_ccs`, `prise_type_chademo`, `prise_type_3`, `prise_type_ef`), accessibility, two-wheelers, official station identifier, commissioning date
- **Connector fields are text:** "True", "FALSE" or empty; converted to true, false or NULL
- **Stored in:** `point_specs` (Postgres), refreshed every hour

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
| 4 Dec | 60 located points (identifiers starting with `E900`) have no row in the static dataset | No power or connectors for them | Shown without charger details; excluded from filters that need them |
| 4 Dec | CCS connector present on every 22 kW point, and missing on half of the 50 kW points | A connector does not tell the speed | "Fast" defined by power (43 kW or more); connectors used for compatibility only |
| 4 Dec | Official station identifier (static dataset) vs address grouping | Possible mismatch between the two definitions of a station | Checked: 0 conflicts (393 official stations, 399 addresses); address grouping kept |
| 23 Dec | Some stations have the same chance of a free charger at every hour, often 100% (rarely used stations) | The chart named 00:00 both best and busiest time | When best and worst hours differ by less than 5 points, one line says the hour makes no difference |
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

### Training data and first model (4–8 Dec)
- The 30-minute target is very imbalanced: a point is free 90.5% of the time, and "same as now" is right 94% of the time. The uncertainty is concentrated in full stations (33.5% free up within 30 minutes) and in stations about to fill up (3.3%).
- Accuracy cannot separate predictors (0.938 to 0.942); Brier score, log loss and AUC on full or free stations can.
- First LightGBM run (8 Dec): Brier 0.0438, against 0.0448 for the historical rate and 0.0619 for "same as now". The gain over "same as now" grows with the horizon (22%, 28%, 35% at 15, 30, 60 minutes).
- `n_free` carries two thirds of the model's gain; then `share_free` and `minute_of_day`.
- `is_weekend` is unused so far: the training period contains a single weekend.
- The model does not know which station it is looking at (only the arrondissement); each station's habits are the next feature to try, computed from the training period only.
- Full results: `PROGRESS.md`, section "Arrival model, first run".

### Production model (18 Dec)
- With data up to 18 Dec (test period 11 → 18 Dec), LightGBM reaches Brier 0.0411, against 0.0427 for the history rule and 0.0589 for "same as now": 30% lower than "same as now" and 3.7% lower than history.
- The lead over the history rule grows with more data (about 2.7% on 10 Dec), and the station habits weigh a little more (2.5% of the gain).
- The production model is trained on all 2,526,435 rows with the 248 trees found by the evaluation.

### Station habits (10–11 Dec)
- Each station's usual chance of a free charger by day type and hour (`station_free_rate`) helps a little when computed from previous days only: Brier 0.0503 → 0.0500 on the same test period, gains on every horizon, largest at 60 minutes and on stations about to fill up.
- The first version, computed from all training days, made everything worse (Brier 0.0564, AUC on full stations 0.74 → 0.65): the habit included each row's own day, so in training it partly contained the answer.
- With about six past weekdays per station the habit is still rough; recheck when several weeks of data are available.
- New data moved the cutoff to 6 Dec and made every score worse, including the baselines: the test period (6–10 Dec) is harder. Scores are only compared between runs on the same data.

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
| 1 Dec | Features built from `first_seen_at` (when the collector saw the change); target built from `last_updated` (when it really happened) | Features use only what was known at the time; the target uses the truth |
| 1 Dec | One row = one station every 15 minutes; rows overlapping collection gaps and stations with no working point removed | Matches what a driver sees; no training on missing data |
| 1 Dec | Time split, never a random split; training rows kept only if time + horizon is before the cutoff | Neighbouring rows are almost identical; the target must not reach into the test period |
| 1 Dec | `hour` dropped in favour of `minute_of_day` | Same information (correlation 1.00), more precise |
| 4–5 Dec | Project redefined around drivers' needs (v2, `docs/PROJECT_V2.md`) | The 30-minute forecast alone adds little over the live status |
| 4–5 Dec | "Fast" = power of 43 kW or more | Connectors do not indicate speed |
| 4–5 Dec | Filters (connector, minimum power) applied by the API; stations without a matching point excluded | Correct counts per filter; less data sent |
| 4–5 Dec | Static data loaded hourly with an upsert | New chargers picked up automatically; about 2,000 rows, cheap |
| 4–5 Dec | Reliability = share of point-time not "Disponible" or "Occupé" over the last 7 days; labels "Reliable" (under 5%), "Sometimes out of service" (under 20%), "Often out of service" | Recent behaviour matters most to a driver |
| 4–5 Dec | Popup chart shows the chance of a free charger by hour, weekdays and weekend separately, instead of arrivals per hour | Answers the driver's question directly; the two day types have different shapes |
| 4–5 Dec | Station statistics computed by an hourly batch job and stored in small tables; the API only reads them (1-hour cache) | Heavy work done once per hour, not per request |
| 4–5 Dec | One arrival model for 15, 30 and 60 minutes, with `horizon_min` as a feature | Related questions share patterns; one model to maintain |
| 4–5 Dec | Two baselines: "same as now" and the historical rate by free points (0, 1, 2, 3+), hour and horizon | A model is only useful if it beats simple rules |
| 4–5 Dec | Models judged on Brier score, log loss and AUC on full and free stations, per horizon | Imbalanced target; accuracy hides the differences |
| 4–5 Dec | Early stopping on the last 15% of the training period (by time) | Picks the number of trees without touching the test period |
| 4–5 Dec | Experiments tracked in MLflow (local SQLite store); `models/` and `mlflow.db` not committed | Runs comparable over time; generated files can be recreated |
| 8 Dec | Package organised by pipeline stage (`ingest/`, `stats/`, `ml/`, `api/`), shared `config.py` and `db.py` | Easier to read as the project grows; settings written once |
| 8 Dec | Scripts run as commands from `pyproject.toml` (`belib-train`...) | Workflows and Docker no longer depend on file paths |
| 8 Dec | `--no-dev` in every scheduled workflow | Only runtime dependencies installed; faster runs |
| 8 Dec | Reorganisation committed alone, with no new features | Any breakage is clearly caused by the move |
| 10 Dec | A new feature is judged against a reference run on the same data and cutoff | New data changes every score; only same-period runs are comparable |
| 11 Dec | Station habits computed from the days before each row's day only | The first version leaked: the habit included the row's own day |
| 11 Dec | Station habits split by weekday and weekend, by hour | Same shape as the popup profiles; the two day types behave differently |
| 11 Dec | Habits feature kept despite a small gain | Consistent on every score and horizon, sound logic, expected to grow with data |
| 12 Dec | Habit counting in one shared function (`daily_free_counts`) used by training and the hourly job | Prevents training/serving skew |
| 12 Dec | Serving inputs precomputed hourly: `station_habits` (days before today) and `point_last_change` (last real status change) | The API stays fast; the history is processed once an hour |
| 12 Dec | Live charging times from the last real status change, never from the live `last_updated` alone | The nightly update resets `last_updated` without any change |
| 16 Dec | Live features built with the training functions (`ml/predict.py`) | Same numbers in production as in training |
| 16 Dec | Model loaded once from `models/`, at the first forecast request | Loading on every request would be slow |
| 16 Dec | `/forecast` accepts only 15, 30 and 60 minutes | The model learned only these horizons |
| 16 Dec | Forecasts ignore the connector and fast-charger filters, and the map says so | The model learned on whole stations |
| 16 Dec | Forecast colours: green 80%+, orange 50–80%, red under 50%, grey without forecast | A free charger is the norm, so only clearly uncertain stations stand out |
| 16 Dec | Without a model the API answers 503 and the map keeps the live colours | The map stays useful when forecasts are missing |
| 18 Dec | Production model trained on 100% of the data after the 70/30 evaluation | The served model must know the most recent days |
| 18 Dec | Production model reuses the number of trees found during the evaluation | No validation period is left for early stopping |
| 18 Dec | Reported score = evaluation score on unseen days, with its period | The only honest measure of the method |
| 18 Dec | Models stored in Postgres (`model_versions`), not in Git | Git would grow by about 1 GB a year, trigger CI nightly, mix code and outputs, and need write access to `main` |
| 18 Dec | Scores kept for every run; model text kept for the 7 most recent | Quality chart over time; storage stays small |
| 18 Dec | Publishing requires `--publish` | Local experiments never replace the model used by drivers |
| 18 Dec | Retraining every night at 04:20 Paris, by cron-job.org and GitHub Actions | After the nightly mass update and the hourly load; one more day of data each night |
| 18 Dec | API checks the database for a newer model every hour, falls back to `models/` | Switches models without restarting; still works locally without a database |
| 18 Dec | MLflow optional | Development tool; the nightly job stores its scores in Postgres |
| 19 Dec | Place search with IGN Géoplateforme, called by the browser | Free, no key, French addresses and places; the API stays unchanged |
| 19 Dec | Closest stations by straight-line distance (haversine), computed in the browser | No routing service needed; the limit is stated in the list |
| 23 Dec | Map-first layout: sidebar on desktop, bottom sheet on phones | The stacked controls left the map too little room, especially on phones |
| 23 Dec | Pins sized by zoom; figure inside each pin from street level | Paris stays readable zoomed out; the answer is readable on the map zoomed in |
| 23 Dec | One "any time" line when a station's chance varies by less than 5 points over the day | "Best" and "busiest" at the same hour misled drivers |
| 31 Dec | API and map on Render's free plan (web service + static site); Neon and GitHub Actions unchanged | Free, builds from the Dockerfile, hosts both parts, redeploys on every push |
| 31 Dec | `libgomp1` installed in the API image | LightGBM loads the OpenMP library at import; the slim image lacks it |
| 31 Dec | Map built with `VITE_API_URL` pointing to the public API; `CORS_ORIGINS` set to the map's public address | Build-time vs run-time configuration, as in Docker |
| 31 Dec | The free API's sleep accepted | A one-minute first load is fine for a portfolio project; the map itself is always on |
| 31 Dec | Dark midnight-violet interface, violet as the brand colour; green, amber and rose kept for availability only | A distinctive identity in which a colour on the map always means availability (see `VISUAL_IDENTITY.md`) |
| 31 Dec | Light and dark themes; first visit follows the device setting; choice saved in the browser; theme set by a small script before the page draws | Comfortable in daylight and at night, without a flash of the wrong theme |
| 31 Dec | French and English interface, chosen with a switch and saved in the browser | The users are in Paris; the code and documentation stay in English |
| 31 Dec | Favourites saved in the browser (`localStorage`), without accounts | No login, no personal data on the server; enough for a single device |
| 31 Dec | Shareable station links (`?station=...`) kept in the address with `history.replaceState` | A station can be sent or bookmarked; the back button is not filled with entries |
| 31 Dec | Directions through Google Maps and Waze links | No routing service or API key; drivers already use these apps |
| 31 Dec | Several connectors at once (`connector` repeated in the query); a point matches if it has any of them | A driver's car can accept several connectors; "all connectors" stays the default |
| 31 Dec | `GET /monitoring`: one read-only endpoint that returns model age, data freshness, live feed status, alerts and the scores of every nightly training; database results cached 60 seconds | One request for the page; the database is asked at most once a minute |
| 31 Dec | Alert thresholds: model older than 36 hours, newest data older than 2 hours | Training runs every night and loading every hour; these margins avoid false alarms from small delays |
| 31 Dec | Undefined scores (`NaN`, an AUC with one class) sent as `null` | JSON cannot carry `NaN`; the page shows a dash |
| 31 Dec | Monitoring page designed as a report: a verdict sentence, the quality chart with the model's gap over the best rule shaded, three checks, a training log | The person running the system first needs "is anything broken?", then "is the model still worth it?" |
| 31 Dec | Two pages in one app, chosen from the address (`/` or `/monitoring`), with a rewrite rule `/*` → `/index.html` on the static site | No router library for two pages; the rewrite lets `/monitoring` open directly |
| 31 Dec | The visible brand may change (working name LIBRE); repository, Render services, addresses and Python package keep their names | "Belib'" is the City of Paris network's brand; renaming the infrastructure would break links and jobs for no benefit |

---

## Technical choices explained

The design-decisions table above records each decision in one line. This section explains the main technical choices in more depth. For each one: what was chosen, the usual alternatives, why this option fits this project, what it costs, and when it would be worth revisiting.

### Collection and storage

#### Python with requests for the collector
- **Choice:** a short Python script using `requests` to download the whole dataset as JSON.
- **Alternatives:** the portal's paginated `records` endpoint; an asynchronous client (`httpx`, `aiohttp`); another language.
- **Why:** one HTTP call returns all 2,104 points with no pagination and no key, so a simple synchronous call is enough. Python is also the language of the analysis and the model, so the whole project stays in one language on the backend side.
- **Trade-offs:** the full export is downloaded every 5 minutes even when little changed (a few hundred KB per call, negligible here).
- **Revisit when:** the national IRVE dataset (much larger) is added, or the portal introduces call limits.

#### Event sourcing (store changes, not snapshots)
- **Choice:** store a row only when a point's status or `last_updated` changes; rebuild any past state by replaying events.
- **Alternatives:** store the full table at every call (snapshots); store only the current state.
- **Why:** about 14,000 rows a day instead of about 600,000; full history kept; session durations and the state at any moment can be computed exactly.
- **Trade-offs:** reading the state at a given time needs a computation (`merge_asof` in pandas, `LAG` in SQL) instead of a simple lookup; the collector must remember the previous state (`state/latest.csv`).
- **Revisit when:** never for this data; it is the natural model for a status feed.

#### 5-minute polling
- **Choice:** one collection every 5 minutes.
- **Alternatives:** every minute (more detail), every 15 minutes (less load).
- **Why:** charging sessions last 2 h 30 at the median, so 5 minutes captures almost every real change; it keeps the `data` branch and GitHub Actions usage reasonable.
- **Trade-offs:** very short states (under 5 minutes) can be missed; `first_seen_at` lags the true time by 1–5 minutes.
- **Revisit when:** short sessions become a focus (fast chargers), or the forecast horizon becomes shorter than 15 minutes.

#### GitHub Actions as the worker, cron-job.org as the clock
- **Choice:** the collector runs on GitHub Actions; cron-job.org calls the GitHub API every 5 minutes to start it (`workflow_dispatch`).
- **Alternatives:** a laptop running a loop; a small rented server with `cron`; GitHub's own `schedule` trigger; a serverless function; Airflow.
- **Why:** free for a public repository, no server to maintain, no bank card, logs and history in the Actions tab. GitHub's own scheduler never triggered a run, so an external clock was needed. Separating the clock from the worker is the same pattern as production schedulers.
- **Trade-offs:** two external services to trust; a token to protect and renew (expires 23 Feb 2027); GitHub infrastructure incidents can cause gaps (30 minutes on 29 Nov); each run installs uv and dependencies (a few seconds).
- **Revisit when:** the project moves to a paid server, or collection must be more frequent than GitHub tolerates.

#### Git scraping on an orphan `data` branch
- **Choice:** the collector commits CSV files to a separate branch with no shared history with `main`.
- **Alternatives:** write directly to a database; store files in cloud storage (S3 and similar); commit data to `main`.
- **Why:** free, versioned (every change is a commit), inspectable with plain Git, and independent of the database: if the database is down or wiped, the full history is still on the branch. Keeping it off `main` keeps the code history clean and avoids triggering CI every 5 minutes.
- **Trade-offs:** the branch grows with every run (kept small by storing events only and sorting files so Git stores only real changes); not designed for heavy querying, hence the database.
- **Revisit when:** the branch becomes too large to clone comfortably; then archive old event files or move raw data to object storage.

#### CSV files, one events file per day
- **Choice:** plain CSV; `events/YYYY-MM-DD.csv`; `state/latest.csv`, `points.csv` and `runs.csv` sorted by key.
- **Alternatives:** Parquet; JSON lines; one big file.
- **Why:** readable by anyone and any tool, small diffs in Git, easy incremental loading (`--days 2` reads the two latest files).
- **Trade-offs:** no types (everything is text; booleans and empty values need converting), larger than Parquet.
- **Revisit when:** the history becomes large enough that reading all CSVs is slow for training (Parquet would then help).

### Database

#### Postgres rather than SQLite or files only
- **Choice:** a Postgres database for the history used by the API and the statistics.
- **Alternatives:** SQLite (used in the first prototype); querying the CSV files directly; DuckDB.
- **Why:** the API must answer quickly from any machine, including in Docker or on a server; SQLite is a local file and cannot be shared by the GitHub Actions jobs and the API. Postgres brings real types (`TIMESTAMPTZ`), indexes, window functions, upserts and fast `COPY`, and it is the most common database in production.
- **Trade-offs:** a hosted service to depend on; network latency; a secret (connection string) to manage.
- **Revisit when:** analytical queries over months of history become slow; then partition the events table or add a columnar engine for analysis.

#### Neon, Frankfurt region, loaded hourly
- **Choice:** Neon's free plan (1 GB storage, 100 compute-hours per month, sleeps after 5 minutes idle), closest region to Paris, loaded once an hour.
- **Alternatives:** other hosted Postgres services; a self-hosted Postgres; loading every 5 minutes.
- **Why:** free without a card, standard Postgres, direct and pooled connections. Loading hourly lets the database sleep most of the time and stay within the compute limit; collection is still every 5 minutes, so no data is lost.
- **Trade-offs:** the database lags up to an hour behind; the first query after sleeping is slower (cold start); free-plan limits.
- **Revisit when:** the API needs history fresher than one hour, or the storage approaches 1 GB.

#### COPY into a staging table, then INSERT ... ON CONFLICT
- **Choice:** stream rows with `COPY` into a temporary table, then one `INSERT ... SELECT ... ON CONFLICT` into the real table (`db.stage_and_insert`).
- **Alternatives:** one `INSERT` per row; `executemany`; pandas `to_sql`.
- **Why:** `COPY` is Postgres's fastest bulk path (tens of thousands of rows in one round trip); `ON CONFLICT` makes loading idempotent (re-running adds nothing) and allows upserts for slowly changing tables (`points`, `point_specs`, station statistics).
- **Trade-offs:** slightly more code than a simple insert; the staging table must match the real table (`LIKE ... INCLUDING DEFAULTS` handles it).
- **Revisit when:** never for batch loads of this size.

#### Direct connection for jobs, pooled connection for the API
- **Choice:** `DATABASE_URL` (direct) for loaders and the statistics job; `DATABASE_URL_POOLED` for the API.
- **Why:** batch jobs open one long connection; an API opens many short ones, which a pooler shares efficiently. `db.database_url(pooled=True)` picks the right one and falls back to the direct URL.
- **Revisit when:** the API holds a connection pool itself (for example with `psycopg_pool`) on a long-running server.

### Backend

#### FastAPI with Pydantic models
- **Choice:** FastAPI; response models in `api/schemas.py`.
- **Alternatives:** Flask; Django REST Framework.
- **Why:** typed endpoints, automatic validation of inputs (an unknown connector returns `422` without extra code) and outputs, automatic interactive documentation at `/docs`, a test client, and very little boilerplate. The response models are the contract with the frontend.
- **Trade-offs:** fewer built-in features than Django (no admin, no ORM), which this project does not need.
- **Revisit when:** user accounts or an admin interface are needed.

#### psycopg 3 and plain SQL, no ORM
- **Choice:** psycopg 3 with hand-written, parameterised SQL.
- **Alternatives:** SQLAlchemy; an ORM such as SQLModel.
- **Why:** the queries are few and analytical (window functions, `generate_series`, `COPY`), which are clearer in SQL; psycopg 3 supports `COPY` directly; parameters (`%(adresse)s`) prevent SQL injection.
- **Trade-offs:** no automatic migrations; schema changes are applied by `sql/schema.sql` (`CREATE TABLE IF NOT EXISTS`), which cannot alter existing tables.
- **Revisit when:** the schema starts changing often; then add a migration tool (Alembic).

#### In-memory caches and graceful degradation
- **Choice:** live data cached 60 seconds; database tables cached 1 hour; the last good data served if a source fails.
- **Alternatives:** no cache; Redis.
- **Why:** protects the Paris API and the database from traffic; the map stays useful during outages. A dictionary in memory is enough for one API process.
- **Trade-offs:** each API process has its own cache; data can be up to one minute (live) or one hour (statistics) old.
- **Revisit when:** the API runs several processes or servers; then a shared cache (Redis) makes sense.

#### Filters applied in the API
- **Choice:** `/stations?min_power=&connector=` filters on the server.
- **Alternative:** send everything and filter in the browser.
- **Why:** counts are computed on matching points only, stations without a matching point disappear, less data travels, and the rule lives in one tested place.
- **Trade-offs:** a new request each time a filter changes (small and cached on the server).

#### Precomputed statistics tables (batch job)
- **Choice:** `stats/station_stats.py` computes profiles and reliability hourly into `station_profiles` and `station_reliability`; the API only reads them.
- **Alternatives:** compute in SQL on each request; compute in the API process.
- **Why:** rebuilding 15-minute states over the whole history takes seconds; doing it once an hour instead of per click keeps the API fast and the database asleep; it reuses `features.py`, so charts and model see the same states.
- **Trade-offs:** statistics up to one hour old; one more job to monitor.

### Frontend

#### React, TypeScript and Vite
- **Choice:** a React single-page app in TypeScript, built with Vite.
- **Alternatives:** plain HTML and JavaScript; Vue or Svelte; Next.js.
- **Why:** React is the most widely used UI library (useful for learning and for the portfolio); TypeScript catches mismatches with the API at build time; Vite is fast and simple. No server-side rendering is needed for a map.
- **Trade-offs:** a build step and a `node_modules` folder; more setup than plain HTML.
- **Revisit when:** search engines must index pages (then server-side rendering).

#### Leaflet with OpenStreetMap tiles
- **Choice:** Leaflet through react-leaflet, OpenStreetMap tiles.
- **Alternatives:** Google Maps; Mapbox; MapLibre with vector tiles.
- **Why:** free, open source, no account or API key, light, well documented; enough for a few hundred circles.
- **Trade-offs:** raster tiles look less polished than vector maps; OpenStreetMap's public tile servers have a usage policy, fine for a project but not for heavy traffic.
- **Revisit when:** the app gets real traffic (use a tile provider) or needs thousands of markers (clustering or vector layers).

#### Data loaded on demand, cached in the browser
- **Choice:** the station list refreshes every minute; each station's profile loads only when its popup opens and is cached for the visit; requests are cancelled with `AbortController` when a popup closes.
- **Why:** a few small requests instead of 399 at page load; no updates to closed popups.

#### Preferences in the browser, state in the address
- **Choice:** theme (`belib-theme`), language (`belib-lang`) and favourites (`belib-favourites`) are saved in `localStorage`; the selected station is kept in the address (`?station=...`).
- **Alternatives:** user accounts and a server-side database of preferences.
- **Why:** no login, no personal data stored by the project, nothing to secure; a link is enough to share a station.
- **Trade-offs:** preferences stay on one browser and one device; clearing the browser data removes them.
- **Revisit when:** drivers want their favourites on several devices.

### Packaging, quality and automation

#### uv for Python environments
- **Choice:** uv, `pyproject.toml`, `uv.lock`, a dev dependency group, `uv_build` as build backend.
- **Alternatives:** pip and venv; Poetry; conda.
- **Why:** very fast, one tool for environments, dependencies and locking; `uv sync --frozen` gives identical installs in CI and Docker; `--no-dev` keeps scheduled jobs light.
- **Trade-offs:** a newer tool, so some tutorials still show pip.

#### Docker and Docker Compose, nginx for the frontend
- **Choice:** one image for the API, a multi-stage image for the frontend (Node build, nginx serve), Compose to start both.
- **Why:** the app runs the same way on any machine; the frontend image contains only static files; secrets are passed at run time (`env_file`), never baked in.
- **Trade-offs:** Docker must be installed; images take time to build the first time.
- **Revisit when:** deploying, since most hosting platforms accept a Dockerfile directly.

#### pytest with fake data
- **Choice:** unit tests with `monkeypatch` and fake records in `conftest.py`; no real API or database in tests.
- **Why:** fast, offline, reliable, and able to simulate failures (network down, database missing).
- **Trade-offs:** the real SQL against Postgres is not tested.
- **Revisit when:** SQL logic grows; then run a temporary Postgres as a CI service for integration tests.

#### ruff, pre-commit and CI
- **Choice:** ruff for lint and formatting; pre-commit hooks on every commit; GitHub Actions CI on every push to `main` (backend lint, format check, tests; frontend type check and build).
- **Why:** problems are fixed before the commit (hooks) and caught on a clean machine (CI); ruff is one fast tool instead of several (flake8, isort, black).
- **Trade-offs:** hooks can cancel a commit (then add and commit again); CI takes a minute.

### Data analysis

#### pandas, with `merge_asof` on a 15-minute grid
- **Choice:** pandas for analysis and dataset building; states rebuilt every 15 minutes with `merge_asof`.
- **Alternatives:** SQL in Postgres; Polars; DuckDB.
- **Why:** standard, well documented, notebooks-friendly; `merge_asof` is exactly "the last event before each moment". 15 minutes matches the forecast horizons (multiples of 15) and keeps the dataset manageable (about 320,000 rows per horizon).
- **Trade-offs:** everything in memory; dataset building takes about 15 seconds for three horizons and will grow with the history.
- **Revisit when:** months of history make it slow; then compute features once for all horizons, or move to Polars or DuckDB.

#### Paris time, analyses starting at the first collector run
- **Why:** people charge by local clock; stale points have events months old that are not the start of the data.

### Machine learning

#### Station-level target, "at least one point free"
- **Choice:** predict for a station, not for a single plug.
- **Why:** drivers go to a station and take any free point; a station-level target is less noisy and matches the map.
- **Trade-offs:** does not say which point will be free; a driver needing one specific connector is served by filtering the points first.

#### Features from `first_seen_at`, target from `last_updated`
- **Why:** features must use only what the system knew at that moment; the target must be the truth. This avoids a subtle leak of a few minutes.

#### Time split with a gap equal to the horizon, no random split
- **Why:** neighbouring rows are nearly identical, so a random split would let the model memorise its way to good scores; in real use the model predicts days it has never seen. The gap removes training rows whose answer lies in the test period.
- **Trade-offs:** with little data, the test period covers only a few days (mostly weekdays in early runs).

#### Two baselines before any model
- **Choice:** "same as now" and the historical rate by free points, hour and horizon.
- **Why:** a model is only worth its complexity if it beats simple rules; the first baseline is what drivers already see, the second is what a careful analyst would compute by hand.

#### Brier score, log loss and AUC on subsets instead of accuracy
- **Why:** the target is imbalanced (90% "free"), so accuracy rewards lazy forecasts and ignores confidence. Brier and log loss reward honest probabilities (the best score comes from giving the true chance, unlike the absolute error, which rewards exaggerating). AUC on "full now" and "free now" rows measures the hard cases, which overall averages hide.

#### LightGBM
- **Choice:** gradient-boosted trees with LightGBM.
- **Alternatives:** logistic regression; random forest; XGBoost or CatBoost; a neural network.
- **Why:** the best-performing family on tabular data of this kind; learns interactions on its own (hour × day type × free points), handles categorical features (arrondissement) and missing values natively, trains on a million rows in seconds, and gives feature importances.
- **Trade-offs:** less directly interpretable than logistic regression; many settings (kept at sensible defaults, with early stopping for the number of trees).
- **Revisit when:** a simple model gets close (then prefer it for simplicity), or the data becomes sequential enough to justify sequence models.

#### One model for three horizons
- **Why:** related questions share patterns; three times more rows; one model to track and serve. `horizon_min` lets the model learn how the answer drifts towards the usual level as the horizon grows.
- **Trade-offs:** the stacked dataset is three times larger, and features are currently rebuilt per horizon (to optimise).

#### Early stopping on a time-based validation period
- **Why:** picks the number of trees without touching the test period; the validation set is the last 15% of the training period, so it also respects time order.

#### Arrondissement as a category; `hour` dropped
- **Why:** arrondissement numbers are labels, not quantities, so trees should group them by behaviour, not by number order; the category list is saved with the model so serving encodes them identically. `hour` duplicates `minute_of_day`.

### MLOps

#### MLflow with a local SQLite store
- **Choice:** MLflow tracking in `mlflow.db`; artifacts (score table, importance, model) attached to each run; MLflow only in the dev dependencies.
- **Alternatives:** a CSV of results; Weights & Biases or other hosted trackers; a remote MLflow server.
- **Why:** free, open source, standard in MLOps, works offline; each experiment is comparable with the reference run; nothing to host yet.
- **Trade-offs:** the logbook lives on one laptop and is not shared or backed up; GitHub Actions cannot write to it.
- **Revisit when:** training is scheduled on GitHub Actions or a server; then use a remote tracking server or store run results as artifacts.

#### Model saved as a LightGBM text file with a JSON description
- **Why:** the API can reload it without MLflow; the description (date, features, horizons, categories, trees) makes the file understandable months later and lets serving check it uses the same features.
- **Revisit when:** several model versions must be served or rolled back; then use a model registry.

#### Generated files outside Git
- **Choice:** `models/`, `mlflow.db`, `mlruns/`, `mlartifacts/` in `.gitignore`.
- **Why:** they can be recreated from code and data, and binary files bloat the repository.

### Deployment

#### Render for the API and the map
- **Choice:** Render's free plan: the API as a Docker web service (Frankfurt, 512 MB, 0.1 CPU), the map as a static site; both rebuilt from GitHub on every push to `main`.
- **Alternatives:** Hugging Face Spaces (users reported free CPU access restricted in 2026); Fly.io or Railway (no lasting free plan); a static host (Cloudflare Pages, Vercel) for the map plus another host for the API; a rented server.
- **Why:** one place for both parts, free without a card, builds directly from the existing Dockerfile, environment variables for secrets, logs, HTTPS and continuous deployment included.
- **Trade-offs:** the free web service sleeps after 15 minutes idle and takes about a minute to wake; little CPU; Render may restart it at any time.
- **Revisit when:** the app gets regular users (paid instance without sleep) or the API needs more memory.

#### Same Docker image as locally
- **Why:** the image already ran with Docker Compose, so production runs the same code and dependencies. The only addition was `libgomp1`, missing from the slim image and invisible on the laptop.

#### A rewrite rule for the static site
- **Choice:** on Render, `/*` is rewritten to `/index.html` (not redirected).
- **Why:** the static site only contains `index.html` and its assets; without the rule, `/monitoring` answers "Not Found". A rewrite keeps the address in the browser, so the app can read it and show the right page; real files are still served first.
- **Trade-offs:** a wrong address shows the map instead of a 404 page.

### Monitoring

#### One endpoint for the monitoring page
- **Choice:** `GET /monitoring` gathers, in one response, the model in use and its age, the freshness of the data in Postgres (from the `runs` table), the live feed's status, the list of alerts, and the scores of the latest 90 trainings (from `model_versions`).
- **Alternatives:** several small endpoints; a dashboard tool (Grafana) reading the database directly; an external uptime service.
- **Why:** the page needs everything at once; the API already holds the model and the database connection; no extra service to host. The query results are cached for 60 seconds, so refreshing the page never keeps the database awake.
- **Trade-offs:** the page only shows a problem when someone opens it; nothing is pushed by email or message yet.
- **Revisit when:** problems must be noticed without opening the page; then add an alert sent by a scheduled job.

#### What is checked, and the thresholds
- **Model:** age of the model in use; alert after 36 hours (one missed night plus margin). This is the check that would have caught the 23–31 Dec gap.
- **Data:** age of the newest collector run loaded into Postgres; alert after 2 hours (loading is hourly). The page also shows the runs of the last 24 hours against the 288 expected (one every 5 minutes).
- **Database and live feed:** an alert if either cannot be reached.
- **Quality:** each night's Brier score for LightGBM and the two rules, on days the evaluation model had not seen. The gap with the better rule is the line to watch, because a quieter test period lowers every score.

#### The monitoring page
- **Choice:** a page of the same React app, at `/monitoring`, laid out as a short report rather than a dashboard of cards.
- **Why:** answers the first question in one sentence, keeps the chart as the main element, and lets details (the training log) wait below. The shaded band between the model and the better rule shows what the model adds; it turns rose on any night the model does worse.
- **Trade-offs:** another page to maintain in two languages and two themes.

### Code organisation

#### Package organised by pipeline stage, shared `config.py` and `db.py`
- **Why:** each folder answers one question (`ingest/`, `stats/`, `ml/`, `api/`); settings and database helpers are written once; the layout scales to the next steps (forecast serving, monitoring, retraining).
- **Trade-offs:** imports are a little longer; moving files required updating workflows, Docker and tests (done in one dedicated commit).

#### Commands declared in `pyproject.toml`
- **Choice:** `belib-collect`, `belib-load-events`, `belib-load-static`, `belib-station-stats`, `belib-train`; each points to a function callable with no arguments (`cli()` reads the command line and calls `main()`).
- **Why:** workflows and Docker no longer depend on file paths; `main()` stays callable from tests and notebooks.
- **Trade-offs:** needs a build system (`uv_build`) and `uv sync` after changes.

#### `features.py` shared by training, statistics and serving
- **Why:** the same code builds states and features everywhere, which prevents training/serving skew: the model sees in production exactly what it saw in training.

### Serving forecasts

#### Station habits from previous days only
- **Choice:** each training row gets the habit computed from the days before its own day; the live app uses the days before today.
- **Alternatives:** habits from the whole training period (tried first); habits from the whole history.
- **Why:** the feature must mean the same thing everywhere. Computed from the whole training period, it contained each row's own day, so part of the answer: the model trusted it and failed on the test.
- **Trade-offs:** the first days of a station have no habit (empty value, handled by LightGBM); the habit is rough while the history is short.
- **Revisit when:** several weeks of data are available; then a longer window or more recent days weighted more could help.

#### Precomputed serving tables (`station_habits`, `point_last_change`)
- **Choice:** the hourly statistics job writes each station's habits and each point's last real status change; the API reads them with a one-hour cache.
- **Alternatives:** recompute from the history at each request; let the API read the CSV files.
- **Why:** rebuilding states over the whole history takes seconds and the API has no access to the `data` branch in production; small tables are fast to read.
- **Trade-offs:** up to one hour old; corrected live (see next choice).

#### Live status combined with the last real change
- **Choice:** for each point, the API puts side by side the table's status and start time and the live status; the usual cleaning keeps the live one only if the status differs.
- **Why:** the live `last_updated` is reset by the nightly update without any change; the table knows the true start, and a different live status is necessarily a real, recent change.
- **Trade-offs:** a status that changed and changed back within the hour keeps the older start time (rare, small error).

#### One function for live features (`ml/predict.py`)
- **Choice:** the API builds the features with `clean_events`, `point_states` and `station_features` at the current time, then adds the habits; columns are passed in the training order and arrondissements with the saved categories.
- **Alternatives:** compute the features with separate, simpler code in the API.
- **Why:** separate code would drift from the training code sooner or later; reusing it guarantees the same definitions.
- **Trade-offs:** the API needs pandas and LightGBM, which makes its image larger.

#### Evaluation model, then production model
- **Choice:** each training run first evaluates the method (70% train, 30% test), then trains the production model on 100% of the data with the same settings and the number of trees found by the evaluation.
- **Alternatives:** serve the evaluation model (first version, until 18 Dec); retrain on all the data with a fixed number of trees.
- **Why:** the evaluation model never saw the most recent days, which are the closest to today; the evaluation proves the method, the production model uses all the information.
- **Trade-offs:** the production model has no test score of its own; its quality is the method's evaluation score, then checked live by monitoring.

#### Models stored in Postgres (`model_versions`)
- **Choice:** one row per training run: evaluation scores of the three predictors, the model's description (JSON), and the model as text; model text kept for the 7 most recent runs, scores forever.
- **Alternatives:** a `models` branch in Git; GitHub Releases; cloud object storage; an MLflow server or model registry; building the model into the Docker image.
- **Why:** the API is already connected to the database; model, description and scores stay together; versions allow going back to the previous night; the scores feed the quality chart directly; free within Neon's storage.
- **Trade-offs:** a few MB per model in a database designed for rows, not files; the API downloads the model when a new one appears.
- **Revisit when:** models become much larger, or several models must be compared online (then object storage or a registry).

#### Nightly training on GitHub Actions
- **Choice:** `train.yml`, triggered by cron-job.org every night at 04:20 Paris, runs `belib-train data-branch --publish` with `--no-dev`.
- **Alternatives:** training by hand; training inside the API server; a paid scheduler.
- **Why:** same free, serverless pattern as collection and loading; fresh data every night; a failed night leaves the previous model in place.
- **Trade-offs:** MLflow is not available there (scores go to Postgres instead); training time grows with the history (under a minute now).

#### Hot reload of the newest model
- **Choice:** the API asks the database at most once an hour whether a newer model exists, and loads it only then; without a database it uses `models/`.
- **Why:** a new model is picked up after each nightly training without restarting the API, at the cost of one small query per hour.

#### Forecasts for whole stations, filters not applied
- **Why:** the model learned whether any point of the station would be free; applying it to a subset (only fast points) would give it situations it never saw. The popup says so when a filter is active.
- **Revisit when:** a model is trained per connector or power class.

---

## Open questions

- [ ] Does the mass update happen every night? At what time?
  - 26 Nov: yes, 03:35 UTC (2,048 events)
  - 27 and 28 Nov: check `runs.csv` around 03:30–03:40 UTC
- [ ] Are the points without a location exactly the "Mise en service planifiée" ones? (check one ID in `state/latest.csv`)
- [x] How are points grouped into stations? By `adresse_station` (same coordinates)
- [ ] Do all points at an address belong to one station? (two stations at the same address?)
- [ ] Are short sessions (under 15 minutes) fast charges or failed attempts? (charger power is now available in `point_specs`; to check)
- [ ] What explains sessions of 0 minutes and the very long sessions (up to 66 h)?
- [x] How many points stay broken for long periods? 50 the whole time, 66 more than half the time
- [x] Which forecast horizon gains most over "same as now"? 60 minutes (35% lower Brier score, against 22% at 15 minutes)
- [x] Weekday vs weekend: how different are the patterns? The weekend is shifted about 2 hours later and is flatter; largest gap at 10 h (see Analysis findings)
- [ ] Do Saturday and Sunday differ from each other? First signal on 30 Nov: Sunday morning quieter (about 29% vs 35%), Saturday evening busier (about 57% vs 48%). Needs several weekends.
- [ ] What are the five longest sessions (up to 66 h): cars left for days, or points stuck on "Occupé"? (notebook cell lists them)
- [ ] Do the arrondissement differences hold over more days? Are they related to the number of points per arrondissement?
- [x] Is "arrivals per hour" the right history metric for the popup? No: replaced on 4–5 Dec by the chance of a free charger by hour
  - 28 Nov: first test on 19 Rue Tronchet (8e): no arrivals 0–4 h, activity from 5 h, peaks at 9–10 h and 13 h, about 28 arrivals per day. Values are coarse (multiples of about 0.33) with only 3 days of data.
- [x] Should the popup separate weekdays and weekends? Yes: two tabs since 4–5 Dec, defaulting to today's type
- [ ] How often do GitHub Actions infrastructure errors interrupt collection? (first occurrence: 29 Nov, 30 minutes)
- [ ] Does the Paris API have call limits? (matters if polling becomes more frequent)
- [x] Do each station's habits improve the forecasts? Slightly (Brier 0.0503 → 0.0500), mostly at 60 minutes and on stations about to fill up, not on full stations; recheck with more data
- [ ] Does charger power improve the forecasts (a 50 kW point frees up faster)?
- [ ] How should the 60 points without static information be presented?
- [ ] Which v2 features do drivers value most? (user research)
- [ ] Are live forecasts well calibrated? (when the app says 70%, is a charger free about 70% of the time?)
- [x] How should the model reach the deployed API? Through Postgres (`model_versions`), loaded every hour (18 Dec)
- [x] How often should the model be retrained? Every night at 04:20 Paris (18 Dec)
- [ ] Should a nightly model be refused automatically if its evaluation is worse than the simple rules?
- [ ] Can forecasts respect the connector and fast-charger filters?
- [x] Should the app or an alert warn when the served model is more than 36 hours old? Yes: the monitoring page shows an alert after 36 hours (31 Dec); a pushed alert (email or message) is still open
- [ ] Does the model keep a clear lead over the history rule after the holidays? (about 1% on 20–31 Dec, 3–4% before)
- [ ] Should alerts be pushed (email, message) instead of waiting for someone to open the monitoring page?
- [ ] Is the one-minute wake-up of the free API acceptable for visitors, or worth a paid instance later?

---

## Infrastructure

### Pipelines

```
Collection (every 5 minutes)
cron-job.org
  → POST GitHub API workflow_dispatch (token)
    → .github/workflows/collect.yml
      → belib-collect data-branch            (ingest/collect.py)
        → Paris open-data API (live)
      → commit CSVs to the `data` branch

Loading and statistics (every hour, minute 7)
cron-job.org
  → POST GitHub API workflow_dispatch (same token)
    → .github/workflows/load.yml
      → belib-load-events data-branch --days 2   (ingest/load_events.py)
      → belib-load-static                        (ingest/load_static.py)
      → belib-station-stats data-branch          (stats/station_stats.py)
        → Postgres on Neon (DATABASE_URL secret)

Training (every night at 04:20 Paris)
cron-job.org
  → POST GitHub API workflow_dispatch (same token)
    → .github/workflows/train.yml
      → belib-train data-branch --publish        (ml/train.py)
        → evaluation (70/30), then production model on all the data
        → Postgres: model_versions (scores, description, model)
Local runs: belib-train ~/projects/belib-data → models/ and MLflow (mlflow.db)

Serving (on request) — online on Render since 31 Dec
React map and monitoring page (Render static site) → FastAPI (api/main.py, Render web service, Docker)
  → live status: Paris open-data API (60 s cache)
  → specs, reliability, profiles: Postgres (pooled URL, 1-hour cache)
  → forecasts (/forecast): live status + point_last_change + station_habits
      → ml/predict.py (training functions) → newest model from model_versions
        (checked every hour; models/ as fallback)
  → monitoring (/monitoring): model age + runs + model_versions scores + live feed
      (database results cached 60 s)
```

### Database tables (Postgres on Neon)

| Table | Content | Key |
|---|---|---|
| `points` | Static info per charging point | `id_pdc` |
| `events` | Every status change seen by the collector | `(id_pdc, last_updated, statut)`; index on `last_updated` |
| `runs` | Log of every collector run | `run_at` |
| `point_specs` | Power, connectors and other static details per point | `id_pdc` |
| `station_profiles` | Chance of a free charger per station, day type and hour | `(adresse_station, day_type, hour)` |
| `station_reliability` | Share of time out of service over the last 7 days | `adresse_station` |
| `station_habits` | Chance of a free charger per station, day type and hour, from the days before today | `(adresse_station, is_weekend, hour)` |
| `point_last_change` | Each point's status and when it really started | `id_pdc` |
| `model_versions` | One row per training run: scores, description, model (7 most recent kept in full) | `trained_at` |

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
│   ├── load.yml                    loading and station statistics (every hour)
│   ├── train.yml                   nightly training and publishing (04:20 Paris)
│   └── ci.yml                      lint, tests, frontend build (every push to main)
├── docs/                           NOTES.md, PROGRESS.md, PROJECT_GUIDE.md, PROJECT_V2.md, img/
├── frontend/                       React app + Dockerfile
├── notebooks/                      01_eda.ipynb, 02_dataset.ipynb
├── scripts/                        explore.py, explore_static.py (one-off exploration)
├── sql/                            schema.sql
├── src/belib_forecast/
│   ├── config.py                   paths, Paris URLs, status names, time zone
│   ├── db.py                       connection, table creation, stage_and_insert
│   ├── features.py                 reading the CSVs, training dataset (shared by training and API)
│   ├── ingest/                     collect.py, load_events.py, load_static.py
│   ├── stats/                      station_stats.py (reliability, profiles, habits, last changes)
│   ├── ml/                         train.py, predict.py (live forecasts), model_store.py (models in Postgres)
│   └── api/                        main.py (endpoints), schemas.py (response models)
├── tests/                          conftest.py + one test file per module (72 tests)
├── .pre-commit-config.yaml         checks run on every commit
├── compose.yaml
├── Dockerfile
├── pyproject.toml                  dependencies and commands (belib-collect, belib-train...)
├── README.md
└── uv.lock
```

Not committed: `.env`, `data/`, `models/`, `mlflow.db`, `mlruns/`, `mlartifacts/`.

### Running the app locally

| Mode | Command | URL |
|---|---|---|
| Development: API | `uv run fastapi dev src/belib_forecast/api/main.py` | http://127.0.0.1:8000 (docs: `/docs`) |
| Development: frontend | `cd frontend && npm run dev` | http://localhost:5173 |
| Online | https://belib-forecast.onrender.com (API: https://belib-forecast-api.onrender.com, docs at `/docs`) | — |
| Monitoring page | Same as the map, at `/monitoring` | http://localhost:5173/monitoring, online at https://belib-forecast.onrender.com/monitoring |
| Free port 8000 (an old API still running) | `fuser -k 8000/tcp` | — |
| Docker: whole app | `docker compose up --build` (stop the development API first: same port 8000) | http://localhost:8080 (API on port 8000) |
| Notebook | `uv run jupyter lab` | http://localhost:8888 |
| Load data into Postgres (manual) | `uv run belib-load-events ~/projects/belib-data` | — |
| Load static data (manual) | `uv run belib-load-static` | — |
| Station statistics (manual) | `uv run belib-station-stats ~/projects/belib-data` | — |
| Train the arrival model | `uv run belib-train ~/projects/belib-data` (pull the data first) | — |
| Train and publish to Postgres | `uv run belib-train ~/projects/belib-data --publish` | — |
| MLflow interface | `uv run mlflow ui --backend-store-uri sqlite:///mlflow.db` | http://127.0.0.1:5000 |
| Tests | `uv run pytest -v` | — |
| All pre-commit checks | `uv run pre-commit run --all-files` | — |

### Configuration

| Variable | Used by | Read at | Default / value |
|---|---|---|---|
| `CORS_ORIGINS` | API | Run time | `http://localhost:5173,http://127.0.0.1:5173`; `http://localhost:8080` in Docker; `https://belib-forecast.onrender.com` on Render |
| `VITE_API_URL` | Frontend | Build time | `http://127.0.0.1:8000`; `http://localhost:8000` in Docker; `https://belib-forecast-api.onrender.com` on Render |
| `PORT` | Render | Run time | `8000`, the port in the Dockerfile command |
| `DATABASE_URL` | Loaders and statistics job (and API as fallback) | Run time | Direct connection string; `.env` locally, GitHub secret in Actions; read by `db.database_url()` |
| `DATABASE_URL_POOLED` | API | Run time | Pooled connection string; `.env` locally |

### Continuous integration and pre-commit

| Check | Where | When |
|---|---|---|
| ruff check (lint) | pre-commit, CI | every commit, every push to `main` |
| ruff format | pre-commit (fixes), CI (`--check`) | every commit, every push to `main` |
| End-of-file, trailing whitespace, YAML, large files, private keys | pre-commit | every commit |
| pytest (72 tests) | CI (and locally with `uv run pytest`) | every push to `main` |
| TypeScript check + frontend build | CI | every push to `main` |

If pre-commit reports "files were modified by this hook": `git add -A`, then commit again.

### Secrets

| Secret | Stored in | Notes |
|---|---|---|
| GitHub token | cron-job.org headers (three jobs: collect, load, train) | Fine-grained, `belib-forecast` only, Actions: read and write |
| Database URL | `.env` (laptop), GitHub secret `DATABASE_URL` (Actions), Render environment variable (API) | Full URL; no quotes |

Rules: never commit, paste in a chat or show in a screenshot; rotate immediately if exposed; `.env` is listed in `.gitignore` and `.dockerignore`; check `git status` before every commit.

### API endpoints

| Endpoint | Source | Returns |
|---|---|---|
| `GET /health` | — | `{"status": "ok"}` |
| `GET /points` | Paris API (cached 60 s) | All points; filters `statut`, `arrondissement` |
| `GET /points/{id_pdc}` | Paris API (cached 60 s) | One point, or 404 |
| `GET /stats` | Paris API (cached 60 s) | Count of points by status |
| `GET /arrondissements` | Paris API (cached 60 s) | Free and total points per arrondissement |
| `GET /stations?min_power=&connector=` | Paris API (cached 60 s) + Postgres (1-hour cache) | Points grouped by address (399 stations), with power, connectors, free fast chargers and reliability; optional filters; `connector` can be repeated (a point matches if it has any of them) |
| `GET /stations/profile?adresse=...` | Postgres | Chance of a free charger by hour, weekdays and weekend; 404 if no profile, 503 without database |
| `GET /forecast?horizon=15\|30\|60` | Paris API + Postgres + model | Chance of a free charger at each working station in 15, 30 or 60 minutes; 503 without a model, 422 for other horizons |
| `GET /model` | Postgres or `models/` | The model in use: training time, data used, source, evaluation scores; 503 without a model |
| `GET /monitoring` | Model in use + Postgres (`runs`, `model_versions`, cached 60 s) + Paris API | Alerts, model health, data freshness, live feed status, scores of the latest 90 trainings (oldest first) |
| `GET /stations/activity?adresse=...` | Postgres | Average arrivals per hour of the day; no longer used by the map (to remove) |

Example: `curl -s -G http://localhost:8000/stations/profile --data-urlencode "adresse=19 Rue Tronchet 75008 Paris"`

### Token

- Fine-grained, repository `belib-forecast` only, permission Actions: read and write.
- Used by the three cron-job.org jobs (collection, loading, training).
- Expires 23 Feb 2027. Renew a few days before and update the header in all three jobs; when it expires, collection stops too, not only training.

### Weekly check

- https://belib-forecast.onrender.com/monitoring says "Everything is running" and shows one training per night (it covers most of the checks below)
- `runs.csv` has recent rows, about every 5 minutes
- the `error` column is empty
- `n_new_events` is not stuck at 0
- cron-job.org: the three jobs are enabled and their history shows 204 responses
- the "Train the arrival model" workflow ran every night, all green
- `/model` on the live API shows a `trained_at` from the last night
- the "Load data into Postgres" workflow ran about every hour, all green (events, static data and station statistics)
- the freshness query in Neon returns times within the last hour
- no unexpected gap between collector runs (normal gap: about 5 minutes):

```sql
SELECT run_at, run_at - LAG(run_at) OVER (ORDER BY run_at) AS gap_before
FROM runs ORDER BY gap_before DESC NULLS LAST LIMIT 5;
```

Known gaps: 25 Nov 17:21 → 19:25 UTC (setup); 29 Nov 03:01 → 03:31 UTC (GitHub incident).

Known training gap: no model between 23 and 31 Dec (cron-job.org job created disabled).

### Monitoring

Done (31 Dec, monitoring page at `/monitoring`):
- Alert when the served model is more than 36 hours old (the training gap of 23–31 Dec raised no error).
- Alert when the newest data in Postgres is more than 2 hours old; collector runs of the last 24 hours shown against the 288 expected.
- Alert when the database or the live feed cannot be reached; last collector error shown.
- Brier score of every nightly training next to the two simple rules (quality over time).

Planned:
- Compare each served forecast with what actually happened; check calibration.
- Alert when the station statistics are more than 2 hours old.
- Alert within 15 minutes when collection stops (the database only sees new runs once an hour).
- Push alerts (email or message) instead of waiting for someone to open the page.
