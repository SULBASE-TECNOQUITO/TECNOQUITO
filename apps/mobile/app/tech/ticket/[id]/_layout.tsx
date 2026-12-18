import { Stack } from "expo-router";

export default function TicketFlowLayout() {
  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Screen name="cierre" options={{ gestureEnabled: false }} />
    </Stack>
  );
}
