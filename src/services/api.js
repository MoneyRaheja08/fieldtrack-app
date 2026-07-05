// API client for the FieldTrack backend.
// Set EXPO_PUBLIC_API_URL in your .env or app config.
import AsyncStorage from "@react-native-async-storage/async-storage";

const BASE_URL =
  process.env.EXPO_PUBLIC_API_URL || "https://your-backend.onrender.com";

const TOKEN_KEY = "ft_token";

async function getToken() {
  return AsyncStorage.getItem(TOKEN_KEY);
}
export async function setToken(token) {
  await AsyncStorage.setItem(TOKEN_KEY, token);
}
export async function clearToken() {
  await AsyncStorage.removeItem(TOKEN_KEY);
}

async function request(path, { method = "GET", body, auth = true } = {}) {
  const headers = { "Content-Type": "application/json" };
  if (auth) {
    const token = await getToken();
    if (token) headers["Authorization"] = `Bearer ${token}`;
  }
  const res = await fetch(`${BASE_URL}${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });

  let data = null;
  try {
    data = await res.json();
  } catch {
    /* empty body */
  }

  if (!res.ok) {
    // FastAPI puts our structured errors in `detail`
    const detail = data?.detail;
    const err = new Error(
      typeof detail === "string"
        ? detail
        : detail?.message || "Request failed"
    );
    err.payload = detail;
    err.status = res.status;
    throw err;
  }
  return data;
}

export const api = {
  // ── Auth ──
  login: (employee_code, pin, device_id, device_name) =>
    request("/auth/login", {
      method: "POST",
      auth: false,
      body: { employee_code, pin, device_id, device_name },
    }),

  // ── Attendance ──
  clockIn: (punch) =>
    request("/attendance/clock-in", { method: "POST", body: punch }),
  clockOut: (punch) =>
    request("/attendance/clock-out", { method: "POST", body: punch }),
  today: () => request("/attendance/today"),
  myHistory: (limit = 30) => request(`/attendance/me?limit=${limit}`),
  mySummary: (month) => request(`/attendance/summary${month ? `?month=${month}` : ""}`),

  // ── Geofence (auto enter/exit) ──
  geofenceEvent: (evt) =>
    request("/geofence/event", { method: "POST", body: evt }),
  locationPing: (ping) =>
    request("/geofence/ping", { method: "POST", body: ping }),
  locationStatus: (status) =>
    request("/geofence/location-status", { method: "POST", body: status }),
  presentTime: () => request("/geofence/present-time"),
  myPresenceToday: () => request("/geofence/presence/today"),
  sites: () => request("/attendance/sites/active"),

  // ── Admin ──
  liveStatus: () => request("/admin/live"),
  dashboard: () => request("/admin/dashboard"),
  alerts: () => request("/admin/alerts"),
};
