import { StyleSheet, Text, View } from "react-native";
import { Icon } from "./chrome";
import { stitch, type } from "./theme";

const STAR = "#ffa41c";

function StarRow({ rating, size }: { rating: number; size: number }) {
  const clamped = Math.max(0, Math.min(5, rating));
  const full = Math.floor(clamped);
  const fraction = clamped - full;
  const half = fraction >= 0.25 && fraction < 0.75;
  const bump = fraction >= 0.75 ? 1 : 0;
  const filled = Math.min(5, full + bump);
  const showHalf = half && filled < 5;
  const empty = Math.max(0, 5 - filled - (showHalf ? 1 : 0));

  return (
    <View style={styles.stars}>
      {Array.from({ length: filled }, (_, i) => (
        <Icon key={`f${i}`} name="star" size={size} color={STAR} />
      ))}
      {showHalf ? <Icon name="star-half" size={size} color={STAR} /> : null}
      {Array.from({ length: empty }, (_, i) => (
        <Icon key={`e${i}`} name="star-border" size={size} color={STAR} />
      ))}
    </View>
  );
}

export function ProductRating({
  rating,
  soldLastMonth,
  compact,
}: {
  rating?: number | null;
  soldLastMonth?: number | null;
  compact?: boolean;
}) {
  const value = rating == null || !Number.isFinite(Number(rating)) ? null : Number(rating);
  const sold =
    soldLastMonth == null || !Number.isFinite(Number(soldLastMonth)) ? null : Math.trunc(Number(soldLastMonth));
  if (value == null && sold == null) return null;

  const label = value != null ? value.toFixed(1) : null;
  const size = compact ? 12 : 16;

  return (
    <View style={styles.wrap}>
      {value != null ? (
        <View style={styles.row}>
          <StarRow rating={value} size={size} />
          <Text style={[styles.score, compact && styles.scoreSm]}>{label}</Text>
        </View>
      ) : null}
      {sold != null && sold > 0 ? (
        <Text style={[styles.sold, compact && styles.soldSm]}>
          Más de {sold} vendidos el mes pasado
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 2, alignItems: "center", width: "100%" },
  row: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 4 },
  stars: { flexDirection: "row", alignItems: "center", justifyContent: "center" },
  score: { ...type.labelMd, color: stitch.onSurface, fontWeight: "700", fontSize: 13 },
  scoreSm: { fontSize: 12 },
  sold: { fontSize: 12, color: stitch.secondary, fontWeight: "500", textAlign: "center" },
  soldSm: { fontSize: 11, lineHeight: 14 },
});
