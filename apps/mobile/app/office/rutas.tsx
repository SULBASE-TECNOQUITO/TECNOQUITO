import { useEffect } from "react";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";
import { stitch, type } from "../../src/theme";

/** La asignación de ruta vive en el Dashboard (mapa + técnicos). */
export default function Rutas() {
  useEffect(() => {
    router.replace("/office");
  }, []);

  return (
    <View style={styles.root}>
      <ActivityIndicator color={stitch.primary} />
      <Text style={styles.text}>Abriendo asignación en el mapa…</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, alignItems: "center", justifyContent: "center", gap: 12, backgroundColor: stitch.background },
  text: { ...type.bodyMd, color: stitch.secondary },
});
