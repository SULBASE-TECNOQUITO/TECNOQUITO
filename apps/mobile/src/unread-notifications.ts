import { useEffect, useState } from "react";
import { Platform } from "react-native";
import { loadNotifications } from "./api";
import { readToken } from "./session";

const POLL_MS = 120_000;
const MIN_REFRESH_GAP_MS = 10_000;

let currentUnread = 0;
let lastFetchAt = 0;
let inFlight: Promise<void> | null = null;
let timer: ReturnType<typeof setInterval> | null = null;
let visibilityBound = false;
const listeners = new Set<(value: number) => void>();

function notifyAll() {
  for (const fn of listeners) fn(currentUnread);
}

function isPageVisible(): boolean {
  if (Platform.OS !== "web" || typeof document === "undefined") return true;
  return document.visibilityState === "visible";
}

export async function refreshUnreadNotifications(force = false): Promise<void> {
  if (!force && !isPageVisible()) return;
  const now = Date.now();
  if (!force && now - lastFetchAt < MIN_REFRESH_GAP_MS) return;
  if (inFlight) return inFlight;

  inFlight = (async () => {
    try {
      const token = await readToken();
      if (!token) {
        if (currentUnread !== 0) {
          currentUnread = 0;
          notifyAll();
        }
        return;
      }
      lastFetchAt = Date.now();
      const data = await loadNotifications(token, true);
      const next = Number(data.unread ?? 0);
      if (next !== currentUnread) {
        currentUnread = next;
        notifyAll();
      }
    } catch {
      // Silencioso: conserva el último valor conocido hasta el siguiente ciclo.
    } finally {
      inFlight = null;
    }
  })();

  return inFlight;
}

function onVisibilityChange() {
  if (isPageVisible() && listeners.size > 0) {
    void refreshUnreadNotifications(false);
  }
}

function ensureStarted() {
  if (!timer) {
    timer = setInterval(() => {
      if (isPageVisible()) void refreshUnreadNotifications(false);
    }, POLL_MS);
  }
  if (!visibilityBound && Platform.OS === "web" && typeof document !== "undefined") {
    document.addEventListener("visibilitychange", onVisibilityChange);
    visibilityBound = true;
  }
}

function stopIfUnused() {
  if (listeners.size > 0) return;
  if (timer) {
    clearInterval(timer);
    timer = null;
  }
  if (visibilityBound && Platform.OS === "web" && typeof document !== "undefined") {
    document.removeEventListener("visibilitychange", onVisibilityChange);
    visibilityBound = false;
  }
}

export function useUnreadNotifications(enabled: boolean): number {
  const [unread, setUnread] = useState(enabled ? currentUnread : 0);

  useEffect(() => {
    if (!enabled) {
      setUnread(0);
      return;
    }
    setUnread(currentUnread);
    listeners.add(setUnread);
    ensureStarted();
    void refreshUnreadNotifications(false);
    return () => {
      listeners.delete(setUnread);
      stopIfUnused();
    };
  }, [enabled]);

  return unread;
}
