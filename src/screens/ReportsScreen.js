// Employee's own reports: monthly summary (hours, days, late) + punch list.
import React, { useState, useEffect, useCallback } from "react";
import {
  View, Text, FlatList, StyleSheet, ActivityIndicator, RefreshControl,
} from "react-native";
import { api } from "../services/api";
import { fmtTime } from "../utils/time";
import { theme } from "../utils/theme";

export default function ReportsScreen() {
  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      const data = await api.mySummary();
      setSummary(data);
    } catch (e) {
      console.warn(e.message);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  function monthLabel(m) {
    if (!m) return "";
    const [y, mo] = m.split("-");
    const names = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    return `${names[parseInt(mo, 10) - 1]} ${y}`;
  }

  function renderItem({ item }) {
    const net = item.net_minutes;
    return (
      <View style={styles.row}>
        <View>
          <Text style={styles.day}>
            {new Date(item.date).toLocaleDateString([], { weekday: "short", month: "short", day: "numeric" })}
          </Text>
          <Text style={styles.times}>{fmtTime(item.clock_in)} → {fmtTime(item.clock_out)}</Text>
        </View>
        <View style={styles.right}>
          <View style={{ flexDirection: "row", gap: 4 }}>
            {item.is_late && (
              <View style={[styles.badge, { backgroundColor: theme.amber + "22" }]}>
                <Text style={[styles.badgeText, { color: theme.amber }]}>Late</Text>
              </View>
            )}
            {item.left_early && (
              <View style={[styles.badge, { backgroundColor: theme.red + "22" }]}>
                <Text style={[styles.badgeText, { color: theme.red }]}>Left early</Text>
              </View>
            )}
            {!item.is_late && !item.left_early && (
              <View style={[styles.badge, { backgroundColor: theme.green + "22" }]}>
                <Text style={[styles.badgeText, { color: theme.green }]}>On Time</Text>
              </View>
            )}
          </View>
          <Text style={styles.dur}>
            {net != null ? `${Math.floor(net / 60)}h ${net % 60}m` : "—"}
          </Text>
        </View>
      </View>
    );
  }

  if (loading)
    return <View style={styles.center}><ActivityIndicator color={theme.accent} size="large" /></View>;

  return (
    <View style={styles.container}>
      <Text style={styles.title}>My Reports</Text>
      <FlatList
        data={summary?.records || []}
        keyExtractor={(i, idx) => i.date + idx}
        renderItem={renderItem}
        contentContainerStyle={{ padding: 20, paddingTop: 0 }}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(); }} tintColor={theme.accent} />
        }
        ListHeaderComponent={
          <View>
            <Text style={styles.month}>{monthLabel(summary?.month)}</Text>
            <View style={styles.summaryRow}>
              <View style={styles.summaryCard}>
                <Text style={[styles.sumValue, { color: theme.accent }]}>{summary?.days_present ?? 0}</Text>
                <Text style={styles.sumLabel}>Days Present</Text>
              </View>
              <View style={styles.summaryCard}>
                <Text style={[styles.sumValue, { color: theme.green }]}>{summary?.total_hours ?? 0}</Text>
                <Text style={styles.sumLabel}>Time Spent (hrs)</Text>
              </View>
              <View style={styles.summaryCard}>
                <Text style={[styles.sumValue, { color: theme.amber }]}>{summary?.late_count ?? 0}</Text>
                <Text style={styles.sumLabel}>Late Days</Text>
              </View>
            </View>
            <Text style={styles.listHeader}>Daily Records</Text>
          </View>
        }
        ListEmptyComponent={<Text style={styles.empty}>No records this month yet.</Text>}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.bg },
  center: { flex: 1, backgroundColor: theme.bg, alignItems: "center", justifyContent: "center" },
  title: { color: theme.text, fontSize: 24, fontWeight: "700", paddingHorizontal: 20, paddingTop: 60, paddingBottom: 8 },
  month: { color: theme.muted, fontSize: 14, marginBottom: 12 },
  summaryRow: { flexDirection: "row", gap: 10, marginBottom: 20 },
  summaryCard: {
    flex: 1, backgroundColor: theme.card, borderRadius: 12, borderWidth: 1,
    borderColor: theme.border, padding: 14, alignItems: "center",
  },
  sumValue: { fontSize: 24, fontWeight: "700" },
  sumLabel: { color: theme.muted, fontSize: 11, marginTop: 2, textAlign: "center" },
  listHeader: { color: theme.text, fontSize: 15, fontWeight: "600", marginBottom: 8 },
  row: {
    flexDirection: "row", justifyContent: "space-between", alignItems: "center",
    backgroundColor: theme.card, borderRadius: 12, borderWidth: 1, borderColor: theme.border,
    padding: 16, marginBottom: 10,
  },
  day: { color: theme.text, fontSize: 15, fontWeight: "600" },
  times: { color: theme.muted, fontSize: 13, marginTop: 2 },
  away: { color: theme.amber, fontSize: 12, marginTop: 2 },
  right: { alignItems: "flex-end" },
  badge: { borderRadius: 6, paddingHorizontal: 10, paddingVertical: 3 },
  badgeText: { fontSize: 12, fontWeight: "600" },
  dur: { color: theme.muted, fontSize: 13, marginTop: 4 },
  empty: { color: theme.muted, textAlign: "center", marginTop: 40 },
});
