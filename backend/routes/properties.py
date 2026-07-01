from flask import Blueprint, jsonify, request

from auth import require_auth
from extensions import db
from models import Property, PROPERTY_TYPES

properties_bp = Blueprint("properties", __name__)


def _validate_property(data, partial=False):
    out = {}
    if "name" in data or not partial:
        name = (data.get("name") or "").strip()
        if not name:
            return None, "Property name is required."
        out["name"] = name
    if "type" in data or not partial:
        ptype = data.get("type")
        if ptype not in PROPERTY_TYPES:
            return None, f"type must be one of: {', '.join(PROPERTY_TYPES)}."
        out["type"] = ptype
    if "total_acreage" in data or not partial:
        try:
            out["total_acreage"] = float(data.get("total_acreage") or 0)
        except (TypeError, ValueError):
            return None, "total_acreage must be a number."
    if "notes" in data:
        out["notes"] = data.get("notes") or ""
    return out, None


@properties_bp.get("")
@require_auth
def list_properties():
    q = Property.query
    search = (request.args.get("search") or "").strip()
    ptype = (request.args.get("type") or "").strip()
    if search:
        like = f"%{search}%"
        q = q.filter(db.or_(Property.name.ilike(like), Property.type.ilike(like)))
    if ptype:
        q = q.filter(Property.type == ptype)
    props = q.order_by(Property.created_at.desc()).all()
    return jsonify([p.to_dict() for p in props])


@properties_bp.post("")
@require_auth
def create_property():
    data = request.get_json(silent=True) or {}
    fields, err = _validate_property(data)
    if err:
        return jsonify({"error": err}), 400
    prop = Property(**fields)
    db.session.add(prop)
    db.session.commit()
    return jsonify(prop.to_dict()), 201


@properties_bp.get("/<int:property_id>")
@require_auth
def get_property(property_id):
    prop = Property.query.get_or_404(property_id)
    return jsonify(prop.to_dict())


@properties_bp.put("/<int:property_id>")
@require_auth
def update_property(property_id):
    prop = Property.query.get_or_404(property_id)
    data = request.get_json(silent=True) or {}
    fields, err = _validate_property(data, partial=True)
    if err:
        return jsonify({"error": err}), 400
    for k, v in fields.items():
        setattr(prop, k, v)
    db.session.commit()
    return jsonify(prop.to_dict())


@properties_bp.delete("/<int:property_id>")
@require_auth
def delete_property(property_id):
    prop = Property.query.get_or_404(property_id)
    db.session.delete(prop)
    db.session.commit()
    return jsonify({"deleted": property_id})
