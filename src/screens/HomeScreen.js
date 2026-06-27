// Employee home: shows today's status and drives the clock-in/out flow.
// Flow: tap punch -> capture location (+ mock check) -> selfie -> POST.
import React, { useState, useEffect, useCallback } from "react";
import {
  View, Text, TouchableOpacity, StyleSheet, ScrollView,
  ActivityIndicator, Alert, RefreshControl, Modal,
} from "react-native";
import { api } from "../services/api";
import { useAuth } from "../context/AuthContext";
import { captureLocation } from "../utils/location";
import { getDeviceId } from "../utils/device";
import { startGeofencing, flushQueue } from "../utils/geofence";
import { startLocationPings, stopLocationPings } from "../utils/locationPing";
import { fmtTime, asUTC } from "../utils/time";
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
      const punch = { ...loc, device_id: deviceId, selfie_base64: base64 };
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

  const clockedIn = today && !today.clock_out;
  const done = today && today.clock_out;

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

        <View style={styles.statusCard}>
          <Text style={styles.date}>
            {new Date().toLocaleDateString([], { weekday: "long", month: "long", day: "numeric" })}
          </Text>
          <Text style={[styles.bigTime, clockedIn && { color: theme.green }, done && { color: theme.muted }]}>
            {clockedIn ? fmtTime(today.clock_in)
              : done ? "Done" : "--:--"}
          </Text>
          {clockedIn && <Text style={styles.sub}>Clocked in · {elapsed} elapsed</Text>}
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

        <View style={styles.infoCard}>
          <Text style={styles.infoTitle}>Verification on each punch</Text>
          {[
            "📍 GPS location captured",
            "📷 Selfie photo for proof",
            "🛡️ Fake-location blocked",
            "📱 Locked to this device",
          ].map((t) => (
            <Text key={t} style={styles.infoItem}>{t}</Text>
          ))}
        </View>

        {presence && (presence.away_segments?.length > 0 || presence.still_away) && (
          <View style={styles.infoCard}>
            <Text style={styles.infoTitle}>Time away from site today</Text>
            {presence.away_segments?.map((seg, i) => (
              <View key={i} style={styles.awayRow}>
                <Text style={styles.awayText}>
                  {fmtTime(seg.left_at)}
                  {"  →  "}
                  {fmtTime(seg.returned_at)}
                </Text>
                <Text style={styles.awayMins}>{seg.minutes} min</Text>
              </View>
            ))}
            {presence.still_away && (
              <View style={styles.awayRow}>
                <Text style={[styles.awayText, { color: theme.amber }]}>
                  Left {fmtTime(presence.still_away.left_at)} · not back yet
                </Text>
                <Text style={[styles.awayMins, { color: theme.amber }]}>{presence.still_away.minutes} min</Text>
              </View>
            )}
            <View style={styles.awayTotal}>
              <Text style={styles.awayTotalText}>Total away</Text>
              <Text style={styles.awayTotalText}>{presence.total_away_minutes} min</Text>
            </View>
          </View>
        )}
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
