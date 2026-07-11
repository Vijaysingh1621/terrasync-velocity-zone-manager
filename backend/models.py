from datetime import datetime

from sqlalchemy.dialects.postgresql import JSONB

from extensions import db
from services.geometry import polygon_acreage

PROPERTY_TYPES = ("Golf Course", "Airport", "Corporate Campus", "Other")
ZONE_TYPES = ("Fairway", "Rough", "Perimeter", "Exclusion")
ZONE_STATUSES = ("Active", "Inactive")


class User(db.Model):
    __tablename__ = "users"

    id = db.Column(db.Integer, primary_key=True)
    email = db.Column(db.String(255), unique=True, nullable=False, index=True)
    password_hash = db.Column(db.String(255), nullable=False)
    created_at = db.Column(db.DateTime, default=datetime.utcnow)


class Property(db.Model):
    __tablename__ = "properties"

    id = db.Column(db.Integer, primary_key=True)
    name = db.Column(db.String(255), nullable=False)
    type = db.Column(db.String(50), nullable=False)
    total_acreage = db.Column(db.Float, nullable=False, default=0)
    notes = db.Column(db.Text, default="")
    created_at = db.Column(db.DateTime, default=datetime.utcnow)

    zones = db.relationship(
        "Zone", backref="property", cascade="all, delete-orphan", lazy="select"
    )

    def to_dict(self):
        return {
            "id": self.id,
            "name": self.name,
            "type": self.type,
            "total_acreage": self.total_acreage,
            "notes": self.notes or "",
            "created_at": self.created_at.isoformat() if self.created_at else None,
        }


class Zone(db.Model):
    __tablename__ = "zones"

    id = db.Column(db.Integer, primary_key=True)
    property_id = db.Column(
        db.Integer, db.ForeignKey("properties.id", ondelete="CASCADE"), nullable=False, index=True
    )
    name = db.Column(db.String(255), nullable=False)
    zone_type = db.Column(db.String(50), nullable=False)
    mower_count = db.Column(db.Integer, nullable=False, default=1)
    status = db.Column(db.String(20), nullable=False, default="Active")
    # GeoJSON Polygon geometry stored as JSONB (see README for justification)
    geometry = db.Column(JSONB, nullable=False)
    created_at = db.Column(db.DateTime, default=datetime.utcnow)

    @property
    def acreage(self):
        return polygon_acreage(self.geometry)

    @property
    def understaffed(self):
        # A zone is understaffed if acreage exceeds mower_count * 2 acres.
        return self.acreage > (self.mower_count * 2)

    def to_feature(self):
        """GeoJSON Feature representation, used for export."""
        return {
            "type": "Feature",
            "geometry": self.geometry,
            "properties": {
                "id": self.id,
                "name": self.name,
                "zone_type": self.zone_type,
                "mower_count": self.mower_count,
                "status": self.status,
            },
        }

    def to_dict(self):
        acreage = self.acreage
        return {
            "id": self.id,
            "property_id": self.property_id,
            "name": self.name,
            "zone_type": self.zone_type,
            "mower_count": self.mower_count,
            "status": self.status,
            "geometry": self.geometry,
            "acreage": round(acreage, 3),
            "understaffed": acreage > (self.mower_count * 2),
        }
