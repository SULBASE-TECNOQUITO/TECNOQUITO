import { Image, Pressable, StyleSheet, Text, View, type ImageSourcePropType } from "react-native";
import { Icon } from "./chrome";
import { cardShadow, radius, stitch, type } from "./theme";

type OptionCard = {
  title: string;
  subtitle?: string;
  icon?: Parameters<typeof Icon>[0]["name"];
  image?: ImageSourcePropType;
  onPress: () => void;
};

export function CatalogOptionCards({ options }: { options: readonly OptionCard[] }) {
  return (
    <View style={styles.grid}>
      {options.map(({ title, subtitle, icon, image, onPress }) => (
        <Pressable key={title} accessibilityRole="button" onPress={onPress}
          style={({ pressed }) => [styles.card, pressed && styles.pressed]}>
          <View style={styles.icon}>
            {image ? (
              <Image source={image} style={styles.heroImage} resizeMode="contain" accessibilityLabel="" />
            ) : icon ? (
              <Icon name={icon} size={28} color={stitch.primary} />
            ) : null}
          </View>
          <Text style={styles.title}>{title}</Text>
          {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 12 },
  card: {
    flexGrow: 1,
    flexBasis: "47%",
    maxWidth: "48%",
    minHeight: 132,
    alignItems: "center",
    justifyContent: "center",
    padding: 12,
    gap: 12,
    backgroundColor: stitch.surfaceContainerLowest,
    borderColor: stitch.surfaceContainerHigh,
    borderWidth: 1,
    borderRadius: radius.md,
    ...cardShadow,
  },
  pressed: { opacity: 0.9, transform: [{ scale: 0.985 }] },
  icon: {
    width: 48,
    height: 48,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 12,
    backgroundColor: stitch.errorContainer,
  },
  heroImage: { width: 44, height: 44 },
  title: { ...type.labelMd, color: stitch.onSurface, textAlign: "center" },
  subtitle: { fontSize: 12, lineHeight: 16, color: stitch.secondary, textAlign: "center" },
});
