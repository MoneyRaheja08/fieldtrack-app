// Navigation root: auth gate -> bottom tabs for employees.
import React from "react";
import { ActivityIndicator, View } from "react-native";
import { NavigationContainer } from "@react-navigation/native";
import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import { Ionicons } from "@expo/vector-icons";

import { useAuth } from "../context/AuthContext";
import LoginScreen from "../screens/LoginScreen";
import HomeScreen from "../screens/HomeScreen";
import HistoryScreen from "../screens/HistoryScreen";
import ReportsScreen from "../screens/ReportsScreen";
import { theme } from "../utils/theme";

const Tab = createBottomTabNavigator();

const navTheme = {
  dark: true,
  colors: {
    primary: theme.accent, background: theme.bg, card: theme.surface,
    text: theme.text, border: theme.border, notification: theme.accent,
  },
};

function Tabs() {
  return (
    <Tab.Navigator
      screenOptions={({ route }) => ({
        headerShown: false,
        tabBarStyle: { backgroundColor: theme.surface, borderTopColor: theme.border },
        tabBarActiveTintColor: theme.accent,
        tabBarInactiveTintColor: theme.muted,
        tabBarIcon: ({ color, size }) => {
          const icon = route.name === "Clock" ? "time" : route.name === "Reports" ? "bar-chart" : "list";
          return <Ionicons name={icon} size={size} color={color} />;
        },
      })}
    >
      <Tab.Screen name="Clock" component={HomeScreen} />
      <Tab.Screen name="Reports" component={ReportsScreen} />
      <Tab.Screen name="History" component={HistoryScreen} />
    </Tab.Navigator>
  );
}

export default function RootNavigator() {
  const { employee, loading } = useAuth();

  if (loading)
    return (
      <View style={{ flex: 1, backgroundColor: theme.bg, alignItems: "center", justifyContent: "center" }}>
        <ActivityIndicator color={theme.accent} size="large" />
      </View>
    );

  return (
    <NavigationContainer theme={navTheme}>
      {employee ? <Tabs /> : <LoginScreen />}
    </NavigationContainer>
  );
}
