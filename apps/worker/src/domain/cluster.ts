import { haversineKm } from "./assign";

export type Point = { id: string; lat: number; lng: number; urgent: boolean };

export type Group = {
  id: string;
  ticketIds: string[];
  centerLat: number;
  centerLng: number;
  radiusKm: number;
  ticketCount: number;
};

function centroid(pts: Point[]): { lat: number; lng: number } {
  const n = pts.length || 1;
  return {
    lat: pts.reduce((s, p) => s + p.lat, 0) / n,
    lng: pts.reduce((s, p) => s + p.lng, 0) / n,
  };
}

function maxRadius(center: { lat: number; lng: number }, pts: Point[]): number {
  return pts.reduce((max, p) => Math.max(max, haversineKm(center.lat, center.lng, p.lat, p.lng)), 0);
}

function orderWithin(pts: Point[]): string[] {
  if (pts.length <= 1) return pts.map((p) => p.id);
  const remaining = [...pts];
  const start = Math.max(0, remaining.findIndex((p) => p.urgent));
  const ordered = [remaining.splice(start, 1)[0]!];
  while (remaining.length) {
    const last = ordered[ordered.length - 1]!;
    let best = 0;
    let bestD = haversineKm(last.lat, last.lng, remaining[0]!.lat, remaining[0]!.lng);
    for (let i = 1; i < remaining.length; i++) {
      const d = haversineKm(last.lat, last.lng, remaining[i]!.lat, remaining[i]!.lng);
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
    ordered.push(remaining.splice(best, 1)[0]!);
  }
  return ordered.map((p) => p.id);
}

export function clusterTickets(points: Point[], maxPerCluster = 4, maxRadiusKm = 5): Group[] {
  const remaining = [...points];
  const groups: Group[] = [];
  let n = 1;
  while (remaining.length) {
    const seedIdx = Math.max(0, remaining.findIndex((p) => p.urgent));
    const cluster = [remaining.splice(seedIdx === -1 ? 0 : seedIdx, 1)[0]!];
    while (cluster.length < maxPerCluster && remaining.length) {
      const center = centroid(cluster);
      let bestIdx = 0;
      let bestDist = Infinity;
      remaining.forEach((p, i) => {
        const d = haversineKm(center.lat, center.lng, p.lat, p.lng);
        if (d < bestDist) {
          bestDist = d;
          bestIdx = i;
        }
      });
      const candidate = remaining[bestIdx]!;
      const trial = [...cluster, candidate];
      const trialCenter = centroid(trial);
      if (maxRadius(trialCenter, trial) > maxRadiusKm) break;
      cluster.push(candidate);
      remaining.splice(bestIdx, 1);
    }
    const center = centroid(cluster);
    groups.push({
      id: `g${n++}`,
      ticketIds: orderWithin(cluster),
      centerLat: center.lat,
      centerLng: center.lng,
      radiusKm: maxRadius(center, cluster),
      ticketCount: cluster.length,
    });
  }
  return groups;
}
