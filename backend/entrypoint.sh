#!/bin/sh
set -e

echo "Waiting for Postgres..."
python - <<'PY'
import os, time
import psycopg2
url = os.environ.get("DATABASE_URL", "postgresql://velocity:velocity@postgres:5432/velocity")
for i in range(30):
    try:
        psycopg2.connect(url).close()
        print("Postgres is ready.")
        break
    except Exception as e:
        print(f"  ...not ready ({i}): {e}")
        time.sleep(2)
else:
    raise SystemExit("Postgres never became ready")
PY

echo "Seeding database..."
python seed.py

echo "Starting Gunicorn..."
exec gunicorn --bind 0.0.0.0:5000 --workers 2 --timeout 120 "app:app"
