export type PropertyType =
  | "Golf Course"
  | "Airport"
  | "Corporate Campus"
  | "Other";

export type ZoneType = "Fairway" | "Rough" | "Perimeter" | "Exclusion";
export type ZoneStatus = "Active" | "Inactive";

export interface Property {
  id: number;
  name: string;
  type: PropertyType;
  total_acreage: number;
  notes: string;
  created_at: string | null;
}

export interface PolygonGeometry {
  type: "Polygon" | "MultiPolygon";
  coordinates: number[][][] | number[][][][];
}

export interface Zone {
  id: number;
  property_id: number;
  name: string;
  zone_type: ZoneType;
  mower_count: number;
  status: ZoneStatus;
  geometry: PolygonGeometry;
  acreage: number;
  understaffed: boolean;
}

export interface ZoneSummary {
  total_zones: number;
  total_acreage: number;
  total_mowers: number;
  understaffed_count: number;
}

export interface GeoJSONFeatureCollection {
  type: "FeatureCollection";
  features: unknown[];
}
