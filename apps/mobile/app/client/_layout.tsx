import { Tabs } from "expo-router";
import { RoleGate } from "../../src/gate";

export default function ClientLayout() {
  return (
    <RoleGate allow="client">
      <Tabs screenOptions={{ headerShown: false }}>
        <Tabs.Screen name="index" options={{ title: "Inicio" }} />
        <Tabs.Screen name="equipos" options={{ title: "Equipos" }} />
        <Tabs.Screen name="servicios" options={{ title: "Servicios" }} />
        <Tabs.Screen name="perfil" options={{ title: "Perfil" }} />
        <Tabs.Screen name="ticket/[id]" options={{ href: null, title: "Ticket" }} />
      </Tabs>
    </RoleGate>
  );
}
