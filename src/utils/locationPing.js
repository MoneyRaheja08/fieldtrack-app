// Background location pings while clocked in.
// Every ~2 minutes the phone sends its location; the backend decides in/out
// and logs enter/exit. Faster & more reliable than native geofencing.
import * as Location from "expo-location";
import * as TaskManager from "expo-task-manager";
import { api } from "../services/api";
import { getDeviceId } from "./device";

export const LOCATION_PING_TASK = "fieldtrack-location-ping";

TaskManager.defineTask(LOCATION_PING_TASK, async ({ data, error }) => {
  if (error) return;
  const { locations } = data || {};
  const loc = locations && locations[0];
  if (!loc) return;
  try {
    const deviceId = await getDeviceId();
    await api.locationPing({
      latitude: loc.coords.latitude,
      longitude: loc.coords.longitude,
      is_mocked: loc.mocked === true,
      device_id: deviceId,
    });
  } catch {
    // offline — skip this ping; the next one will catch up
  }
});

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
