import { useCallback, useState } from "react";
import { Text, StyleSheet } from "react-native";
import { router, useLocalSearchParams, useFocusEffect } from "expo-router";
import { loadCatalogProduct, updateCatalogProduct, type CatalogProduct } from "../../../src/api";
import { Screen } from "../../../src/chrome";
import { ProductForm } from "../../../src/product-form";
import { readToken } from "../../../src/session";
import { stitch, type } from "../../../src/theme";

export default function EditarProducto() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [product, setProduct] = useState<CatalogProduct | null>(null);
  const [error, setError] = useState("");

  const reload = useCallback(async () => {
    const token = await readToken();
    if (!token || !id) return;
    setError("");
    try {
      const row = await loadCatalogProduct(token, id);
      setProduct(row.product);
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo cargar");
    }
  }, [id]);

  useFocusEffect(
    useCallback(() => {
      void reload();
    }, [reload]),
  );

  return (
    <Screen>
      <Text style={styles.title}>Editar producto</Text>
      <Text style={styles.lead}>{product ? product.sku : "Cargando…"}</Text>
      {error ? <Text style={styles.error}>{error}</Text> : null}
      {product ? (
        <ProductForm
          initial={product}
          submitLabel="Guardar cambios"
          onSubmit={async (body) => {
            const token = await readToken();
            if (!token) throw new Error("Sesión no válida");
            await updateCatalogProduct(token, product.id, body);
            router.replace("/office/catalogo/productos");
          }}
        />
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  title: { ...type.headlineLg, color: stitch.onSurface },
  lead: { ...type.bodyMd, color: stitch.secondary, marginTop: -8 },
  error: { color: stitch.primary, fontWeight: "600", textAlign: "center" },
});
