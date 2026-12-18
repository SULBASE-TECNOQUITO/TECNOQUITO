import { Stack } from "expo-router";

export default function CatalogLayout() {
  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Screen name="egreso" options={{ gestureEnabled: false }} />
      <Stack.Screen name="baja-operativa" options={{ gestureEnabled: false }} />
    </Stack>
  );
}
