import { encode } from "fast-png";

export const signatureStrokeWidth = 2.2;
export type SignaturePoint = { x: number; y: number };

export function encodeSignaturePng(
  strokes: SignaturePoint[][],
  width: number,
  height: number,
): Uint8Array<ArrayBuffer> {
  const scale = Math.min(2, 1024 / Math.max(width, height));
  const columns = Math.ceil(width * scale);
  const rows = Math.ceil(height * scale);
  const data = new Uint8Array(columns * rows * 4);
  const radius = signatureStrokeWidth * scale / 2;

  function stamp(x: number, y: number) {
    const reach = radius + 0.5;
    for (let row = Math.max(0, Math.floor(y - reach)); row < Math.min(rows, Math.ceil(y + reach)); row++) {
      for (let col = Math.max(0, Math.floor(x - reach)); col < Math.min(columns, Math.ceil(x + reach)); col++) {
        const coverage = reach - Math.hypot(col + 0.5 - x, row + 0.5 - y);
        if (coverage <= 0) continue;
        const index = (row * columns + col) * 4;
        data[index] = data[index + 1] = data[index + 2] = 17;
        data[index + 3] = Math.max(data[index + 3]!, Math.round(Math.min(coverage, 1) * 255));
      }
    }
  }

  for (const stroke of strokes) {
    for (let index = 1; index < stroke.length; index++) {
      const from = stroke[index - 1]!;
      const to = stroke[index]!;
      const dx = to.x - from.x;
      const dy = to.y - from.y;
      const steps = Math.max(1, Math.ceil(Math.hypot(dx, dy) * scale * 2));
      for (let step = 0; step <= steps; step++) {
        stamp((from.x + dx * step / steps) * scale, (from.y + dy * step / steps) * scale);
      }
    }
  }
  return new Uint8Array(encode({ width: columns, height: rows, data, channels: 4 }));
}
