import { useCallback, useEffect, useMemo, useState } from "react";
import { Image, Pressable, StyleSheet, Text, View } from "react-native";
import { router, useFocusEffect } from "expo-router";
import {
  loadCatalogProducts,
  loadTickets,
  mediaObjectUrl,
  type CatalogProduct,
  type Ticket,
} from "../../src/api";
import { hasListPrice, moneyLabel } from "../../src/catalog";
import {
  Badge,
  Card,
  Icon,
  Screen,
  SectionHeader,
  TicketCard,
  statusLabel,
  ticketStatus,
} from "../../src/chrome";
import { ClientRequestProgress } from "../../src/client-request-progress";
import { useClientBoot } from "../../src/client-boot";
import { readToken } from "../../src/session";
import { cardShadow, radius, stitch, type } from "../../src/theme";

function ticketEquipmentImage(ticket: Ticket): string | null {
  const raw = ticket.equipment_image_keys_json;
  if (typeof raw !== "string" || !raw.trim()) return null;
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (Array.isArray(parsed) && typeof parsed[0] === "string" && parsed[0].trim()) {
      return parsed[0].trim();
    }
  } catch {
    return null;
  }
  return null;
}

function isOpen(ticket: Ticket) {
  const status = ticketStatus(ticket);
  if (ticket.type === "supplies") {
    return !["delivered", "cancelled"].includes(status);
  }
  return !["completed", "cancelled"].includes(status);
}

function isLive(ticket: Ticket) {
  return ticket.visit_status === "en_route" || ticket.visit_status === "on_site";
}

function discountLabel(row: CatalogProduct): string | null {
  if (!hasListPrice(row.sale_price, row.list_price) || row.list_price == null) return null;
  const off = row.list_price - row.sale_price;
  if (!(off > 0)) return null;
  const pct = Math.round((off / row.list_price) * 100);
  if (pct >= 5) return `${pct}% off`;
  return `${moneyLabel(off)} off`;
}

function AdTile({ row }: { row: CatalogProduct }) {
  const badge = discountLabel(row);
  return (
    <Pressable
      style={({ pressed }) => [styles.adTile, pressed && styles.pressed]}
      onPress={() => router.push(`/client/catalogo/${encodeURIComponent(row.id)}`)}
      accessibilityLabel={`Ver ${row.name}`}
    >
      <View style={[styles.adPhoto, row.image_key ? styles.adPhotoWhite : null]}>
        {row.image_key ? (
          <Image
            source={{ uri: mediaObjectUrl(row.image_key) }}
            style={styles.adPhotoImage}
            resizeMode="contain"
          />
        ) : (
          <Icon
            name={row.category_id === "impresoras" ? "print" : "inventory-2"}
            size={28}
            color="#fff"
          />
        )}
      </View>
      {badge ? (
        <View style={styles.adBadge}>
          <Text style={styles.adBadgeText} numberOfLines={1}>
            {badge}
          </Text>
        </View>
      ) : (
        <Text style={styles.adPrice} numberOfLines={1}>
          {moneyLabel(row.sale_price)}
        </Text>
      )}
      <Text style={styles.adName} numberOfLines={2}>
        {row.name}
      </Text>
    </Pressable>
  );
}

function SinSolicitudes() {
  return (
    <View style={styles.emptyBox}>
      <Image
        source={require("../../assets/teki-empty.png")}
        style={styles.teki}
        resizeMode="contain"
        accessibilityLabel="Teki"
      />
      <Text style={styles.emptyTitle}>Sin solicitudes</Text>
      <Text style={styles.emptySub}>Cuando pidas un servicio o insumos, aparecerán aquí.</Text>
    </View>
  );
}

export default function ClientHome() {
  const { markHomeReady, booting } = useClientBoot();
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [products, setProducts] = useState<CatalogProduct[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  const reload = useCallback(async () => {
    const token = await readToken();
    if (!token) {
      setLoading(false);
      markHomeReady();
      return;
    }
    setLoading(true);
    try {
      const [ticketRows, productRows] = await Promise.all([
        loadTickets(token),
        loadCatalogProducts(token),
      ]);
      setTickets(ticketRows.tickets);
      setProducts(productRows.products);
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo cargar");
    } finally {
      setLoading(false);
      markHomeReady();
    }
  }, [markHomeReady]);

  // Carga inicial aunque el tab no reciba focus de inmediato.
  useEffect(() => {
    void reload();
  }, [reload]);

  useFocusEffect(
    useCallback(() => {
      void reload();
    }, [reload]),
  );

  const live = useMemo(() => tickets.find(isLive) ?? null, [tickets]);
  const openTickets = useMemo(() => tickets.filter(isOpen).slice(0, 5), [tickets]);
  const adProducts = useMemo(() => {
    const withImage = products.filter((p) => p.image_key);
    const pool = withImage.length >= 4 ? withImage : products;
    return pool.slice(0, 4);
  }, [products]);

  // Mientras el overlay de boot cubre todo, no pintamos UI parcial debajo.
  if (booting && loading && tickets.length === 0 && products.length === 0 && !error) {
    return <View style={styles.root} />;
  }

  return (
    <View style={styles.root}>
      <Screen contentStyle={styles.screenPad}>
        {adProducts.length > 0 ? (
          <View style={styles.adPanel}>
            <View style={styles.adHead}>
              <Text style={styles.adTitle}>Ofertas del catálogo</Text>
              <Pressable
                onPress={() => router.push("/client/catalogo")}
                accessibilityLabel="Ver catálogo"
                hitSlop={8}
              >
                <Text style={styles.adLink}>Ver todo</Text>
              </Pressable>
            </View>
            <View style={styles.adGrid}>
              {adProducts.map((row) => (
                <AdTile key={row.id} row={row} />
              ))}
            </View>
          </View>
        ) : null}

        {error ? <Text style={styles.error}>{error}</Text> : null}

        {live ? (
          <>
            <SectionHeader title="Seguimiento en vivo" />
            <TicketCard ticket={live} onPress={() => router.push(`/client/ticket/${live.id}`)} />
          </>
        ) : null}

        <SectionHeader title="Solicitudes" />
        {openTickets.length === 0 ? (
          <SinSolicitudes />
        ) : (
          openTickets.map((ticket) => {
            const imageKey = ticketEquipmentImage(ticket);
            return (
              <Pressable
                key={ticket.id}
                onPress={() => router.push(`/client/ticket/${ticket.id}`)}
                style={({ pressed }) => pressed && { opacity: 0.92 }}
              >
                <Card style={styles.requestCard}>
                  <View style={styles.requestHead}>
                    <View style={[styles.requestPhoto, imageKey ? styles.requestPhotoWhite : null]}>
                      {imageKey ? (
                        <Image
                          source={{ uri: mediaObjectUrl(imageKey) }}
                          style={styles.requestPhotoImage}
                          resizeMode="contain"
                        />
                      ) : (
                        <Icon name="print" size={28} color="#fff" />
                      )}
                    </View>
                    <View style={styles.requestBody}>
                      <View style={styles.requestTop}>
                        <Text style={styles.requestNo}>{ticket.number}</Text>
                        <Badge text={statusLabel(ticket)} tone={isLive(ticket) ? "warn" : "neutral"} />
                      </View>
                      <Text style={styles.requestTitle} numberOfLines={2}>
                        {ticket.equipment_name || "Equipo"} · {ticket.location_label || "Sede"}
                      </Text>
                      {ticket.equipment_serial ? (
                        <Text style={styles.requestSerial} numberOfLines={1}>
                          N/S {ticket.equipment_serial}
                        </Text>
                      ) : null}
                    </View>
                  </View>
                  <ClientRequestProgress ticket={ticket} />
                </Card>
              </Pressable>
            );
          })
        )}
      </Screen>
      <Pressable
        onPress={() => router.push("/client/servicios")}
        style={({ pressed }) => [styles.fab, pressed && styles.fabPressed]}
        accessibilityLabel="Solicitar servicio"
      >
        <Icon name="build" size={26} color="#fff" />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  screenPad: { paddingBottom: 96 },
  fab: {
    position: "absolute",
    right: 18,
    bottom: 18,
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: stitch.primary,
    alignItems: "center",
    justifyContent: "center",
    zIndex: 20,
    ...cardShadow,
  },
  fabPressed: { opacity: 0.9, transform: [{ scale: 0.96 }] },
  adPanel: {
    backgroundColor: stitch.primaryContainer,
    borderRadius: radius.lg,
    padding: 12,
    gap: 10,
    ...cardShadow,
  },
  adHead: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
    paddingHorizontal: 2,
  },
  adTitle: {
    ...type.headlineMd,
    fontSize: 18,
    color: "#fff",
    flex: 1,
  },
  adLink: {
    ...type.labelMd,
    color: "#fff",
    fontWeight: "700",
    textDecorationLine: "underline",
  },
  adGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    rowGap: 8,
  },
  adTile: {
    width: "48.5%",
    backgroundColor: "#fff",
    borderRadius: radius.md,
    padding: 8,
    gap: 6,
    overflow: "hidden",
  },
  pressed: { opacity: 0.92, transform: [{ scale: 0.985 }] },
  adPhoto: {
    width: "100%",
    aspectRatio: 1.15,
    borderRadius: radius.sm,
    backgroundColor: stitch.primary,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  adPhotoWhite: {
    backgroundColor: "#fff",
    borderWidth: 1,
    borderColor: "#f0f0f0",
  },
  adPhotoImage: { width: "100%", height: "100%" },
  adBadge: {
    alignSelf: "flex-start",
    backgroundColor: stitch.primaryContainer,
    borderRadius: radius.sm,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  adBadgeText: { fontSize: 11, fontWeight: "800", color: "#fff" },
  adPrice: { fontSize: 13, fontWeight: "700", color: stitch.primaryContainer },
  adName: { fontSize: 12, lineHeight: 16, color: stitch.onSurface, fontWeight: "600", minHeight: 32 },
  error: { ...type.labelMd, color: stitch.error },
  emptyBox: {
    alignItems: "center",
    gap: 8,
    paddingVertical: 20,
    paddingHorizontal: 16,
    borderRadius: radius.lg,
    backgroundColor: "#fff",
    borderWidth: 1,
    borderColor: "#ebebeb",
    ...cardShadow,
  },
  teki: { width: 168, height: 168 },
  emptyTitle: { ...type.headlineMd, color: stitch.onSurface, textAlign: "center" },
  emptySub: { ...type.bodyMd, color: stitch.secondary, textAlign: "center", fontSize: 14 },
  requestCard: { gap: 10 },
  requestHead: { flexDirection: "row", gap: 12, alignItems: "center" },
  requestPhoto: {
    width: 72,
    height: 72,
    borderRadius: radius.sm,
    backgroundColor: stitch.primaryContainer,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  requestPhotoWhite: {
    backgroundColor: "#fff",
    borderWidth: 1,
    borderColor: "#f0f0f0",
  },
  requestPhotoImage: { width: "100%", height: "100%" },
  requestBody: { flex: 1, minWidth: 0, gap: 4 },
  requestTop: { flexDirection: "row", justifyContent: "space-between", gap: 8, alignItems: "center" },
  requestNo: { ...type.labelMd, color: stitch.secondary },
  requestTitle: { ...type.bodyMd, color: stitch.onSurface, fontWeight: "600" },
  requestSerial: { fontSize: 12, color: stitch.secondary, fontWeight: "600" },
});
