import type { PolygonGeometry } from "./types";

const EARTH_RADIUS_M = 6378137.0;
const SQ_METERS_PER_ACRE = 4046.8564224;

// Client-side mirror of backend services/geometry.py so the zone form can show
// live coverage feedback before the polygon is saved. The backend value remains
// the source of truth for the persisted `understaffed` flag.
function ringAreaSqMeters(ring: number[][]): number {
  if (ring.length < 4) return 0;
  const lat0 = ring.reduce((s, p) => s + p[1], 0) / ring.length;
  const cosLat0 = Math.cos((lat0 * Math.PI) / 180);
  const pts = ring.map((p) => [
    ((p[0] * Math.PI) / 180) * EARTH_RADIUS_M * cosLat0,
    ((p[1] * Math.PI) / 180) * EARTH_RADIUS_M,
  ]);
  let area = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    area += pts[i][0] * pts[i + 1][1] - pts[i + 1][0] * pts[i][1];
  }
  return Math.abs(area) / 2;
}

export function polygonAcreage(geometry: PolygonGeometry | null): number {
  if (!geometry || !geometry.coordinates) return 0;
  let sqm = 0;
  if (geometry.type === "Polygon") {
    const rings = geometry.coordinates as number[][][];
    if (rings[0]) sqm += ringAreaSqMeters(rings[0]);
    for (let i = 1; i < rings.length; i++) sqm -= ringAreaSqMeters(rings[i]);
  } else if (geometry.type === "MultiPolygon") {
    for (const poly of geometry.coordinates as number[][][][]) {
      if (poly[0]) sqm += ringAreaSqMeters(poly[0]);
      for (let i = 1; i < poly.length; i++) sqm -= ringAreaSqMeters(poly[i]);
    }
  }
  return Math.max(sqm, 0) / SQ_METERS_PER_ACRE;
}

/** Mowers required to cover an area at 1 mower per 2 acres. */
export function mowersNeeded(acreage: number): number {
  return Math.max(1, Math.ceil(acreage / 2));
}
