export const ROUTE_FOCUS_ZOOM = 11;

export function routeStopColors(urgent: boolean, color?: string) {
  if (color) return { background: color, foreground: "#fff" };
  return urgent
    ? { background: "#C9A3A3", foreground: "#5c3a3a" }
    : { background: "#C4C4C4", foreground: "#5a5a5a" };
}
