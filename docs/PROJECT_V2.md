# Belib' Forecast v2 — Project redefinition

**Date:** 4–5 Dec 2026 (status updated 31 Dec) · **Status:** adopted · **Replaces:** the original goal "forecast whether a charger will be free in 30 minutes"

This document records why and how the project was redefined, what changes, and what stays the same.

---

## 1. Summary

The project started as a single forecast: *will at least one charging point be free at a station in 30 minutes?*

The first look at the training data showed that this question, on its own, is of limited use to drivers: a simple rule ("it will be like now") is already right 94% of the time, and drivers can see the live status in existing apps.

The project is therefore redefined around **what a driver actually needs when looking for a charger**. Belib' Forecast v2 aims to answer:

> **"Where can I find a charger that works for my car, when I get there?"**

It does so with four features: charger power and connectors, reliability and best times, an arrival-time forecast, and an estimated waiting time at full stations.

---

## 2. Why the project was redefined

### 2.1 What the data showed (notebook `02_dataset.ipynb`)

| Measure | Value |
|---|---|
| Rows with a free point 30 minutes later | 90.5% |
| Baseline "same as now", accuracy | 94.0% |
| Rows where the situation changes within 30 minutes | 6.0% |
| Station full now → a point frees up within 30 minutes | 33.5% |
| Station with a free point now → full within 30 minutes | 3.3% |

- Most of the time, the answer is obviously "yes, a point is free".
- The live status, already visible to drivers, predicts the next 30 minutes very well.
- The real uncertainty is concentrated in a few situations: **a full station** (will a point free up?), **a trip planned ahead** (what will I find when I arrive?), and **choosing between nearby stations**.

### 2.2 What a driver needs

| Driver's situation | Their question |
|---|---|
| "I'll get there in 20 minutes" | Where will I find a free charger when I arrive? |
| "The station is full, I'm in front of it" | Should I wait, or leave? |
| "I need a fast charge" | Which stations have fast chargers with my connector? |
| "I don't want a bad surprise" | Is this charger reliable? |
| "I plan my week" | When is it easiest to charge here? |

The original 30-minute forecast answers only part of the first question.

### 2.3 What the static dataset made possible

The Belib' static dataset (Ville de Paris open data) provides, for each charging point, its **power** and its **connectors**. It matches 1,958 of the 2,018 located points (97%) by identifier. Key facts:

| Power | Points | Share |
|---|---|---|
| 3–4 kW | 186 | 9% |
| 7 kW | 1,588 | 81% |
| 22 kW | 136 | 7% |
| 43–50 kW (fast DC) | 51 | 3% |

- Only 51 points in Paris are really fast.
- A connector does not imply speed: every 22 kW point has a CCS connector, while half of the 50 kW points do not. "Fast" is defined by power (43 kW or more); connectors define compatibility.
- The official station identifier agrees with the address-based grouping used so far (0 conflicts).

---

## 3. Before and after

| | v1 (original) | v2 (redefined) |
|---|---|---|
| **Question** | Will a point be free in 30 minutes? | Where can I find a charger that works for my car, when I get there? |
| **Users' situations covered** | One (a fixed 30-minute horizon) | Planning ahead, standing at a full station, needing a fast charger or a specific connector, avoiding unreliable chargers, planning the week |
| **Models** | One classifier, 30-minute horizon | An arrival-time model (15, 30, 60 minutes) and a waiting-time model for full stations |
| **Non-ML features** | Live map, hourly activity chart | + power and connectors with filters, reliability badge, chance of a free charger by hour |
| **Data sources** | Live availability feed | + static dataset (power, connectors) |
| **Main metric** | Accuracy | Probability quality (log loss, Brier score) and performance on the hard cases (full stations, stations about to fill up) |

---

## 4. The four features

### 4.1 Fast chargers and connectors — *done (step 16)*
- Each station shows its maximum power, its connectors, and how many fast points (43 kW or more) are free.
- Filters on the map: connector type, and "fast chargers only".
- Filters are applied by the API, so counts only include matching points.
- Data: `point_specs` table in Postgres, refreshed every hour from the static dataset.

### 4.2 Reliability and best times — *done (step 17)*
- **Reliability badge:** share of time a station's points were out of service recently.
- **Best times to charge:** chance of finding a free charger at each hour, separately for weekdays and the weekend. Replaces the "arrivals per hour" chart, which is less directly useful.
- No machine learning: computed hourly from the history by a batch job (`station_stats.py`) and stored in `station_profiles` and `station_reliability`.

### 4.3 Arrival forecast — *done, retrained every night, online since 31 Dec (steps 18, 18b, 19, 21 parts 1–3)*
- The driver chooses an arrival time (now, 15, 30 or 60 minutes); the map shows each station's chance of a free charger at that time.
- One model covering several horizons, trained with the existing dataset builder (`features.py` already accepts any horizon).
- Must beat two baselines: "same as now", and the historical rate for the same number of free points and the same hour.
- Expected to add most value at longer horizons and for full stations.
- First run (8 Dec): beats both baselines on every horizon; Brier 0.0438 against 0.0448 (history) and 0.0619 (same as now); gain over "same as now" grows from 22% at 15 minutes to 35% at 60 minutes; AUC on full stations 0.72. Details in `PROGRESS.md`.
- Station habits (11 Dec): a first version leaked (the habit included each row's own day) and made the model worse; computed from previous days only, it gives a small, consistent gain (Brier 0.0503 → 0.0500 on the same data).
- Served (16 Dec): `/forecast?horizon=15|30|60` builds the live features with the training code; the map has an arrival-time selector (Now, 15, 30, 60 min) and forecast colours.
- Production (18 Dec): the served model is retrained every night on all the data and published to Postgres; the API loads the newest one every hour. Evaluated on 11–18 Dec: Brier 0.0411, against 0.0427 (history) and 0.0589 (same as now).
- Online (31 Dec): the API and the map are deployed on Render and read the nightly model from Postgres: https://belib-forecast.onrender.com
- Monitored (31 Dec): the monitoring page (`/monitoring`) shows the model's age and, for every nightly training, its Brier score next to the two simple rules. On the holiday test period of 20–31 Dec, the lead over the history rule fell to about 1% (3–4% on the earlier runs): to watch once normal traffic returns.

### 4.4 Wait or leave? — *step 20*
- For a full station: estimated time until a charger frees up ("usually within about 15 minutes" or "unlikely before 1 hour; try a nearby station").
- A second model, predicting a duration rather than yes or no.

---

## 5. What stays the same

- **Collection:** every 5 minutes, 24/7 (cron-job.org → GitHub Actions → `data` branch).
- **Loading:** every hour into Postgres on Neon, now including the static dataset.
- **Training dataset:** `features.py` (point-in-time features, target from the truth, gaps removed); reused for every horizon.
- **Evaluation principles:** split by time with a gap equal to the horizon; baselines first; no random split.
- **Engineering:** FastAPI, React and Leaflet, Docker, tests, CI and pre-commit.
- **Findings of the analysis:** daily and weekly rhythm, session durations, location effects, data-quality rules.

Nothing built so far is discarded; v2 extends it.

---

## 6. Roadmap

| Step | Content | Status |
|---|---|---|
| 16 | Static dataset: power and connectors, API filters, map filters | Done |
| 17 | Reliability badge and best times to charge | Done |
| 18 | Arrival model: horizons 15, 30, 60 minutes; LightGBM; MLflow; evaluation against baselines | Done (first version) |
| 18b | Station habits feature, compared with a reference run in MLflow | Done |
| 19 | Serving forecasts (`/forecast?horizon=...`) and arrival-time selector on the map | Done |
| 20 | Wait-or-leave model for full stations | Planned |
| 21 | Production model and nightly retraining (done); online deployment (done, 31 Dec); monitoring page with model age, data freshness and quality over time (done, 31 Dec); forecasts compared with reality (planned) | In progress |
| Ongoing | User research: short conversations with electric-car drivers | Planned |

---

## 7. How success is measured

**For drivers**
- Can a driver find a compatible, working charger faster than with the live status alone?
- Feedback from user research: which features drivers say they would use.

**For the models**
- Better probability quality than both baselines (log loss, Brier score).
- On full stations: ability to tell which ones will free up soon.
- On stations with free points: ability to spot the ones about to fill up.
- Performance by horizon: the gain over "same as now" is expected to grow with the horizon.

**For the system**
- The pipeline's health and the model's quality over time visible at a glance (monitoring page, done on 31 Dec).
- Forecasts compared automatically with what actually happened, and shown on the monitoring page (planned).

---

## 8. Decisions

| Decision | Reason |
|---|---|
| Redefine the project around drivers' situations rather than a single forecast | The 30-minute forecast alone adds little over the live status |
| Build non-ML features first (power, connectors, reliability, best times) | Immediate value for drivers; also improves the models |
| Define "fast" by power (43 kW or more), not by connector | CCS is present on every 22 kW point; connectors indicate compatibility only |
| Keep address-based station grouping | Agrees with the official station identifier and covers points missing from the static dataset |
| Apply filters in the API | Correct counts per filter; less data sent to the browser |
| Several horizons in the arrival model | Longer horizons are where a forecast adds most over the live status |
| Judge models on probabilities and hard cases, not accuracy | The target is imbalanced (90% "free") and the baseline already reaches 94% |

---

## 9. Open questions

- Which of the four features do drivers value most? (user research)
- How much does each horizon gain over "same as now"? Answered on 8 Dec: 22% (15 min), 28% (30 min), 35% (60 min) lower Brier score.
- Do each station's habits improve the forecasts? Answered on 11 Dec: slightly, mostly at 60 minutes and on stations about to fill up; not yet on full stations.
- Are live forecasts well calibrated, and do drivers trust a percentage?
- Does charger power improve the forecasts (a 50 kW point frees up faster)?
- How should points without static information (60 points, identifiers starting with `E900`) be presented?
- Should the waiting-time model be built per station or per point?
- Does the model keep a clear lead over the history rule outside the holidays? (about 1% on 20–31 Dec, against 3–4% before)
