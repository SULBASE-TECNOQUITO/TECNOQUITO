export type Technician = {
  id: string;
  specialty: string;
  active: boolean;
  lastAssignedAt: string | null;
  dayLoad: number;
  latitude: number | null;
  longitude: number | null;
};

export type AssignRequest = {
  latitude: number | null;
  longitude: number | null;
  specialty?: string;
};

function validPoint(lat: number | null, lng: number | null): boolean {
  if (lat == null || lng == null) return false;
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return false;
  return lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180;
}

export function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const earth = 6371;
  const rad = Math.PI / 180;
  const dLat = (lat2 - lat1) * rad;
  const dLng = (lng2 - lng1) * rad;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLng / 2) ** 2;
  return earth * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function suggestTechnician(techs: Technician[], req: AssignRequest): Technician | null {
  const specialty = req.specialty || "Ricoh";
  const candidates = techs.filter((t) => t.active && (t.specialty === "" || t.specialty === specialty));
  if (!candidates.length) return null;
  const targetOK = validPoint(req.latitude, req.longitude);
  candidates.sort((a, b) => {
    if (targetOK) {
      const aok = validPoint(a.latitude, a.longitude);
      const bok = validPoint(b.latitude, b.longitude);
      if (aok !== bok) return aok ? -1 : 1;
      if (aok && bok) {
        const ad = haversineKm(a.latitude!, a.longitude!, req.latitude!, req.longitude!);
        const bd = haversineKm(b.latitude!, b.longitude!, req.latitude!, req.longitude!);
        if (ad !== bd) return ad - bd;
      }
    }
    if (a.dayLoad !== b.dayLoad) return a.dayLoad - b.dayLoad;
    const at = a.lastAssignedAt ?? "";
    const bt = b.lastAssignedAt ?? "";
    if (at !== bt) return at < bt ? -1 : 1;
    return a.id < b.id ? -1 : 1;
  });
  return candidates[0] ?? null;
}
