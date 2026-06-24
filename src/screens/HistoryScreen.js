// Employee's recent attendance history.
import React, { useState, useEffect, useCallback } from "react";
import {
  View, Text, FlatList, StyleSheet, ActivityIndicator, RefreshControl,
} from "react-native";
import { api } from "../services/api";
import { theme } from "../utils/theme";

export default function HistoryScreen() {
  const [records, setRecords] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      const data = await api.myHistory(60);
      setRecords(Array.isArray(data) ? data : []);
    } catch (e) {
      console.warn(e.message);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  function fmt(t) {
    return t ? new Date(t).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "—";
  }

  function renderItem({ item }) {
    const dur = item.duration_minutes;
    return (
      <View style={styles.row}>
        <View>
          <Text style={styles.day}>
            {new Date(item.date).toLocaleDateString([], { weekday: "short", month: "short", day: "numeric" })}
          </Text>
          <Text style={styles.times}>{fmt(item.clock_in)} → {fmt(item.clock_out)}</Text>
          {item.flags?.length > 0 && (
            <Text style={styles.flag}>⚠ {item.flags.join(", ")}</Text>
          )}
        </View>
        <View style={styles.right}>
          <View style={[styles.badge, { backgroundColor: (item.is_late ? theme.amber : theme.green) + "22" }]}>
            <Text style={[styles.badgeText, { color: item.is_late ? theme.amber : theme.green }]}>
              {item.is_late ? "Late" : "On Time"}
            </Text>
          </View>
          <Text style={styles.dur}>
            {dur != null ? `${Math.floor(dur / 60)}h ${dur % 60}m` : "active"}
          </Text>
        </View>
      </View>
    );
  }

  if (loading)
    return <View style={styles.center}><ActivityIndicator color={theme.accent} size="large" /></View>;

  return (
    <View style={styles.container}>
      <Text style={styles.title}>History</Text>
      <FlatList
        data={records}
        keyExtractor={(i) => i.id}
        renderItem={renderItem}
        contentContainerStyle={{ padding: 20 }}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(); }} tintColor={theme.accent} />
        }
        ListEmptyComponent={<Text style={styles.empty}>No attendance records yet.</Text>}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.bg },
  center: { flex: 1, backgroundColor: theme.bg, alignItems: "center", justifyContent: "center" },
  title: { color: theme.text, fontSize: 24, fontWeight: "700", paddingHorizontal: 20, paddingTop: 60, paddingBottom: 8 },
  row: {
    flexDirection: "row", justifyContent: "space-between", alignItems: "center",
    backgroundColor: theme.card, borderRadius: 12, borderWidth: 1, borderColor: theme.border,
    padding: 16, marginBottom: 10,
  },
  day: { color: theme.text, fontSize: 15, fontWeight: "600" },
  times: { color: theme.muted, fontSize: 13, marginTop: 2 },
  flag: { color: theme.amber, fontSize: 12, marginTop: 4 },
  right: { alignItems: "flex-end" },
  badge: { borderRadius: 6, paddingHorizontal: 10, paddingVertical: 3 },
  badgeText: { fontSize: 12, fontWeight: "600" },
  dur: { color: theme.muted, fontSize: 13, marginTop: 4 },
  empty: { color: theme.muted, textAlign: "center", marginTop: 40 },
});
