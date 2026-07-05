// Background geofencing: the phone watches job-site boundaries and reports
// enter/exit crossings on its own — even when the app is closed.
//
// This is what catches "left at 10:15, back at 11:15" without the employee
// tapping anything. It uses expo-location's geofencing + expo-task-manager.
import * as Location from "expo-location";
import * as TaskManager from "expo-task-manager";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { api } from "../services/api";
import { getDeviceId } from "./device";

export const GEOFENCE_TASK = "fieldtrack-geofence";

// The task runs in the background when a boundary is crossed.
try {
TaskManager.defineTask(GEOFENCE_TASK, async ({ data, error }) => {
  if (error) return;
  const { eventType, region } = data;

  // eventType: Location.GeofencingEventType.Enter | Exit
  const type =
    eventType === Location.GeofencingEventType.Enter ? "enter" : "exit";

  try {
    const loc = await Location.getCurrentPositionAsync({
      accuracy: Location.Accuracy.Balanced,
    });
    const deviceId = await getDeviceId();

    await api.geofenceEvent({
      event_type: type,
      site_id: region.identifier,        // we set this to the site's id
      latitude: loc.coords.latitude,
      longitude: loc.coords.longitude,
      is_mocked: loc.mocked === true,
      device_id: deviceId,
    });
  } catch (e) {
    // Offline or API down — queue it so we don't lose the crossing.
    await queueEvent({ type, region });
  }
});
} catch (e) { /* task registration failed — app still runs */ }

// ── Offline queue (sync when back online) ──────────────
const QUEUE_KEY = "ft_geofence_queue";

async function queueEvent(evt) {
  const raw = (await AsyncStorage.getItem(QUEUE_KEY)) || "[]";
  const q = JSON.parse(raw);
  q.push({ ...evt, queued_at: new Date().toISOString() });
  await AsyncStorage.setItem(QUEUE_KEY, JSON.stringify(q));
}

export async function flushQueue() {
  const raw = (await AsyncStorage.getItem(QUEUE_KEY)) || "[]";
  const q = JSON.parse(raw);
  if (!q.length) return;
  const deviceId = await getDeviceId();
  const remaining = [];
  for (const evt of q) {
    try {
      const type = evt.type;
      await api.geofenceEvent({
        event_type: type,
        site_id: evt.region.identifier,
        latitude: evt.region.latitude,
        longitude: evt.region.longitude,
        is_mocked: false,
        device_id: deviceId,
        occurred_at: evt.queued_at,
      });
    } catch {
      remaining.push(evt);   // still failing, keep for next time
    }
  }
  await AsyncStorage.setItem(QUEUE_KEY, JSON.stringify(remaining));
}

// ── Start / stop geofencing for the configured sites ───
/**
 * sites: [{ id, name, latitude, longitude, radius_m }]
 * Call this after login once we've fetched the job sites.
 */
export async function startGeofencing(sites) {
  // Needs BACKGROUND location permission (separate from foreground).
  const fg = await Location.requestForegroundPermissionsAsync();
  if (fg.status !== "granted") return false;
  const bg = await Location.requestBackgroundPermissionsAsync();
  if (bg.status !== "granted") return false;

  if (!sites?.length) return false;

  const regions = sites.map((s) => ({
    identifier: s.id,
    latitude: s.latitude,
    longitude: s.longitude,
    radius: s.radius_m || 150,
    notifyOnEnter: true,
    notifyOnExit: true,
  }));

  await Location.startGeofencingAsync(GEOFENCE_TASK, regions);
  return true;
}

export async function stopGeofencing() {
  try {
    const running = await TaskManager.isTaskRegisteredAsync(GEOFENCE_TASK);
    if (running) await Location.stopGeofencingAsync(GEOFENCE_TASK);
  } catch {
    /* not running */
  }
}
