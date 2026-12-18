const SAME_CODE_GAP_MS = 900;
const MIN_CONFIRMATION_MS = 150;

export function createInventoryScanGate(repeatAfterRemoval: boolean) {
  const seen = new Map<string, { at: number; counted: boolean }>();

  return (code: string, now = Date.now(), confirmed = true): boolean => {
    const key = code.trim();
    if (!key) return false;
    const previous = seen.get(key);
    const stillCounted = Boolean(previous?.counted && (!repeatAfterRemoval || now - previous.at < SAME_CODE_GAP_MS));
    seen.set(key, { at: now, counted: stillCounted || confirmed });
    return confirmed && !stillCounted;
  };
}

export function createStableInventoryScan(repeatAfterRemoval: boolean) {
  const acceptCode = createInventoryScanGate(repeatAfterRemoval);
  let candidate: { key: string; first: number; last: number; observations: number } | undefined;

  return (code: string, format: string, now = Date.now()): boolean => {
    if (!code.trim()) return false;
    const key = `${format}:${code.trim()}`;
    if (!candidate || key !== candidate.key || now - candidate.last >= SAME_CODE_GAP_MS) {
      candidate = { key, first: now, last: now, observations: 1 };
    } else {
      candidate.last = now;
      candidate.observations += 1;
    }
    const stable = candidate.observations >= 3 && now - candidate.first >= MIN_CONFIRMATION_MS;
    return acceptCode(code, now, stable);
  };
}
