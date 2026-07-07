// Employee home: shows today's status and drives the clock-in/out flow.
// Flow: tap punch -> capture location (+ mock check) -> selfie -> POST.
import React, { useState, useEffect, useCallback, useRef } from "react";
import { View, Text, TouchableOpacity, StyleSheet, ScrollView,
  ActivityIndicator, Alert, RefreshControl, Modal, Linking } from "react-native";
import * as Location from "expo-location";
import { api } from "../services/api";
import { useAuth } from "../context/AuthContext";
import { captureLocation } from "../utils/location";
import { getDeviceId } from "../utils/device";
import { startGeofencing, flushQueue } from "../utils/geofence";
import { startLocationPings, stopLocationPings, flushUnsent } from "../utils/locationPing";
import { fmtTime, asUTC } from "../utils/time";
import { getWifiInfo } from "../utils/wifi";
import { theme } from "../utils/theme";
import SelfieCapture from "../components/SelfieCapture";

export default function HomeScreen() {
  const { employee, logout } = useAuth();
  const [today, setToday] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [punching, setPunching] = useState(false);
  const [showCamera, setShowCamera] = useState(false);
  const [pendingAction, setPendingAction] = useState(null); // "in" | "out"
  const [elapsed, setElapsed] = useState("");
  const [presence, setPresence] = useState(null);
  const [locOn, setLocOn] = useState(true);
  const [wifiOn, setWifiOn] = useState(true);
  const [presentSec, setPresentSec] = useState(null);
  const [presentCounting, setPresentCounting] = useState(false);
  const [wifiRequired, setWifiRequired] = useState(false);   // does the site need wifi?
  // Refs mirror the latest loc/wifi so the 30s backend-pull reads current
  // values (not a stale closure) when deciding whether to accept the number.
  const locOnRef = useRef(true);
  const wifiOnRef = useRef(true);
  const wifiRequiredRef = useRef(false);
  useEffect(() => { locOnRef.current = locOn; }, [locOn]);
  useEffect(() => { wifiOnRef.current = wifiOn; }, [wifiOn]);
  useEffect(() => { wifiRequiredRef.current = wifiRequired; }, [wifiRequired]);

  const loadToday = useCallback(async () => {
    try {
      const data = await api.today();
      setToday(data?.status === "not_clocked_in" ? null : data);
      // Pull today's enter/exit breakdown (mid-shift gaps)
      try {
        const p = await api.myPresenceToday();
        setPresence(p);
      } catch { /* none yet */ }
    } catch (e) {
      console.warn(e.message);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => { loadToday(); }, [loadToday]);

  // Set up background geofencing once, after login. The phone then reports
  // enter/exit on its own — even when the app is closed.
  useEffect(() => {
    (async () => {
      try {
        await flushQueue();                  // send any offline-queued crossings
        await flushUnsent();                 // upload GPS points stored while app was closed
        const sites = await api.sites();
        if (sites?.length) await startGeofencing(sites);
      } catch (e) {
        console.warn("geofence setup:", e.message);
      }
    })();
  }, []);

  // Live elapsed timer while clocked in
  useEffect(() => {
    if (!today?.clock_in || today?.clock_out) return setElapsed("");
    const tick = () => {
      const mins = Math.floor((Date.now() - asUTC(today.clock_in)) / 60000);
      setElapsed(`${Math.floor(mins / 60)}h ${mins % 60}m`);
    };
    tick();
    const id = setInterval(tick, 30000);
    return () => clearInterval(id);
  }, [today]);

  // Derived values (safe to compute every render)
  const clockedIn = today && !today.clock_out;
  const done = today && today.clock_out;

  // Live location + wifi status check. Declared BEFORE any early return so the
  // hook order never changes between renders (React requires this).
  useEffect(() => {
    if (!clockedIn) { setLocOn(true); setWifiOn(true); return; }
    let alive = true;
    let lastReported = null;
    async function check() {
      let enabled = true;
      try {
        enabled = await Location.hasServicesEnabledAsync();
        if (alive) setLocOn(enabled);
      } catch { if (alive) setLocOn(true); }
      let w = { platform: "unknown", bssid: null };
      try {
        w = await getWifiInfo();
        if (alive) setWifiOn(w.platform !== "android" ? true : !!w.bssid);
      } catch { if (alive) setWifiOn(true); }

      // Report location status when it CHANGES (so pause/resume is instant).
      if (enabled !== lastReported) {
        lastReported = enabled;
        try {
          await api.locationStatus({
            location_enabled: enabled,
            at: new Date().toISOString(),
          });
        } catch { /* will retry */ }
      }

      // HEARTBEAT: whenever the app is open and location is on (and wifi ok, or
      // not required), send a real ping so a fresh presence beat is created.
      // This keeps the timer COUNTING even if the OS killed the background
      // ping task — as long as the employee has the app open and is present.
      const wifiFine = w.platform !== "android" ? true : (!!w.bssid || !wifiRequiredRef.current);
      if (enabled && wifiFine) {
        try {
          const pos = await Location.getCurrentPositionAsync({
            accuracy: Location.Accuracy.Balanced,
          });
          const deviceId = await getDeviceId();
          await api.locationPing({
            latitude: pos.coords.latitude,
            longitude: pos.coords.longitude,
            is_mocked: pos.coords.mocked === true,
            device_id: deviceId,
            recorded_at: new Date().toISOString(),
            wifi_bssid: w.bssid,
            platform: w.platform,
          });
        } catch { /* GPS not ready — next check retries */ }
      }

      // Pull fresh present-time so the timer reflects the latest beat.
      try {
        const r = await api.presentTime();
        if (alive && r && r.clocked_in) {
          setPresentCounting(!!r.counting);
          setWifiRequired(!!r.wifi_required);
          const okNow = !!r.counting && locOnRef.current &&
            (wifiOnRef.current || !r.wifi_required);
          if (okNow) {
            setPresentSec(r.present_seconds);
          } else {
            setPresentSec((cur) => (cur == null ? r.present_seconds : cur));
          }
        }
      } catch { /* keep last value */ }
    }
    check();
    const t = setInterval(check, 20000);
    return () => { alive = false; clearInterval(t); };
  }, [clockedIn]);

  // Fetch present-time from backend periodically (source of truth), then
  // tick it locally every second for a live feel. Frozen when not counting.
  useEffect(() => {
    if (!clockedIn) { setPresentSec(null); setPresentCounting(false); return; }
    let alive = true;
    async function pull() {
      try {
        const r = await api.presentTime();
        if (!alive || !r || !r.clocked_in) return;
        setPresentCounting(!!r.counting);
        setWifiRequired(!!r.wifi_required);
        // Accept the backend number only when genuinely counting (location ok,
        // and wifi ok OR not required). When paused, keep the frozen local value.
        const wifiFine = wifiOnRef.current || !r.wifi_required;
        const okNow = !!r.counting && locOnRef.current && wifiFine;
        if (okNow) {
          setPresentSec(r.present_seconds);
        } else {
          setPresentSec((cur) => (cur == null ? r.present_seconds : cur));
        }
      } catch { /* keep last value */ }
    }
    pull();
    const sync = setInterval(pull, 30000);   // re-sync with backend every 30s
    return () => { alive = false; clearInterval(sync); };
  }, [clockedIn]);

  // Effective counting = backend says counting AND location ok AND (wifi ok OR
  // wifi not required for this site). Wi-Fi only matters if the site has Wi-Fi
  // configured — otherwise it's GPS-only and wifi is ignored.
  const wifiOkOrNotNeeded = wifiOn || !wifiRequired;
  const effectiveCounting = presentCounting && locOn && wifiOkOrNotNeeded;

  useEffect(() => {
    if (!clockedIn || !effectiveCounting) return;   // only tick when truly counting
    const id = setInterval(() => {
      setPresentSec((s) => (s == null ? s : s + 1));
    }, 1000);
    return () => clearInterval(id);
  }, [clockedIn, effectiveCounting]);

  // Step 1: user taps a punch button -> grab location, then open camera
  async function startPunch(action) {
    setPunching(true);
    try {
      const loc = await captureLocation();

      // Client-side early warning (server still enforces)
      if (loc.is_mocked) {
        setPunching(false);
        return Alert.alert(
          "Fake location detected",
          "Turn off any mock-location apps and try again."
        );
      }

      // Stash location, open the camera for the selfie
      setPendingAction({ action, loc });
      setShowCamera(true);
    } catch (e) {
      Alert.alert(
        "Location needed",
        e.code === "PERMISSION_DENIED"
          ? "Enable location access in Settings to clock in."
          : "Couldn't get your location. Try again."
      );
    } finally {
      setPunching(false);
    }
  }

  // Step 2: selfie captured -> assemble payload -> POST
  async function onSelfie(base64) {
    setShowCamera(false);
    setPunching(true);
    const { action, loc } = pendingAction;
    try {
      const deviceId = await getDeviceId();
      const wifi = await getWifiInfo();
      const punch = {
        ...loc, device_id: deviceId, selfie_base64: base64,
        wifi_bssid: wifi.bssid, platform: wifi.platform,
      };
      const res =
        action === "in" ? await api.clockIn(punch) : await api.clockOut(punch);

      // Start/stop background location pings with the shift
      if (action === "in") {
        startLocationPings().catch(() => {});
      } else {
        stopLocationPings().catch(() => {});
      }

      if (res.flags?.length) {
        Alert.alert("Recorded with notes", `Flagged: ${res.flags.join(", ")}`);
      }
      await loadToday();
    } catch (e) {
      // Backend rejected (geofence, device, selfie, mock...)
      const reason = e.payload?.reason || e.message;
      Alert.alert("Punch rejected", reason);
    } finally {
      setPunching(false);
      setPendingAction(null);
    }
  }

  if (loading)
    return (
      <View style={styles.center}>
        <ActivityIndicator color={theme.accent} size="large" />
      </View>
    );

  return (
    <View style={styles.container}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); loadToday(); }} tintColor={theme.accent} />
        }
      >
        <View style={styles.header}>
          <View>
            <Text style={styles.hi}>Hi, {employee?.name?.split(" ")[0]} 👋</Text>
            <Text style={styles.role}>
              {employee?.job_title || "Employee"} · {employee?.employee_code}
            </Text>
          </View>
          <TouchableOpacity style={styles.signout} onPress={logout}>
            <Text style={styles.signoutText}>Sign Out</Text>
          </TouchableOpacity>
        </View>

        {clockedIn && (!locOn || (!wifiOn && wifiRequired)) && (
          <View style={styles.warnBanner}>
            <Text style={styles.warnTitle}>⚠️ Your time is NOT being counted</Text>
            {!locOn && (
              <TouchableOpacity onPress={() => Linking.openSettings()}>
                <Text style={styles.warnLine}>📍 Location is OFF — tap to turn it on</Text>
              </TouchableOpacity>
            )}
            {!wifiOn && wifiRequired && (
              <TouchableOpacity onPress={() => Linking.openSettings()}>
                <Text style={styles.warnLine}>📶 Not connected to shop Wi-Fi — tap to fix</Text>
              </TouchableOpacity>
            )}
            <Text style={styles.warnFoot}>Fix this to keep your working time counting.</Text>
          </View>
        )}

        {clockedIn && locOn && (wifiOn || !wifiRequired) && (
          <View style={styles.okBanner}>
            <Text style={styles.okText}>
              {wifiRequired ? "✅ You're being counted — location & Wi-Fi OK"
                            : "✅ You're being counted — location OK"}
            </Text>
          </View>
        )}

        <View style={styles.statusCard}>
          <Text style={styles.date}>
            {new Date().toLocaleDateString([], { weekday: "long", month: "long", day: "numeric" })}
          </Text>
          <Text style={[styles.bigTime, clockedIn && { color: theme.green }, done && { color: theme.muted }]}>
            {clockedIn ? fmtTime(today.clock_in)
              : done ? "Done" : "--:--"}
          </Text>
          {clockedIn && <Text style={styles.sub}>Clocked in · {elapsed} elapsed</Text>}

          {clockedIn && presentSec != null && (
            <View style={styles.presentBox}>
              <Text style={styles.presentLabel}>PRESENT TIME</Text>
              <Text style={[styles.presentTime, !effectiveCounting && { color: theme.muted }]}>
                {`${Math.floor(presentSec / 3600)}h ${Math.floor((presentSec % 3600) / 60)}m ${presentSec % 60}s`}
              </Text>
              <Text style={[styles.presentState, { color: effectiveCounting ? theme.green : theme.red }]}>
                {effectiveCounting ? "● Counting" : "❚❚ Paused — not being counted"}
              </Text>
            </View>
          )}
          {done && (
            <Text style={styles.sub}>
              {`${Math.floor(today.duration_minutes / 60)}h ${today.duration_minutes % 60}m worked`}
            </Text>
          )}
          {today?.is_late && <View style={styles.lateBadge}><Text style={styles.lateText}>Late arrival</Text></View>}

          <View style={{ marginTop: 22, width: "100%" }}>
            {!today && (
              <TouchableOpacity style={[styles.action, { backgroundColor: theme.green }]} onPress={() => startPunch("in")} disabled={punching}>
                {punching ? <ActivityIndicator color="#fff" /> : <Text style={styles.actionText}>✅  Clock In</Text>}
              </TouchableOpacity>
            )}
            {clockedIn && (
              <TouchableOpacity style={[styles.action, { backgroundColor: theme.red }]} onPress={() => startPunch("out")} disabled={punching}>
                {punching ? <ActivityIndicator color="#fff" /> : <Text style={styles.actionText}>🚪  Clock Out</Text>}
              </TouchableOpacity>
            )}
            {done && (
              <View style={styles.completeBadge}>
                <Text style={styles.completeText}>✓ Attendance complete for today</Text>
              </View>
            )}
          </View>
        </View>
      </ScrollView>

      <Modal visible={showCamera} animationType="slide">
        <SelfieCapture
          onCapture={onSelfie}
          onCancel={() => { setShowCamera(false); setPendingAction(null); }}
        />
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.bg },
  center: { flex: 1, backgroundColor: theme.bg, alignItems: "center", justifyContent: "center" },
  scroll: { padding: 20, paddingTop: 60 },
  header: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 20 },
  hi: { color: theme.text, fontSize: 22, fontWeight: "700" },
  role: { color: theme.muted, fontSize: 13, marginTop: 2 },
  signout: { borderWidth: 1, borderColor: theme.border, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 7 },
  signoutText: { color: theme.text, fontSize: 13 },
  presentBox: {
    marginTop: 14, paddingTop: 14, borderTopWidth: 0.5, borderTopColor: theme.border,
    alignItems: "center",
  },
  presentLabel: { color: theme.muted, fontSize: 11, letterSpacing: 1, fontWeight: "700" },
  presentTime: { color: theme.green, fontSize: 28, fontWeight: "700", marginTop: 2 },
  presentState: { fontSize: 12, fontWeight: "600", marginTop: 2 },
  warnBanner: {
    backgroundColor: "rgba(239,68,68,0.15)", borderWidth: 1, borderColor: theme.red,
    borderRadius: 12, padding: 14, marginBottom: 14,
  },
  warnTitle: { color: theme.red, fontSize: 15, fontWeight: "700", marginBottom: 8 },
  warnLine: { color: theme.text, fontSize: 14, paddingVertical: 6, fontWeight: "600" },
  warnFoot: { color: theme.muted, fontSize: 12, marginTop: 6 },
  okBanner: {
    backgroundColor: "rgba(34,197,94,0.12)", borderRadius: 12, padding: 10, marginBottom: 14,
  },
  okText: { color: theme.green, fontSize: 13, fontWeight: "600", textAlign: "center" },
  statusCard: {
    backgroundColor: theme.card, borderRadius: theme.radius, borderWidth: 1,
    borderColor: theme.border, padding: 24, alignItems: "center",
  },
  date: { color: theme.muted, fontSize: 13, marginBottom: 8 },
  bigTime: { color: theme.text, fontSize: 46, fontWeight: "700", letterSpacing: -1 },
  sub: { color: theme.muted, fontSize: 13, marginTop: 4 },
  lateBadge: { backgroundColor: theme.amber + "22", borderRadius: 6, paddingHorizontal: 12, paddingVertical: 4, marginTop: 8 },
  lateText: { color: theme.amber, fontSize: 12, fontWeight: "600" },
  action: { borderRadius: 12, paddingVertical: 17, alignItems: "center" },
  actionText: { color: "#fff", fontSize: 17, fontWeight: "700" },
  completeBadge: { backgroundColor: theme.green + "22", borderRadius: 10, paddingVertical: 14, alignItems: "center" },
  completeText: { color: theme.green, fontSize: 14, fontWeight: "600" },
  infoCard: {
    backgroundColor: theme.card, borderRadius: theme.radius, borderWidth: 1,
    borderColor: theme.border, padding: 18, marginTop: 16,
  },
  infoTitle: { color: theme.text, fontSize: 14, fontWeight: "600", marginBottom: 10 },
  infoItem: { color: theme.muted, fontSize: 14, paddingVertical: 4 },
  awayRow: { flexDirection: "row", justifyContent: "space-between", paddingVertical: 7, borderBottomWidth: 1, borderBottomColor: theme.border },
  awayText: { color: theme.text, fontSize: 14 },
  awayMins: { color: theme.muted, fontSize: 14, fontWeight: "600" },
  awayTotal: { flexDirection: "row", justifyContent: "space-between", paddingTop: 10 },
  awayTotalText: { color: theme.text, fontSize: 14, fontWeight: "700" },
});
