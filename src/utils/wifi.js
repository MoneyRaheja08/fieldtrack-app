// Reads the connected Wi-Fi BSSID (router MAC) — Android only.
// iOS heavily restricts BSSID access, so this returns null there and the
// backend falls back to GPS-only for iPhone.
//
// The native module is loaded defensively: if it isn't linked in the build
// for any reason, we degrade gracefully instead of crashing the screen.
import { Platform } from "react-native";

let NetInfo = null;
try {
  NetInfo = require("@react-native-community/netinfo").default;
} catch {
  NetInfo = null;
}

export async function getWifiInfo() {
  // iOS: don't even try — Apple blocks BSSID for normal apps
  if (Platform.OS !== "android") {
    return { platform: Platform.OS, bssid: null };
  }
  // Native module missing — behave as "wifi unknown" without crashing
  if (!NetInfo || typeof NetInfo.fetch !== "function") {
    return { platform: "android", bssid: null };
  }
  try {
    const state = await NetInfo.fetch();
    const bssid =
      state && state.type === "wifi" && state.details && state.details.bssid
        ? state.details.bssid
        : null;
    return { platform: "android", bssid };
  } catch {
    return { platform: "android", bssid: null };
  }
}
