// Captures GPS + the anti-cheat signals the backend expects.
// The critical field is `is_mocked` — fake-GPS detection on Android.
import * as Location from "expo-location";
import * as Battery from "expo-battery";

export async function requestLocationPermission() {
  const { status } = await Location.requestForegroundPermissionsAsync();
  return status === "granted";
}

/**
 * Returns the punch payload fields derived from the device:
 *   { latitude, longitude, accuracy_m, is_mocked, battery_level }
 * Throws if permission denied or location unavailable.
 */
export async function captureLocation() {
  const granted = await requestLocationPermission();
  if (!granted) {
    const e = new Error("Location permission denied");
    e.code = "PERMISSION_DENIED";
    throw e;
  }

  const pos = await Location.getCurrentPositionAsync({
    accuracy: Location.Accuracy.High,
  });

  // expo-location exposes `mocked` on Android (boolean). iOS doesn't allow
  // mock GPS without jailbreak, so it's undefined there — treat as false.
  const isMocked = pos.mocked === true;

  let battery = null;
  try {
    battery = Math.round((await Battery.getBatteryLevelAsync()) * 100);
  } catch {
    /* optional */
  }

  return {
    latitude: pos.coords.latitude,
    longitude: pos.coords.longitude,
    accuracy_m: pos.coords.accuracy,
    is_mocked: isMocked,
    battery_level: battery,
  };
}
