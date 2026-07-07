// Front-camera selfie capture for punch proof. Returns base64.
import React, { useRef, useState, useEffect } from "react";
import { View, Text, TouchableOpacity, StyleSheet, ActivityIndicator } from "react-native";
import { CameraView, useCameraPermissions } from "expo-camera";
import { theme } from "../utils/theme";

export default function SelfieCapture({ onCapture, onCancel }) {
  const cameraRef = useRef(null);
  const [permission, requestPermission] = useCameraPermissions();
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (permission && !permission.granted) requestPermission();
  }, [permission]);

  async function take() {
    if (!cameraRef.current || busy) return;
    setBusy(true);
    try {
      const photo = await cameraRef.current.takePictureAsync({
        base64: true,
        quality: 0.3,          // lower quality = smaller payload
        skipProcessing: false, // let the OS downscale/compress
        imageType: "jpg",
      });
      // A verification selfie doesn't need full resolution. If the base64 is
      // still large, that's fine now — the backend cap was raised — but lower
      // quality keeps uploads fast on weak signal.
      onCapture(photo.base64);
    } catch {
      setBusy(false);
    }
  }

  if (!permission) return <View style={styles.center}><ActivityIndicator color={theme.accent} /></View>;
  if (!permission.granted)
    return (
      <View style={styles.center}>
        <Text style={styles.msg}>Camera access is needed to verify your check-in.</Text>
        <TouchableOpacity style={styles.btn} onPress={requestPermission}>
          <Text style={styles.btnText}>Grant Access</Text>
        </TouchableOpacity>
        <TouchableOpacity onPress={onCancel}><Text style={styles.cancel}>Cancel</Text></TouchableOpacity>
      </View>
    );

  return (
    <View style={styles.container}>
      <CameraView ref={cameraRef} style={styles.camera} facing="front" />
      <Text style={styles.hint}>Position your face in frame</Text>
      <View style={styles.controls}>
        <TouchableOpacity onPress={onCancel}>
          <Text style={styles.cancel}>Cancel</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.shutter} onPress={take} disabled={busy}>
          {busy ? <ActivityIndicator color="#fff" /> : <View style={styles.shutterInner} />}
        </TouchableOpacity>
        <View style={{ width: 60 }} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#000" },
  center: { flex: 1, backgroundColor: theme.bg, alignItems: "center", justifyContent: "center", padding: 24 },
  camera: { flex: 1, borderRadius: 0 },
  hint: { color: "#fff", textAlign: "center", paddingVertical: 12, fontSize: 14, backgroundColor: "rgba(0,0,0,0.4)" },
  controls: {
    flexDirection: "row", alignItems: "center", justifyContent: "space-between",
    paddingHorizontal: 30, paddingVertical: 24, backgroundColor: "#000",
  },
  shutter: {
    width: 72, height: 72, borderRadius: 36, backgroundColor: theme.accent,
    alignItems: "center", justifyContent: "center", borderWidth: 4, borderColor: "#fff",
  },
  shutterInner: { width: 56, height: 56, borderRadius: 28, backgroundColor: "#fff" },
  cancel: { color: theme.muted, fontSize: 15, width: 60 },
  msg: { color: theme.text, textAlign: "center", marginBottom: 16, fontSize: 15 },
  btn: { backgroundColor: theme.accent, borderRadius: 10, paddingHorizontal: 24, paddingVertical: 12, marginBottom: 12 },
  btnText: { color: "#fff", fontWeight: "700" },
});
