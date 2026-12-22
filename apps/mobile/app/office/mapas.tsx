import { useCallback, useEffect, useMemo, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";
import {
  loadTechnicianLocations,
  loadTechnicians,
  loadTickets,
  type Technician,
  type TechnicianLocation,
  type Ticket,
} from "../../src/api";
import { AppHeader, Icon } from "../../src/chrome";
import { ticketsForOfficeDay } from "../../src/office-day";
import { OfficeItemsBar } from "../../src/office-items-bar";
import { readToken } from "../../src/session";
import { TechTrackerMap, type TechPersonMarker, type TechStopMarker } from "../../src/tech-tracker-map";
import { bogotaDateKey } from "../../src/time-bogota";
import { radius, space, stitch, type } from "../../src/theme";

const TECH_COLORS = ["#006ee7", "#2e7d32", "#e65100", "#6a1b9a", "#00838f", "#455a64", "#4527a0", "#00695c"];
const POLL_MS = 12000;
const STALE_MS = 2 * 60 * 1000;

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] ?? ""}${parts[1][0] ?? ""}`.toUpperCase();
}

function techColor(technicians: Technician[], techId: string): string {
  const index = technicians.findIndex((tech) => tech.id === techId);
  if (index < 0) return TECH_COLORS[0]!;
  return TECH_COLORS[index % TECH_COLORS.length]!;
}

function isStale(updatedAt: string): boolean {
  const t = Date.parse(updatedAt);
  if (!Number.isFinite(t)) return true;
  return Date.now() - t > STALE_MS;
}

function formatAgo(updatedAt: string): string {
  const t = Date.parse(updatedAt);
  if (!Number.isFinite(t)) return "sin fecha";
  const sec = Math.max(0, Math.round((Date.now() - t) / 1000));
  if (sec < 60) return `hace ${sec}s`;
  const min = Math.round(sec / 60);
  if (min < 60) return `hace ${min} min`;
  const hrs = Math.round(min / 60);
  if (hrs >= 24) return "hace +24 horas";
  return `hace ${hrs} h`;
}

function hasCoords(ticket: Ticket): ticket is Ticket & { latitude: number; longitude: number } {
  return (
    ticket.latitude != null &&
    ticket.longitude != null &&
    Number.isFinite(ticket.latitude) &&
    Number.isFinite(ticket.longitude)
  );
}

export default function OfficeMapas() {
  const today = bogotaDateKey();
  const [technicians, setTechnicians] = useState<Technician[]>([]);
  const [locations, setLocations] = useState<TechnicianLocation[]>([]);
  const [allTickets, setAllTickets] = useState<Ticket[]>([]);
  const [filterTechId, setFilterTechId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    const token = await readToken();
    if (!token) return;
    try {
      const [techRes, locRes, ticketRes] = await Promise.all([
        loadTechnicians(token),
        loadTechnicianLocations(token),
        loadTickets(token),
      ]);
      setTechnicians(
        techRes.technicians.slice().sort((a, b) => a.name.localeCompare(b.name, "es", { sensitivity: "base" })),
      );
      setLocations(locRes.locations);
      setAllTickets(ticketRes.tickets);
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo cargar el mapa");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
    const timer = setInterval(() => void refresh(), POLL_MS);
    return () => clearInterval(timer);
  }, [refresh]);

  const dayTickets = useMemo(() => ticketsForOfficeDay(allTickets, today), [allTickets, today]);

  const tickets = useMemo(() => {
    const byId = new Map<string, Ticket>();
    for (const ticket of dayTickets) {
      if (
        ticket.technician_id &&
        (ticket.visit_status === "scheduled" ||
          ticket.visit_status === "en_route" ||
          ticket.visit_status === "on_site")
      ) {
        byId.set(ticket.id, ticket);
      }
    }
    // Visitas ya en curso (en camino / en sitio) siempre visibles aunque sean de un día anterior.
    for (const ticket of allTickets) {
      if (
        ticket.technician_id &&
        (ticket.visit_status === "en_route" || ticket.visit_status === "on_site")
      ) {
        byId.set(ticket.id, ticket);
      }
    }
    return Array.from(byId.values());
  }, [dayTickets, allTickets]);

  const routeTickets = useMemo(
    () =>
      tickets
        .filter((ticket) => !filterTechId || ticket.technician_id === filterTechId)
        .filter(hasCoords),
    [tickets, filterTechId],
  );

  const stops: TechStopMarker[] = useMemo(() => {
    const byTech = new Map<string, Ticket[]>();
    for (const ticket of routeTickets) {
      const techId = ticket.technician_id!;
      const list = byTech.get(techId) ?? [];
      list.push(ticket);
      byTech.set(techId, list);
    }
    const markers: TechStopMarker[] = [];
    for (const [techId, list] of byTech) {
      list
        .slice()
        .sort((a, b) => String(a.created_at ?? "").localeCompare(String(b.created_at ?? "")))
        .forEach((ticket, index) => {
          markers.push({
            id: ticket.id,
            stopNumber: index + 1,
            title: ticket.company_name || ticket.number,
            latitude: ticket.latitude!,
            longitude: ticket.longitude!,
            color: techColor(technicians, techId),
          });
        });
    }
    return markers;
  }, [routeTickets, technicians]);

  const visibleLocations = useMemo(
    () => (filterTechId ? locations.filter((row) => row.technicianId === filterTechId) : locations),
    [locations, filterTechId],
  );

  const people: TechPersonMarker[] = useMemo(
    () =>
      visibleLocations.map((row) => ({
        id: row.technicianId,
        label: initials(row.name),
        latitude: row.latitude,
        longitude: row.longitude,
        color: techColor(technicians, row.technicianId),
        stale: isStale(row.updatedAt),
      })),
    [visibleLocations, technicians],
  );

  const selected = filterTechId ? locations.find((row) => row.technicianId === filterTechId) : null;
  const selectedStops = filterTechId
    ? tickets.filter((t) => t.technician_id === filterTechId && hasCoords(t))
    : [];

  return (
    <View style={styles.root}>
      <AppHeader />
      <OfficeItemsBar
        active="mapas"
        onSelect={(section) => {
          if (section === "mapas") return;
          router.replace(`/office?section=${section}`);
        }}
      />
      <View style={styles.body}>
        <View style={styles.mapStage}>
          <TechTrackerMap style={styles.map} people={people} stops={stops} focusId={filterTechId} />
        </View>

        <View style={styles.panel}>
          {loading ? <Text style={styles.hint}>Cargando mapa…</Text> : null}
          {error ? <Text style={styles.error}>{error}</Text> : null}

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.chipRow}
            style={styles.chipScroll}
          >
            <Pressable
              onPress={() => setFilterTechId(null)}
              style={({ pressed }) => [
                styles.chip,
                filterTechId == null && styles.chipSelected,
                pressed && { opacity: 0.85 },
              ]}
            >
              <View style={[styles.avatar, { backgroundColor: stitch.secondary }]}>
                <Icon name="groups" size={16} color="#fff" />
              </View>
              <Text style={styles.chipText}>Todos</Text>
            </Pressable>
            {technicians.map((tech) => {
              const color = techColor(technicians, tech.id);
              const selectedChip = filterTechId === tech.id;
              const loc = locations.find((row) => row.technicianId === tech.id);
              const techStops = tickets.filter((t) => t.technician_id === tech.id && hasCoords(t)).length;
              return (
                <Pressable
                  key={tech.id}
                  onPress={() => setFilterTechId(tech.id)}
                  style={({ pressed }) => [
                    styles.chip,
                    selectedChip && { borderColor: color, backgroundColor: `${color}18` },
                    pressed && { opacity: 0.85 },
                  ]}
                >
                  <View style={[styles.avatar, { backgroundColor: color, opacity: loc || techStops > 0 ? 1 : 0.45 }]}>
                    <Text style={styles.avatarText}>{initials(tech.name)}</Text>
                  </View>
                  <View style={styles.chipTextCol}>
                    <Text style={styles.chipText} numberOfLines={1}>
                      {tech.name}
                    </Text>
                    {techStops > 0 ? (
                      <Text style={styles.chipMeta} numberOfLines={1}>
                        {techStops} parada(s)
                      </Text>
                    ) : null}
                  </View>
                </Pressable>
              );
            })}
          </ScrollView>

          {filterTechId && selectedStops.length > 0 ? (
            <View style={styles.detail}>
              <Text style={styles.detailTitle} numberOfLines={1}>
                Paradas de {technicians.find((t) => t.id === filterTechId)?.name || "técnico"}
              </Text>
              {selectedStops
                .slice()
                .sort((a, b) => String(a.created_at ?? "").localeCompare(String(b.created_at ?? "")))
                .slice(0, 4)
                .map((ticket, index) => (
                  <Text key={ticket.id} style={styles.detailLine} numberOfLines={1}>
                    {index + 1}. {ticket.company_name || ticket.number}
                    {ticket.location_label ? ` · ${ticket.location_label}` : ""}
                  </Text>
                ))}
              {selectedStops.length > 4 ? (
                <Text style={styles.detailLine}>+{selectedStops.length - 4} más en el mapa</Text>
              ) : null}
              {selected ? (
                <Text style={styles.detailLine} numberOfLines={1}>
                  {isStale(selected.updatedAt) ? "Última ubicación" : "En directo"} · {formatAgo(selected.updatedAt)}
                </Text>
              ) : null}
            </View>
          ) : selected ? (
            <View style={styles.detail}>
              <Text style={styles.detailTitle} numberOfLines={1}>
                {selected.name}
              </Text>
              <Text style={styles.detailLine} numberOfLines={1}>
                {isStale(selected.updatedAt) ? "Última ubicación" : "En directo"} · {formatAgo(selected.updatedAt)}
              </Text>
            </View>
          ) : null}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: stitch.background },
  body: {
    flex: 1,
    minHeight: 0,
    overflow: "hidden",
  },
  mapStage: {
    flex: 1,
    minHeight: 0,
    width: "100%",
    position: "relative",
    backgroundColor: stitch.surfaceContainer,
  },
  map: { width: "100%", height: "100%" },
  dayOverlay: {
    position: "absolute",
    top: 10,
    right: 10,
    zIndex: 9,
    elevation: 6,
  },
  panel: {
    flexGrow: 0,
    flexShrink: 0,
    paddingHorizontal: space.md,
    paddingTop: space.sm,
    paddingBottom: space.sm,
    gap: 8,
    backgroundColor: stitch.background,
    borderTopWidth: 1,
    borderTopColor: stitch.surfaceContainerHigh,
  },
  hint: { ...type.bodyMd, color: stitch.secondary },
  error: { ...type.bodyMd, color: stitch.error },
  chipScroll: { flexGrow: 0 },
  chipRow: { gap: 8, paddingVertical: 2, paddingRight: 8 },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: radius.full,
    borderWidth: 1.5,
    borderColor: stitch.surfaceContainerHigh,
    backgroundColor: stitch.surfaceContainerLowest,
    maxWidth: 200,
  },
  chipSelected: {
    borderColor: stitch.secondary,
    backgroundColor: stitch.surfaceContainerLow,
  },
  avatar: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  avatarText: { color: "#fff", fontSize: 11, fontWeight: "700" },
  chipTextCol: { flexShrink: 1, minWidth: 0 },
  chipText: { ...type.labelMd, color: stitch.onSurface },
  chipMeta: { ...type.labelSm, color: stitch.secondary, fontSize: 11 },
  detail: {
    padding: 10,
    borderRadius: radius.md,
    backgroundColor: stitch.surfaceContainerLowest,
    borderWidth: 1,
    borderColor: stitch.surfaceContainerHigh,
    gap: 2,
  },
  detailTitle: { ...type.labelMd, color: stitch.onSurface, fontWeight: "700" },
  detailLine: { ...type.bodyMd, color: stitch.secondary, fontSize: 13 },
});
