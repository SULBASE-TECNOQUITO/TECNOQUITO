import { Text, StyleSheet } from "react-native";
import { router } from "expo-router";
import { createCatalogProduct } from "../../../src/api";
import { Screen } from "../../../src/chrome";
import { ProductForm } from "../../../src/product-form";
import { readToken } from "../../../src/session";
import { stitch, type } from "../../../src/theme";

export default function NuevoProducto() {
  return (
    <Screen>
      <Text style={styles.title}>Añadir producto</Text>
      <Text style={styles.lead}>Los campos marcados son obligatorios. Impresoras y Tóners no se pueden borrar.</Text>
      <ProductForm
        submitLabel="Guardar producto"
        onSubmit={async (body) => {
          const token = await readToken();
          if (!token) throw new Error("Sesión no válida");
          await createCatalogProduct(token, body);
          router.replace("/office/catalogo/productos");
        }}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  title: { ...type.headlineLg, color: stitch.onSurface },
  lead: { ...type.bodyMd, color: stitch.secondary, marginTop: -8 },
});
