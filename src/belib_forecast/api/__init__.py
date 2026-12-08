"""The web API. `app` is re-exported so `uvicorn belib_forecast.api:app` works."""

from belib_forecast.api.main import app

__all__ = ["app"]
