"""Pytest tests for two Flask endpoints (TER-S02 validation + summary).

Run inside Docker:  docker compose exec backend pytest -q
Uses an in-app SQLite-free path is not allowed (Postgres required), so these
tests run against the configured Postgres via the app factory.
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import pytest

from app import create_app
from config import Config
from extensions import db
from models import Property


@pytest.fixture
def client():
    app = create_app(Config)
    app.config["TESTING"] = True
    with app.app_context():
        db.create_all()
    with app.test_client() as c:
        yield c


def _auth(client):
    email = "pytest_user@velocity.io"
    client.post("/auth/signup", json={"email": email, "password": "secret123"})
    resp = client.post("/auth/login", json={"email": email, "password": "secret123"})
    token = resp.get_json()["token"]
    return {"Authorization": f"Bearer {token}"}


def _make_property(client, headers):
    resp = client.post(
        "/properties",
        json={"name": "Test Prop", "type": "Golf Course", "total_acreage": 50},
        headers=headers,
    )
    return resp.get_json()["id"]


SQUARE = {
    "type": "Polygon",
    "coordinates": [
        [[77.59, 12.97], [77.60, 12.97], [77.60, 12.96], [77.59, 12.96], [77.59, 12.97]]
    ],
}


def test_zero_mowers_rejected(client):
    headers = _auth(client)
    pid = _make_property(client, headers)
    resp = client.post(
        f"/properties/{pid}/zones",
        json={"name": "Z", "zone_type": "Fairway", "mower_count": 0, "geometry": SQUARE},
        headers=headers,
    )
    assert resp.status_code == 400
    assert resp.get_json()["error"] == "A zone must have at least one assigned mower."


def test_summary_counts_understaffed(client):
    headers = _auth(client)
    pid = _make_property(client, headers)
    client.post(
        f"/properties/{pid}/zones",
        json={"name": "Big", "zone_type": "Rough", "mower_count": 1, "geometry": SQUARE},
        headers=headers,
    )
    resp = client.get(f"/properties/{pid}/zones/summary", headers=headers)
    assert resp.status_code == 200
    body = resp.get_json()
    assert body["total_zones"] == 1
    assert body["total_mowers"] == 1
    # The square is ~250 acres >> 1 mower * 2, so it must be understaffed.
    assert body["understaffed_count"] == 1
