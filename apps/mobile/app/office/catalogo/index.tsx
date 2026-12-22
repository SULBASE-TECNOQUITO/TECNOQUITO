import { router } from "expo-router";
import { CatalogOptionCards } from "../../../src/catalog-option-cards";
import { Screen } from "../../../src/chrome";

const destinations = [
  {
    title: "Registrar artículos",
    subtitle: "Crea un modelo o producto nuevo (SKU, foto, precio).",
    icon: "post-add",
    path: "/office/catalogo/productos",
  },
  {
    title: "Registrar Inventario",
    subtitle: "Suma unidades o escanea series de un artículo ya creado.",
    icon: "qr-code-scanner",
    path: "/office/catalogo/inventario",
  },
  { title: "Registrar egreso", icon: "outbox", path: "/office/catalogo/egreso" },
  { title: "Renovaciones y devoluciones", icon: "autorenew", path: "/office/catalogo/ciclo" },
  { title: "Buscador", icon: "auto-awesome", path: "/office/catalogo/buscador" },
  { title: "Inventario por artículos", icon: "category", path: "/office/catalogo/existencias" },
  { title: "Baja operativa", icon: "smart-toy", path: "/office/catalogo/baja-operativa" },
] as const;

export default function Catalogo() {
  return (
    <Screen>
      <CatalogOptionCards options={destinations.map((item) => ({
        title: item.title,
        subtitle: "subtitle" in item ? item.subtitle : undefined,
        icon: item.icon,
        onPress: () => router.push(item.path),
      }))} />
    </Screen>
  );
}
