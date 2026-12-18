import { router } from "expo-router";
import { Pressable, StyleSheet, Text } from "react-native";
import { Icon, Screen } from "../../../../src/chrome";
import { OfficeTermsPanel } from "../../../../src/office-terms-panel";
import { stitch, type } from "../../../../src/theme";

export default function AdminTerminos() {
  return (
    <Screen>
      <Pressable onPress={() => router.navigate("/office/administracion")} style={styles.back}>
        <Icon name="arrow-back" size={20} color={stitch.secondary} />
        <Text style={styles.backText}>Administración</Text>
      </Pressable>
      <OfficeTermsPanel onCancel={() => router.navigate("/office/administracion")} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  back: { flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 12 },
  backText: { ...type.labelMd, color: stitch.secondary },
});