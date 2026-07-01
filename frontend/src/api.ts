import axios, { AxiosError } from "axios";
import type {
  Property,
  Zone,
  ZoneSummary,
  GeoJSONFeatureCollection,
} from "./types";

const baseURL = import.meta.env.VITE_API_URL || "http://localhost:5000";

export const http = axios.create({ baseURL });

http.interceptors.request.use((config) => {
  const token = localStorage.getItem("token");
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

http.interceptors.response.use(
  (r) => r,
  (error: AxiosError) => {
    if (error.response?.status === 401 && !error.config?.url?.includes("/auth/")) {
      localStorage.removeItem("token");
      localStorage.removeItem("email");
      if (!window.location.pathname.startsWith("/login")) {
        window.location.href = "/login";
      }
    }
    return Promise.reject(error);
  }
);

/** Pull a human-readable error message out of an axios error. */
export function apiError(err: unknown, fallback = "Something went wrong."): string {
  if (axios.isAxiosError(err)) {
    const data = err.response?.data as { error?: string } | undefined;
    if (data?.error) return data.error;
    if (err.message) return err.message;
  }
  return fallback;
}

// ---- Auth ----
export async function signup(email: string, password: string) {
  const { data } = await http.post("/auth/signup", { email, password });
  return data as { token: string; email: string };
}

export async function login(email: string, password: string) {
  const { data } = await http.post("/auth/login", { email, password });
  return data as { token: string; email: string };
}

// ---- Properties ----
export async function listProperties(search?: string, type?: string) {
  const { data } = await http.get("/properties", { params: { search, type } });
  return data as Property[];
}

export async function getProperty(id: number) {
  const { data } = await http.get(`/properties/${id}`);
  return data as Property;
}

export async function createProperty(payload: Partial<Property>) {
  const { data } = await http.post("/properties", payload);
  return data as Property;
}

export async function updateProperty(id: number, payload: Partial<Property>) {
  const { data } = await http.put(`/properties/${id}`, payload);
  return data as Property;
}

export async function deleteProperty(id: number) {
  await http.delete(`/properties/${id}`);
}

// ---- Zones ----
export async function listZones(propertyId: number) {
  const { data } = await http.get(`/properties/${propertyId}/zones`);
  return data as Zone[];
}

export async function createZone(propertyId: number, payload: Partial<Zone>) {
  const { data } = await http.post(`/properties/${propertyId}/zones`, payload);
  return data as Zone;
}

export async function updateZone(
  propertyId: number,
  zoneId: number,
  payload: Partial<Zone>
) {
  const { data } = await http.put(
    `/properties/${propertyId}/zones/${zoneId}`,
    payload
  );
  return data as Zone;
}

export async function deleteZone(propertyId: number, zoneId: number) {
  await http.delete(`/properties/${propertyId}/zones/${zoneId}`);
}

export async function zonesSummary(propertyId: number) {
  const { data } = await http.get(`/properties/${propertyId}/zones/summary`);
  return data as ZoneSummary;
}

export async function exportZones(propertyId: number) {
  const { data } = await http.get(`/properties/${propertyId}/zones/export`);
  return data as GeoJSONFeatureCollection;
}

export async function importZones(
  propertyId: number,
  fc: GeoJSONFeatureCollection
) {
  const { data } = await http.post(`/properties/${propertyId}/zones/import`, fc);
  return data as { imported: number; errors: string[]; zones: Zone[] };
}
