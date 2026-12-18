import { router } from "expo-router";
import { Pressable, StyleSheet, Text } from "react-native";
import { Icon, Screen } from "../../../../src/chrome";
import { OfficeTeamPanel } from "../../../../src/office-team-panel";
import { stitch, type } from "../../../../src/theme";

export default function AdminEquipo() {
  return (
    <Screen>
      <Pressable onPress={() => router.navigate("/office/administracion")} style={styles.back}>
        <Icon name="arrow-back" size={20} color={stitch.secondary} />
        <Text style={styles.backText}>Administración</Text>
      </Pressable>
      <OfficeTeamPanel onCancel={() => router.navigate("/office/administracion")} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  back: { flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 12 },
  backText: { ...type.labelMd, color: stitch.secondary },
});