import Constants, { ExecutionEnvironment } from "expo-constants";
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from "react-native";
import { stitch, type } from "./theme";

export const NATIVE_MAP_STYLE = "https://tiles.openfreemap.org/styles/liberty";

export function isExpoGo(): boolean {
  return Constants.executionEnvironment === ExecutionEnvironment.StoreClient;
}

export function MapNativeMessage({
  style,
  message,
  minHeight = 120,
}: {
  style?: StyleProp<ViewStyle>;
  message: string;
  minHeight?: number;
}) {
  return (
    <View style={[mapStyles.shell, { minHeight }, style]}>
      <Text style={mapStyles.hint}>{message}</Text>
    </View>
  );
}

export function loadMapLibre() {
  return require("@maplibre/maplibre-react-native") as typeof import("@maplibre/maplibre-react-native");
}

const mapStyles = StyleSheet.create({
  shell: {
    width: "100%",
    overflow: "hidden",
    backgroundColor: stitch.surfaceContainer,
    justifyContent: "center",
    alignItems: "center",
  },
  hint: { ...type.bodyMd, color: stitch.onSurfaceVariant, paddingHorizontal: 16, textAlign: "center" },
});