import { useEffect } from "react";
import { Tabs, usePathname } from "expo-router";
import { ClientBootProvider, useClientBoot } from "../../src/client-boot";
import { Icon, useStitchTabOptions, tabIcons } from "../../src/chrome";
import { RoleGate } from "../../src/gate";

function ClientTabs() {
  const { booting, markHomeReady } = useClientBoot();
  const pathname = usePathname();
  const base = useStitchTabOptions();

  // Deep link / ruta que no es Inicio: no esperar al home para quitar el boot.
  useEffect(() => {
    if (!pathname) return;
    const onHome = pathname === "/client" || pathname === "/client/";
    if (onHome) return;
    markHomeReady();
  }, [pathname, markHomeReady]);

  return (
    <Tabs
      screenOptions={{
        ...base,
        tabBarStyle: booting
          ? {
              display: "none",
              height: 0,
              overflow: "hidden",
              opacity: 0,
              position: "absolute",
            }
          : base.tabBarStyle,
      }}
    >
      <Tabs.Screen name="index" options={{ title: "Inicio", tabBarIcon: ({ color }) => <Icon name={tabIcons.home} size={22} color={color} /> }} />
      <Tabs.Screen name="equipos" options={{ title: "Equipos", tabBarIcon: ({ color }) => <Icon name={tabIcons.equipos} size={22} color={color} /> }} />
      <Tabs.Screen name="sedes" options={{ title: "Sedes", tabBarIcon: ({ color }) => <Icon name={tabIcons.sedes} size={22} color={color} /> }} />
      <Tabs.Screen name="catalogo" options={{ title: "Catálogo", tabBarIcon: ({ color }) => <Icon name={tabIcons.catalogo} size={22} color={color} /> }} />
      <Tabs.Screen name="perfil" options={{ title: "Perfil", tabBarIcon: ({ color }) => <Icon name={tabIcons.perfil} size={22} color={color} /> }} />
      <Tabs.Screen name="servicios" options={{ href: null, title: "Servicios" }} />
      <Tabs.Screen name="ticket/[id]" options={{ href: null, title: "Ticket" }} />
      <Tabs.Screen name="notificaciones" options={{ href: null, title: "Notificaciones" }} />
    </Tabs>
  );
}

export default function ClientLayout() {
  return (
    <RoleGate allow="client">
      <ClientBootProvider>
        <ClientTabs />
      </ClientBootProvider>
    </RoleGate>
  );
}
