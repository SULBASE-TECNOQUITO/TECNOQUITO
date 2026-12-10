import { useCallback, useMemo, useState } from "react";
import { ActivityIndicator, Image, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { router, useFocusEffect } from "expo-router";
import { loadCatalogProducts, mediaObjectUrl, type CatalogProduct } from "../../../src/api";
import { hasListPrice, moneyLabel } from "../../../src/catalog";
import { EmptyBanner, Icon, Screen } from "../../../src/chrome";
import { ProductRating } from "../../../src/product-rating";
import { readToken } from "../../../src/session";
import { cardShadow, radius, stitch, type } from "../../../src/theme";

function StockPill({ inStock }: { inStock: number }) {
  const ok = inStock === 1;
  return (
    <View style={[styles.stockPill, ok ? styles.stockOk : styles.stockAsk]}>
      <Text style={[styles.stockText, ok ? styles.stockTextOk : styles.stockTextAsk]}>
        {ok ? "Disponible" : "Consultar"}
      </Text>
    </View>
  );
}

function ProductPhoto({
  row,
  featured,
}: {
  row: CatalogProduct;
  featured?: boolean;
}) {
  return (
    <View
      style={[
        styles.photo,
        featured ? styles.photoFeatured : null,
        row.image_key ? styles.photoWhite : null,
      ]}
    >
      {row.image_key ? (
        <Image source={{ uri: mediaObjectUrl(row.image_key) }} style={styles.photoImage} resizeMode="contain" />
      ) : (
        <Icon
          name={row.category_id === "impresoras" ? "print" : "inventory-2"}
          size={featured ? 56 : 40}
          color="#fff"
        />
      )}
    </View>
  );
}

function ProductCard({
  row,
  featured,
}: {
  row: CatalogProduct;
  featured?: boolean;
}) {
  return (
    <Pressable
      style={({ pressed }) => [
        featured ? styles.featured : styles.card,
        pressed && styles.cardPressed,
      ]}
      onPress={() => router.push(`/client/catalogo/${encodeURIComponent(row.id)}`)}
      accessibilityLabel={`Ver ${row.name}`}
    >
      <ProductPhoto row={row} featured={featured} />
      <View style={featured ? styles.featuredBody : styles.cardBody}>
        <Text style={featured ? styles.featuredName : styles.name} numberOfLines={featured ? 2 : 2}>
          {row.name}
        </Text>
        <ProductRating
          rating={row.rating}
          soldLastMonth={row.sold_last_month}
          compact={!featured}
        />
        <Text style={[featured ? styles.featuredPrice : styles.price, styles.priceCenter]}>
          {moneyLabel(row.sale_price)}
        </Text>
        {hasListPrice(row.sale_price, row.list_price) ? (
          <Text style={[styles.listPrice, styles.priceCenter]}>
            Precio Listado: <Text style={styles.listPriceStrike}>{moneyLabel(row.list_price)}</Text>
          </Text>
        ) : null}
        <View style={styles.stockRow}>
          <StockPill inStock={row.in_stock} />
        </View>
      </View>
    </Pressable>
  );
}

export default function ClientCatalogo() {
  const [products, setProducts] = useState<CatalogProduct[]>([]);
  const [query, setQuery] = useState("");
  const [searchFocused, setSearchFocused] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      void (async () => {
        const token = await readToken();
        if (!token) {
          setLoading(false);
          return;
        }
        setLoading(true);
        try {
          const productRows = await loadCatalogProducts(token);
          if (!active) return;
          setProducts(productRows.products);
          setError("");
        } catch (err) {
          if (!active) return;
          setError(err instanceof Error ? err.message : "No se pudo cargar el catálogo");
        } finally {
          setLoading(false);
        }
      })();
      return () => {
        active = false;
      };
    }, []),
  );

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return products;
    return products.filter((row) => {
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
  }, [products, query]);

  const featured = visible[0] ?? null;
  const rest = visible.slice(1);
  const showInitialLoading = loading && products.length === 0 && !error;

  return (
    <Screen>
      <View style={[styles.searchBox, searchFocused && styles.searchBoxFocused]}>
        <Icon name="search" size={22} color={searchFocused ? stitch.primary : "#8a8f96"} />
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder=""
          autoCorrect={false}
          autoCapitalize="none"
          style={styles.search}
          accessibilityLabel="Buscar"
          onFocus={() => setSearchFocused(true)}
          onBlur={() => setSearchFocused(false)}
        />
      </View>

      {error ? <Text style={styles.error}>{error}</Text> : null}
      {showInitialLoading ? (
        <View style={styles.loading}>
          <ActivityIndicator color={stitch.primary} size="large" />
          <Text style={styles.loadingText}>Cargando catálogo…</Text>
        </View>
      ) : null}
      {!loading && visible.length === 0 && !error ? (
        <EmptyBanner
          message={products.length === 0 ? "Aún no hay productos en el catálogo" : "Ningún producto coincide"}
          icon="inventory-2"
        />
      ) : null}

      {featured ? <ProductCard row={featured} featured /> : null}

      {rest.length > 0 ? (
        <View style={styles.grid}>
          {rest.map((row) => (
            <ProductCard key={row.id} row={row} />
          ))}
        </View>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  loading: { alignItems: "center", justifyContent: "center", gap: 12, paddingVertical: 48 },
  loadingText: { ...type.labelMd, color: stitch.secondary },
  searchBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: stitch.surfaceContainer,
    borderWidth: 1.5,
    borderColor: "transparent",
    borderRadius: radius.md,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  searchBoxFocused: {
    backgroundColor: "#fff",
    borderColor: stitch.primary,
  },
  search: {
    flex: 1,
    fontSize: 16,
    color: stitch.onSurface,
    padding: 0,
    outlineStyle: "none" as never,
  },
  error: { ...type.labelMd, color: stitch.error },
  featured: {
    backgroundColor: "#fff",
    borderWidth: 1,
    borderColor: "#ebebeb",
    borderRadius: radius.md,
    overflow: "hidden",
    ...cardShadow,
  },
  featuredBody: { padding: 14, gap: 8 },
  featuredName: { ...type.headlineMd, color: stitch.onSurface },
  featuredPrice: { fontSize: 26, fontWeight: "700", color: stitch.primaryContainer },
  photoFeatured: { aspectRatio: 1.35, borderRadius: 0, marginBottom: 0 },
  grid: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", rowGap: 12 },
  card: {
    width: "48%",
    backgroundColor: "#fff",
    borderWidth: 1,
    borderColor: "#ebebeb",
    borderRadius: radius.md,
    overflow: "hidden",
    ...cardShadow,
  },
  cardBody: { padding: 10, gap: 6 },
  cardPressed: { opacity: 0.9, transform: [{ scale: 0.985 }] },
  photo: {
    width: "100%",
    aspectRatio: 1,
    backgroundColor: stitch.primaryContainer,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  photoWhite: {
    backgroundColor: "#ffffff",
    borderBottomWidth: 1,
    borderBottomColor: "#f0f0f0",
  },
  photoImage: { width: "100%", height: "100%" },
  name: { ...type.labelMd, color: stitch.onSurface, fontWeight: "700", minHeight: 40 },
  price: { fontSize: 18, fontWeight: "700", color: stitch.primaryContainer },
  priceCenter: { textAlign: "center", width: "100%" },
  listPrice: { fontSize: 11, color: stitch.secondary },
  listPriceStrike: { textDecorationLine: "line-through", color: stitch.secondary },
  stockRow: { width: "100%", flexDirection: "row", justifyContent: "flex-end" },
  stockPill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radius.full,
  },
  stockOk: { backgroundColor: stitch.successBg },
  stockAsk: { backgroundColor: stitch.surfaceContainer },
  stockText: { fontSize: 11, fontWeight: "700" },
  stockTextOk: { color: stitch.successText },
  stockTextAsk: { color: stitch.secondary },
});
