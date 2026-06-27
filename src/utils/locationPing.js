// Background location pings while clocked in.
// Every ~2 minutes the phone sends its location; the backend decides in/out
// and logs enter/exit. Faster & more reliable than native geofencing.
import * as Location from "expo-location";
import * as TaskManager from "expo-task-manager";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { api } from "../services/api";
import { getDeviceId } from "./device";

export const LOCATION_PING_TASK = "fieldtrack-location-ping";
const PING_QUEUE_KEY = "ft_ping_queue";

TaskManager.defineTask(LOCATION_PING_TASK, async ({ data, error }) => {
  if (error) return;
  const { locations } = data || {};
  const loc = locations && locations[0];
  if (!loc) return;
  const deviceId = await getDeviceId();
  const ping = {
    latitude: loc.coords.latitude,
    longitude: loc.coords.longitude,
    is_mocked: loc.mocked === true,
    device_id: deviceId,
    recorded_at: new Date().toISOString(),
  };
  try {
    // First flush any queued offline pings, then send this one
    await flushPingQueue();
    await api.locationPing(ping);
  } catch {
    // Offline — save locally; it uploads on the next successful ping
    await queuePing(ping);
  }
});

// ── Offline queue ──────────────────────────────────────
async function queuePing(ping) {
  try {
    const raw = (await AsyncStorage.getItem(PING_QUEUE_KEY)) || "[]";
    const q = JSON.parse(raw);
    q.push(ping);
    // Cap the queue so it can't grow unbounded (keep newest 500)
    const trimmed = q.slice(-500);
    await AsyncStorage.setItem(PING_QUEUE_KEY, JSON.stringify(trimmed));
  } catch {
    /* ignore */
  }
}

export async function flushPingQueue() {
  const raw = (await AsyncStorage.getItem(PING_QUEUE_KEY)) || "[]";
  const q = JSON.parse(raw);
  if (!q.length) return;
  const remaining = [];
  for (const ping of q) {
    try {
      await api.locationPing(ping);
    } catch {
      remaining.push(ping); // still offline — keep for next time
    }
  }
  await AsyncStorage.setItem(PING_QUEUE_KEY, JSON.stringify(remaining));
}

// Start sending pings (call after a successful clock-in)
export async function startLocationPings() {
  const fg = await Location.requestForegroundPermissionsAsync();
  if (fg.status !== "granted") return false;
  const bg = await Location.requestBackgroundPermissionsAsync();
  if (bg.status !== "granted") return false;

  const already = await TaskManager.isTaskRegisteredAsync(LOCATION_PING_TASK);
  if (already) return true;

  await Location.startLocationUpdatesAsync(LOCATION_PING_TASK, {
    accuracy: Location.Accuracy.Balanced,
    timeInterval: 300000,          // 5 minutes
    distanceInterval: 0,           // time-based, not distance-based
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

// Stop sending pings (call after clock-out)
export async function stopLocationPings() {
  try {
    const running = await TaskManager.isTaskRegisteredAsync(LOCATION_PING_TASK);
    if (running) await Location.stopLocationUpdatesAsync(LOCATION_PING_TASK);
  } catch {
    /* not running */
  }
}
