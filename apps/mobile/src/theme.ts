import { Platform, type ViewStyle } from "react-native";

export const stitch = {
  primary: "#b7000c",
  primaryContainer: "#e60012",
  onPrimary: "#ffffff",
  onPrimaryContainer: "#fff7f6",
  secondary: "#5f5e5e",
  onSurface: "#1a1c1c",
  onSurfaceVariant: "#5f3f3b",
  background: "#f9f9f9",
  surface: "#f9f9f9",
  surfaceContainer: "#eeeeee",
  surfaceContainerHigh: "#e8e8e8",
  surfaceContainerLow: "#f3f3f3",
  surfaceContainerLowest: "#ffffff",
  tertiary: "#0056b8",
  tertiaryContainer: "#006ee7",
  tertiaryFixedDim: "#adc6ff",
  error: "#ba1a1a",
  errorContainer: "#ffdad6",
  onErrorContainer: "#93000a",
  outlineVariant: "#e9bcb6",
  /** Fechas con hora (marca TecnoQuito, lectura suave). */
  dateTimeTint: "#b54850",
  successBg: "#e8f5e9",
  successText: "#2e7d32",
} as const;

export const type = {
  displayLg: { fontSize: 32, lineHeight: 40, fontWeight: "700" as const },
  headlineLg: { fontSize: 24, lineHeight: 32, fontWeight: "600" as const },
  headlineMd: { fontSize: 20, lineHeight: 28, fontWeight: "600" as const },
  bodyLg: { fontSize: 18, lineHeight: 28, fontWeight: "400" as const },
  bodyMd: { fontSize: 16, lineHeight: 24, fontWeight: "400" as const },
  labelMd: { fontSize: 14, lineHeight: 20, fontWeight: "500" as const },
  labelSm: { fontSize: 12, lineHeight: 16, fontWeight: "600" as const, letterSpacing: 0.4 },
};

export const radius = { sm: 8, md: 12, lg: 16, full: 9999 };
export const space = { sm: 8, md: 16, lg: 24, xl: 40 };

function softShadow(y: number, blur: number, opacity: number, elevation: number): ViewStyle {
  if (Platform.OS === "web") return { boxShadow: `0 ${y}px ${blur}px rgba(0,0,0,${opacity})` } as ViewStyle;
  return {
    shadowColor: "#000",
    shadowOffset: { width: 0, height: y },
    shadowOpacity: opacity,
    shadowRadius: blur / 2,
    elevation,
  };
}

export const cardShadow = softShadow(4, 20, 0.04, 2);
export const headerShadow = softShadow(4, 20, 0.04, 3);
export const tabBarShadow = softShadow(-4, 20, 0.04, 8);

export function visitProgress(status: string): number {
  const map: Record<string, number> = { requested: 0.1, scheduled: 0.25, en_route: 0.5, on_site: 0.75, completed: 1 };
  return map[status] ?? 0.1;
}

export function supplyProgress(status: string): number {
  const map: Record<string, number> = { requested: 0.15, preparing: 0.4, dispatched: 0.7, delivered: 1 };
  return map[status] ?? 0.15;
}

export const VISIT_STATUS_LABEL: Record<string, string> = {
  requested: "Solicitado",
  scheduled: "Programado",
  en_route: "En camino",
  on_site: "En sitio",
  completed: "Finalizado",
  cancelled: "Cancelado",
};

export const SUPPLY_STATUS_LABEL: Record<string, string> = {
  requested: "Solicitado",
  preparing: "En preparación",
  dispatched: "Despachado",
  delivered: "Entregado",
  cancelled: "Cancelado",
};

export const TICKET_TYPE_LABEL: Record<string, string> = {
  corrective: "Correctivo",
  preventive: "Preventivo",
  supplies: "Insumos",
};

export const URGENCY_LABEL: Record<string, string> = {
  urgent: "Urgente",
  normal: "Normal",
};

export const EQUIPMENT_STATUS_LABEL: Record<string, string> = {
  operational: "Operativa",
  attention: "Atención",
  down: "Fuera de servicio",
};
