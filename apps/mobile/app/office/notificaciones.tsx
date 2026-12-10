import { useCallback, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { router, useFocusEffect } from "expo-router";
import { loadNotifications, loadTickets, markNotificationRead, type AppNotification } from "../../src/api";
import { Card, Icon, Screen } from "../../src/chrome";
import { readToken } from "../../src/session";
import { bogotaDateKey, dateKeyFromIso, formatBogotaDateTime } from "../../src/time-bogota";
import { radius, stitch, type } from "../../src/theme";

export default function OfficeNotifications() {
  const [items, setItems] = useState<AppNotification[]>([]);
  const [error, setError] = useState("");

  const reload = useCallback(async () => {
    const token = await readToken();
    if (!token) return;
    try {
      const data = await loadNotifications(token, false);
      setItems(data.notifications ?? []);
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo cargar");
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void reload();
    }, [reload]),
  );

  async function openItem(item: AppNotification) {
    const token = await readToken();
    if (!token) return;
    try {
      await markNotificationRead(token, item.id);
    } catch {
      // No bloquea la navegación.
    }
    if (item.ticket_id) {
      let day = bogotaDateKey();
      try {
        const list = await loadTickets(token);
        const ticket = list.tickets.find((row) => row.id === item.ticket_id);
        day = dateKeyFromIso(ticket?.scheduled_at) || bogotaDateKey();
      } catch {
        // Usa hoy si no se pudo resolver el día.
      }
      router.push(
        `/office?focus=${encodeURIComponent(item.ticket_id)}&day=${encodeURIComponent(day)}`,
      );
    }
  }

  return (
    <Screen>
      <Text style={styles.title}>Notificaciones</Text>
      {error ? <Text style={styles.error}>{error}</Text> : null}

      {items.length === 0 ? (
        <Card>
          <Text style={styles.empty}>Sin notificaciones</Text>
        </Card>
      ) : null}

      {items.map((item) => {
        const unread = !item.read_at;
        return (
          <Pressable key={item.id} onPress={() => void openItem(item)}>
            <Card style={styles.row}>
              <View style={styles.rowHead}>
                <View style={styles.rowTitleWrap}>
                  {unread ? <View style={styles.dot} /> : null}
                  <Text style={[styles.rowTitle, unread ? styles.rowTitleUnread : null]}>{item.title}</Text>
                </View>
                <Icon name="chevron-right" size={20} color={stitch.secondary} />
              </View>
              <Text style={styles.rowBody}>{item.body}</Text>
              <Text style={styles.rowTime}>{formatBogotaDateTime(item.created_at)}</Text>
            </Card>
          </Pressable>
        );
      })}
    </Screen>
  );
}

const styles = StyleSheet.create({
  title: { ...type.headlineMd, color: stitch.onSurface },
  error: { ...type.bodyMd, color: stitch.error },
  empty: { ...type.bodyMd, color: stitch.secondary },
  row: { gap: 6 },
  rowHead: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  rowTitleWrap: { flexDirection: "row", alignItems: "center", gap: 8, flex: 1 },
  rowTitle: { ...type.labelMd, color: stitch.onSurface },
  rowTitleUnread: { fontWeight: "700" },
  rowBody: { ...type.bodyMd, color: stitch.secondary },
  rowTime: { ...type.labelSm, color: stitch.secondary },
  dot: {
    width: 9,
    height: 9,
    borderRadius: radius.full,
    backgroundColor: stitch.error,
  },
});
