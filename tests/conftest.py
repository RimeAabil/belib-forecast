"""Shared test data: a tiny, fake version of the Paris API response."""

import pytest


@pytest.fixture
def fake_records():
    """Three charging points: two at one station, one without a location."""
    return [
        {
            "id_pdc": "FR*V75*B*01*2",
            "statut_pdc": "Occupé (en charge)",
            "last_updated": "2026-11-28T10:05:00+00:00",
            "adresse_station": "1 Rue Test 75008 Paris",
            "arrondissement": "08e Arrondissement",
            "code_insee_commune": "75056",
            "coordonneesxy": {"lat": 48.87, "lon": 2.32},
        },
        {
            "id_pdc": "FR*V75*B*01*1",
            "statut_pdc": "Disponible",
            "last_updated": "2026-11-28T10:00:00+00:00",
            "adresse_station": "1 Rue Test 75008 Paris",
            "arrondissement": "08e Arrondissement",
            "code_insee_commune": "75056",
            "coordonneesxy": {"lat": 48.87, "lon": 2.32},
        },
        {
            "id_pdc": "FR*V75*A*99*1",
            "statut_pdc": "Mise en service planifiée",
            "last_updated": "2026-11-01T00:00:00+00:00",
            "adresse_station": None,
            "arrondissement": None,
            "code_insee_commune": None,
            "coordonneesxy": None,
        },
    ]
