import { router } from "expo-router";
import { CatalogOptionCards } from "../../../src/catalog-option-cards";
import { Screen } from "../../../src/chrome";

const destinations = [
  { title: "Registrar artículos", icon: "post-add", path: "/office/catalogo/productos" },
  { title: "Registrar Inventario", icon: "qr-code-scanner", path: "/office/catalogo/inventario" },
  { title: "Importar Excel", icon: "upload-file", path: "/office/catalogo/importar-excel" },
  { title: "Registrar egreso", icon: "outbox", path: "/office/catalogo/egreso" },
  { title: "Renovaciones y devoluciones", icon: "autorenew", path: "/office/catalogo/ciclo" },
  { title: "Buscador", icon: "auto-awesome", path: "/office/catalogo/buscador" },
  { title: "Inventario por artículos", icon: "category", path: "/office/catalogo/existencias" },
  { title: "Baja operativa", icon: "smart-toy", path: "/office/catalogo/baja-operativa" },
] as const;

export default function Catalogo() {
  return (
    <Screen>
      <CatalogOptionCards options={destinations.map(({ title, icon, image, path }) => ({
        title,
        icon,
        image,
        onPress: () => router.push(path),
      }))} />
    </Screen>
  );
}
