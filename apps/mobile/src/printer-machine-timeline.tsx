import { useState } from "react";
import { Image, Pressable, StyleSheet, Text, View } from "react-native";
import type { MachineHistoryItem } from "./api";
import { mediaObjectUrl } from "./api";
import { Icon } from "./chrome";
import { PhotoCarouselModal } from "./photo-carousel-modal";
import { radius } from "./theme";
import { stitch, type } from "./theme";
import { formatBogotaDateKey, formatBogotaDateTime } from "./time-bogota";

const META: Record<MachineHistoryItem["kind"], {
  label: (item: MachineHistoryItem) => string;
  icon: Parameters<typeof Icon>[0]["name"];
  tint: string;
  bg: string;
}> = {
  stock_in: {
    label: () => "Ingreso a inventario",
    icon: "inventory-2",
    tint: stitch.secondary,
    bg: stitch.surfaceContainerLow,
  },
  stock_out: {
    label: () => "Salida de inventario",
    icon: "call-made",
    tint: stitch.secondary,
    bg: stitch.surfaceContainerLow,
  },
  stock_return: {
    label: () => "Reingreso por devolución",
    icon: "undo",
    tint: stitch.successText,
    bg: stitch.successBg,
  },
  assign: {
    label: (item) => (item.rental_kind === "sale" ? "Venta / asignación" : "Asignación en renta"),
    icon: "assignment-ind",
    tint: stitch.tertiary,
    bg: "#e8f1fc",
  },
  renew: {
    label: () => "Renovación",
    icon: "autorenew",
    tint: "#c45c00",
    bg: "#fff4e5",
  },
  return: {
    label: () => "Devolución",
    icon: "keyboard-return",
    tint: stitch.successText,
    bg: stitch.successBg,
  },
  visit: {
    label: () => "Visita técnica",
    icon: "build",
    tint: "#5c4d8a",
    bg: "#efeaf8",
  },
  operational_retire: {
    label: () => "Baja operativa",
    icon: "report-problem",
    tint: "#8b4513",
    bg: "#f3ebe3",
  },
};

const RETIRE_REASON_LABEL: Record<string, string> = {
  danio_fisico: "Daño físico / no reparable",
  obsolescencia: "Obsolescencia / sin repuestos",
  perdida_robo: "Pérdida o robo",
  costo_reparable: "Reparación no viable (costo)",
  otro: "Otro motivo",
};

function detailLine(item: MachineHistoryItem): string | null {
  if (item.kind === "assign" && item.starts_on) {
    return `Inicio ${formatBogotaDateKey(item.starts_on)}${
      item.ends_on ? ` · Vencimiento ${formatBogotaDateKey(item.ends_on)}` : " · Sin fecha de finalización"
    }`;
  }
  if (item.kind === "renew") {
    const lines: string[] = [
      `${item.previous_ends_on ? formatBogotaDateKey(item.previous_ends_on) : "Sin fecha"} → ${
        item.ends_on ? formatBogotaDateKey(item.ends_on) : "Sin fecha"
      }`,
    ];
    const counters: string[] = [];
    if (item.counter_bn != null) counters.push(`B/N ${item.counter_bn.toLocaleString("es-CO")}`);
    if (item.counter_color != null) counters.push(`Color ${item.counter_color.toLocaleString("es-CO")}`);
    if (counters.length) lines.push(`Contadores: ${counters.join(" · ")}`);
    if (item.observations?.trim()) lines.push(item.observations.trim());
    if (item.photo_count) lines.push(`${item.photo_count} foto${item.photo_count === 1 ? "" : "s"} de recepción`);
    return lines.join("\n");
  }
  if (item.kind === "return") {
    const lines: string[] = [];
    if (item.previous_ends_on) lines.push(`Vencía el ${formatBogotaDateKey(item.previous_ends_on)}`);
    const counters: string[] = [];
    if (item.counter_bn != null) counters.push(`B/N ${item.counter_bn.toLocaleString("es-CO")}`);
    if (item.counter_color != null) counters.push(`Color ${item.counter_color.toLocaleString("es-CO")}`);
    if (counters.length) lines.push(`Contadores al reingreso: ${counters.join(" · ")}`);
    if (item.observations?.trim()) lines.push(item.observations.trim());
    if (item.photo_count) lines.push(`${item.photo_count} foto${item.photo_count === 1 ? "" : "s"} de recepción`);
    return lines.length ? lines.join("\n") : null;
  }
  if (item.kind === "visit" && item.ticket_number) {
    const parts = [`Ticket #${item.ticket_number}`];
    if (item.visit_status) parts.push(item.visit_status.replaceAll("_", " "));
    return parts.join(" · ");
  }
  if (item.kind === "operational_retire") {
    const lines: string[] = [];
    if (item.reason_code) lines.push(RETIRE_REASON_LABEL[item.reason_code] ?? item.reason_code);
    if (item.observations?.trim()) lines.push(item.observations.trim());
    if (item.photo_count) lines.push(`${item.photo_count} foto${item.photo_count === 1 ? "" : "s"} de evidencia`);
    return lines.length ? lines.join("\n") : null;
  }
  return null;
}

function receiptPhotos(item: MachineHistoryItem) {
  return item.photo_keys?.length ? item.photo_keys : [];
}

export function PrinterMachineTimeline({ items }: { items: MachineHistoryItem[] }) {
  const [gallery, setGallery] = useState<{ keys: string[]; index: number } | null>(null);

  if (!items.length) {
    return <Text style={styles.empty}>Aún no hay eventos registrados para esta máquina.</Text>;
  }

  const carouselSlides = gallery
    ? gallery.keys.map((key, i) => ({
        uri: mediaObjectUrl(key),
        label: `Foto de recepción ${i + 1} de ${gallery.keys.length}`,
      }))
    : [];

  return (
    <>
      {items.map((item) => {
        const meta = META[item.kind];
        const detail = detailLine(item);
        const photos = receiptPhotos(item);
        const place = [item.company_name, item.location_label].filter(Boolean).join(" · ");
        const who = [item.actor_name, place].filter(Boolean).join(" · ");
        return (
          <View key={item.id} style={styles.event}>
            <View style={[styles.eventIcon, { backgroundColor: meta.bg }]}>
              <Icon name={meta.icon} size={22} color={meta.tint} />
            </View>
            <View style={styles.eventBody}>
              <Text style={[styles.eventTitle, { color: meta.tint }]}>{meta.label(item)}</Text>
              <Text style={styles.eventMeta}>
                <Text style={styles.dateTime}>{formatBogotaDateTime(item.created_at)}</Text>
                {who ? ` · ${who}` : null}
              </Text>
              {detail ? <Text style={styles.eventMeta}>{detail}</Text> : null}
              {photos.length ? (
                <View style={styles.photoRow}>
                  {photos.map((key, index) => (
                    <Pressable
                      key={key}
                      accessibilityRole="button"
                      accessibilityLabel={`Ver foto de recepción ${index + 1}`}
                      onPress={() => setGallery({ keys: photos, index })}
                      style={({ pressed }) => [styles.thumb, pressed && styles.thumbPressed]}
                    >
                      <Image source={{ uri: mediaObjectUrl(key) }} style={styles.thumbImage} />
                    </Pressable>
                  ))}
                </View>
              ) : null}
            </View>
          </View>
        );
      })}
      <PhotoCarouselModal
        visible={gallery !== null}
        slides={carouselSlides}
        initialIndex={gallery?.index ?? 0}
        onClose={() => setGallery(null)}
      />
    </>
  );
}

const styles = StyleSheet.create({
  empty: { ...type.bodyMd, color: stitch.secondary },
  event: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 12,
    borderTopWidth: 1,
    borderColor: stitch.surfaceContainerHigh,
    paddingTop: 12,
    paddingBottom: 4,
  },
  eventIcon: {
    width: 40,
    height: 40,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  eventBody: { flex: 1, gap: 4 },
  eventTitle: { ...type.labelMd, fontWeight: "700" },
  eventMeta: { ...type.labelMd, color: stitch.secondary, fontWeight: "400" },
  dateTime: { color: stitch.dateTimeTint },
  photoRow: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 4 },
  thumb: { width: 56, height: 56, borderRadius: radius.sm, overflow: "hidden", backgroundColor: stitch.surfaceContainer },
  thumbPressed: { opacity: 0.85 },
  thumbImage: { width: "100%", height: "100%" },
});