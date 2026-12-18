import { useCallback, useEffect, useMemo, useState } from "react";
import { AccessibilityInfo, ActivityIndicator, Alert, Animated, Easing, Image, Platform, Pressable, Text, TextInput, View, StyleSheet } from "react-native";
import { router, useFocusEffect } from "expo-router";
import {
  deleteCatalogLookup,
  loadCatalogLookup,
  loadCatalogProducts,
  mediaObjectUrl,
  type CatalogLookup,
  type CatalogProduct,
} from "./api";
import { moneyLabel } from "./catalog";
import { EmptyBanner, Icon, Screen } from "./chrome";
import { readToken } from "./session";
import { stitch, type } from "./theme";

function CatalogNoResults() {
  const [sweep] = useState(() => new Animated.Value(0));

  useEffect(() => {
    let active = true;
    sweep.setValue(0);
    const timing = { easing: Easing.inOut(Easing.sin), useNativeDriver: true, isInteraction: false };
    const searchMotion = Animated.sequence([
      Animated.timing(sweep, { ...timing, toValue: -1, duration: 370 }),
      Animated.timing(sweep, { ...timing, toValue: 1, duration: 570 }),
      Animated.timing(sweep, { ...timing, toValue: 0, duration: 370 }),
    ]);
    const reducedMotion = Platform.OS === "web"
      ? Promise.resolve(typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches)
      : AccessibilityInfo.isReduceMotionEnabled();
    void reducedMotion.then((reduce) => {
      if (active && !reduce) searchMotion.start();
    }).catch(() => undefined);
    return () => {
      active = false;
      searchMotion.stop();
    };
  }, [sweep]);

  const translateX = sweep.interpolate({ inputRange: [-1, 1], outputRange: [-6, 6] });
  const rotate = sweep.interpolate({ inputRange: [-1, 1], outputRange: ["-4deg", "4deg"] });
  return (
    <View style={styles.noResults}>
      <Animated.Image
        source={require("../assets/teki-search.png")}
        style={[styles.searchPanda, { transform: [{ translateX }, { rotate }] }]}
        resizeMode="contain"
        accessible={false}
      />
      <Text accessibilityLiveRegion="polite" style={styles.noResultsTitle}>No encontramos productos</Text>
      <Text style={styles.noResultsHint}>Prueba con el modelo, el color o la referencia.</Text>
    </View>
  );
}

function normalizeSearch(value: string) {
  return value.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
}

export type InventoryViewKind = "printers" | "supplies";

export function CatalogProductGrid({
  inventory = false,
  inventoryKind,
  onInventoryKindBack,
}: {
  inventory?: boolean;
  inventoryKind?: InventoryViewKind;
  onInventoryKindBack?: () => void;
}) {
  const [products, setProducts] = useState<CatalogProduct[]>([]);
  const [categories, setCategories] = useState<CatalogLookup[]>([]);
  const [loading, setLoading] = useState(true);
  const [category, setCategory] = useState("all");
  const [menu, setMenu] = useState(false);
  const [query, setQuery] = useState("");
  const [message, setMessage] = useState("");

  const reload = useCallback(async () => {
    setMessage("");
    try {
      const token = await readToken();
      if (!token) throw new Error("Sesión no válida");
      const [productRows, categoryRows] = await Promise.all([
        loadCatalogProducts(token, { fresh: true }),
        loadCatalogLookup(token, "categories"),
      ]);
      setProducts(productRows.products);
      setCategories(categoryRows.items);
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "No se pudieron cargar los productos.");
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void reload();
    }, [reload]),
  );

  const visible = useMemo(() => {
    const words = normalizeSearch(query).trim().split(/\s+/).filter(Boolean);
    return products.filter((row) => {
      if (inventoryKind === "printers" && row.category_id !== "impresoras") return false;
      if (inventoryKind === "supplies" && row.category_id === "impresoras") return false;
      if (category !== "all" && row.category_id !== category) return false;
      if (!words.length) return true;
      const haystack = normalizeSearch([
        row.name,
        row.sku,
        row.brand_name,
        row.category_name,
        row.series_name,
        row.max_format_name,
        row.description,
      ]
        .filter(Boolean)
        .join(" "));
      return words.every((word) => haystack.includes(word));
    });
  }, [products, category, query, inventoryKind]);

  const selectedLabel =
    category === "all" ? "Categoría" : categories.find((item) => item.id === category)?.name ?? category;

  function confirmRemoveCategory(item: CatalogLookup) {
    Alert.alert("Borrar", `¿Borrar “${item.name}”?`, [
      { text: "Cancelar", style: "cancel" },
      {
        text: "Borrar",
        style: "destructive",
        onPress: () => {
          void (async () => {
            const token = await readToken();
            if (!token) return;
            setMessage("");
            try {
              await deleteCatalogLookup(token, "categories", item.id);
              if (category === item.id) setCategory("all");
              await reload();
            } catch (err) {
              setMessage(err instanceof Error ? err.message : "No se pudo borrar la categoría");
            }
          })();
        },
      },
    ]);
  }

  return (
    <Screen>
      <Pressable
        accessibilityRole="button"
        onPress={() => (onInventoryKindBack ? onInventoryKindBack() : router.replace("/office/catalogo"))}
        style={styles.catalogBack}
      >
        <Icon name="arrow-back" size={16} color={stitch.primary} />
        <Text style={styles.catalogBackText}>
          {onInventoryKindBack ? "Volver a ver inventario" : "Volver a inventario"}
        </Text>
      </Pressable>
      {inventory && inventoryKind ? (
        <Text style={styles.inventoryKindTitle}>
          {inventoryKind === "printers" ? "Impresoras" : "Suministros"}
        </Text>
      ) : null}
      <View style={styles.toolbar}>
        {inventory && inventoryKind ? null : (
          <Pressable style={styles.filter} onPress={() => setMenu((open) => !open)}>
            <Text style={styles.filterText}>{selectedLabel}</Text>
            <Text style={styles.caret}>{menu ? "▴" : "▾"}</Text>
          </Pressable>
        )}
        {!inventory ? <Pressable style={styles.add} onPress={() => router.push("/office/catalogo/nuevo")}>
          <Icon name="add" size={18} color="#fff" />
          <Text style={styles.addText}>Añadir producto</Text>
        </Pressable> : inventory && inventoryKind ? <View style={{ flex: 1 }} /> : null}
      </View>
      {menu && !(inventory && inventoryKind) ? (
        <View style={styles.menu}>
          <Pressable
            onPress={() => {
              setCategory("all");
              setMenu(false);
            }}
            style={[styles.option, category === "all" && styles.optionOn]}
          >
            <Text style={[styles.optionText, category === "all" && styles.optionTextOn]}>Todas</Text>
          </Pressable>
          {categories.map((item) => {
            const selected = item.id === category;
            return (
              <View key={item.id} style={[styles.optionRow, selected && styles.optionOn]}>
                <Pressable
                  style={styles.optionMain}
                  onPress={() => {
                    setCategory(item.id);
                    setMenu(false);
                  }}
                >
                  <Text style={[styles.optionText, selected && styles.optionTextOn]}>{item.name}</Text>
                </Pressable>
                {inventory || item.protected === 1 ? null : (
                  <Pressable
                    onPress={() => confirmRemoveCategory(item)}
                    accessibilityLabel={`Borrar ${item.name}`}
                    style={styles.trash}
                  >
                    <Icon name="delete-outline" size={18} color={stitch.primary} />
                  </Pressable>
                )}
              </View>
            );
          })}
        </View>
      ) : null}
      <TextInput
        value={query}
        onChangeText={setQuery}
        placeholder="Buscar por nombre, SKU o marca"
        placeholderTextColor={stitch.secondary}
        autoCorrect={false}
        autoCapitalize="none"
        style={styles.search}
      />
      {message ? <Text style={styles.message}>{message}</Text> : null}
      {loading && products.length === 0 ? (
        <View style={{ paddingVertical: 40, alignItems: "center" }}>
          <ActivityIndicator size="large" color={stitch.primary} />
        </View>
      ) : products.length === 0 ? (
        message ? null : <EmptyBanner message={inventory ? "Aún no hay productos." : "Aún no hay productos. Añade el primero."} icon="inventory-2" />
      ) : visible.length === 0 ? (
        <CatalogNoResults />
      ) : null}
      <View style={styles.grid}>
        {visible.map((row) => (
          <Pressable
            key={row.id}
            style={({ pressed }) => [styles.card, pressed && styles.cardPressed]}
            onPress={() => router.push(inventory
              ? {
                pathname: "/office/catalogo/existencias/[id]",
                params: { id: row.id, ...(inventoryKind ? { inventoryKind } : {}) },
              }
              : { pathname: "/office/catalogo/[id]", params: { id: row.id } })}
            accessibilityRole="button"
            accessibilityLabel={inventory
              ? row.category_id === "impresoras"
                ? `Inventario por artículos: ${row.name}. Stock: ${row.stock_qty ?? 0}. En renta: ${row.rented_qty ?? 0}. Vendidos: ${row.sold_qty ?? 0}.`
                : `Inventario por artículos: ${row.name}. Stock: ${row.stock_qty ?? 0}.`
              : `Editar ${row.name}. Stock: ${row.stock_qty ?? 0}`}
          >
            <View style={[styles.photo, row.image_key ? styles.photoWhite : null]}>
              {row.image_key ? (
                <Image source={{ uri: mediaObjectUrl(row.image_key) }} style={styles.photoImage} resizeMode="contain" />
              ) : (
                <Icon name={row.category_id === "impresoras" ? "print" : "inventory-2"} size={36} color="#fff" />
              )}
            </View>
            <Text style={styles.name} numberOfLines={2}>
              {row.name}
            </Text>
            <Text style={styles.ref}>SKU: {row.sku}</Text>
            <Text style={styles.spec} numberOfLines={2}>
              {[
                row.category_name,
                row.brand_name,
                row.series_name,
                row.max_format_name,
                row.ppm != null ? `${row.ppm} ppm` : "",
              ]
                .filter(Boolean)
                .join(" · ")}
            </Text>
            {!inventory ? <Text style={styles.price}>{moneyLabel(row.sale_price)}</Text> : null}
            {inventory ? (
              row.category_id === "impresoras" ? (
                <View style={styles.stockBlock}>
                  <Text style={styles.stock}>Stock: {row.stock_qty ?? 0}</Text>
                  <Text style={styles.stock}>En renta: {row.rented_qty ?? 0}</Text>
                  <Text style={styles.stock}>Vendidos: {row.sold_qty ?? 0}</Text>
                </View>
              ) : (
                <Text style={styles.stock}>Stock: {row.stock_qty ?? 0}</Text>
              )
            ) : (
              <Text style={styles.stock}>Stock: {row.stock_qty ?? 0}</Text>
            )}
          </Pressable>
        ))}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  catalogBack: { alignSelf: "flex-start", flexDirection: "row", alignItems: "center", gap: 6, minHeight: 36 },
  catalogBackText: { fontSize: 13, fontWeight: "600", color: stitch.primary },
  inventoryKindTitle: { ...type.headlineMd, color: stitch.onSurface, marginBottom: 4 },
  noResults: { alignItems: "center", gap: 5, paddingHorizontal: 20, paddingVertical: 20 },
  searchPanda: { width: 144, height: 144, marginBottom: 4 },
  noResultsTitle: { ...type.labelMd, fontWeight: "700", color: stitch.onSurface, textAlign: "center" },
  noResultsHint: { ...type.bodyMd, color: stitch.secondary, textAlign: "center" },
  toolbar: { flexDirection: "row", alignItems: "center", gap: 8 },
  filter: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: "#fff",
    borderWidth: 1,
    borderColor: "rgba(183,0,12,0.18)",
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 12,
  },
  filterText: { ...type.labelMd, color: stitch.onSurface, fontWeight: "700" },
  caret: { color: stitch.primary, fontSize: 14 },
  add: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: stitch.primaryContainer,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 12,
  },
  addText: { color: "#fff", fontSize: 13, fontWeight: "700" },
  menu: {
    backgroundColor: "#fff",
    borderWidth: 1,
    borderColor: stitch.surfaceContainerHigh,
    borderRadius: 12,
    overflow: "hidden",
  },
  option: { paddingHorizontal: 14, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: stitch.surfaceContainer },
  optionRow: {
    flexDirection: "row",
    alignItems: "center",
    borderBottomWidth: 1,
    borderBottomColor: stitch.surfaceContainer,
    paddingRight: 4,
  },
  optionMain: { flex: 1, paddingHorizontal: 14, paddingVertical: 12 },
  optionOn: { backgroundColor: "#fff1f1" },
  optionText: { ...type.bodyMd, color: stitch.onSurface },
  optionTextOn: { color: stitch.primary, fontWeight: "700" },
  trash: { paddingHorizontal: 10, paddingVertical: 10 },
  search: {
    backgroundColor: "#fff",
    borderWidth: 1,
    borderColor: "rgba(183,0,12,0.14)",
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 16,
    color: stitch.onSurface,
  },
  message: { color: stitch.primary, fontWeight: "600" },
  grid: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", rowGap: 12 },
  card: {
    width: "48%",
    backgroundColor: "#fff",
    borderWidth: 1,
    borderColor: "#e6e6e6",
    borderRadius: 8,
    padding: 10,
    gap: 4,
  },
  cardPressed: { opacity: 0.92 },
  photo: {
    width: "100%",
    aspectRatio: 1,
    borderRadius: 6,
    backgroundColor: stitch.primaryContainer,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 6,
    overflow: "hidden",
  },
  photoWhite: {
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: "#e6e6e6",
  },
  photoImage: { width: "100%", height: "100%" },
  name: { ...type.labelMd, color: stitch.onSurface, fontWeight: "700", minHeight: 40 },
  ref: { fontSize: 10, letterSpacing: 0.4, color: stitch.secondary, fontWeight: "600" },
  spec: { fontSize: 12, color: stitch.secondary, minHeight: 32 },
  price: { fontSize: 16, fontWeight: "700", color: stitch.primaryContainer, marginTop: 2, textDecorationLine: "underline" },
  stockBlock: { gap: 2, marginTop: 2 },
  stock: { fontSize: 11, color: stitch.secondary },
});
