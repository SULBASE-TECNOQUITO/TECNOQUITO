import { Pressable, StyleSheet, Text } from "react-native";
import { router } from "expo-router";
import { Icon, Screen } from "../../../../src/chrome";
import { OfficeClientSearch } from "../../../../src/office-client-search";
import { stitch, type } from "../../../../src/theme";

export default function AdminAccesoList() {
  return (
    <Screen>
      <Pressable onPress={() => router.navigate("/office/administracion")} style={styles.back}>
        <Icon name="arrow-back" size={20} color={stitch.secondary} />
        <Text style={styles.backText}>Administración</Text>
      </Pressable>

      <OfficeClientSearch onSelect={(id) => router.push(`/office/administracion/acceso/${id}`)} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  back: { flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 12 },
  backText: { ...type.labelMd, color: stitch.secondary },
});