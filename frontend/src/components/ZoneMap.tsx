import { useEffect, useRef } from "react";
import Map from "ol/Map";
import View from "ol/View";
import TileLayer from "ol/layer/Tile";
import VectorLayer from "ol/layer/Vector";
import VectorSource from "ol/source/Vector";
import OSM from "ol/source/OSM";
import GeoJSON from "ol/format/GeoJSON";
import { Draw, Modify, Select } from "ol/interaction";
import { Fill, Stroke, Style, Text } from "ol/style";
import { fromLonLat } from "ol/proj";
import type Feature from "ol/Feature";
import type { Geometry } from "ol/geom";
import type { PolygonGeometry, Zone } from "../types";

export type MapMode = "view" | "draw" | "edit";

interface Props {
  zones: Zone[];
  mode: MapMode;
  selectedZoneId: number | null;
  flyTo: [number, number] | null; // [lon, lat] to animate the view to
  onDrawComplete: (geometry: PolygonGeometry) => void;
  onModify: (zoneId: number, geometry: PolygonGeometry) => void;
  onSelectZone: (zoneId: number | null) => void;
}

const geojson = new GeoJSON();
const DEFAULT_CENTER = fromLonLat([78.9629, 22.5937]); // India

function styleForZone(zone: Zone, selected: boolean): Style {
  const understaffed = zone.understaffed;
  const base = zone.status === "Inactive" ? "#94a3b8" : "#059669";
  const color = understaffed ? "#dc2626" : base;
  return new Style({
    fill: new Fill({
      color: understaffed
        ? "rgba(220,38,38,0.25)"
        : zone.status === "Inactive"
        ? "rgba(148,163,184,0.2)"
        : "rgba(5,150,105,0.2)",
    }),
    stroke: new Stroke({
      color,
      width: selected ? 4 : 2,
    }),
    text: new Text({
      text: `${understaffed ? "⚠ " : ""}${zone.name}`,
      font: "12px sans-serif",
      fill: new Fill({ color: "#1e293b" }),
      stroke: new Stroke({ color: "#fff", width: 3 }),
      overflow: true,
    }),
  });
}

export default function ZoneMap({
  zones,
  mode,
  selectedZoneId,
  flyTo,
  onDrawComplete,
  onModify,
  onSelectZone,
}: Props) {
  const mapDiv = useRef<HTMLDivElement>(null);
  const mapRef = useRef<Map | null>(null);
  const sourceRef = useRef<VectorSource | null>(null);
  const drawRef = useRef<Draw | null>(null);
  const modifyRef = useRef<Modify | null>(null);
  const selectRef = useRef<Select | null>(null);

  // Init map once.
  useEffect(() => {
    if (!mapDiv.current || mapRef.current) return;
    const source = new VectorSource();
    sourceRef.current = source;

    const vectorLayer = new VectorLayer({
      source,
      style: (feature) => {
        const zone = feature.get("zone") as Zone | undefined;
        if (!zone) return undefined;
        return styleForZone(zone, zone.id === selectedZoneId);
      },
    });

    const map = new Map({
      target: mapDiv.current,
      layers: [new TileLayer({ source: new OSM() }), vectorLayer],
      view: new View({ center: DEFAULT_CENTER, zoom: 5 }),
    });
    mapRef.current = map;

    const select = new Select({ layers: [vectorLayer] });
    select.on("select", (e) => {
      const f = e.selected[0];
      onSelectZone(f ? (f.get("zone") as Zone).id : null);
    });
    map.addInteraction(select);
    selectRef.current = select;

    return () => {
      map.setTarget(undefined);
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Sync zones into the vector source + zoom to extent.
  useEffect(() => {
    const source = sourceRef.current;
    const map = mapRef.current;
    if (!source || !map) return;

    source.clear();
    for (const zone of zones) {
      const feature = geojson.readFeature(
        { type: "Feature", geometry: zone.geometry, properties: {} },
        { featureProjection: "EPSG:3857", dataProjection: "EPSG:4326" }
      ) as Feature<Geometry>;
      feature.set("zone", zone);
      feature.setId(zone.id);
      source.addFeature(feature);
    }

    if (zones.length > 0) {
      const extent = source.getExtent();
      map.getView().fit(extent, { padding: [40, 40, 40, 40], maxZoom: 18 });
    } else {
      map.getView().setCenter(DEFAULT_CENTER);
      map.getView().setZoom(5);
    }
  }, [zones]);

  // Manage draw / modify interactions based on mode.
  useEffect(() => {
    const map = mapRef.current;
    const source = sourceRef.current;
    if (!map || !source) return;

    if (drawRef.current) {
      map.removeInteraction(drawRef.current);
      drawRef.current = null;
    }
    if (modifyRef.current) {
      map.removeInteraction(modifyRef.current);
      modifyRef.current = null;
    }
    if (selectRef.current) selectRef.current.setActive(mode === "view");

    if (mode === "draw") {
      const draw = new Draw({ source: undefined, type: "Polygon" });
      draw.on("drawend", (e) => {
        const geom = geojson.writeGeometryObject(e.feature.getGeometry()!, {
          featureProjection: "EPSG:3857",
          dataProjection: "EPSG:4326",
        }) as PolygonGeometry;
        onDrawComplete(geom);
      });
      map.addInteraction(draw);
      drawRef.current = draw;
    } else if (mode === "edit") {
      const modify = new Modify({ source });
      modify.on("modifyend", (e) => {
        const feature = e.features.item(0) as Feature<Geometry>;
        const zone = feature.get("zone") as Zone;
        const geom = geojson.writeGeometryObject(feature.getGeometry()!, {
          featureProjection: "EPSG:3857",
          dataProjection: "EPSG:4326",
        }) as PolygonGeometry;
        onModify(zone.id, geom);
      });
      map.addInteraction(modify);
      modifyRef.current = modify;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode]);

  // Fly the map to a searched location (from the location search box).
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !flyTo) return;
    map.getView().animate({
      center: fromLonLat(flyTo),
      zoom: 15,
      duration: 700,
    });
  }, [flyTo]);

  // Re-render styles when selection changes, and pan/zoom to the selected zone.
  useEffect(() => {
    const source = sourceRef.current;
    const map = mapRef.current;
    source?.changed();
    if (!source || !map || selectedZoneId == null) return;
    const feature = source.getFeatureById(selectedZoneId);
    const geom = feature?.getGeometry();
    if (geom) {
      map.getView().fit(geom.getExtent(), {
        padding: [60, 60, 60, 60],
        maxZoom: 19,
        duration: 500,
      });
    }
  }, [selectedZoneId, zones]);

  return <div ref={mapDiv} className="w-full h-full" />;
}
