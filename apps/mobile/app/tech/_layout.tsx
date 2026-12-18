import { Tabs } from "expo-router";
import { Icon, useStitchTabOptions, tabIcons } from "../../src/chrome";
import { RoleGate } from "../../src/gate";
import { TechLocationReporter } from "../../src/tech-location-reporter";

export default function TechLayout() {
  const tabOptions = useStitchTabOptions();
  return (
    <RoleGate allow="technician">
      <>
        <TechLocationReporter />
        <Tabs screenOptions={tabOptions}>
          <Tabs.Screen
            name="tickets"
            options={{ title: "Tickets", tabBarIcon: ({ color }) => <Icon name={tabIcons.tickets} size={22} color={color} /> }}
          />
          <Tabs.Screen
            name="index"
            options={{ title: "Ruta", tabBarIcon: ({ color }) => <Icon name={tabIcons.ruta} size={22} color={color} /> }}
          />
          <Tabs.Screen
            name="perfil"
            options={{ title: "Perfil", tabBarIcon: ({ color }) => <Icon name={tabIcons.perfil} size={22} color={color} /> }}
          />
          <Tabs.Screen name="historial" options={{ href: null, title: "Historial" }} />
          <Tabs.Screen name="ticket/[id]" options={{ href: null, title: "Visita" }} />
          <Tabs.Screen name="notificaciones" options={{ href: null, title: "Notificaciones" }} />
        </Tabs>
      </>
    </RoleGate>
  );
}
