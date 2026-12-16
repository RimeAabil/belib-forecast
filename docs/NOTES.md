# Belib' Forecast — Notes

Data-quality issues, design decisions and open questions.
These notes feed the README and the cleaning step.

---

## Data source

- **Real-time availability:** Paris open data, dataset `belib-points-de-recharge-pour-vehicules-electriques-disponibilite-temps-reel`
- **Endpoint:** `https://opendata.paris.fr/api/explore/v2.1/catalog/datasets/belib-points-de-recharge-pour-vehicules-electriques-disponibilite-temps-reel/exports/json`
- **Fields:** `id_pdc`, `statut_pdc`, `last_updated`, `adresse_station`, `arrondissement`, `coordonneesxy` (`lat`, `lon`), `code_insee_commune`, `url_description_pdc`
- **Statuses seen:** Disponible, Occupé (en charge), Mise en service planifiée, En maintenance, Inconnu
- **No history provided:** the feed only shows the current state, so we collect it ourselves.
- **Static dataset (not used yet):** charger power, connector type, etc. Linked through `url_description_pdc`.

---

## Data-quality log

| Date found | Issue | Impact | Handling |
|---|---|---|---|
| 25 Nov | Some points have a `last_updated` weeks old (e.g. `Inconnu` since 9 Oct) | Broken or unsupervised points | Flag stale points; exclude from training |
| 25 Nov | A few events repeat the same status with a new `last_updated` (17 of ~313) | Not real transitions | Keep only events where status ≠ previous status (`LAG`) |
| 26 Nov | **Mass update at 03:35 UTC:** 2,048 of 2,104 points "changed" at once | ~2,000 fake events; would distort session counts and durations | Same `LAG` filter. **Check if it happens every night** |
| 26 Nov | ~87 points with no address, arrondissement or coordinates (IDs like `FR*V75*EPX18*65*6*1`) | Can't be mapped | Probably the ~83 "Mise en service planifiée" points. **To verify.** Hide on map, exclude from training |
| 26 Nov | Arrondissements 1–4 appear as one value: "Paris centre" | `/arrondissements` returns one entry for them | Normal since 2020; keep as is |

---

## Design decisions

| Date | Decision | Why |
|---|---|---|
| 25 Nov | Belib' EV charging instead of Vélib' or a paper recommender | Little existing work; no users needed; real-time data |
| 25 Nov | **Event-based storage** (store changes, not snapshots) | ~14k rows/day instead of ~600k; full history can be rebuilt |
| 25 Nov | Poll every **5 minutes** | Compromise between missing short states and API call limits |
| 25 Nov | Use `last_updated` as event time, not `first_seen_at` | `first_seen_at` includes our polling delay (1–5 min) |
| 25 Nov | uv for environments and dependencies | Fast, lock file, standard in modern projects |
| 25 Nov | Collection on **GitHub Actions**, data on an orphan `data` branch | Free, no server, no card; code and data separated |
| 25 Nov | Trigger from **cron-job.org** via `workflow_dispatch` | GitHub's `schedule` never ran reliably |
| 25 Nov | Public repo | Unlimited Actions minutes; portfolio project |
| 26 Nov | CORS allows only the frontend's origin and GET | Least privilege |

---

## Open questions

- [ ] Does the mass update happen every night? At what time?
- [ ] Are the points without a location exactly the "Mise en service planifiée" ones?
- [ ] How are points grouped into stations? (`adresse_station`? part of `id_pdc`?)
- [ ] Distribution of charging-session durations: are short sessions (~13 min) fast chargers, or failed attempts?
- [ ] How many points stay broken (`En maintenance`, `Inconnu`) for long periods?
- [ ] Which forecast horizon is most useful: 15, 30 or 60 minutes?

---

## Infrastructure checklist

- **Collector:** cron-job.org → GitHub API `workflow_dispatch` → `.github/workflows/collect.yml` → `collect_once.py` → `data` branch
- **Token:** fine-grained, `belib-forecast` only, Actions read/write. **Expires 23 Feb 2027.**
- **Weekly check:** `runs.csv` has recent rows, empty `error` column, `n_new_events` not stuck at 0
