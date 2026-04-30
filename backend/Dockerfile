FROM python:3.11-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1

WORKDIR /app

# System deps needed by Pillow/etc.
RUN apt-get update \
 && apt-get install -y --no-install-recommends \
        build-essential \
        curl \
        libjpeg-dev \
        zlib1g-dev \
 && rm -rf /var/lib/apt/lists/*

COPY requirements.txt ./
RUN pip install --extra-index-url https://d33sy5i8bnduwe.cloudfront.net/simple/ -r requirements.txt

COPY . .

# Backend listens on 0.0.0.0:8001 — map with -p 8001:8001 or behind a
# reverse proxy (nginx, Traefik, Cloud Run, Railway, Render, …).
EXPOSE 8001

# Simple healthcheck
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
    CMD curl -f http://localhost:8001/api/ || exit 1

CMD ["uvicorn", "server:app", "--host", "0.0.0.0", "--port", "8001", "--workers", "2"]
