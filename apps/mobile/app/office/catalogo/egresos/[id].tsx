import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { loadPrinterCheckout } from "../../../../src/api";
import { Card, Icon, OutlineButton, Screen } from "../../../../src/chrome";
import { readToken } from "../../../../src/session";
import { openCheckoutDocument } from "../../../../src/open-checkout-document";
import { stitch, type } from "../../../../src/theme";
import { rentalPeriodLabel } from "../../../../src/time-bogota";

export default function DetalleEgreso() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [data, setData] = useState<Awaited<ReturnType<typeof loadPrinterCheckout>> | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    void (async () => {
      const token = await readToken();
      if (!token || !id) throw new Error("No se pudo abrir el egreso.");
      const result = await loadPrinterCheckout(token, id);
      if (active) setData(result);
    })().catch((err: Error) => { if (active) setError(err.message); });
    return () => { active = false; };
  }, [id]);

  const checkout = data?.checkout;
  return (
    <Screen>
      <Pressable accessibilityRole="button" style={styles.back}
        onPress={() => router.canGoBack() ? router.back() : router.replace("/office/catalogo")}>
        <Icon name="arrow-back" size={20} color={stitch.secondary} /><Text>Volver</Text>
      </Pressable>
      <Text style={styles.title}>Detalle del egreso</Text>
      {checkout ? (
        <>
          <Card>
            <Text style={styles.title}>{checkout.kind === "sale" ? "Venta" : "Alquiler"}</Text>
            <Text>{checkout.company_name} · {checkout.location_label ?? "Sin sede asignada al registrar el egreso"}</Text>
            {checkout.kind === "rent" ? <Text>{rentalPeriodLabel(checkout.starts_on, checkout.ends_on)}</Text> : null}
            <OutlineButton title={`Abrir ${checkout.kind === "sale" ? "factura" : "contrato"} ${checkout.document_number}`}
              onPress={() => void openCheckoutDocument(checkout.document_key)
                .catch(() => setError("No se pudo abrir el PDF."))} />
          </Card>
          <Card>
            <Text style={styles.title}>Impresoras</Text>
            {data.items.map((item) => (
              <View key={item.serial} style={styles.row}>
                <Text>{item.model}</Text><Text>{item.serial}</Text>
              </View>
            ))}
          </Card>
        </>
      ) : !error ? <Text>Cargando egreso…</Text> : null}
      {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  back: { flexDirection: "row", alignItems: "center", gap: 8 },
  title: { ...type.headlineMd, color: stitch.onSurface },
  row: { flexDirection: "row", justifyContent: "space-between", gap: 8, flexWrap: "wrap", paddingVertical: 6 },
  error: { color: stitch.error },
});
