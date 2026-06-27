// Background location logging with local-first storage.
//
// Strategy (best-of-both):
//  - Every 10 min the background task records a GPS point to LOCAL storage
//    (survives the app being closed), then ALSO tries to upload it live.
//  - If live upload fails (offline), the point stays queued locally.
//  - At clock-out, flushAllStored() uploads everything so the backend can
//    reconstruct the full timeline and compute accurate time-away.
import * as Location from "expo-location";
import * as TaskManager from "expo-task-manager";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { api } from "../services/api";
import { getDeviceId } from "./device";

export const LOCATION_PING_TASK = "fieldtrack-location-ping";
const STORE_KEY = "ft_gps_log";        // all recorded points (local history)
const UNSENT_KEY = "ft_gps_unsent";    // points not yet uploaded

// ── Background task: record locally + try live ─────────
TaskManager.defineTask(LOCATION_PING_TASK, async ({ data, error }) => {
  if (error) return;
  const loc = data?.locations?.[0];
  if (!loc) return;

  const deviceId = await getDeviceId();
  const point = {
    latitude: loc.coords.latitude,
    longitude: loc.coords.longitude,
    is_mocked: loc.mocked === true,
    device_id: deviceId,
    recorded_at: new Date().toISOString(),
  };

  // Always store locally first (this survives app being closed)
  await appendStored(point);

  // Then try to send live; if it fails, keep in the unsent queue
  try {
    await flushUnsent();          // catch up any backlog first
    await api.locationPing(point);
  } catch {
    await appendUnsent(point);
  }
});

// ── Local storage helpers ──────────────────────────────
async function appendStored(point) {
  try {
    const raw = (await AsyncStorage.getItem(STORE_KEY)) || "[]";
    const arr = JSON.parse(raw);
    arr.push(point);
    await AsyncStorage.setItem(STORE_KEY, JSON.stringify(arr.slice(-1000)));
  } catch {}
}

async function appendUnsent(point) {
  try {
    const raw = (await AsyncStorage.getItem(UNSENT_KEY)) || "[]";
    const arr = JSON.parse(raw);
    arr.push(point);
    await AsyncStorage.setItem(UNSENT_KEY, JSON.stringify(arr.slice(-1000)));
  } catch {}
}

// Upload any points that haven't reached the server yet
export async function flushUnsent() {
  const raw = (await AsyncStorage.getItem(UNSENT_KEY)) || "[]";
  const arr = JSON.parse(raw);
  if (!arr.length) return;
  const remaining = [];
  for (const p of arr) {
    try {
      await api.locationPing(p);
    } catch {
      remaining.push(p);
    }
  }
  await AsyncStorage.setItem(UNSENT_KEY, JSON.stringify(remaining));
}

// Called at clock-out: push everything still unsent, then clear the log
export async function flushAllStored() {
  await flushUnsent();
  // The live log is for safety; clear it once the shift ends
  await AsyncStorage.setItem(STORE_KEY, "[]");
}

// ── Start / stop ───────────────────────────────────────
export async function startLocationPings() {
  const fg = await Location.requestForegroundPermissionsAsync();
  if (fg.status !== "granted") return false;
  const bg = await Location.requestBackgroundPermissionsAsync();
  if (bg.status !== "granted") return false;

  const already = await TaskManager.isTaskRegisteredAsync(LOCATION_PING_TASK);
  if (already) return true;

  await Location.startLocationUpdatesAsync(LOCATION_PING_TASK, {
    accuracy: Location.Accuracy.Balanced,
    timeInterval: 600000,          // 10 minutes
    distanceInterval: 0,
    showsBackgroundLocationIndicator: false,
    foregroundService: {
      notificationTitle: "FieldTrack",
      notificationBody: "Tracking attendance while you're clocked in.",
      notificationColor: "#4F8EF7",
    },
    pausesUpdatesAutomatically: false,
  });
  return true;
}

export async function stopLocationPings() {
  try {
    // Upload everything still pending before stopping
    await flushAllStored();
    const running = await TaskManager.isTaskRegisteredAsync(LOCATION_PING_TASK);
    if (running) await Location.stopLocationUpdatesAsync(LOCATION_PING_TASK);
  } catch {}
}
