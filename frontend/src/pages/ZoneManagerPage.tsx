import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import {
  apiError,
  createZone,
  deleteZone,
  exportZones,
  getProperty,
  importZones,
  listZones,
  updateZone,
  zonesSummary,
} from "../api";
import ZoneMap, { type MapMode } from "../components/ZoneMap";
import { mowersNeeded, polygonAcreage } from "../geo";
import type {
  GeoJSONFeatureCollection,
  PolygonGeometry,
  Property,
  Zone,
  ZoneStatus,
  ZoneType,
  ZoneSummary,
} from "../types";

const ZONE_TYPES: ZoneType[] = ["Fairway", "Rough", "Perimeter", "Exclusion"];
const ZONE_STATUSES: ZoneStatus[] = ["Active", "Inactive"];

interface ZoneForm {
  name: string;
  zone_type: ZoneType;
  mower_count: number;
  status: ZoneStatus;
}

const EMPTY_FORM: ZoneForm = {
  name: "",
  zone_type: "Fairway",
  mower_count: 1,
  status: "Active",
};

export default function ZoneManagerPage() {
  const { id } = useParams();
  const propertyId = Number(id);

  const [property, setProperty] = useState<Property | null>(null);
  const [zones, setZones] = useState<Zone[]>([]);
  const [summary, setSummary] = useState<ZoneSummary | null>(null);
  const [selectedZoneId, setSelectedZoneId] = useState<number | null>(null);
  const [mode, setMode] = useState<MapMode>("view");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  // Zone form state (used for both draw-new and edit-metadata).
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState<ZoneForm>(EMPTY_FORM);
  const [pendingGeometry, setPendingGeometry] = useState<PolygonGeometry | null>(
    null
  );
  const [editingZone, setEditingZone] = useState<Zone | null>(null);

  const fileInput = useRef<HTMLInputElement>(null);

  // The property name is treated as a place name: when a property has no zones
  // yet, geocode its name and fly the map there so you can draw in the right
  // spot. If zones already exist, zoom-to-extent (in ZoneMap) takes over.
  const [flyTo, setFlyTo] = useState<[number, number] | null>(null);

  const refresh = useCallback(async () => {
    try {
      const [z, s] = await Promise.all([
        listZones(propertyId),
        zonesSummary(propertyId),
      ]);
      setZones(z);
      setSummary(s);
    } catch (err) {
      setError(apiError(err));
    }
  }, [propertyId]);

  useEffect(() => {
    getProperty(propertyId)
      .then(setProperty)
      .catch((err) => setError(apiError(err)));
    refresh();
  }, [propertyId, refresh]);

  // Geocode the property name and fly there when there are no zones to fit yet.
  useEffect(() => {
    if (!property || zones.length > 0) return;
    let cancelled = false;
    (async () => {
      try {
        const url =
          "https://nominatim.openstreetmap.org/search?format=json&limit=1&q=" +
          encodeURIComponent(property.name);
        const res = await fetch(url, { headers: { Accept: "application/json" } });
        const results = (await res.json()) as Array<{ lat: string; lon: string }>;
        if (!cancelled && results.length) {
          setFlyTo([parseFloat(results[0].lon), parseFloat(results[0].lat)]);
        }
      } catch {
        /* geocoding is best-effort; fall back to the default map view */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [property, zones.length]);

  // --- Draw new zone: geometry captured, then collect metadata ---
  const onDrawComplete = (geometry: PolygonGeometry) => {
    setPendingGeometry(geometry);
    setEditingZone(null);
    setForm(EMPTY_FORM);
    setShowForm(true);
    setMode("view");
  };

  // --- Modify boundary of existing zone -> persist immediately ---
  const onModify = async (zoneId: number, geometry: PolygonGeometry) => {
    setError("");
    try {
      await updateZone(propertyId, zoneId, { geometry });
      setNotice("Zone boundary saved.");
      refresh();
    } catch (err) {
      setError(apiError(err));
    }
  };

  async function submitForm(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    try {
      if (editingZone) {
        await updateZone(propertyId, editingZone.id, form);
      } else if (pendingGeometry) {
        await createZone(propertyId, { ...form, geometry: pendingGeometry });
      }
      setShowForm(false);
      setPendingGeometry(null);
      setEditingZone(null);
      refresh();
    } catch (err) {
      // Surfaces the backend message inline (TER-S02).
      setError(apiError(err));
    }
  }

  function editZoneMeta(zone: Zone) {
    setEditingZone(zone);
    setPendingGeometry(null);
    setForm({
      name: zone.name,
      zone_type: zone.zone_type,
      mower_count: zone.mower_count,
      status: zone.status,
    });
    setShowForm(true);
  }

  async function onDeleteZone(zone: Zone) {
    if (!confirm(`Delete zone "${zone.name}"?`)) return;
    try {
      await deleteZone(propertyId, zone.id);
      refresh();
    } catch (err) {
      setError(apiError(err));
    }
  }

  async function onExport() {
    try {
      const fc = await exportZones(propertyId);
      const blob = new Blob([JSON.stringify(fc, null, 2)], {
        type: "application/geo+json",
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `property-${propertyId}-zones.geojson`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(apiError(err));
    }
  }

  async function onImportFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setError("");
    setNotice("");
    try {
      const text = await file.text();
      const fc = JSON.parse(text) as GeoJSONFeatureCollection;
      const res = await importZones(propertyId, fc);
      setNotice(
        `Imported ${res.imported} zone(s).` +
          (res.errors.length ? ` ${res.errors.length} skipped.` : "")
      );
      refresh();
    } catch (err) {
      setError(apiError(err, "Could not parse GeoJSON file."));
    } finally {
      if (fileInput.current) fileInput.current.value = "";
    }
  }

  return (
    <div className="h-full flex flex-col">
      <header className="bg-white border-b px-6 py-3 flex items-center justify-between">
        <div>
          <Link to="/" className="text-sm text-emerald-700 hover:underline">
            ← Properties
          </Link>
          <h1 className="text-lg font-bold text-slate-800">
            {property?.name ?? "Loading…"}
          </h1>
        </div>
        <div className="flex flex-wrap gap-2 text-sm items-center">
          <button
            onClick={() => setMode(mode === "draw" ? "view" : "draw")}
            className={`rounded px-3 py-1.5 font-medium ${
              mode === "draw"
                ? "bg-emerald-600 text-white"
                : "border hover:bg-slate-100"
            }`}
          >
            {mode === "draw" ? "Drawing… (click map)" : "Draw Zone"}
          </button>
          <button
            onClick={() => setMode(mode === "edit" ? "view" : "edit")}
            className={`rounded px-3 py-1.5 font-medium ${
              mode === "edit"
                ? "bg-amber-500 text-white"
                : "border hover:bg-slate-100"
            }`}
          >
            {mode === "edit" ? "Editing boundaries…" : "Edit Boundaries"}
          </button>
          <button
            onClick={() => fileInput.current?.click()}
            className="border rounded px-3 py-1.5 hover:bg-slate-100"
          >
            Import GeoJSON
          </button>
          <button
            onClick={onExport}
            className="border rounded px-3 py-1.5 hover:bg-slate-100"
          >
            Export GeoJSON
          </button>
          <input
            ref={fileInput}
            type="file"
            accept=".geojson,.json,application/geo+json"
            onChange={onImportFile}
            className="hidden"
          />
        </div>
      </header>

      <div className="flex-1 flex min-h-0">
        {/* Sidebar */}
        <aside className="w-80 bg-white border-r flex flex-col">
          <div className="p-4 border-b bg-slate-50">
            <h2 className="font-semibold text-slate-700">Zone Summary</h2>
            {summary && (
              <div className="grid grid-cols-2 gap-2 mt-2 text-sm">
                <Stat label="Zones" value={summary.total_zones} />
                <Stat
                  label="Acreage"
                  value={summary.total_acreage.toFixed(1)}
                />
                <Stat label="Mowers" value={summary.total_mowers} />
                <Stat
                  label="Understaffed"
                  value={summary.understaffed_count}
                  warn={summary.understaffed_count > 0}
                />
              </div>
            )}
          </div>

          <div className="flex-1 overflow-y-auto divide-y">
            {zones.length === 0 && (
              <div className="p-4 text-sm text-slate-400">
                No zones yet. Draw one on the map or import a GeoJSON file.
              </div>
            )}
            {zones.map((z) => (
              <div
                key={z.id}
                onClick={() => setSelectedZoneId(z.id)}
                className={`p-3 cursor-pointer ${
                  selectedZoneId === z.id ? "bg-emerald-50" : "hover:bg-slate-50"
                } ${z.understaffed ? "border-l-4 border-red-500" : ""}`}
              >
                <div className="flex items-center justify-between">
                  <span className="font-medium text-slate-800">
                    {z.understaffed && (
                      <span title="Understaffed">⚠️ </span>
                    )}
                    {z.name}
                  </span>
                  <span className="text-xs text-slate-400">{z.zone_type}</span>
                </div>
                <div className="text-xs text-slate-500 mt-1">
                  {z.acreage.toFixed(2)} acres · {z.mower_count} mower
                  {z.mower_count === 1 ? "" : "s"} ·{" "}
                  <span
                    className={
                      z.status === "Active"
                        ? "text-emerald-600"
                        : "text-slate-400"
                    }
                  >
                    {z.status}
                  </span>
                </div>
                {z.understaffed && (
                  <div className="text-xs text-red-600 mt-1">
                    Understaffed — needs {mowersNeeded(z.acreage)} mowers for{" "}
                    {z.acreage.toFixed(1)} acres (has {z.mower_count}).
                  </div>
                )}
                <div className="flex gap-2 mt-2">
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      editZoneMeta(z);
                    }}
                    className="text-xs border rounded px-2 py-0.5 hover:bg-slate-100"
                  >
                    Edit
                  </button>
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      onDeleteZone(z);
                    }}
                    className="text-xs border border-red-200 text-red-600 rounded px-2 py-0.5 hover:bg-red-50"
                  >
                    Delete
                  </button>
                </div>
              </div>
            ))}
          </div>
        </aside>

        {/* Map + messages */}
        <div className="flex-1 relative min-h-0">
          {(error || notice) && (
            <div className="absolute top-3 left-1/2 -translate-x-1/2 z-10 max-w-md">
              {error && (
                <div className="bg-red-50 border border-red-200 text-red-700 text-sm rounded px-3 py-2 shadow">
                  {error}
                </div>
              )}
              {notice && !error && (
                <div className="bg-emerald-50 border border-emerald-200 text-emerald-700 text-sm rounded px-3 py-2 shadow">
                  {notice}
                </div>
              )}
            </div>
          )}
          <ZoneMap
            zones={zones}
            mode={mode}
            selectedZoneId={selectedZoneId}
            flyTo={flyTo}
            onDrawComplete={onDrawComplete}
            onModify={onModify}
            onSelectZone={setSelectedZoneId}
          />
        </div>
      </div>

      {/* Zone metadata form */}
      {showForm && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center p-4 z-20">
          <form
            onSubmit={submitForm}
            className="bg-white rounded-lg p-6 w-full max-w-md space-y-3"
          >
            <h2 className="text-lg font-bold">
              {editingZone ? "Edit Zone" : "New Zone"}
            </h2>
            {error && (
              <div className="bg-red-50 border border-red-200 text-red-700 text-sm rounded px-3 py-2">
                {error}
              </div>
            )}
            <label className="block text-sm">
              <span className="text-slate-600">Name</span>
              <input
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                required
                className="mt-1 w-full border border-slate-300 rounded px-3 py-2"
              />
            </label>
            <label className="block text-sm">
              <span className="text-slate-600">Zone type</span>
              <select
                value={form.zone_type}
                onChange={(e) =>
                  setForm({ ...form, zone_type: e.target.value as ZoneType })
                }
                className="mt-1 w-full border border-slate-300 rounded px-3 py-2"
              >
                {ZONE_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </label>
            <label className="block text-sm">
              <span className="text-slate-600">Mower count</span>
              <input
                type="number"
                min="0"
                value={form.mower_count}
                onChange={(e) =>
                  setForm({ ...form, mower_count: Number(e.target.value) })
                }
                className="mt-1 w-full border border-slate-300 rounded px-3 py-2"
              />
            </label>
            {(() => {
              const acreage = editingZone
                ? editingZone.acreage
                : polygonAcreage(pendingGeometry);
              const need = mowersNeeded(acreage);
              const short = form.mower_count > 0 && form.mower_count < need;
              return (
                <div
                  className={`text-xs rounded px-3 py-2 ${
                    short
                      ? "bg-red-50 text-red-700 border border-red-200"
                      : "bg-slate-50 text-slate-600 border"
                  }`}
                >
                  This zone is <b>{acreage.toFixed(2)} acres</b> → needs{" "}
                  <b>{need} mower{need === 1 ? "" : "s"}</b> (1 per 2 acres).{" "}
                  {form.mower_count === 0
                    ? ""
                    : short
                    ? `${form.mower_count} assigned — understaffed.`
                    : `${form.mower_count} assigned — adequately staffed.`}
                </div>
              );
            })()}
            <label className="block text-sm">
              <span className="text-slate-600">Status</span>
              <select
                value={form.status}
                onChange={(e) =>
                  setForm({ ...form, status: e.target.value as ZoneStatus })
                }
                className="mt-1 w-full border border-slate-300 rounded px-3 py-2"
              >
                {ZONE_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </label>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => {
                  setShowForm(false);
                  setPendingGeometry(null);
                  setEditingZone(null);
                  setError("");
                }}
                className="border rounded px-4 py-2"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="bg-emerald-600 hover:bg-emerald-700 text-white rounded px-4 py-2"
              >
                Save
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

function Stat({
  label,
  value,
  warn,
}: {
  label: string;
  value: number | string;
  warn?: boolean;
}) {
  return (
    <div
      className={`rounded px-2 py-1 ${
        warn ? "bg-red-100 text-red-700" : "bg-white border"
      }`}
    >
      <div className="text-xs text-slate-500">{label}</div>
      <div className="font-semibold">{value}</div>
    </div>
  );
}
