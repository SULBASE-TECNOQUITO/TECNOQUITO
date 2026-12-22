import { Text } from "react-native";
import { router } from "expo-router";
import { CatalogOptionCards } from "../../../src/catalog-option-cards";
import { Card, Screen } from "../../../src/chrome";
import { currentProfile } from "../../../src/session";
import { stitch, type } from "../../../src/theme";

const destinations = [
  { title: "Administradores", subtitle: "Asignar o desactivar cuentas de administrador.", icon: "shield", path: "/office/administracion/admins" },
  { title: "Acceso de clientes", icon: "vpn-key", path: "/office/administracion/acceso" },
  { title: "Equipo TecnoQuito", icon: "groups", path: "/office/administracion/equipo" },
  { title: "Invitar técnico", icon: "person-add", path: "/office/administracion/invitar" },
  { title: "Sede TecnoQuito", icon: "location-on", path: "/office/sede" },
  { title: "Precios de servicio técnico", icon: "attach-money", path: "/office/administracion/precios" },
  { title: "Términos y condiciones", icon: "description", path: "/office/administracion/terminos" },
] as const;

export default function AdministracionHome() {
  const isSuperAdmin = currentProfile()?.role === "supervisor";
  if (!isSuperAdmin) {
    return (
      <Screen>
        <Card>
          <Text style={{ ...type.headlineMd, color: stitch.onSurface }}>Acceso restringido</Text>
          <Text style={{ ...type.bodyMd, color: stitch.secondary, marginTop: 6 }}>
            Esta sección está disponible solo para el Superadmin.
          </Text>
        </Card>
      </Screen>
    );
  }
  return (
    <Screen>
      <CatalogOptionCards
        options={destinations.map((item) => ({
          title: item.title,
          subtitle: "subtitle" in item ? item.subtitle : undefined,
          icon: item.icon,
          onPress: () => router.push(item.path),
        }))}
      />
    </Screen>
  );
}
