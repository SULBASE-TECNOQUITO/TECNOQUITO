import { Tabs } from "expo-router";
import { RoleGate } from "../../src/gate";

export default function OfficeLayout() {
  return (
    <RoleGate allow="supervisor">
      <Tabs screenOptions={{ headerShown: false }}>
        <Tabs.Screen name="index" options={{ title: "Tickets" }} />
        <Tabs.Screen name="clientes" options={{ title: "Clientes" }} />
        <Tabs.Screen name="catalogo" options={{ title: "Catálogo" }} />
        <Tabs.Screen name="perfil" options={{ title: "Perfil" }} />
        <Tabs.Screen name="ticket/[id]" options={{ href: null, title: "Ticket" }} />
        <Tabs.Screen name="rutas" options={{ href: null, title: "Rutas" }} />
      </Tabs>
    </RoleGate>
  );
}
