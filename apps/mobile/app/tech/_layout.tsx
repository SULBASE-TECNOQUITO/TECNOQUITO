import { Tabs } from "expo-router";
import { RoleGate } from "../../src/gate";

export default function TechLayout() {
  return (
    <RoleGate allow="technician">
      <Tabs screenOptions={{ headerShown: false }}>
        <Tabs.Screen name="index" options={{ title: "Servicios" }} />
        <Tabs.Screen name="historial" options={{ title: "Historial" }} />
        <Tabs.Screen name="perfil" options={{ title: "Perfil" }} />
        <Tabs.Screen name="ticket/[id]" options={{ href: null, title: "Visita" }} />
      </Tabs>
    </RoleGate>
  );
}
