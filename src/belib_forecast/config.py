"""Settings shared by the whole project: paths, data sources and status names.

Everything that more than one file needs lives here, so it is written once.
If Paris renames a dataset or a status, this is the only file to change.
"""

from pathlib import Path

# Paths
PROJECT = Path(__file__).resolve().parents[2]  # the repository root
SCHEMA_FILE = PROJECT / "sql" / "schema.sql"
MODELS_DIR = PROJECT / "models"

# Paris open data: live status and static description of every Belib' point
PARIS_DATASETS = "https://opendata.paris.fr/api/explore/v2.1/catalog/datasets/"
LIVE_URL = (
    PARIS_DATASETS
    + "belib-points-de-recharge-pour-vehicules-electriques-disponibilite-temps-reel/"
    + "exports/json"
)
STATIC_URL = (
    PARIS_DATASETS
    + "belib-points-de-recharge-pour-vehicules-electriques-donnees-statiques/"
    + "exports/json"
)

# Status names used by the Paris API
FREE = "Disponible"
BUSY = "Occupé (en charge)"

# Time zone for everything shown to drivers (hours of the day, weekdays)
TZ = "Europe/Paris"
