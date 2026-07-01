from flask import Blueprint, jsonify, request

from auth import require_auth
from extensions import db
from models import Property, Zone
from services.geometry import polygon_acreage
from services.zone_validation import ValidationError, validate_zone_payload

zones_bp = Blueprint("zones", __name__)


def _get_property_or_404(property_id):
    return Property.query.get_or_404(property_id)


@zones_bp.get("/<int:property_id>/zones")
@require_auth
def list_zones(property_id):
    _get_property_or_404(property_id)
    zones = Zone.query.filter_by(property_id=property_id).order_by(Zone.id).all()
    return jsonify([z.to_dict() for z in zones])


@zones_bp.post("/<int:property_id>/zones")
@require_auth
def create_zone(property_id):
    _get_property_or_404(property_id)
    data = request.get_json(silent=True) or {}
    try:
        fields = validate_zone_payload(data, partial=False)
    except ValidationError as e:
        return jsonify({"error": e.message}), e.status
    zone = Zone(property_id=property_id, **fields)
    db.session.add(zone)
    db.session.commit()
    return jsonify(zone.to_dict()), 201


@zones_bp.put("/<int:property_id>/zones/<int:zone_id>")
@require_auth
def update_zone(property_id, zone_id):
    _get_property_or_404(property_id)
    zone = Zone.query.filter_by(id=zone_id, property_id=property_id).first_or_404()
    data = request.get_json(silent=True) or {}
    try:
        fields = validate_zone_payload(data, partial=True)
    except ValidationError as e:
        return jsonify({"error": e.message}), e.status
    for k, v in fields.items():
        setattr(zone, k, v)
    db.session.commit()
    return jsonify(zone.to_dict())


@zones_bp.delete("/<int:property_id>/zones/<int:zone_id>")
@require_auth
def delete_zone(property_id, zone_id):
    _get_property_or_404(property_id)
    zone = Zone.query.filter_by(id=zone_id, property_id=property_id).first_or_404()
    db.session.delete(zone)
    db.session.commit()
    return jsonify({"deleted": zone_id})


@zones_bp.get("/<int:property_id>/zones/summary")
@require_auth
def zones_summary(property_id):
    _get_property_or_404(property_id)
    zones = Zone.query.filter_by(property_id=property_id).all()
    total_acreage = 0.0
    total_mowers = 0
    understaffed = 0
    for z in zones:
        acreage = z.acreage
        total_acreage += acreage
        total_mowers += z.mower_count
        if acreage > (z.mower_count * 2):
            understaffed += 1
    return jsonify(
        {
            "total_zones": len(zones),
            "total_acreage": round(total_acreage, 3),
            "total_mowers": total_mowers,
            "understaffed_count": understaffed,
        }
    )


@zones_bp.get("/<int:property_id>/zones/export")
@require_auth
def export_zones(property_id):
    _get_property_or_404(property_id)
    zones = Zone.query.filter_by(property_id=property_id).order_by(Zone.id).all()
    fc = {
        "type": "FeatureCollection",
        "features": [z.to_feature() for z in zones],
    }
    return jsonify(fc)


@zones_bp.post("/<int:property_id>/zones/import")
@require_auth
def import_zones(property_id):
    _get_property_or_404(property_id)
    data = request.get_json(silent=True) or {}
    if data.get("type") != "FeatureCollection" or not isinstance(
        data.get("features"), list
    ):
        return jsonify({"error": "Body must be a GeoJSON FeatureCollection."}), 400

    created = []
    errors = []
    for i, feature in enumerate(data["features"]):
        if not isinstance(feature, dict) or feature.get("type") != "Feature":
            errors.append(f"Feature {i}: not a valid GeoJSON Feature.")
            continue
        geom = feature.get("geometry") or {}
        if geom.get("type") not in ("Polygon", "MultiPolygon"):
            errors.append(f"Feature {i}: only Polygon geometry is supported.")
            continue
        props = feature.get("properties") or {}
        payload = {
            "name": props.get("name") or f"Imported zone {i + 1}",
            "zone_type": props.get("zone_type") if props.get("zone_type") in
            ("Fairway", "Rough", "Perimeter", "Exclusion") else "Rough",
            "mower_count": props.get("mower_count") or 1,
            "status": props.get("status") if props.get("status") in ("Active", "Inactive") else "Active",
            "geometry": geom,
        }
        try:
            fields = validate_zone_payload(payload, partial=False)
        except ValidationError as e:
            errors.append(f"Feature {i}: {e.message}")
            continue
        zone = Zone(property_id=property_id, **fields)
        db.session.add(zone)
        created.append(zone)

    if not created and errors:
        return jsonify({"error": "No valid features imported.", "details": errors}), 400

    db.session.commit()
    return jsonify(
        {
            "imported": len(created),
            "errors": errors,
            "zones": [z.to_dict() for z in created],
        }
    ), 201
