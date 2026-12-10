import { createContext, useContext, useMemo, useState, type ReactNode } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import type { Ticket } from "./api";
import { Icon } from "./chrome";
import { radius, stitch, type } from "./theme";
import { addDaysKey, bogotaDateKey, dateKeyFromIso, formatBogotaDayLabel } from "./time-bogota";

const ON_DAY = new Set(["scheduled", "en_route", "on_site"]);
/** Lista de tickets del técnico (incluye finalizados del día). */
const TECH_LIST_DAY = new Set(["scheduled", "en_route", "on_site", "completed"]);

/** @deprecated usar bogotaDateKey — alias para compatibilidad. */
export const localDateKey = bogotaDateKey;
export const addDays = addDaysKey;
export const formatDayLabel = formatBogotaDayLabel;

export function ticketDayKey(ticket: Ticket): string | null {
  return dateKeyFromIso(ticket.scheduled_at);
}

/** Tickets visibles para el día de oficina (Bogotá). */
export function ticketsForOfficeDay(tickets: Ticket[], dayKey: string): Ticket[] {
  const today = bogotaDateKey();
  return tickets.filter((ticket) => {
    if (ticket.type === "supplies") return false;
    const status = ticket.visit_status ?? "";
    const day = ticketDayKey(ticket);

    if (status === "requested") {
      return dayKey >= today;
    }

    if (!ON_DAY.has(status)) return false;

    if (day) return day === dayKey;

    return dayKey === today && (status === "scheduled" || status === "en_route" || status === "on_site");
  });
}

function sortTechDayTickets(tickets: Ticket[]): Ticket[] {
  return tickets.slice().sort((a, b) => {
    const bySchedule = String(a.scheduled_at ?? "").localeCompare(String(b.scheduled_at ?? ""));
    if (bySchedule !== 0) return bySchedule;
    return String(a.created_at ?? "").localeCompare(String(b.created_at ?? ""));
  });
}

function filterTechDay(
  tickets: Ticket[],
  dayKey: string,
  statuses: Set<string>,
): Ticket[] {
  const today = bogotaDateKey();
  return tickets.filter((ticket) => {
    if (ticket.type === "supplies") return false;
    const status = ticket.visit_status ?? "";
    if (!statuses.has(status)) return false;
    // Visitas ya iniciadas (en camino / en sitio) siempre visibles hoy aunque sean de un día anterior.
    if (dayKey === today && (status === "en_route" || status === "on_site")) return true;
    const day = ticketDayKey(ticket);
    if (day) return day === dayKey;
    return dayKey === today;
  });
}

/** Paradas activas del técnico para Ruta (sin finalizadas). */
export function techTicketsForDay(tickets: Ticket[], dayKey: string = bogotaDateKey()): Ticket[] {
  return sortTechDayTickets(filterTechDay(tickets, dayKey, ON_DAY));
}

/** Tickets del día para la pestaña Tickets (incluye finalizadas). */
export function techTicketsListForDay(tickets: Ticket[], dayKey: string = bogotaDateKey()): Ticket[] {
  return sortTechDayTickets(filterTechDay(tickets, dayKey, TECH_LIST_DAY));
}

type OfficeDayContextValue = {
  dayKey: string;
  setDayKey: (key: string) => void;
  goPrev: () => void;
  goNext: () => void;
  goToday: () => void;
  canGoPrev: boolean;
  isToday: boolean;
};

const OfficeDayContext = createContext<OfficeDayContextValue | null>(null);

export function OfficeDayProvider({ children }: { children: ReactNode }) {
  const today = bogotaDateKey();
  const [dayKey, setDayKey] = useState(today);

  const value = useMemo<OfficeDayContextValue>(() => {
    const canGoPrev = dayKey > today;
    return {
      dayKey,
      setDayKey,
      goPrev: () => {
        if (dayKey > today) setDayKey(addDaysKey(dayKey, -1));
      },
      goNext: () => setDayKey(addDaysKey(dayKey, 1)),
      goToday: () => setDayKey(today),
      canGoPrev,
      isToday: dayKey === today,
    };
  }, [dayKey, today]);

  return <OfficeDayContext.Provider value={value}>{children}</OfficeDayContext.Provider>;
}

export function useOfficeDay(): OfficeDayContextValue {
  const ctx = useContext(OfficeDayContext);
  if (!ctx) {
    const today = bogotaDateKey();
    return {
      dayKey: today,
      setDayKey: () => undefined,
      goPrev: () => undefined,
      goNext: () => undefined,
      goToday: () => undefined,
      canGoPrev: false,
      isToday: true,
    };
  }
  return ctx;
}

/** Chip ‹ fecha › arriba a la derecha. */
export function DaySwitcher() {
  const { dayKey, goPrev, goNext, goToday, canGoPrev, isToday } = useOfficeDay();

  return (
    <View style={styles.wrap}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Día anterior"
        disabled={!canGoPrev}
        onPress={goPrev}
        hitSlop={6}
        style={({ pressed }) => [styles.arrow, !canGoPrev && styles.arrowDisabled, pressed && canGoPrev && { opacity: 0.7 }]}
      >
        <Icon name="chevron-left" size={20} color={stitch.onSurface} />
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={isToday ? "Día actual" : "Volver a hoy"}
        onPress={goToday}
        style={({ pressed }) => [styles.labelBtn, pressed && { opacity: 0.75 }]}
      >
        <Text style={styles.label} numberOfLines={1}>
          {formatBogotaDayLabel(dayKey)}
        </Text>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Día siguiente"
        onPress={goNext}
        hitSlop={6}
        style={({ pressed }) => [styles.arrow, pressed && { opacity: 0.7 }]}
      >
        <Icon name="chevron-right" size={20} color={stitch.onSurface} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    flexDirection: "row",
    alignItems: "center",
    gap: 2,
    backgroundColor: "rgba(255,255,255,0.96)",
    borderWidth: 1,
    borderColor: stitch.surfaceContainerHigh,
    borderRadius: radius.full,
    paddingHorizontal: 4,
    paddingVertical: 2,
    maxWidth: 168,
    // @ts-expect-error web
    boxShadow: "0 1px 4px rgba(0,0,0,0.18)",
  },
  arrow: {
    width: 28,
    height: 28,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 14,
  },
  arrowDisabled: { opacity: 0.3 },
  labelBtn: {
    minWidth: 72,
    paddingHorizontal: 4,
    paddingVertical: 4,
    alignItems: "center",
  },
  label: {
    ...type.labelMd,
    color: stitch.onSurface,
    fontWeight: "700",
    textTransform: "capitalize",
    fontSize: 13,
  },
});
