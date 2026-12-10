import { useCallback, useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Alert, Image, Pressable, Text, TextInput, View, StyleSheet } from "react-native";
import { router, useFocusEffect } from "expo-router";
import {
  deleteCatalogLookup,
  loadCatalogLookup,
  loadCatalogProducts,
  mediaObjectUrl,
  type CatalogLookup,
  type CatalogProduct,
} from "../../../src/api";
import { moneyLabel } from "../../../src/catalog";
import { EmptyBanner, Icon, Screen } from "../../../src/chrome";
import { readToken } from "../../../src/session";
import { stitch, type } from "../../../src/theme";

export default function Catalogo() {
  const [products, setProducts] = useState<CatalogProduct[]>([]);
  const [categories, setCategories] = useState<CatalogLookup[]>([]);
  const [loading, setLoading] = useState(true);
  const [category, setCategory] = useState("all");
  const [menu, setMenu] = useState(false);
  const [query, setQuery] = useState("");
  const [message, setMessage] = useState("");

  const reload = useCallback(async () => {
    const token = await readToken();
    if (!token) {
      setLoading(false);
      return;
    }
    try {
      const [productRows, categoryRows] = await Promise.all([
        loadCatalogProducts(token),
        loadCatalogLookup(token, "categories"),
      ]);
      setProducts(productRows.products);
      setCategories(categoryRows.items);
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void reload();
    }, [reload]),
  );

  useEffect(() => {
    void reload();
  }, [reload]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return products.filter((row) => {
      if (category !== "all" && row.category_id !== category) return false;
      if (!q) return true;
      const haystack = [
        row.name,
        row.sku,
        row.brand_name,
        row.category_name,
        row.series_name,
        row.max_format_name,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [products, category, query]);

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
      <View style={styles.toolbar}>
        <Pressable style={styles.filter} onPress={() => setMenu((open) => !open)}>
          <Text style={styles.filterText}>{selectedLabel}</Text>
          <Text style={styles.caret}>{menu ? "▴" : "▾"}</Text>
        </Pressable>
        <Pressable style={styles.add} onPress={() => router.push("/office/catalogo/nuevo")}>
          <Icon name="add" size={18} color="#fff" />
          <Text style={styles.addText}>Añadir producto</Text>
        </Pressable>
      </View>
      {menu ? (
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
                {item.protected === 1 ? null : (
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
      ) : visible.length === 0 ? (
        <EmptyBanner
          message={products.length === 0 ? "Aún no hay productos. Añade el primero." : "Ningún producto coincide"}
          icon="inventory-2"
        />
      ) : null}
      <View style={styles.grid}>
        {visible.map((row) => (
          <Pressable
            key={row.id}
            style={({ pressed }) => [styles.card, pressed && styles.cardPressed]}
            onPress={() => router.push(`/office/catalogo/${row.id}`)}
            accessibilityLabel={`Editar ${row.name}`}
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
            <Text style={styles.price}>{moneyLabel(row.sale_price)}</Text>
            <Text style={styles.stock}>
              {row.in_stock === 1 ? `Con stock · ${row.stock_qty}` : "Sin stock"}
            </Text>
          </Pressable>
        ))}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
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
  stock: { fontSize: 11, color: stitch.secondary },
});
