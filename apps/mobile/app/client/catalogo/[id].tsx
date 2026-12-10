import { useCallback, useMemo, useState } from "react";
import { Image, Pressable, StyleSheet, Text, View } from "react-native";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import {
  loadCatalogProduct,
  loadCatalogProducts,
  loadCatalogSalesContact,
  mediaObjectUrl,
  type CatalogProduct,
} from "../../../src/api";
import { hasListPrice, moneyLabel } from "../../../src/catalog";
import { Badge, Card, Icon, Screen } from "../../../src/chrome";
import { openWhatsApp } from "../../../src/geo";
import { ProductRating } from "../../../src/product-rating";
import { readToken } from "../../../src/session";
import { radius, space, stitch, type } from "../../../src/theme";

function ProductThumb({
  row,
  onPress,
}: {
  row: CatalogProduct;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.moreCard, pressed && { opacity: 0.92 }]}
      accessibilityLabel={`Ver ${row.name}`}
    >
      <View style={[styles.morePhoto, row.image_key ? styles.photoWhite : null]}>
        {row.image_key ? (
          <Image source={{ uri: mediaObjectUrl(row.image_key) }} style={styles.photoImage} resizeMode="contain" />
        ) : (
          <Icon name={row.category_id === "impresoras" ? "print" : "inventory-2"} size={28} color="#fff" />
        )}
      </View>
      <Text style={styles.moreName} numberOfLines={2}>
        {row.name}
      </Text>
      <Text style={styles.morePrice}>{moneyLabel(row.sale_price)}</Text>
    </Pressable>
  );
}

export default function ClientProducto() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [product, setProduct] = useState<CatalogProduct | null>(null);
  const [catalog, setCatalog] = useState<CatalogProduct[]>([]);
  const [salesPhone, setSalesPhone] = useState<string | null>(null);
  const [error, setError] = useState("");

  useFocusEffect(
    useCallback(() => {
      void (async () => {
        const token = await readToken();
        if (!token || !id) return;
        try {
          const [detail, list, sales] = await Promise.all([
            loadCatalogProduct(token, id),
            loadCatalogProducts(token),
            loadCatalogSalesContact(token),
          ]);
          setProduct(detail.product);
          setCatalog(list.products);
          setSalesPhone(sales.phone);
          setError("");
        } catch (err) {
          setError(err instanceof Error ? err.message : "No se pudo cargar");
          setProduct(null);
        }
      })();
    }, [id]),
  );

  const moreOptions = useMemo(() => {
    if (!product) return [];
    const sameCategory = catalog.filter(
      (row) => row.id !== product.id && row.category_id === product.category_id,
    );
    if (sameCategory.length >= 2) return sameCategory.slice(0, 2);
    const rest = catalog.filter(
      (row) => row.id !== product.id && row.category_id !== product.category_id,
    );
    return [...sameCategory, ...rest].slice(0, 2);
  }, [catalog, product]);

  return (
    <Screen>
      <Pressable
        onPress={() => {
          if (router.canGoBack()) router.back();
          else router.replace("/client/catalogo");
        }}
        style={styles.back}
        hitSlop={8}
      >
        <Icon name="arrow-back" size={22} color={stitch.onSurface} />
        <Text style={styles.backText}>Catálogo</Text>
      </Pressable>

      {error ? <Text style={styles.error}>{error}</Text> : null}
      {product ? (
        <>
          <Card style={styles.hero}>
            <View style={[styles.photo, product.image_key ? styles.photoWhite : null]}>
              {product.image_key ? (
                <Image
                  source={{ uri: mediaObjectUrl(product.image_key) }}
                  style={styles.photoImage}
                  resizeMode="contain"
                />
              ) : (
                <Icon
                  name={product.category_id === "impresoras" ? "print" : "inventory-2"}
                  size={56}
                  color={stitch.secondary}
                />
              )}
            </View>
            <Text style={styles.name}>{product.name}</Text>
            <Text style={styles.sku}>SKU {product.sku}</Text>
            <View style={styles.badges}>
              {product.category_name ? <Badge text={product.category_name} tone="type" /> : null}
              {product.brand_name ? <Badge text={product.brand_name} /> : null}
              <Badge
                text={product.in_stock === 1 ? "Disponible" : "Consultar"}
                tone={product.in_stock === 1 ? "ok" : "neutral"}
              />
            </View>
            <ProductRating rating={product.rating} soldLastMonth={product.sold_last_month} />
            <Text style={styles.price}>{moneyLabel(product.sale_price)}</Text>
            {hasListPrice(product.sale_price, product.list_price) ? (
              <Text style={styles.listPrice}>
                Precio Listado: <Text style={styles.listPriceStrike}>{moneyLabel(product.list_price)}</Text>
              </Text>
            ) : null}
          </Card>

          <Card style={styles.block}>
            <Text style={styles.label}>Especificaciones</Text>
            {[
              product.series_name ? `Serie: ${product.series_name}` : null,
              product.max_format_name ? `Formato: ${product.max_format_name}` : null,
              product.ppm != null ? `Velocidad: ${product.ppm} ppm` : null,
            ]
              .filter(Boolean)
              .map((line) => (
                <Text key={String(line)} style={styles.spec}>
                  {line}
                </Text>
              ))}
            {!product.series_name && !product.max_format_name && product.ppm == null ? (
              <Text style={styles.spec}>Sin especificaciones adicionales</Text>
            ) : null}
          </Card>

          {salesPhone ? (
            <Pressable
              style={({ pressed }) => [styles.buyNow, pressed && styles.buyNowPressed]}
              onPress={() =>
                void openWhatsApp(
                  salesPhone,
                  `Hola, me interesa comprar: ${product.name} (SKU ${product.sku})`,
                )
              }
              accessibilityLabel="Comprar ahora"
            >
              <Text style={styles.buyNowText}>Comprar ahora</Text>
            </Pressable>
          ) : null}

          {moreOptions.length > 0 ? (
            <View style={styles.moreBlock}>
              <Text style={styles.moreTitle}>Más del catálogo</Text>
              <View style={styles.moreGrid}>
                {moreOptions.map((row) => (
                  <ProductThumb
                    key={row.id}
                    row={row}
                    onPress={() => router.replace(`/client/catalogo/${encodeURIComponent(row.id)}`)}
                  />
                ))}
              </View>
            </View>
          ) : null}

          {product.description?.trim() ? (
            <Card style={styles.block}>
              <Text style={styles.label}>Descripción</Text>
              <Text style={styles.spec}>{product.description.trim()}</Text>
            </Card>
          ) : null}
        </>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  back: { flexDirection: "row", alignItems: "center", gap: 6, marginBottom: 4 },
  backText: { ...type.labelMd, color: stitch.onSurface },
  error: { ...type.labelMd, color: stitch.error },
  hero: { gap: space.sm, alignItems: "center" },
  photo: {
    width: "100%",
    aspectRatio: 1.2,
    borderRadius: radius.md,
    backgroundColor: stitch.surfaceContainer,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  photoWhite: {
    backgroundColor: "#fff",
    borderWidth: 1,
    borderColor: stitch.surfaceContainerHigh,
  },
  photoImage: { width: "100%", height: "100%" },
  name: { ...type.headlineMd, color: stitch.onSurface, textAlign: "center" },
  sku: { ...type.labelMd, color: stitch.secondary },
  badges: { flexDirection: "row", flexWrap: "wrap", gap: 8, justifyContent: "center" },
  price: { ...type.headlineLg, color: stitch.primaryContainer },
  listPrice: { ...type.labelMd, color: stitch.secondary, textAlign: "center" },
  listPriceStrike: { textDecorationLine: "line-through", color: stitch.secondary },
  block: { gap: 6 },
  label: { ...type.labelSm, color: stitch.secondary, textTransform: "uppercase" },
  spec: { ...type.bodyMd, color: stitch.onSurface },
  buyNow: {
    backgroundColor: "#ffa41c",
    borderRadius: 8,
    paddingVertical: 14,
    paddingHorizontal: 16,
    alignItems: "center",
    justifyContent: "center",
    borderBottomWidth: 2,
    borderBottomColor: "#c45500",
  },
  buyNowPressed: { opacity: 0.92, transform: [{ scale: 0.99 }] },
  buyNowText: { color: "#111111", fontSize: 16, fontWeight: "700", letterSpacing: 0.2 },
  moreBlock: { gap: 10 },
  moreTitle: { ...type.headlineMd, fontSize: 18, color: stitch.onSurface },
  moreGrid: { flexDirection: "row", flexWrap: "nowrap", justifyContent: "space-between", gap: 10 },
  moreCard: {
    flex: 1,
    backgroundColor: "#fff",
    borderWidth: 1,
    borderColor: "#e6e6e6",
    borderRadius: 8,
    padding: 8,
    gap: 4,
  },
  morePhoto: {
    width: "100%",
    aspectRatio: 1,
    borderRadius: 6,
    backgroundColor: stitch.primaryContainer,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  moreName: { ...type.labelMd, color: stitch.onSurface, fontWeight: "700", minHeight: 36 },
  morePrice: { fontSize: 14, fontWeight: "700", color: stitch.primaryContainer },
});
