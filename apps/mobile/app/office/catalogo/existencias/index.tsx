import { Pressable, StyleSheet, Text } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { CatalogOptionCards } from "../../../../src/catalog-option-cards";
import { CatalogProductGrid, type InventoryViewKind } from "../../../../src/catalog-product-grid";
import { Icon, Screen } from "../../../../src/chrome";
import { stitch } from "../../../../src/theme";

const inventoryTypes = [
  { id: "printers" as const, label: "Impresoras", icon: "print" as const },
  { id: "supplies" as const, label: "Suministros", icon: "inventory-2" as const },
];

function parseInventoryKind(value: string | string[] | undefined): InventoryViewKind | "" {
  const raw = Array.isArray(value) ? value[0] : value;
  return raw === "printers" || raw === "supplies" ? raw : "";
}

export default function VerInventario() {
  const { kind: routeKind } = useLocalSearchParams<{ kind?: string }>();
  const kind = parseInventoryKind(routeKind);

  if (!kind) {
    return (
      <Screen>
        <Pressable accessibilityRole="button" onPress={() => router.replace("/office/catalogo")} style={styles.catalogBack}>
          <Icon name="arrow-back" size={16} color={stitch.primary} />
          <Text style={styles.catalogBackText}>Volver al menú de inventario</Text>
        </Pressable>
        <CatalogOptionCards options={inventoryTypes.map(({ id, label, icon }) => ({
          title: label,
          icon,
          onPress: () => router.replace(`/office/catalogo/existencias?kind=${id}`),
        }))} />
      </Screen>
    );
  }

  return (
    <CatalogProductGrid
      key={kind}
      inventory
      inventoryKind={kind}
      onInventoryKindBack={() => router.replace("/office/catalogo/existencias")}
    />
  );
}

const styles = StyleSheet.create({
  catalogBack: { alignSelf: "flex-start", flexDirection: "row", alignItems: "center", gap: 6, minHeight: 36 },
  catalogBackText: { fontSize: 13, fontWeight: "600", color: stitch.primary },
});