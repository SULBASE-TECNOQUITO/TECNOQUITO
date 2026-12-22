import { useEffect, useMemo, useState, type ReactNode } from "react";
import {
  Image,
  Pressable,
  ScrollView,
  Text,
  View,
  StyleSheet,
  type PressableProps,
  type StyleProp,
  type ViewProps,
  type ViewStyle,
} from "react-native";
import MaterialIcons from "@expo/vector-icons/MaterialIcons";
import { router } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { type Ticket } from "./api";
import { useUnreadNotifications } from "./unread-notifications";
import { currentProfile, readToken } from "./session";
import {
  EQUIPMENT_STATUS_LABEL,
  SUPPLY_STATUS_LABEL,
  TICKET_TYPE_LABEL,
  VISIT_STATUS_LABEL,
  cardShadow,
  headerShadow,
  radius,
  space,
  stitch,
  supplyProgress,
  tabBarShadow,
  type,
  visitProgress,
} from "./theme";

type IconName = React.ComponentProps<typeof MaterialIcons>["name"];

export function Icon({ name, size = 24, color = stitch.secondary }: { name: IconName; size?: number; color?: string }) {
  return <MaterialIcons name={name} size={size} color={color} />;
}

export const tabIcons = {
  home: "home",
  equipos: "print",
  servicios: "build",
  sedes: "apartment",
  ruta: "route",
  historial: "history",
  perfil: "person",
  tickets: "assignment",
  mapas: "map",
  clientes: "groups",
  catalogo: "inventory-2",
} as const satisfies Record<string, IconName>;

export function useStitchTabOptions() {
  const { bottom } = useSafeAreaInsets();
  return useMemo(() => ({
    headerShown: false as const,
    tabBarActiveTintColor: stitch.primary,
    tabBarInactiveTintColor: stitch.secondary,
    tabBarStyle: {
      backgroundColor: stitch.surface,
      borderTopLeftRadius: 16,
      borderTopRightRadius: 16,
      height: 72 + bottom,
      paddingTop: 4,
      borderTopWidth: 0,
      ...tabBarShadow,
    },
    tabBarLabelStyle: { fontSize: 11, fontWeight: "600" as const },
    tabBarButton: (props: PressableProps & { children?: ReactNode }) => <StitchTabBarButton {...props} />,
  }), [bottom]);
}

export function StitchTabBarButton({
  children,
  accessibilityState,
  href: _href,
  onPress,
  ...rest
}: PressableProps & { children?: ReactNode; href?: string }) {
  void _href;
  const selected = accessibilityState?.selected;
  return (
    <Pressable
      {...rest}
      onPress={(event) => {
        void (async () => {
          const { confirmLeaveIfNeeded } = await import("./leave-guard");
          const ok = await confirmLeaveIfNeeded();
          if (!ok) return;
          onPress?.(event);
        })();
      }}
      style={styles.tabBtn}
    >
      <View style={styles.tabInner}>{children}</View>
      <View style={selected ? styles.indicator : styles.indicatorSpace} />
    </Pressable>
  );
}

export function AppHeader({ trailing }: { trailing?: ReactNode } = {}) {
  const insets = useSafeAreaInsets();
  const role = currentProfile()?.role;
  const canNotify = role === "supervisor" || role === "admin" || role === "client" || role === "technician";
  const unread = useUnreadNotifications(canNotify);

  return (
    <View style={[styles.header, headerShadow, { paddingTop: insets.top + 8 }]}>
      <View style={styles.headerRow}>
        <Image source={require("../assets/logo-header.png")} style={styles.logo} resizeMode="contain" accessibilityLabel="TecnoQuito" />
        {trailing ?? (
          <Pressable
            onPress={() => {
              if (role === "supervisor" || role === "admin") router.push("/office/notificaciones");
              if (role === "client") router.push("/client/notificaciones");
              if (role === "technician") router.push("/tech/notificaciones");
            }}
            style={({ pressed }) => [styles.bell, pressed && canNotify ? { opacity: 0.75 } : null]}
            accessibilityRole={canNotify ? "button" : undefined}
            accessibilityLabel="Notificaciones"
          >
            <Icon name="notifications-none" size={22} color={stitch.secondary} />
            {canNotify && unread > 0 ? (
              <View style={styles.bellDot}>
                <Text style={styles.bellDotText}>{unread > 9 ? "9+" : String(unread)}</Text>
              </View>
            ) : null}
          </Pressable>
        )}
      </View>
    </View>
  );
}

export function Screen({
  children,
  header = <AppHeader />,
  contentStyle,
  scrollKey,
}: {
  children: ReactNode;
  header?: ReactNode;
  contentStyle?: StyleProp<ViewStyle>;
  /** Changing this remounts the scroll area so the page starts at the top. */
  scrollKey?: string | number;
}) {
  return (
    <View style={styles.root}>
      {header}
      <ScrollView
        key={scrollKey == null ? undefined : String(scrollKey)}
        style={styles.scroll}
        contentContainerStyle={[styles.content, contentStyle]}
      >
        <View style={styles.inner}>{children}</View>
      </ScrollView>
    </View>
  );
}

export function Card({ children, style }: ViewProps) {
  return <View style={[styles.card, style]}>{children}</View>;
}

export function EmptyBanner({ message, icon = "check-circle" }: { message: string; icon?: IconName }) {
  return (
    <View style={styles.empty}>
      <Icon name={icon} size={22} color={stitch.successText} />
      <Text style={styles.emptyText}>{message}</Text>
    </View>
  );
}

export function SectionHeader({ title, action, onAction }: { title: string; action?: string; onAction?: () => void }) {
  return (
    <View style={styles.sectionRow}>
      <Text style={styles.sectionTitle}>{title}</Text>
      {action && onAction ? (
        <Pressable onPress={onAction}>
          <Text style={styles.sectionAction}>{action}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

export function PrimaryButton({
  title,
  icon,
  onPress,
  disabled,
}: {
  title: string;
  icon?: IconName;
  onPress?: () => void;
  disabled?: boolean;
}) {
  return (
    <Pressable
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [styles.primary, pressed && styles.pressed, disabled && styles.disabled]}
    >
      {icon ? <Icon name={icon} size={22} color={stitch.onPrimaryContainer} /> : null}
      <Text style={styles.primaryText}>{title}</Text>
    </Pressable>
  );
}

export function OutlineButton({ title, onPress }: { title: string; onPress?: () => void }) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.outline, pressed && styles.pressed]}>
      <Text style={styles.outlineText}>{title}</Text>
    </Pressable>
  );
}

export function Badge({ text, tone = "neutral" }: { text: string; tone?: "neutral" | "type" | "ok" | "warn" }) {
  const palette =
    tone === "ok"
      ? { bg: stitch.successBg, fg: stitch.successText }
      : tone === "warn"
        ? { bg: stitch.errorContainer, fg: stitch.onErrorContainer }
        : tone === "type"
          ? { bg: stitch.errorContainer + "4D", fg: stitch.error }
          : { bg: stitch.surfaceContainer, fg: stitch.secondary };
  return (
    <View style={[styles.badge, { backgroundColor: palette.bg }]}>
      <Text style={[styles.badgeText, { color: palette.fg }]}>{text}</Text>
    </View>
  );
}

export function ticketStatus(ticket: Ticket): string {
  return (ticket.type === "supplies" ? ticket.supply_status : ticket.visit_status) ?? "";
}

export function statusLabel(ticket: Ticket): string {
  const status = ticketStatus(ticket);
  if (ticket.type === "supplies") return SUPPLY_STATUS_LABEL[status] ?? status;
  return VISIT_STATUS_LABEL[status] ?? TICKET_TYPE_LABEL[ticket.type] ?? status;
}

export function TicketCard({
  ticket,
  onPress,
  showTechnician = true,
  showProgress = true,
}: {
  ticket: Ticket;
  onPress?: () => void;
  showTechnician?: boolean;
  showProgress?: boolean;
}) {
  const status = ticketStatus(ticket);
  const progress = ticket.type === "supplies" ? supplyProgress(status) : visitProgress(status);
  const bar = status === "en_route" ? stitch.tertiaryContainer : stitch.primaryContainer;
  const showFooter = showTechnician || showProgress;
  return (
    <Pressable onPress={onPress} style={({ pressed }) => pressed && { opacity: 0.92 }}>
      <Card>
        <View style={styles.ticketTop}>
          <View style={styles.thumb}>
            <Icon name="print" size={28} color={stitch.onPrimaryContainer} />
          </View>
          <Badge text={TICKET_TYPE_LABEL[ticket.type] ?? ticket.type} tone="type" />
        </View>
        <Text style={styles.clientName}>{ticket.company_name || "Cliente"}</Text>
        {ticket.address ? (
          <View style={styles.metaRow}>
            <Icon name="location-on" size={16} color={stitch.secondary} />
            <Text style={styles.meta}>{ticket.address}</Text>
          </View>
        ) : null}
        <View style={styles.metaRow}>
          <Icon name="print" size={16} color={stitch.secondary} />
          <Text style={styles.meta}>{ticket.equipment_name || "Equipo"}</Text>
        </View>
        <Text style={styles.ticketNumber}>{ticket.number}</Text>
        {ticket.created_at ? (
          <View style={styles.metaRow}>
            <Icon name="event" size={16} color={stitch.secondary} />
            <Text style={styles.meta}>{formatDate(ticket.created_at)}</Text>
          </View>
        ) : null}
        {showFooter ? (
          <View style={styles.ticketFooter}>
            {showTechnician ? (
              <View style={styles.tech}>
                <View style={styles.avatar}>
                  <Icon name="person" size={20} color={stitch.secondary} />
                </View>
                <View>
                  <Text style={styles.techName}>{ticket.technician_name || "Por asignar"}</Text>
                  <Text style={styles.techRole}>Técnico asignado</Text>
                </View>
              </View>
            ) : null}
            {showProgress ? (
              <View style={styles.progressWrap}>
                <Text style={styles.progressLabel}>{statusLabel(ticket)}</Text>
                <View style={styles.progressTrack}>
                  <View style={[styles.progressFill, { width: `${Math.round(progress * 100)}%`, backgroundColor: bar }]} />
                </View>
              </View>
            ) : null}
          </View>
        ) : null}
      </Card>
    </Pressable>
  );
}

export function firstName(): string {
  return currentProfile()?.name.split(" ")[0] ?? "";
}

export function equipmentTone(status: string): "ok" | "warn" | "neutral" {
  if (status === "operational") return "ok";
  if (status === "attention" || status === "down") return "warn";
  return "neutral";
}

export function equipmentLabel(status: string): string {
  return EQUIPMENT_STATUS_LABEL[status] ?? status;
}

function formatDate(iso: string) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat("es-CO", {
    timeZone: "America/Bogota",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(date);
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: stitch.background },
  scroll: { flex: 1 },
  content: { paddingHorizontal: space.md, paddingTop: space.lg, paddingBottom: space.xl },
  inner: { width: "100%", maxWidth: 720, alignSelf: "center", gap: space.lg },
  header: { backgroundColor: stitch.surface, paddingBottom: 12, paddingHorizontal: space.md },
  headerRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", maxWidth: 720, width: "100%", alignSelf: "center" },
  logo: { width: 230, height: 49 },
  bell: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center" },
  bellDot: {
    position: "absolute",
    top: 2,
    right: 2,
    minWidth: 16,
    height: 16,
    paddingHorizontal: 4,
    borderRadius: 8,
    backgroundColor: stitch.error,
    alignItems: "center",
    justifyContent: "center",
  },
  bellDotText: { ...type.labelSm, color: "#fff", fontSize: 10, lineHeight: 12, fontWeight: "700" },
  card: {
    backgroundColor: stitch.surfaceContainerLowest,
    borderRadius: radius.lg,
    padding: 16,
    borderWidth: 1,
    borderColor: stitch.surfaceContainerHigh,
    gap: 10,
    ...cardShadow,
  },
  empty: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: stitch.successBg,
    borderRadius: radius.md,
    paddingVertical: 14,
    paddingHorizontal: 16,
    borderWidth: 1,
    borderColor: "#c8e6c9",
  },
  emptyText: { ...type.labelMd, color: stitch.successText, fontWeight: "600", flex: 1 },
  sectionRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  sectionTitle: { ...type.headlineLg, color: stitch.onSurface },
  sectionAction: { ...type.labelMd, color: stitch.tertiary },
  primary: {
    backgroundColor: stitch.primaryContainer,
    borderRadius: radius.lg,
    paddingVertical: 14,
    paddingHorizontal: 16,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    ...cardShadow,
  },
  primaryText: { ...type.headlineMd, fontSize: 16, color: stitch.onPrimaryContainer },
  outline: {
    backgroundColor: stitch.surfaceContainerLowest,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: stitch.outlineVariant,
    paddingVertical: 14,
    alignItems: "center",
  },
  outlineText: { ...type.headlineMd, fontSize: 16, color: stitch.primary },
  pressed: { opacity: 0.92, transform: [{ scale: 0.98 }] },
  disabled: { opacity: 0.45 },
  badge: { alignSelf: "flex-start", paddingHorizontal: 8, paddingVertical: 4, borderRadius: radius.full },
  badgeText: { ...type.labelSm, textTransform: "uppercase" },
  ticketTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start" },
  thumb: { width: 72, height: 72, borderRadius: radius.sm, backgroundColor: stitch.primaryContainer, alignItems: "center", justifyContent: "center" },
  clientName: { ...type.headlineMd, color: stitch.onSurface },
  metaRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  meta: { ...type.bodyMd, color: stitch.secondary, flexShrink: 1 },
  ticketNumber: { ...type.labelSm, color: stitch.onSurfaceVariant, marginLeft: 24 },
  ticketFooter: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    borderTopWidth: 1,
    borderTopColor: stitch.surfaceContainer,
    paddingTop: 12,
    gap: 12,
  },
  tech: { flexDirection: "row", alignItems: "center", gap: 10, flex: 1 },
  avatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: stitch.surfaceContainerHigh,
    alignItems: "center",
    justifyContent: "center",
  },
  techName: { ...type.labelMd, color: stitch.onSurface },
  techRole: { ...type.labelSm, color: stitch.secondary },
  progressWrap: { alignItems: "flex-end", minWidth: 88 },
  progressLabel: { ...type.labelSm, color: stitch.secondary, marginBottom: 4 },
  progressTrack: { width: 64, height: 8, backgroundColor: stitch.surfaceContainer, borderRadius: radius.full, overflow: "hidden" },
  progressFill: { height: "100%", borderRadius: radius.full },
  tabBtn: { flex: 1, alignItems: "center", justifyContent: "center", marginVertical: 6, marginHorizontal: 4, borderRadius: radius.full, paddingVertical: 4 },
  tabInner: { alignItems: "center", justifyContent: "center" },
  indicator: { marginTop: 4, width: 18, height: 3, borderRadius: 2, backgroundColor: stitch.primary },
  indicatorSpace: { marginTop: 4, width: 18, height: 3 },
});
