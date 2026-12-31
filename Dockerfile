FROM python:3.12-slim

# Install uv by copying its binary from the official image
COPY --from=ghcr.io/astral-sh/uv:latest /uv /uvx /bin/

# LightGBM needs the OpenMP runtime, absent from the slim image
RUN apt-get update && apt-get install -y --no-install-recommends libgomp1 && rm -rf /var/lib/apt/lists/*

WORKDIR /app
ENV UV_COMPILE_BYTECODE=1 UV_LINK_MODE=copy

# 1. Dependencies first: this layer is cached as long as they don't change
COPY pyproject.toml uv.lock README.md ./
RUN uv sync --frozen --no-dev --no-install-project

# 2. Then the code
COPY src ./src
RUN uv sync --frozen --no-dev

EXPOSE 8000
CMD ["uv", "run", "--no-sync", "fastapi", "run", "src/belib_forecast/api/main.py", "--host", "0.0.0.0", "--port", "8000"]
