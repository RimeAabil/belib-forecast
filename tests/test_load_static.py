"""Tests for the static-data loader: turning raw records into clean rows."""

from belib_forecast.ingest.load_static import as_bool, to_rows

RECORD = {
    "id_pdc_local": "FR*V75*EPX16*40*3*1",
    "id_station_local": "FR*V75*PPX16*40",
    "puissance_nominale": "50",
    "prise_type_2": "True",
    "prise_type_combo_ccs": "true",
    "prise_type_chademo": "FALSE",
    "prise_type_3": "False",
    "prise_type_ef": "",
    "station_deux_roues": "False",
    "accessibilite_pmr": "Accessibilité Inconnue",
    "date_mise_en_service": "2026-10-15T08:34:24+00:00",
    "date_maj": "2026-10-06",
}


def test_booleans_stored_as_text_are_parsed():
    assert as_bool("True") is True
    assert as_bool("true") is True
    assert as_bool("FALSE") is False
    assert as_bool("") is None
    assert as_bool(None) is None


def test_record_becomes_a_clean_row():
    (row,) = to_rows([RECORD])
    assert row["id_pdc"] == "FR*V75*EPX16*40*3*1"
    assert row["power_kw"] == 50.0
    assert row["has_type2"] is True
    assert row["has_ccs"] is True
    assert row["has_chademo"] is False
    assert row["has_domestic"] is None  # empty value: unknown
    assert row["two_wheelers"] is False


def test_records_without_identifier_are_skipped():
    assert to_rows([{**RECORD, "id_pdc_local": None}]) == []
