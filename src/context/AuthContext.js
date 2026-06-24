// Global auth state — holds the logged-in employee and token lifecycle.
import React, { createContext, useContext, useState, useEffect } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { api, setToken, clearToken } from "../services/api";
import { getDeviceId } from "../utils/device";

const AuthContext = createContext(null);
const EMP_KEY = "ft_employee";

export function AuthProvider({ children }) {
  const [employee, setEmployee] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      const saved = await AsyncStorage.getItem(EMP_KEY);
      if (saved) setEmployee(JSON.parse(saved));
      setLoading(false);
    })();
  }, []);

  async function login(employeeCode, pin) {
    const deviceId = await getDeviceId();
    const res = await api.login(employeeCode, pin, deviceId, "mobile");
    await setToken(res.access_token);
    await AsyncStorage.setItem(EMP_KEY, JSON.stringify(res.employee));
    setEmployee(res.employee);
    return res.employee;
  }

  async function logout() {
    await clearToken();
    await AsyncStorage.removeItem(EMP_KEY);
    setEmployee(null);
  }

  return (
    <AuthContext.Provider value={{ employee, loading, login, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);
