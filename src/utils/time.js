// Parse backend timestamps as UTC even when the trailing 'Z' is missing,
// so they display correctly in the device's local timezone (e.g. IST).
export function asUTC(t) {
  if (!t) return null;
  if (typeof t === "string" && !/[zZ]|[+-]\d{2}:?\d{2}$/.test(t)) {
    t = t + "Z";
  }
  return new Date(t);
}

export function fmtTime(t) {
  const d = asUTC(t);
  return d ? d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "—";
}
