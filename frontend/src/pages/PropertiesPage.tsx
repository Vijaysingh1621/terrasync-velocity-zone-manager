import { useEffect, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import {
  apiError,
  createProperty,
  deleteProperty,
  listProperties,
  updateProperty,
} from "../api";
import { useAuth } from "../context/AuthContext";
import type { Property, PropertyType } from "../types";

const PROPERTY_TYPES: PropertyType[] = [
  "Golf Course",
  "Airport",
  "Corporate Campus",
  "Other",
];

const EMPTY = {
  name: "",
  type: "Golf Course" as PropertyType,
  total_acreage: 0,
  notes: "",
};

export default function PropertiesPage() {
  const { email, logout } = useAuth();
  const [properties, setProperties] = useState<Property[]>([]);
  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState("");
  const [error, setError] = useState("");
  const [editing, setEditing] = useState<Property | null>(null);
  const [form, setForm] = useState(EMPTY);
  const [showForm, setShowForm] = useState(false);

  async function load() {
    try {
      setProperties(await listProperties(search, typeFilter));
    } catch (err) {
      setError(apiError(err));
    }
  }

  useEffect(() => {
    const t = setTimeout(load, 200);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search, typeFilter]);

  function openCreate() {
    setEditing(null);
    setForm(EMPTY);
    setShowForm(true);
  }

  function openEdit(p: Property) {
    setEditing(p);
    setForm({
      name: p.name,
      type: p.type,
      total_acreage: p.total_acreage,
      notes: p.notes,
    });
    setShowForm(true);
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError("");
    try {
      if (editing) {
        await updateProperty(editing.id, form);
      } else {
        await createProperty(form);
      }
      setShowForm(false);
      load();
    } catch (err) {
      setError(apiError(err));
    }
  }

  async function onDelete(p: Property) {
    if (!confirm(`Delete "${p.name}" and all its zones?`)) return;
    try {
      await deleteProperty(p.id);
      load();
    } catch (err) {
      setError(apiError(err));
    }
  }

  return (
    <div className="min-h-full bg-slate-100">
      <header className="bg-white border-b px-6 py-3 flex items-center justify-between">
        <h1 className="text-xl font-bold text-slate-800">Properties</h1>
        <div className="flex items-center gap-3 text-sm">
          <span className="text-slate-500">{email}</span>
          <button
            onClick={logout}
            className="text-slate-600 hover:text-slate-900 border rounded px-3 py-1"
          >
            Log out
          </button>
        </div>
      </header>

      <main className="max-w-5xl mx-auto p-6 space-y-4">
        {error && (
          <div className="bg-red-50 border border-red-200 text-red-700 text-sm rounded px-3 py-2">
            {error}
          </div>
        )}

        <div className="flex flex-wrap gap-3 items-center">
          <input
            placeholder="Search by name or type…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="border border-slate-300 rounded px-3 py-2 flex-1 min-w-[200px]"
          />
          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            className="border border-slate-300 rounded px-3 py-2"
          >
            <option value="">All types</option>
            {PROPERTY_TYPES.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
          <button
            onClick={openCreate}
            className="bg-emerald-600 hover:bg-emerald-700 text-white rounded px-4 py-2 font-medium"
          >
            + New Property
          </button>
        </div>

        <div className="bg-white rounded-lg shadow divide-y">
          {properties.length === 0 && (
            <div className="p-6 text-center text-slate-400">
              No properties yet.
            </div>
          )}
          {properties.map((p) => (
            <div
              key={p.id}
              className="p-4 flex items-center justify-between hover:bg-slate-50"
            >
              <div>
                <Link
                  to={`/properties/${p.id}`}
                  className="font-semibold text-emerald-700 hover:underline"
                >
                  {p.name}
                </Link>
                <div className="text-sm text-slate-500">
                  {p.type} · {p.total_acreage} acres
                </div>
                {p.notes && (
                  <div className="text-xs text-slate-400 mt-1">{p.notes}</div>
                )}
              </div>
              <div className="flex gap-2 text-sm">
                <Link
                  to={`/properties/${p.id}`}
                  className="border rounded px-3 py-1 hover:bg-slate-100"
                >
                  Zones
                </Link>
                <button
                  onClick={() => openEdit(p)}
                  className="border rounded px-3 py-1 hover:bg-slate-100"
                >
                  Edit
                </button>
                <button
                  onClick={() => onDelete(p)}
                  className="border border-red-200 text-red-600 rounded px-3 py-1 hover:bg-red-50"
                >
                  Delete
                </button>
              </div>
            </div>
          ))}
        </div>
      </main>

      {showForm && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center p-4">
          <form
            onSubmit={onSubmit}
            className="bg-white rounded-lg p-6 w-full max-w-md space-y-3"
          >
            <h2 className="text-lg font-bold">
              {editing ? "Edit Property" : "New Property"}
            </h2>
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
              <span className="text-slate-600">Type</span>
              <select
                value={form.type}
                onChange={(e) =>
                  setForm({ ...form, type: e.target.value as PropertyType })
                }
                className="mt-1 w-full border border-slate-300 rounded px-3 py-2"
              >
                {PROPERTY_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </label>
            <label className="block text-sm">
              <span className="text-slate-600">Total acreage</span>
              <input
                type="number"
                step="0.01"
                min="0"
                value={form.total_acreage}
                onChange={(e) =>
                  setForm({ ...form, total_acreage: Number(e.target.value) })
                }
                className="mt-1 w-full border border-slate-300 rounded px-3 py-2"
              />
            </label>
            <label className="block text-sm">
              <span className="text-slate-600">Notes</span>
              <textarea
                value={form.notes}
                onChange={(e) => setForm({ ...form, notes: e.target.value })}
                className="mt-1 w-full border border-slate-300 rounded px-3 py-2"
              />
            </label>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowForm(false)}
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
