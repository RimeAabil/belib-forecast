import pandas as pd
import requests

URL = (
    "https://opendata.paris.fr/api/explore/v2.1/catalog/datasets/"
    "belib-points-de-recharge-pour-vehicules-electriques-donnees-statiques/"
    "exports/json"
)

response = requests.get(URL, timeout=60)
response.raise_for_status()
df = pd.DataFrame(response.json())

print(f"{len(df):,} rows\n")
print("Columns:", list(df.columns), "\n")
print("Example row:")
print(df.iloc[0].to_dict(), "\n")

# Columns that look like power or connector information
for col in df.columns:
    if any(
        word in col.lower() for word in ["puiss", "prise", "type", "pdc", "recharge"]
    ):
        print(f"--- {col}")
        print(df[col].value_counts(dropna=False).head(15), "\n")


from pathlib import Path

static = df.dropna(subset=["id_pdc_local"]).rename(columns={"id_pdc_local": "id_pdc"})
static["puissance_nominale"] = pd.to_numeric(static["puissance_nominale"])

# 1. How well do the two datasets match?
points = pd.read_csv(Path.home() / "projects" / "belib-data" / "points.csv")
located = points.dropna(subset=["lat", "lon"])
matched = located["id_pdc"].isin(static["id_pdc"])
print(f"Located points with static info: {matched.sum():,} of {len(located):,}")
print("Examples without static info:", located.loc[~matched, "id_pdc"].head(5).tolist())
extra = ~static["id_pdc"].isin(points["id_pdc"])
print(f"Static points not in the live data: {extra.sum()}\n")

# 2. Power vs fast connectors
print("Power (kW) vs CCS connector:")
print(pd.crosstab(static["puissance_nominale"], static["prise_type_combo_ccs"]), "\n")

# 3. Does the official station ID match the address grouping?
per_address = static.groupby("adresse_station")["id_station_local"].nunique()
per_station = static.groupby("id_station_local")["adresse_station"].nunique()
print(f"Addresses with several station IDs: {(per_address > 1).sum()}")
print(f"Station IDs with several addresses: {(per_station > 1).sum()}")
print(f"Number of official stations: {static['id_station_local'].nunique()}")
