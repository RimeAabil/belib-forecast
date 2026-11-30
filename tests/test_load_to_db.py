"""Tests for the loader helpers that don't need a database."""

from belib_forecast.load_to_db import none_if_empty


def test_empty_csv_values_become_null():
    assert none_if_empty("") is None
    assert none_if_empty(None) is None


def test_real_values_are_kept():
    assert none_if_empty("48.87") == "48.87"
    assert none_if_empty("0") == "0"  # "0" is a value, not a missing one
