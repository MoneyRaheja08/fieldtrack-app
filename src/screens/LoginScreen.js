// Login: employee code + 4-6 digit PIN. Binds the device on first login.
import React, { useState } from "react";
import {
  View, Text, TextInput, TouchableOpacity, StyleSheet,
  KeyboardAvoidingView, Platform, ActivityIndicator, Alert,
} from "react-native";
import { useAuth } from "../context/AuthContext";
import { theme } from "../utils/theme";

export default function LoginScreen() {
  const { login } = useAuth();
  const [code, setCode] = useState("");
  const [pin, setPin] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  function press(d) {
    if (pin.length < 6) setPin(pin + d);
    setError("");
  }
  function back() {
    setPin(pin.slice(0, -1));
  }

  async function submit() {
    if (!code.trim()) return setError("Enter your employee code");
    if (pin.length < 4) return setError("PIN must be at least 4 digits");
    setBusy(true);
    setError("");
    try {
      await login(code.trim().toUpperCase(), pin);
    } catch (e) {
      // Device-mismatch and bad-credential errors both land here
      setError(e.message || "Login failed");
      setPin("");
    } finally {
      setBusy(false);
    }
  }

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <View style={styles.header}>
        <Text style={styles.logo}>🗺️</Text>
        <Text style={styles.title}>Attendance</Text>
        <Text style={styles.subtitle}>Attendance & Location</Text>
      </View>

      <View style={styles.card}>
        <Text style={styles.label}>Employee Code</Text>
        <TextInput
          style={styles.input}
          value={code}
          onChangeText={setCode}
          placeholder="e.g. E001"
          placeholderTextColor={theme.muted}
          autoCapitalize="characters"
          autoCorrect={false}
        />

        <Text style={[styles.label, { marginTop: 18 }]}>PIN</Text>
        <View style={styles.dots}>
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <View
              key={i}
              style={[
                styles.dot,
                i < pin.length && styles.dotFilled,
                i >= 4 && pin.length < 5 && styles.dotOptional,
              ]}
            />
          ))}
        </View>

        {error ? <Text style={styles.error}>{error}</Text> : null}

        <View style={styles.pad}>
          {["1", "2", "3", "4", "5", "6", "7", "8", "9", "C", "0", "⌫"].map(
            (k) => (
              <TouchableOpacity
                key={k}
                style={styles.key}
                onPress={() =>
                  k === "⌫" ? back() : k === "C" ? setPin("") : press(k)
                }
              >
                <Text style={styles.keyText}>{k}</Text>
              </TouchableOpacity>
            )
          )}
        </View>

        <TouchableOpacity
          style={[styles.submit, busy && { opacity: 0.6 }]}
          onPress={submit}
          disabled={busy}
        >
          {busy ? (
            <ActivityIndicator color="#fff" />
          ) : (
            <Text style={styles.submitText}>Sign In</Text>
          )}
        </TouchableOpacity>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.bg, justifyContent: "center", padding: 24 },
  header: { alignItems: "center", marginBottom: 28 },
  logo: { fontSize: 40 },
  title: { color: theme.text, fontSize: 28, fontWeight: "700", marginTop: 6 },
  subtitle: { color: theme.muted, fontSize: 14, marginTop: 2 },
  card: {
    backgroundColor: theme.card, borderRadius: theme.radius,
    borderWidth: 1, borderColor: theme.border, padding: 22,
  },
  label: { color: theme.muted, fontSize: 13, marginBottom: 6 },
  input: {
    backgroundColor: theme.surface, borderWidth: 1, borderColor: theme.border,
    borderRadius: 10, paddingHorizontal: 14, paddingVertical: 12,
    color: theme.text, fontSize: 16,
  },
  dots: { flexDirection: "row", justifyContent: "center", gap: 12, marginVertical: 8 },
  dot: {
    width: 14, height: 14, borderRadius: 7,
    borderWidth: 2, borderColor: theme.border,
  },
  dotFilled: { backgroundColor: theme.accent, borderColor: theme.accent },
  dotOptional: { opacity: 0.4 },
  error: { color: theme.red, textAlign: "center", marginVertical: 8, fontSize: 13 },
  pad: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", marginTop: 12 },
  key: {
    width: "30%", aspectRatio: 1.8, marginVertical: 6,
    backgroundColor: theme.surface, borderRadius: 10,
    borderWidth: 1, borderColor: theme.border,
    alignItems: "center", justifyContent: "center",
  },
  keyText: { color: theme.text, fontSize: 22, fontWeight: "600" },
  submit: {
    backgroundColor: theme.accent, borderRadius: 10,
    paddingVertical: 15, alignItems: "center", marginTop: 14,
  },
  submitText: { color: "#fff", fontSize: 16, fontWeight: "700" },
});
