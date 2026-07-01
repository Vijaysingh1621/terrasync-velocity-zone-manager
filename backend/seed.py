"""Seed one demo property with 3 pre-drawn zones on first boot.

Idempotent: does nothing if a demo property already exists.
"""
from app import create_app
from auth import hash_password
from extensions import db
from models import Property, User, Zone


def _poly(coords):
    return {"type": "Polygon", "coordinates": [coords]}


# Three zones around a plausible golf course near Bengaluru.
DEMO_ZONES = [
    {
        "name": "North Fairway",
        "zone_type": "Fairway",
        "mower_count": 12,  # adequately staffed (~21 acres)
        "status": "Active",
        "geometry": _poly(
            [
                [77.5940, 12.9720],
                [77.5975, 12.9720],
                [77.5975, 12.9700],
                [77.5940, 12.9700],
                [77.5940, 12.9720],
            ]
        ),
    },
    {
        "name": "East Rough",
        "zone_type": "Rough",
        "mower_count": 1,  # intentionally understaffed for demo
        "status": "Active",
        "geometry": _poly(
            [
                [77.5980, 12.9720],
                [77.6020, 12.9720],
                [77.6020, 12.9695],
                [77.5980, 12.9695],
                [77.5980, 12.9720],
            ]
        ),
    },
    {
        "name": "South Perimeter",
        "zone_type": "Perimeter",
        "mower_count": 14,  # adequately staffed (~27 acres)
        "status": "Inactive",
        "geometry": _poly(
            [
                [77.5945, 12.9695],
                [77.5990, 12.9695],
                [77.5990, 12.9675],
                [77.5945, 12.9675],
                [77.5945, 12.9695],
            ]
        ),
    },
]


def seed():
    app = create_app()
    with app.app_context():
        db.create_all()

        if not User.query.filter_by(email="demo@velocity.io").first():
            db.session.add(
                User(email="demo@velocity.io", password_hash=hash_password("demo123"))
            )

        if Property.query.filter_by(name="Bengaluru Golf Club").first():
            db.session.commit()
            print("Demo data already present; skipping.")
            return

        prop = Property(
            name="Bengaluru Golf Club",
            type="Golf Course",
            total_acreage=120,
            notes="Demo property seeded on first boot.",
        )
        db.session.add(prop)
        db.session.flush()

        for z in DEMO_ZONES:
            db.session.add(Zone(property_id=prop.id, **z))

        db.session.commit()
        print("Seeded demo property with 3 zones.")


if __name__ == "__main__":
    seed()
