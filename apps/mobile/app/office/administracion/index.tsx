import { router } from "expo-router";
import { CatalogOptionCards } from "../../../src/catalog-option-cards";
import { Screen } from "../../../src/chrome";

const destinations = [
  { title: "Control", icon: "fact-check", path: "/office/administracion/control" },
  { title: "Acceso de clientes", icon: "vpn-key", path: "/office/administracion/acceso" },
  { title: "Equipo TecnoQuito", icon: "groups", path: "/office/administracion/equipo" },
  { title: "Invitar técnico", icon: "person-add", path: "/office/administracion/invitar" },
  { title: "Sede TecnoQuito", icon: "location-on", path: "/office/sede" },
  { title: "Precios de servicio técnico", icon: "attach-money", path: "/office/administracion/precios" },
  { title: "Términos y condiciones", icon: "description", path: "/office/administracion/terminos" },
] as const;

export default function AdministracionHome() {
  return (
    <Screen>
      <CatalogOptionCards
        options={destinations.map(({ title, icon, path }) => ({
          title,
          icon,
          onPress: () => router.push(path),
        }))}
      />
    </Screen>
  );
}
