"""Shared zone validation — used by BOTH create and update endpoints (TER-S02).

Not duplicated across route handlers: both POST and PUT call validate_zone_payload.
"""
from models import ZONE_TYPES, ZONE_STATUSES


class ValidationError(Exception):
    def __init__(self, message, status=400):
        super().__init__(message)
        self.message = message
        self.status = status


def _is_polygon_geometry(geom):
    return (
        isinstance(geom, dict)
        and geom.get("type") in ("Polygon", "MultiPolygon")
        and isinstance(geom.get("coordinates"), list)
        and len(geom["coordinates"]) > 0
    )


def validate_zone_payload(data, partial=False):
    """Validate + normalise a zone payload.

    partial=True allows missing keys (PUT with a subset). Returns a dict of the
    validated fields that were present.
    """
    if not isinstance(data, dict):
        raise ValidationError("Request body must be a JSON object.")

    out = {}

    if "mower_count" in data or not partial:
        raw = data.get("mower_count")
        try:
            mower_count = int(raw)
        except (TypeError, ValueError):
            raise ValidationError("mower_count must be an integer.")
        if mower_count == 0:
            raise ValidationError("A zone must have at least one assigned mower.")
        if mower_count < 0:
            raise ValidationError("mower_count cannot be negative.")
        out["mower_count"] = mower_count

    if "name" in data or not partial:
        name = (data.get("name") or "").strip()
        if not name:
            raise ValidationError("Zone name is required.")
        out["name"] = name

    if "zone_type" in data or not partial:
        zone_type = data.get("zone_type")
        if zone_type not in ZONE_TYPES:
            raise ValidationError(
                f"zone_type must be one of: {', '.join(ZONE_TYPES)}."
            )
        out["zone_type"] = zone_type

    if "status" in data or not partial:
        status = data.get("status", "Active")
        if status not in ZONE_STATUSES:
            raise ValidationError(
                f"status must be one of: {', '.join(ZONE_STATUSES)}."
            )
        out["status"] = status

    if "geometry" in data or not partial:
        geometry = data.get("geometry")
        if not _is_polygon_geometry(geometry):
            raise ValidationError("geometry must be a valid GeoJSON Polygon.")
        out["geometry"] = geometry

    return out
