"""Geometry helpers.

Acreage is derived from the actual polygon geometry (GeoJSON lon/lat rings),
NOT from the Property.total_acreage field. We project lon/lat onto a local
equirectangular plane centred on the polygon and apply the shoelace formula.
This is accurate to well within a fraction of a percent for turf-property-sized
polygons and requires no PostGIS dependency.
"""
import math

EARTH_RADIUS_M = 6378137.0
SQ_METERS_PER_ACRE = 4046.8564224


def _ring_area_sq_meters(ring):
    if len(ring) < 4:
        return 0.0
    lat0 = sum(pt[1] for pt in ring) / len(ring)
    cos_lat0 = math.cos(math.radians(lat0))

    def project(pt):
        lon, lat = pt[0], pt[1]
        x = math.radians(lon) * EARTH_RADIUS_M * cos_lat0
        y = math.radians(lat) * EARTH_RADIUS_M
        return x, y

    pts = [project(p) for p in ring]
    area = 0.0
    for i in range(len(pts) - 1):
        x1, y1 = pts[i]
        x2, y2 = pts[i + 1]
        area += (x1 * y2) - (x2 * y1)
    return abs(area) / 2.0


def polygon_acreage(geometry):
    """Return acreage for a GeoJSON Polygon or MultiPolygon geometry."""
    if not geometry or "coordinates" not in geometry:
        return 0.0
    gtype = geometry.get("type")
    coords = geometry["coordinates"]
    total_sq_m = 0.0
    try:
        if gtype == "Polygon":
            rings = coords
            if rings:
                total_sq_m += _ring_area_sq_meters(rings[0])
                for hole in rings[1:]:
                    total_sq_m -= _ring_area_sq_meters(hole)
        elif gtype == "MultiPolygon":
            for poly in coords:
                if poly:
                    total_sq_m += _ring_area_sq_meters(poly[0])
                    for hole in poly[1:]:
                        total_sq_m -= _ring_area_sq_meters(hole)
        else:
            return 0.0
    except (TypeError, IndexError):
        return 0.0
    return max(total_sq_m, 0.0) / SQ_METERS_PER_ACRE
