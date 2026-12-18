import { useEffect, useMemo, useRef, useState } from "react";
import {
  Animated,
  Easing,
  Image,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import { router, useLocalSearchParams, useNavigation } from "expo-router";
import {
  loadRoutePlan,
  loadTechnicians,
  loadTickets,
  publishRoute,
  transitionTicket,
  updateTicket,
  type Technician,
  type Ticket,
} from "../../src/api";
import { CancelTicketModal } from "../../src/cancel-ticket-modal";
import { CreateTicketModal } from "../../src/create-ticket-modal";
import { AppHeader, Badge, Icon, PrimaryButton, ticketStatus, useStitchTabOptions } from "../../src/chrome";
import { useClientBoot } from "../../src/client-boot";
import { openPhoneCall, openWhatsApp } from "../../src/geo";
import { askDiscard, setLeaveGuard } from "../../src/leave-guard";
import { DaySwitcher, ticketsForOfficeDay, useOfficeDay } from "../../src/office-day";
import { OfficeItemsBar, type OfficeItemsSection } from "../../src/office-items-bar";
import { RouteStopsMap, type RouteStopMarker } from "../../src/route-stops-map";
import { SelectMenu } from "../../src/select-menu";
import { readToken } from "../../src/session";
import { ConfirmActionButton } from "../../src/confirm-action-button";
import { addDaysKey, bogotaDateKey, dateKeyFromIso, formatBogotaDayLabel, formatBogotaTime } from "../../src/time-bogota";
import { TICKET_TYPE_LABEL, VISIT_STATUS_LABEL, radius, space, stitch, type } from "../../src/theme";

const TECH_COLORS = ["#006ee7", "#2e7d32", "#e65100", "#6a1b9a", "#00838f", "#455a64", "#4527a0", "#00695c"];
const URGENT_WASH = "#E6D4D4";
const URGENT_TEXT = "#9B4D4D";
const SUCCESS = "#9fd6a1";
const SUCCESS_HOLD_MS = 3800;
const WORK_HOURS = ["09:00", "10:00", "11:00", "12:00", "13:00", "14:00", "15:00", "16:00", "17:00"];

type Draft = {
  technicianId: string;
  dayKey: string;
  time: string;
};

type Step = "assign" | "schedule" | "summary";

function isOpenTicket(ticket: Ticket): boolean {
  const status = ticketStatus(ticket);
  return !["completed", "delivered", "cancelled"].includes(status);
}

function isRouteTicket(ticket: Ticket): boolean {
  if (ticket.type === "supplies") return false;
  return ticket.visit_status === "requested" || ticket.visit_status === "scheduled";
}

function routeLockReason(ticket: Ticket): string | null {
  if (ticket.type === "supplies") return "Los pedidos de insumos no forman parte de la ruta de visitas.";
  const status = ticket.visit_status ?? "";
  if (status === "requested" || status === "scheduled") return null;
  const label = VISIT_STATUS_LABEL[status] || status;
  const where = ticket.company_name || ticket.number;
  if (status === "en_route") return `No se actualizó ${where}: el técnico ya inició el camino (${label}).`;
  if (status === "on_site") return `No se actualizó ${where}: el técnico ya está en sitio (${label}).`;
  if (status === "completed") return `No se actualizó ${where}: la visita ya finalizó.`;
  if (status === "cancelled") return `No se actualizó ${where}: la visita está cancelada.`;
  return `No se actualizó ${where}: estado no editable (${label}).`;
}

function hasCoords(ticket: Ticket): ticket is Ticket & { latitude: number; longitude: number } {
  return (
    ticket.latitude != null &&
    ticket.longitude != null &&
    Number.isFinite(ticket.latitude) &&
    Number.isFinite(ticket.longitude)
  );
}

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] ?? ""}${parts[1][0] ?? ""}`.toUpperCase();
}

function techColor(technicians: Technician[], techId: string | null | undefined): string | undefined {
  if (!techId) return undefined;
  const index = technicians.findIndex((tech) => tech.id === techId);
  if (index < 0) return undefined;
  return TECH_COLORS[index % TECH_COLORS.length];
}

function timeFromScheduled(iso?: string | null): string {
  const raw = formatBogotaTime(iso);
  if (raw && /^\d{2}:\d{2}$/.test(raw)) return raw;
  const match = String(iso || "").match(/T(\d{2}):(\d{2})/);
  return match ? `${match[1]}:${match[2]}` : "";
}

function isUrgentTicket(ticket: Ticket): boolean {
  return String(ticket.urgency || "").toLowerCase() === "urgent";
}

/** Hora preferida que el cliente dejó en las notas (solo guía). */
function preferredTimeFromNotes(notes?: string | null): string {
  const text = notes || "";
  const match = text.match(/Preferencia de visita[\s\S]*?\b(\d{1,2}):(\d{2})\b/i);
  if (!match) return "";
  return `${match[1]!.padStart(2, "0")}:${match[2]}`;
}

function buildDayOptions(fromKey: string, count = 14) {
  return Array.from({ length: count }, (_, index) => {
    const id = addDaysKey(fromKey, index);
    return { id, label: formatBogotaDayLabel(id) };
  });
}

function placeLabel(ticket: Ticket): string {
  return [ticket.company_name, ticket.location_label].filter(Boolean).join(" · ") || ticket.number;
}

export default function OfficeHome() {
  const { markHomeReady, booting } = useClientBoot();
  const { dayKey, setDayKey } = useOfficeDay();
  const params = useLocalSearchParams<{ focus?: string; day?: string; section?: string }>();
  const navigation = useNavigation();
  const { tabBarStyle: defaultTabBar } = useStitchTabOptions();
  const allowLeave = useRef(false);
  const [section, setSection] = useState<"calendar" | "tickets">(
    params.section === "tickets" || params.focus ? "tickets" : "calendar",
  );
  const [allTickets, setAllTickets] = useState<Ticket[]>([]);
  const [technicians, setTechnicians] = useState<Technician[]>([]);
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [hasUnsaved, setHasUnsaved] = useState(false);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [step, setStep] = useState<Step>("assign");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [publishedOk, setPublishedOk] = useState(false);
  const [cancelTarget, setCancelTarget] = useState<Ticket | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [cancelBusy, setCancelBusy] = useState(false);
  const [cancelError, setCancelError] = useState("");
  const { height: windowHeight, width: windowWidth } = useWindowDimensions();
  const mapHeight = Math.max(280, Math.round(windowHeight * 0.42));
  const slideX = useRef(new Animated.Value(0)).current;
  const scale = useRef(new Animated.Value(0.4)).current;
  const opacity = useRef(new Animated.Value(0)).current;
  const check = useRef(new Animated.Value(0)).current;
  const content = useRef(new Animated.Value(0)).current;
  const checkScale = check.interpolate({ inputRange: [0, 1], outputRange: [0.6, 1] });
  const focusHandled = useRef<string | null>(null);
  const listRef = useRef<ScrollView>(null);
  const itemOffsets = useRef<Record<string, number>>({});
  const today = bogotaDateKey();
  const dayOptions = useMemo(() => buildDayOptions(today), [today]);
  const hourOptions = useMemo(() => WORK_HOURS.map((id) => ({ id, label: id })), []);

  function scrollToTicket(id: string) {
    const run = () => {
      const y = itemOffsets.current[id];
      if (y == null || !listRef.current) return;
      listRef.current.scrollTo({ y: Math.max(0, y - 12), animated: true });
    };
    requestAnimationFrame(() => {
      run();
      setTimeout(run, 80);
      setTimeout(run, 220);
    });
  }

  function focusTicket(id: string) {
    setSection("tickets");
    setStep("assign");
    setExpandedId(id);
    scrollToTicket(id);
  }

  function setTabBarHidden(hidden: boolean) {
    const hiddenStyle = {
      display: "none" as const,
      height: 0,
      overflow: "hidden" as const,
      opacity: 0,
      position: "absolute" as const,
    };
    let nav: { getParent?: () => unknown; setOptions?: (o: object) => void } | null = navigation as never;
    for (let i = 0; i < 4 && nav; i++) {
      nav.setOptions?.({ tabBarStyle: hidden ? hiddenStyle : defaultTabBar });
      nav = (typeof nav.getParent === "function" ? (nav.getParent() as typeof nav) : null) ?? null;
    }
  }

  useEffect(() => {
    if (params.section === "calendar" || params.section === "tickets") {
      setSection(params.section);
    }
  }, [params.section]);

  useEffect(() => {
    if (typeof params.day === "string" && /^\d{4}-\d{2}-\d{2}$/.test(params.day)) {
      setDayKey(params.day);
    }
  }, [params.day, setDayKey]);

  useEffect(() => {
    const hide = (section === "tickets" && step === "summary") || publishedOk;
    setTabBarHidden(hide);
    return () => setTabBarHidden(false);
  }, [section, step, publishedOk, navigation, defaultTabBar]);

  useEffect(() => {
    if (!publishedOk) return;
    scale.setValue(0.4);
    opacity.setValue(0);
    check.setValue(0);
    content.setValue(0);
    Animated.sequence([
      Animated.parallel([
        Animated.spring(scale, { toValue: 1, friction: 5, tension: 90, useNativeDriver: true }),
        Animated.timing(opacity, { toValue: 1, duration: 220, useNativeDriver: true }),
      ]),
      Animated.timing(check, {
        toValue: 1,
        duration: 200,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(content, { toValue: 1, duration: 220, useNativeDriver: true }),
    ]).start();
    const timer = setTimeout(() => {
      setPublishedOk(false);
      setStep("assign");
    }, SUCCESS_HOLD_MS);
    return () => clearTimeout(timer);
  }, [publishedOk, scale, opacity, check, content]);

  useEffect(() => {
    void (async () => {
      const token = await readToken();
      if (!token) {
        setLoading(false);
        markHomeReady();
        return;
      }
      setLoading(true);
      try {
        const [ticketRes, techRes] = await Promise.all([
          loadTickets(token),
          loadTechnicians(token).catch(() => ({ technicians: [] as Technician[] })),
        ]);
        const openTickets = ticketRes.tickets
          .filter(isOpenTicket)
          .slice()
          .sort((a, b) => String(b.created_at ?? "").localeCompare(String(a.created_at ?? "")));
        const techs = techRes.technicians
          .slice()
          .sort((a, b) => a.name.localeCompare(b.name, "es", { sensitivity: "base" }));
        setAllTickets(openTickets);
        setTechnicians(techs);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Error");
      } finally {
        setLoading(false);
        markHomeReady();
      }
    })();
  }, [markHomeReady]);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const token = await readToken();
      let planGroups: Array<{ technicianId?: string | null; ticketIds?: string[]; times?: string[] }> = [];
      if (token) {
        try {
          const plan = await loadRoutePlan(token, dayKey);
          planGroups = plan.groups ?? [];
        } catch {
          planGroups = [];
        }
      }
      if (cancelled) return;

      setDrafts((prev) => {
        const next = { ...prev };
        const dayTickets = ticketsForOfficeDay(allTickets, dayKey);

        for (const group of planGroups) {
          const techId = group.technicianId?.trim();
          if (!techId) continue;
          (group.ticketIds ?? []).forEach((ticketId, index) => {
            const ticket = dayTickets.find((row) => row.id === ticketId);
            if (!ticket || !isRouteTicket(ticket)) return;
            const time =
              (Array.isArray(group.times) ? group.times[index] : "") ||
              timeFromScheduled(ticket.scheduled_at) ||
              "";
            if (!next[ticketId]) {
              next[ticketId] = { technicianId: techId, dayKey, time };
            }
          });
        }

        for (const ticket of dayTickets) {
          if (!isRouteTicket(ticket)) continue;
          const prefTime = preferredTimeFromNotes(ticket.notes);
          const scheduledTime = timeFromScheduled(ticket.scheduled_at);
          if (next[ticket.id]) {
            if (!next[ticket.id]!.time && (scheduledTime || prefTime)) {
              next[ticket.id] = {
                ...next[ticket.id]!,
                time: scheduledTime || prefTime,
              };
            }
            continue;
          }
          if (ticket.technician_id || ticket.scheduled_at) {
            next[ticket.id] = {
              technicianId: ticket.technician_id || "",
              dayKey: dateKeyFromIso(ticket.scheduled_at) || dayKey,
              time: scheduledTime || prefTime,
            };
          }
        }
        return next;
      });
      setError("");
    })();
    return () => {
      cancelled = true;
    };
  }, [dayKey, allTickets]);

  const tickets = useMemo(() => {
    const base = ticketsForOfficeDay(allTickets, dayKey);
    const byId = new Map(base.map((ticket) => [ticket.id, ticket]));
    // Si el borrador mueve un ticket ya programado a otro día, debe verse en ese día
    // aunque scheduled_at siga apuntando al día anterior (hasta publicar).
    for (const ticket of allTickets) {
      if (!isOpenTicket(ticket) || !isRouteTicket(ticket)) continue;
      const draft = drafts[ticket.id];
      if (draft?.dayKey === dayKey && !byId.has(ticket.id)) {
        byId.set(ticket.id, ticket);
      }
    }
    return Array.from(byId.values())
      .filter((ticket) => {
        const draft = drafts[ticket.id];
        if (draft?.dayKey) return draft.dayKey === dayKey;
        if (ticket.visit_status === "requested") return dayKey >= today;
        return true;
      })
      .slice()
      .sort((a, b) => String(a.created_at ?? "").localeCompare(String(b.created_at ?? "")));
  }, [allTickets, dayKey, drafts, today]);

  useEffect(() => {
    const focusId = typeof params.focus === "string" ? params.focus : "";
    if (!focusId || focusHandled.current === focusId) return;
    const index = tickets.findIndex((row) => row.id === focusId);
    if (index < 0) return;
    focusHandled.current = focusId;
    focusTicket(focusId);
  }, [params.focus, tickets]);

  const markers: RouteStopMarker[] = useMemo(
    () =>
      tickets.flatMap((item, index) => {
        if (!hasCoords(item)) return [];
        const draft = drafts[item.id];
        return [
          {
            id: item.id,
            stopNumber: index + 1,
            latitude: item.latitude,
            longitude: item.longitude,
            urgent: isUrgentTicket(item),
            color: techColor(technicians, draft?.technicianId || item.technician_id),
          },
        ];
      }),
    [tickets, drafts, technicians],
  );

  const routeTickets = useMemo(() => tickets.filter(isRouteTicket), [tickets]);

  const missingAssign = routeTickets.filter((item) => {
    const draft = drafts[item.id];
    return !(draft?.technicianId && draft.dayKey);
  }).length;

  const missingTimes = routeTickets.filter((item) => {
    const draft = drafts[item.id];
    return !(draft?.technicianId && draft.dayKey && draft.time);
  }).length;

  const canGoSchedule = routeTickets.length > 0 && missingAssign === 0;
  const canGoSummary = routeTickets.length > 0 && missingTimes === 0;

  const techScheduleGroups = useMemo(() => {
    const map = new Map<string, Ticket[]>();
    for (const ticket of routeTickets) {
      const draft = drafts[ticket.id];
      if (!draft?.technicianId || draft.dayKey !== dayKey) continue;
      const list = map.get(draft.technicianId) ?? [];
      list.push(ticket);
      map.set(draft.technicianId, list);
    }
    return technicians
      .map((tech) => {
        const list = (map.get(tech.id) ?? [])
          .slice()
          .sort((a, b) => {
            const aTime = drafts[a.id]?.time || "99:99";
            const bTime = drafts[b.id]?.time || "99:99";
            return aTime.localeCompare(bTime);
          });
        return { tech, tickets: list };
      })
      .filter((group) => group.tickets.length > 0);
  }, [routeTickets, drafts, technicians, dayKey]);

  const summaryMarkers: RouteStopMarker[] = useMemo(
    () =>
      techScheduleGroups.flatMap(({ tech, tickets: techTickets }) => {
        const color = techColor(technicians, tech.id);
        return techTickets.flatMap((ticket, index) => {
          if (!hasCoords(ticket)) return [];
          return [
            {
              id: ticket.id,
              stopNumber: index + 1,
              latitude: ticket.latitude,
              longitude: ticket.longitude,
              urgent: isUrgentTicket(ticket),
              color,
            },
          ];
        });
      }),
    [techScheduleGroups, technicians],
  );

  const calendarGroups = useMemo(() => {
    const overdue: { ticket: Ticket; date: string; daysLate: number }[] = [];
    const map = new Map<string, Ticket[]>();
    const [ty, tm, td] = today.split("-").map(Number);
    const todayUtc = Date.UTC(ty!, (tm ?? 1) - 1, td ?? 1);

    for (const ticket of allTickets) {
      if (!isOpenTicket(ticket)) continue;
      const d = drafts[ticket.id]?.dayKey || dateKeyFromIso(ticket.scheduled_at) || today;
      if (d < today) {
        const [y, m, day] = d.split("-").map(Number);
        const dUtc = Date.UTC(y!, (m ?? 1) - 1, day ?? 1);
        const daysLate = Math.max(1, Math.round((todayUtc - dUtc) / 86_400_000));
        overdue.push({ ticket, date: d, daysLate });
        continue;
      }
      const list = map.get(d) ?? [];
      list.push(ticket);
      map.set(d, list);
    }

    overdue.sort((a, b) => a.date.localeCompare(b.date) || Number(isUrgentTicket(b.ticket)) - Number(isUrgentTicket(a.ticket)));

    const upcoming = Array.from(map.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([date, list]) => ({
        date,
        tickets: list.sort((a, b) => Number(isUrgentTicket(b)) - Number(isUrgentTicket(a))),
      }));

    return { overdue, upcoming };
  }, [allTickets, drafts, today]);

  function patchDraft(ticketId: string, patch: Partial<Draft>) {
    setHasUnsaved(true);
    setDrafts((prev) => {
      const current = prev[ticketId] ?? { technicianId: "", dayKey: "", time: "" };
      const next = { ...current, ...patch };
      if (!next.dayKey) next.time = "";
      return { ...prev, [ticketId]: next };
    });
  }

  async function onSelectDayCalendar(ticket: Ticket, nextDay: string) {
    const locked = routeLockReason(ticket);
    if (locked) {
      setError(locked);
      return;
    }
    const existing = drafts[ticket.id];
    const prefTime = preferredTimeFromNotes(ticket.notes);
    const keepTime =
      (ticket.scheduled_at && formatBogotaTime(ticket.scheduled_at)) ||
      existing?.time ||
      prefTime ||
      "09:00";
    const nextScheduledAt = `${nextDay}T${keepTime}:00`;
    patchDraft(ticket.id, {
      technicianId: existing?.technicianId || ticket.technician_id || "",
      dayKey: nextDay,
      time: prefTime || existing?.time || "",
    });
    setAllTickets((prev) =>
      prev.map((row) => (row.id === ticket.id ? { ...row, scheduled_at: nextScheduledAt } : row)),
    );
    setError("");
    try {
      const token = await readToken();
      if (!token) return;
      await updateTicket(token, ticket.id, { scheduledAt: nextScheduledAt });
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo cambiar el día");
      await reload();
    }
  }

  function onSelectSection(next: OfficeItemsSection) {
    if (next === "mapas") {
      router.push("/office/mapas");
      return;
    }
    setSection(next);
    if (next === "tickets" && step === "summary") {
      setStep("assign");
    }
  }

  function onSelectDay(ticket: Ticket, nextDay: string) {
    const locked = routeLockReason(ticket);
    if (locked) {
      setError(locked);
      return;
    }
    const existing = drafts[ticket.id];
    const prefTime = preferredTimeFromNotes(ticket.notes);
    // Al cambiar de día se conserva técnico; la hora preferida del cliente queda por defecto.
    patchDraft(ticket.id, {
      technicianId: existing?.technicianId || ticket.technician_id || "",
      dayKey: nextDay,
      time: prefTime || existing?.time || "",
    });
    if (nextDay !== dayKey) {
      setExpandedId(ticket.id);
      setDayKey(nextDay);
      setStep("assign");
    }
  }

  function onSelectTech(ticket: Ticket, techId: string) {
    if (routeLockReason(ticket)) return;
    const existing = drafts[ticket.id];
    const prefTime = preferredTimeFromNotes(ticket.notes);
    patchDraft(ticket.id, {
      technicianId: techId,
      dayKey: existing?.dayKey || dayKey,
      time: existing?.time || prefTime || "",
    });
  }

  function onSelectTime(ticket: Ticket, time: string) {
    if (routeLockReason(ticket)) return;
    const day = drafts[ticket.id]?.dayKey;
    if (!day) return;
    patchDraft(ticket.id, { time });
  }

  function toggleExpand(ticketId: string) {
    setExpandedId((prev) => (prev === ticketId ? null : ticketId));
  }

  function goTo(next: Step, direction: 1 | -1) {
    setError("");
    if (next === "schedule") {
      setDrafts((prev) => {
        const out = { ...prev };
        for (const ticket of routeTickets) {
          const draft = out[ticket.id];
          if (!draft?.technicianId || !draft.dayKey || draft.time) continue;
          const pref = preferredTimeFromNotes(ticket.notes);
          if (!pref) continue;
          out[ticket.id] = { ...draft, time: pref };
        }
        return out;
      });
    }
    const width = Math.max(windowWidth, 320);
    slideX.setValue(direction > 0 ? width : -width);
    setStep(next);
    Animated.timing(slideX, {
      toValue: 0,
      duration: 280,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }

  async function publish() {
    const token = await readToken();
    if (!token) return;
    if (!canGoSummary) {
      setError(`Faltan horarios en ${missingTimes} solicitud(es)`);
      return;
    }

    const byTech = new Map<string, { ticketIds: string[]; times: string[] }>();
    for (const ticket of routeTickets) {
      const draft = drafts[ticket.id];
      if (!draft?.technicianId || !draft.time || draft.dayKey !== dayKey) continue;
      const bucket = byTech.get(draft.technicianId) ?? { ticketIds: [], times: [] };
      bucket.ticketIds.push(ticket.id);
      bucket.times.push(draft.time);
      byTech.set(draft.technicianId, bucket);
    }

    const groups = Array.from(byTech.entries()).map(([technicianId, bucket], index) => {
      const paired = bucket.ticketIds
        .map((id, i) => ({ id, time: bucket.times[i]! }))
        .sort((a, b) => a.time.localeCompare(b.time));
      return {
        id: `g${index + 1}`,
        technicianId,
        ticketIds: paired.map((row) => row.id),
        times: paired.map((row) => row.time),
      };
    });

    setBusy(true);
    setError("");
    setPublishedOk(true);

    try {
      await publishRoute(token, dayKey, groups);
      setHasUnsaved(false);
      setAllTickets((prev) =>
        prev.map((item) => {
          const draft = drafts[item.id];
          if (!draft || draft.dayKey !== dayKey || !draft.technicianId || !draft.time) return item;
          if (!isRouteTicket(item)) return item;
          return {
            ...item,
            visit_status: "scheduled",
            scheduled_at: `${dayKey}T${draft.time}:00`,
            technician_id: draft.technicianId,
            technician_name:
              technicians.find((tech) => tech.id === draft.technicianId)?.name ?? item.technician_name,
          };
        }),
      );
    } catch (err) {
      setPublishedOk(false);
      setError(err instanceof Error ? err.message : "No se pudo publicar");
    } finally {
      setBusy(false);
    }
  }

  async function confirmCancel(reason: string) {
    if (!cancelTarget) return;
    const token = await readToken();
    if (!token) return;
    setCancelBusy(true);
    setCancelError("");
    try {
      await transitionTicket(token, cancelTarget.id, "cancelled", reason);
      const cancelledId = cancelTarget.id;
      setAllTickets((prev) =>
        prev.map((item) =>
          item.id === cancelledId
            ? {
                ...item,
                visit_status: item.type === "supplies" ? item.visit_status : "cancelled",
                supply_status: item.type === "supplies" ? "cancelled" : item.supply_status,
              }
            : item,
        ),
      );
      if (expandedId === cancelledId) setExpandedId(null);
      setCancelTarget(null);
    } catch (err) {
      setCancelError(err instanceof Error ? err.message : "No se pudo cancelar");
    } finally {
      setCancelBusy(false);
    }
  }

  // Mientras el overlay de boot cubre todo, no pintamos UI parcial debajo.
  if (booting && loading && allTickets.length === 0 && !error) {
    return <View style={styles.root} />;
  }

  if (publishedOk) {
    return (
      <View style={styles.successScreen}>
        <View style={styles.successCenter}>
          <Animated.View style={[styles.successBadge, { opacity, transform: [{ scale }] }]}>
            <Animated.View style={{ opacity: check, transform: [{ scale: checkScale }] }}>
              <Icon name="check" size={56} color="#fff" />
            </Animated.View>
          </Animated.View>
          <Animated.View
            style={[
              styles.successCopy,
              {
                opacity: content,
                transform: [
                  {
                    translateY: content.interpolate({
                      inputRange: [0, 1],
                      outputRange: [12, 0],
                    }),
                  },
                ],
              },
            ]}
          >
            <Text style={styles.successTitle}>Ruta publicada exitosamente</Text>
            <Text style={styles.successSub}>Los técnicos ya tienen sus paradas asignadas.</Text>
          </Animated.View>
        </View>
      </View>
    );
  }

  return (
    <View style={styles.root}>
      <AppHeader />
      {!(section === "tickets" && step === "summary") ? (
        <OfficeItemsBar active={section} onSelect={(next) => void onSelectSection(next)} />
      ) : null}

      {section === "calendar" ? (
        <ScrollView
          style={styles.listScroll}
          contentContainerStyle={styles.listContent}
          keyboardShouldPersistTaps="handled"
        >
          {error ? <Text style={styles.error}>{error}</Text> : null}

          {calendarGroups.overdue.length === 0 && calendarGroups.upcoming.length === 0 && !error ? (
            <View style={styles.emptyWrap}>
              <Image
                source={require("../../assets/teki-empty.png")}
                style={styles.panda}
                resizeMode="contain"
                accessibilityLabel="Teki"
              />
              <Text style={styles.emptyTitle}>Sin requerimientos</Text>
              <Text style={styles.emptySub}>No hay solicitudes abiertas en el calendario</Text>
            </View>
          ) : null}

          {calendarGroups.overdue.length > 0 ? (
            <View style={styles.calendarDayGroup}>
              <View style={styles.calendarDayHead}>
                <Text style={styles.overdueTitle}>Atrasadas</Text>
                <Text style={styles.overdueCount}>
                  {calendarGroups.overdue.length}{" "}
                  {calendarGroups.overdue.length === 1 ? "solicitud" : "solicitudes"}
                </Text>
              </View>

              {calendarGroups.overdue.map(({ ticket, date, daysLate }) => {
                const draft = drafts[ticket.id];
                const locked = routeLockReason(ticket);
                const editable = !locked && isRouteTicket(ticket);
                const techId = draft?.technicianId || ticket.technician_id || "";
                const tech = technicians.find((row) => row.id === techId);
                const currentDay = draft?.dayKey || dateKeyFromIso(ticket.scheduled_at) || date;

                return (
                  <View key={ticket.id} style={[styles.card, styles.cardOverdue]}>
                    <View style={styles.calendarCardHead}>
                      <Pressable
                        onPress={() => router.push(`/office/solicitud/${ticket.id}`)}
                        style={styles.calendarCardOpen}
                        accessibilityRole="button"
                        accessibilityLabel={`Ver solicitud ${ticket.number}`}
                      >
                        <View style={styles.cardCopy}>
                          <Text style={[styles.cardTitle, { color: URGENT_TEXT }]} numberOfLines={1}>
                            {placeLabel(ticket)}
                          </Text>
                          <Text style={[styles.cardMeta, { color: URGENT_TEXT }]} numberOfLines={1}>
                            {ticket.number} · {daysLate} {daysLate === 1 ? "día" : "días"} de atraso
                            {tech ? ` · ${tech.name}` : " · Sin técnico"}
                          </Text>
                        </View>
                        <Badge text={ticketStatus(ticket)} tone="status" />
                      </Pressable>
                      <Pressable
                        onPress={() => {
                          setCancelError("");
                          setCancelTarget(ticket);
                        }}
                        style={styles.trashBtn}
                        hitSlop={8}
                        accessibilityRole="button"
                        accessibilityLabel={`Cancelar ${ticket.number}`}
                      >
                        <Icon name="delete-outline" size={20} color={stitch.primary} />
                      </Pressable>
                    </View>

                    <View style={styles.calendarCardBody}>
                      {locked ? <Text style={styles.locked}>{locked}</Text> : null}
                      {editable ? (
                        <View style={styles.overdueActions}>
                          <Pressable
                            onPress={() => void onSelectDayCalendar(ticket, today)}
                            style={({ pressed }) => [styles.moveTodayBtn, pressed && { opacity: 0.85 }]}
                          >
                            <Icon name="today" size={16} color="#fff" />
                            <Text style={styles.moveTodayText}>Pasar a hoy</Text>
                          </Pressable>
                          <View style={styles.overdueDayPicker}>
                            <SelectMenu
                              label="Día"
                              value={currentDay}
                              options={dayOptions}
                              placeholder="Elegir día"
                              onChange={(nextDay) => void onSelectDayCalendar(ticket, nextDay)}
                            />
                          </View>
                        </View>
                      ) : null}
                    </View>
                  </View>
                );
              })}
            </View>
          ) : null}

          {calendarGroups.upcoming.map((group) => (
            <View key={group.date} style={styles.calendarDayGroup}>
              <View style={styles.calendarDayHead}>
                <Text style={styles.calendarDayTitle}>{formatBogotaDayLabel(group.date)}</Text>
                <Text style={styles.calendarDayCount}>
                  {group.tickets.length} {group.tickets.length === 1 ? "solicitud" : "solicitudes"}
                </Text>
              </View>

              {group.tickets.map((ticket) => {
                const draft = drafts[ticket.id];
                const locked = routeLockReason(ticket);
                const editable = !locked && isRouteTicket(ticket);
                const techId = draft?.technicianId || ticket.technician_id || "";
                const tech = technicians.find((row) => row.id === techId);
                const currentDay = draft?.dayKey || dateKeyFromIso(ticket.scheduled_at) || today;
                const urgent = isUrgentTicket(ticket);

                return (
                  <View key={ticket.id} style={[styles.card, urgent && styles.cardUrgent]}>
                    <View style={styles.calendarCardHead}>
                      <Pressable
                        onPress={() => router.push(`/office/solicitud/${ticket.id}`)}
                        style={styles.calendarCardOpen}
                        accessibilityRole="button"
                        accessibilityLabel={`Ver solicitud ${ticket.number}`}
                      >
                        <View style={styles.cardCopy}>
                          <Text
                            style={[styles.cardTitle, urgent ? { color: URGENT_TEXT } : null]}
                            numberOfLines={1}
                          >
                            {placeLabel(ticket)}
                          </Text>
                          <Text
                            style={[styles.cardMeta, urgent ? { color: URGENT_TEXT } : null]}
                            numberOfLines={1}
                          >
                            {ticket.number} · {TICKET_TYPE_LABEL[ticket.type] ?? ticket.type}
                            {urgent ? " · Prioritario" : ""}
                            {tech ? ` · ${tech.name}` : " · Sin técnico"}
                          </Text>
                        </View>
                        <Badge text={ticketStatus(ticket)} tone="status" />
                      </Pressable>
                      <Pressable
                        onPress={() => {
                          setCancelError("");
                          setCancelTarget(ticket);
                        }}
                        style={styles.trashBtn}
                        hitSlop={8}
                        accessibilityRole="button"
                        accessibilityLabel={`Cancelar ${ticket.number}`}
                      >
                        <Icon name="delete-outline" size={20} color={stitch.primary} />
                      </Pressable>
                    </View>

                    <View style={styles.calendarCardBody}>
                      {locked ? <Text style={styles.locked}>{locked}</Text> : null}
                      {editable ? (
                        <SelectMenu
                          label="Día"
                          value={currentDay}
                          options={dayOptions}
                          placeholder="Elegir día"
                          onChange={(nextDay) => onSelectDayCalendar(ticket, nextDay)}
                        />
                      ) : null}
                    </View>
                  </View>
                );
              })}
            </View>
          ))}
        </ScrollView>
      ) : null}

      {section === "tickets" ? (
        <>
          {step !== "summary" ? (
            <View style={styles.subTabsWrap}>
              <Pressable
                onPress={() => {
                  if (step !== "assign") goTo("assign", -1);
                }}
                style={[styles.subTab, step === "assign" && styles.subTabOn]}
              >
                <Text style={[styles.subTabText, step === "assign" && styles.subTabTextOn]}>Técnicos</Text>
              </Pressable>
              <Pressable
                onPress={() => {
                  if (step !== "schedule") goTo("schedule", 1);
                }}
                style={[styles.subTab, step === "schedule" && styles.subTabOn]}
              >
                <Text style={[styles.subTabText, step === "schedule" && styles.subTabTextOn]}>Horarios</Text>
              </Pressable>
            </View>
          ) : null}

          <Animated.View style={[styles.stepPane, { transform: [{ translateX: slideX }] }]}>
            {step === "assign" ? (
          <>
            <View style={[styles.mapStage, { height: mapHeight }]}>
              <RouteStopsMap
                style={styles.map}
                stops={markers}
                followFocus={false}
                focusStopId={expandedId}
                onSelectStop={(id) => focusTicket(id)}
              />
              <View style={styles.dayOverlay} pointerEvents="box-none">
                <DaySwitcher />
              </View>
            </View>

            <ScrollView
              ref={listRef}
              style={styles.listScroll}
              contentContainerStyle={styles.listContent}
              keyboardShouldPersistTaps="handled"
              nestedScrollEnabled
            >
              {error ? <Text style={styles.error}>{error}</Text> : null}

              {tickets.length === 0 && !error ? (
                <View style={styles.emptyWrap}>
                  <Image
                    source={require("../../assets/teki-empty.png")}
                    style={styles.panda}
                    resizeMode="contain"
                    accessibilityLabel="Teki"
                  />
                  <Text style={styles.emptyTitle}>Sin requerimientos</Text>
                  <Text style={styles.emptySub}>No hay solicitudes abiertas este día</Text>
                </View>
              ) : null}

              {tickets.map((ticket, index) => {
                const draft = drafts[ticket.id];
                const expanded = expandedId === ticket.id;
                const locked = routeLockReason(ticket);
                const editable = !locked && isRouteTicket(ticket);
                const techId = draft?.technicianId || ticket.technician_id || "";
                const tech = technicians.find((row) => row.id === techId);
                const day = draft?.dayKey || "";
                const urgent = isUrgentTicket(ticket);

                return (
                  <View
                    key={ticket.id}
                    style={[
                      styles.card,
                      expanded && styles.cardOpen,
                      urgent && styles.cardUrgent,
                    ]}
                    onLayout={(event) => {
                      itemOffsets.current[ticket.id] = event.nativeEvent.layout.y;
                    }}
                  >
                    <Pressable
                      onPress={() => toggleExpand(ticket.id)}
                      style={({ pressed }) => [styles.cardHead, pressed && { opacity: 0.9 }]}
                    >
                      <View
                        style={[
                          styles.stopBadge,
                          {
                            backgroundColor:
                              techColor(technicians, techId) ||
                              (urgent ? "#C9A3A3" : "#C4C4C4"),
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.stopBadgeText,
                            !techId && { color: urgent ? URGENT_TEXT : "#5a5a5a" },
                          ]}
                        >
                          {index + 1}
                        </Text>
                      </View>
                      <View style={styles.cardCopy}>
                        <Text
                          style={[styles.cardTitle, urgent ? { color: URGENT_TEXT } : null]}
                          numberOfLines={1}
                        >
                          {placeLabel(ticket)}
                        </Text>
                        <Text
                          style={[styles.cardMeta, urgent ? { color: URGENT_TEXT } : null]}
                          numberOfLines={1}
                        >
                          {TICKET_TYPE_LABEL[ticket.type] ?? ticket.type}
                          {urgent ? " · Prioritario" : ""}
                          {day ? ` · ${formatBogotaDayLabel(day)}` : ""}
                          {tech ? ` · ${tech.name}` : " · Sin técnico"}
                        </Text>
                      </View>
                      <Icon name={expanded ? "expand-less" : "expand-more"} size={22} color={stitch.secondary} />
                    </Pressable>

                    {expanded ? (
                      <View style={styles.cardBody}>
                        {locked ? <Text style={styles.locked}>{locked}</Text> : null}

                        {editable ? (
                          <>
                            <Text style={styles.sectionLabel}>Técnico</Text>
                            <ScrollView
                              horizontal
                              showsHorizontalScrollIndicator={false}
                              contentContainerStyle={styles.techRow}
                            >
                              {technicians.map((row) => {
                                const color = techColor(technicians, row.id) || stitch.tertiaryContainer;
                                const selected = techId === row.id;
                                return (
                                  <Pressable
                                    key={row.id}
                                    onPress={() => onSelectTech(ticket, row.id)}
                                    style={[
                                      styles.techChip,
                                      selected && { borderColor: color, backgroundColor: `${color}18` },
                                    ]}
                                  >
                                    <View style={[styles.techAvatar, { backgroundColor: color }]}>
                                      <Text style={styles.techAvatarText}>{initials(row.name)}</Text>
                                    </View>
                                    <Text style={styles.techName} numberOfLines={1}>
                                      {row.name}
                                    </Text>
                                  </Pressable>
                                );
                              })}
                            </ScrollView>
                          </>
                        ) : null}
                      </View>
                    ) : null}
                  </View>
                );
              })}

              {tickets.length > 0 ? (
                <PrimaryButton
                  title={
                    canGoSchedule
                      ? "Seleccionar horario"
                      : missingAssign > 0
                        ? `Te faltan ${missingAssign} técnico/día`
                        : "Sin paradas"
                  }
                  icon="schedule"
                  disabled={!canGoSchedule}
                  onPress={() => goTo("schedule", 1)}
                />
              ) : null}
            </ScrollView>
          </>
        ) : null}

        {step === "schedule" ? (
          <ScrollView
            style={styles.listScroll}
            contentContainerStyle={styles.fullStepContent}
            keyboardShouldPersistTaps="handled"
          >
            <Pressable onPress={() => goTo("assign", -1)} style={styles.backRow} hitSlop={8}>
              <Icon name="arrow-back" size={22} color={stitch.onSurface} />
              <Text style={styles.backText}>Volver</Text>
            </Pressable>
            <Text style={styles.stepTitle}>Horarios</Text>
            <Text style={styles.dayChip}>{formatBogotaDayLabel(dayKey)}</Text>
            {error ? <Text style={styles.error}>{error}</Text> : null}

            {techScheduleGroups.length === 0 ? (
              <Text style={styles.emptySub}>No hay técnicos con solicitudes este día.</Text>
            ) : null}

            {techScheduleGroups.map(({ tech, tickets: techTickets }) => {
              const color = techColor(technicians, tech.id) || stitch.primary;
              return (
                <View key={tech.id} style={styles.techBlock}>
                  <View style={styles.techBlockHead}>
                    <View style={[styles.techAvatarLg, { backgroundColor: color }]}>
                      <Text style={styles.techAvatarText}>{initials(tech.name)}</Text>
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.techBlockTitle}>{tech.name}</Text>
                      <Text style={styles.cardMeta}>{techTickets.length} parada(s)</Text>
                    </View>
                  </View>

                  {techTickets.map((ticket) => {
                    const draft = drafts[ticket.id];
                    const preferred = preferredTimeFromNotes(ticket.notes);
                    const time = draft?.time || "";
                    const urgent = isUrgentTicket(ticket);
                    return (
                      <View key={ticket.id} style={styles.scheduleRow}>
                        <View style={styles.scheduleCopy}>
                          <Text
                            style={[styles.cardTitle, urgent ? { color: URGENT_TEXT } : null]}
                            numberOfLines={1}
                          >
                            {placeLabel(ticket)}
                          </Text>
                          <Text
                            style={[styles.cardMeta, urgent ? { color: URGENT_TEXT } : null]}
                            numberOfLines={1}
                          >
                            {ticket.number}
                            {urgent ? " · Prioritario" : ""}
                          </Text>
                          {preferred ? (
                            <Text style={styles.prefHint}>Preferencia cliente: {preferred}</Text>
                          ) : null}
                          <SelectMenu
                            label="Hora"
                            value={time}
                            options={hourOptions}
                            placeholder="Elegir hora"
                            onChange={(id) => onSelectTime(ticket, id)}
                          />
                        </View>
                      </View>
                    );
                  })}
                </View>
              );
            })}

            <PrimaryButton
              title={
                canGoSummary
                  ? "Ver resumen"
                  : missingTimes > 0
                    ? `Te faltan ${missingTimes} horario${missingTimes === 1 ? "" : "s"}`
                    : "Sin paradas"
              }
              icon="arrow-forward"
              disabled={!canGoSummary}
              onPress={() => goTo("summary", 1)}
            />
          </ScrollView>
        ) : null}

        {step === "summary" ? (
          <>
            <View style={[styles.mapStage, { height: mapHeight }]}>
              <RouteStopsMap
                style={styles.map}
                stops={summaryMarkers}
                followFocus={false}
              />
              <View style={styles.dayOverlay} pointerEvents="box-none">
                <DaySwitcher />
              </View>
            </View>

            <ScrollView
              style={styles.listScroll}
              contentContainerStyle={styles.listContent}
              keyboardShouldPersistTaps="handled"
              nestedScrollEnabled
            >
              <Pressable onPress={() => goTo("schedule", -1)} style={styles.backRow} hitSlop={8}>
                <Icon name="arrow-back" size={22} color={stitch.onSurface} />
                <Text style={styles.backText}>Volver</Text>
              </Pressable>
              <Text style={styles.dayChip}>{formatBogotaDayLabel(dayKey)}</Text>
              {error ? <Text style={styles.error}>{error}</Text> : null}

              {techScheduleGroups.map(({ tech, tickets: techTickets }) => {
                const color = techColor(technicians, tech.id) || stitch.primary;
                const ordered = techTickets
                  .slice()
                  .sort((a, b) => (drafts[a.id]?.time || "").localeCompare(drafts[b.id]?.time || ""));
                return (
                  <View key={tech.id} style={styles.techBlock}>
                    <View style={styles.techBlockHead}>
                      <View style={[styles.techAvatarLg, { backgroundColor: color }]}>
                        <Text style={styles.techAvatarText}>{initials(tech.name)}</Text>
                      </View>
                      <Text style={styles.techBlockTitle}>{tech.name}</Text>
                    </View>
                    {ordered.map((ticket, index) => {
                      const urgent = isUrgentTicket(ticket);
                      return (
                        <View key={ticket.id} style={styles.summaryRow}>
                          <View style={[styles.stopBadge, { backgroundColor: color }]}>
                            <Text style={styles.stopBadgeText}>{index + 1}</Text>
                          </View>
                          <View style={{ flex: 1 }}>
                            <Text
                              style={[styles.cardTitle, urgent ? { color: URGENT_TEXT } : null]}
                              numberOfLines={1}
                            >
                              {placeLabel(ticket)}
                            </Text>
                            <Text style={[styles.cardMeta, urgent ? { color: URGENT_TEXT } : null]}>
                              {drafts[ticket.id]?.time || "—"} · {ticket.number}
                              {urgent ? " · Prioritario" : ""}
                            </Text>
                          </View>
                        </View>
                      );
                    })}
                  </View>
                );
              })}

              <View style={styles.publishWrap}>
                <ConfirmActionButton
                  title="Publicar ruta"
                  busyTitle="Publicando…"
                  busy={busy}
                  disabled={!canGoSummary || busy}
                  confirm={{
                    title: "¿Publicar ruta?",
                    message: "Los técnicos verán las asignaciones del día. Puedes ajustar antes si falta algo.",
                  }}
                  onConfirm={() => void publish()}
                />
              </View>
            </ScrollView>
          </>
        ) : null}
          </Animated.View>
        </>
      ) : null}
      {section === "calendar" ? (
        <Pressable
          onPress={() => setCreateOpen(true)}
          style={({ pressed }) => [styles.fab, pressed && { opacity: 0.88 }]}
          accessibilityRole="button"
          accessibilityLabel="Nuevo ticket"
        >
          <Icon name="add" size={28} color="#fff" />
        </Pressable>
      ) : null}

      <CreateTicketModal
        visible={createOpen}
        dayOptions={dayOptions}
        defaultDay={today}
        onClose={() => setCreateOpen(false)}
        onCreated={() => void reload()}
      />

      <CancelTicketModal
        visible={Boolean(cancelTarget)}
        ticketNumber={cancelTarget?.number ?? ""}
        companyName={cancelTarget?.company_name ?? ""}
        busy={cancelBusy}
        error={cancelError}
        onClose={() => {
          if (!cancelBusy) setCancelTarget(null);
        }}
        onConfirm={(reason) => void confirmCancel(reason)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: stitch.background },
  stepPane: { flex: 1 },
  mapStage: {
    width: "100%",
    flexGrow: 0,
    flexShrink: 0,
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
  listScroll: { flex: 1 },
  listContent: {
    paddingHorizontal: space.md,
    paddingTop: space.sm,
    paddingBottom: 88,
    gap: 10,
  },
  fullStepContent: {
    paddingHorizontal: space.md,
    paddingTop: space.md,
    paddingBottom: 100,
    gap: 12,
  },
  backRow: { flexDirection: "row", alignItems: "center", gap: 6, alignSelf: "flex-start" },
  backText: { ...type.labelMd, color: stitch.onSurface, fontWeight: "600" },
  stepTitle: { ...type.headlineMd, color: stitch.onSurface },
  stepHint: { ...type.bodyMd, color: stitch.secondary },
  dayChip: {
    alignSelf: "flex-start",
    ...type.labelMd,
    color: stitch.onSurface,
    backgroundColor: stitch.surfaceContainer,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radius.full,
    fontWeight: "700",
  },
  error: { ...type.bodyMd, color: stitch.error },
  emptyWrap: {
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingVertical: 18,
    paddingHorizontal: 16,
    borderRadius: radius.lg,
    backgroundColor: stitch.surfaceContainerLowest,
    borderWidth: 1,
    borderColor: stitch.surfaceContainerHigh,
    minHeight: 168,
  },
  panda: { width: 128, height: 128, marginBottom: 4 },
  emptyTitle: { ...type.headlineMd, color: stitch.onSurface, textAlign: "center" },
  emptySub: { ...type.bodyMd, color: stitch.secondary, textAlign: "center" },
  card: {
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: stitch.surfaceContainerHigh,
    backgroundColor: stitch.surfaceContainerLowest,
    overflow: "hidden",
  },
  cardUrgent: {
    backgroundColor: URGENT_WASH,
    borderColor: "#D4B4B4",
  },
  cardOpen: { borderColor: stitch.outlineVariant },
  cardHead: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 12,
  },
  stopBadge: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  stopBadgeText: { color: "#fff", fontWeight: "700", fontSize: 13 },
  cardCopy: { flex: 1, minWidth: 0, gap: 2 },
  cardTitle: { ...type.labelMd, color: stitch.onSurface, fontWeight: "700" },
  cardMeta: { ...type.labelSm, color: stitch.secondary },
  prefHint: { ...type.labelSm, color: stitch.secondary },
  cardBody: {
    gap: 10,
    paddingHorizontal: 12,
    paddingBottom: 14,
    borderTopWidth: 1,
    borderTopColor: stitch.surfaceContainerHigh,
    paddingTop: 12,
  },
  infoRow: { flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" },
  infoText: { ...type.bodyMd, color: stitch.onSurface },
  notes: { ...type.bodyMd, color: stitch.secondary },
  locked: { ...type.labelMd, color: stitch.error },
  calendarDayGroup: { gap: space.sm, marginBottom: space.sm },
  calendarDayHead: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 2,
    paddingTop: 4,
  },
  calendarDayTitle: { ...type.labelMd, fontSize: 16, fontWeight: "700", color: stitch.onSurface },
  overdueTitle: { ...type.labelMd, fontSize: 16, fontWeight: "700", color: stitch.primary },
  overdueCount: { ...type.labelSm, color: stitch.primary, fontWeight: "700" },
  cardOverdue: {
    borderColor: stitch.primary,
    backgroundColor: URGENT_WASH,
  },
  overdueActions: {
    gap: 8,
  },
  moveTodayBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    backgroundColor: stitch.primary,
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: radius.md,
  },
  moveTodayText: { ...type.labelMd, color: "#fff", fontWeight: "700" },
  overdueDayPicker: { flex: 1 },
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
    shadowColor: "#000",
    shadowOpacity: 0.22,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
    elevation: 6,
    zIndex: 20,
  },
  calendarDayCount: { ...type.labelSm, color: stitch.secondary },
  calendarCardHead: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: space.md,
    paddingTop: 12,
    paddingBottom: 6,
  },
  calendarCardOpen: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  calendarCardBody: {
    paddingHorizontal: space.md,
    paddingBottom: 12,
    gap: 8,
  },
  trashBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(230,0,18,0.08)",
  },
  subTabsWrap: {
    flexDirection: "row",
    marginHorizontal: space.md,
    marginBottom: space.xs,
    borderBottomWidth: 1,
    borderBottomColor: stitch.surfaceContainerHigh,
    gap: 8,
  },
  subTab: {
    flex: 1,
    alignItems: "center",
    paddingVertical: 10,
    borderBottomWidth: 2,
    borderBottomColor: "transparent",
  },
  subTabOn: {
    borderBottomColor: stitch.primary,
  },
  subTabText: { ...type.labelMd, color: stitch.secondary },
  subTabTextOn: { color: stitch.primary, fontWeight: "700" },
  sectionLabel: { ...type.labelMd, color: stitch.secondary, textTransform: "uppercase" },
  contactBlock: { gap: 6 },
  contactName: { ...type.labelMd, color: stitch.onSurface, fontWeight: "600" },
  contactPhone: { ...type.bodyMd, color: stitch.secondary },
  contactActions: { flexDirection: "row", gap: 8, marginTop: 2 },
  contactBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: radius.md,
  },
  contactBtnWhatsapp: { backgroundColor: "#25D366" },
  contactBtnCall: { backgroundColor: stitch.primary },
  contactBtnText: { ...type.labelMd, color: "#fff", fontWeight: "700" },
  techRow: { gap: 8, paddingVertical: 2, paddingRight: 8 },
  techChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: radius.full,
    borderWidth: 1.5,
    borderColor: stitch.surfaceContainerHigh,
    backgroundColor: stitch.surface,
    maxWidth: 170,
  },
  techAvatar: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  techAvatarLg: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
  },
  techAvatarText: { color: "#fff", fontSize: 11, fontWeight: "700" },
  techName: { ...type.labelMd, color: stitch.onSurface, flexShrink: 1 },
  techBlock: {
    gap: 10,
    padding: 12,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: stitch.surfaceContainerHigh,
    backgroundColor: stitch.surfaceContainerLowest,
  },
  techBlockHead: { flexDirection: "row", alignItems: "center", gap: 10 },
  techBlockTitle: { ...type.labelMd, color: stitch.onSurface, fontWeight: "700" },
  scheduleRow: { flexDirection: "row", gap: 10, alignItems: "flex-start" },
  scheduleCopy: { flex: 1, gap: 6 },
  orderIndex: {
    width: 24,
    ...type.labelMd,
    color: stitch.secondary,
    fontWeight: "700",
    textAlign: "center",
    marginTop: 4,
  },
  summaryRow: { flexDirection: "row", gap: 10, alignItems: "center" },
  publishWrap: { marginTop: 8, paddingHorizontal: 2 },
  successScreen: {
    flex: 1,
    backgroundColor: stitch.background,
    paddingHorizontal: 28,
    justifyContent: "center",
    alignItems: "center",
    ...(Platform.OS === "web"
      ? ({
          position: "fixed",
          top: 0,
          right: 0,
          bottom: 0,
          left: 0,
          width: "100%",
          height: "100%",
          minHeight: "100vh",
          minWidth: "100vw",
          zIndex: 99999,
        } as object)
      : { position: "absolute", top: 0, right: 0, bottom: 0, left: 0, zIndex: 99999 }),
  },
  successCenter: {
    flex: 1,
    width: "100%",
    alignItems: "center",
    justifyContent: "center",
    gap: 28,
  },
  successBadge: {
    width: 120,
    height: 120,
    borderRadius: 60,
    backgroundColor: SUCCESS,
    alignItems: "center",
    justifyContent: "center",
  },
  successCopy: { alignItems: "center", gap: 8, paddingHorizontal: 12 },
  successTitle: {
    ...type.headlineLg,
    fontSize: 26,
    lineHeight: 32,
    fontWeight: "700",
    color: stitch.onSurface,
    textAlign: "center",
  },
  successSub: {
    ...type.bodyMd,
    color: stitch.secondary,
    textAlign: "center",
  },
});
