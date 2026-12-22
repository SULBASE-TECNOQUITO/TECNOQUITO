import { useEffect } from "react";
import { Tabs, usePathname } from "expo-router";
import { Icon, useStitchTabOptions, tabIcons } from "../../src/chrome";
import { ClientBootProvider, useClientBoot } from "../../src/client-boot";
import { RoleGate } from "../../src/gate";
import { OfficeDayProvider } from "../../src/office-day";
import { currentProfile } from "../../src/session";

function OfficeTabs() {
  const { booting, markHomeReady } = useClientBoot();
  const pathname = usePathname();
  const base = useStitchTabOptions();
  const isSuperAdmin = currentProfile()?.role === "supervisor";

  // Deep link / ruta que no es Tickets: no esperar al home para quitar el boot.
  useEffect(() => {
    if (!pathname) return;
    const onHome = pathname === "/office" || pathname === "/office/";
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
      <Tabs.Screen name="index" options={{ title: "Items", tabBarIcon: ({ color }) => <Icon name={tabIcons.tickets} size={22} color={color} /> }} />
      <Tabs.Screen name="clientes" options={{ title: "Clientes", tabBarIcon: ({ color }) => <Icon name={tabIcons.clientes} size={22} color={color} /> }} />
      <Tabs.Screen name="catalogo" options={{ title: "Inventario", tabBarIcon: ({ color }) => <Icon name={tabIcons.catalogo} size={22} color={color} /> }} />
      <Tabs.Screen
        name="administracion"
        options={{
          title: "Administración",
          href: isSuperAdmin ? undefined : null,
          tabBarIcon: ({ color }) => <Icon name="admin-panel-settings" size={22} color={color} />,
        }}
      />
      <Tabs.Screen name="perfil" options={{ title: "Perfil", tabBarIcon: ({ color }) => <Icon name={tabIcons.perfil} size={22} color={color} /> }} />
      <Tabs.Screen name="mapas" options={{ href: null, title: "Mapas" }} />
      <Tabs.Screen name="plantillas" options={{ href: null, title: "Plantillas" }} />
      <Tabs.Screen name="informes" options={{ href: null, title: "Informes" }} />
      <Tabs.Screen name="ticket/[id]" options={{ href: null, title: "Ticket" }} />
      <Tabs.Screen name="solicitud/[id]" options={{ href: null, title: "Solicitud" }} />
      <Tabs.Screen name="visita/[ticketId]" options={{ href: null, title: "Visita" }} />
      <Tabs.Screen name="notificaciones" options={{ href: null, title: "Notificaciones" }} />
      <Tabs.Screen name="rutas" options={{ href: null, title: "Rutas" }} />
      <Tabs.Screen name="sede" options={{ href: null, title: "Sede TecnoQuito" }} />
      <Tabs.Screen name="equipo" options={{ href: null, title: "Equipo TecnoQuito" }} />
      <Tabs.Screen name="terminos" options={{ href: null, title: "Términos y condiciones" }} />
    </Tabs>
  );
}

export default function OfficeLayout() {
  return (
    <RoleGate allow={["admin", "supervisor"]}>
      <ClientBootProvider>
        <OfficeDayProvider>
          <OfficeTabs />
        </OfficeDayProvider>
      </ClientBootProvider>
    </RoleGate>
  );
}
