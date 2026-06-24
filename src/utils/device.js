// Stable per-install device identifier used for device binding (anti-cheat).
// On a real build this should be as stable as the platform allows.
import * as Application from "expo-application";
import { Platform } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";

const KEY = "ft_device_id";

export async function getDeviceId() {
  // Prefer the OS-provided install/vendor id; fall back to a stored UUID.
  try {
    if (Platform.OS === "android") {
      const id = Application.getAndroidId();
      if (id) return id;
    } else if (Platform.OS === "ios") {
      const id = await Application.getIosIdForVendorAsync();
      if (id) return id;
    }
  } catch {
    /* fall through */
  }

  let stored = await AsyncStorage.getItem(KEY);
  if (!stored) {
    stored = `dev_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
    await AsyncStorage.setItem(KEY, stored);
  }
  return stored;
}
