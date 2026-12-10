import { Pressable, StyleSheet, Text, View } from "react-native";
import { Icon } from "./chrome";
import { cardShadow, radius, space, stitch, type } from "./theme";

export type OfficeItemsSection = "calendar" | "tickets" | "mapas";

export function OfficeItemsBar({
  active,
  onSelect,
}: {
  active: OfficeItemsSection;
  onSelect: (section: OfficeItemsSection) => void;
}) {
  const items: Array<{ id: OfficeItemsSection; label: string; icon: "calendar-today" | "confirmation-number" | "map" }> = [
    { id: "calendar", label: "Calendario", icon: "calendar-today" },
    { id: "tickets", label: "Tickets", icon: "confirmation-number" },
    { id: "mapas", label: "Mapas", icon: "map" },
  ];

  return (
    <View style={styles.wrap}>
      <View style={styles.bar}>
        {items.map((item) => {
          const on = active === item.id;
          return (
            <Pressable
              key={item.id}
              onPress={() => onSelect(item.id)}
              style={[styles.tab, on && styles.tabOn]}
              accessibilityRole="tab"
              accessibilityState={{ selected: on }}
            >
              <Icon name={item.icon} size={16} color={on ? stitch.primary : stitch.secondary} />
              <Text style={[styles.label, on && styles.labelOn]}>{item.label}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    paddingHorizontal: space.md,
    paddingTop: space.xs,
    paddingBottom: space.xs,
    backgroundColor: stitch.background,
  },
  bar: {
    flexDirection: "row",
    backgroundColor: stitch.surfaceContainer,
    borderRadius: radius.full,
    padding: 4,
    gap: 4,
  },
  tab: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 9,
    borderRadius: radius.full,
  },
  tabOn: {
    backgroundColor: stitch.surfaceContainerLowest,
    ...cardShadow,
  },
  label: { ...type.labelMd, color: stitch.secondary },
  labelOn: { color: stitch.primary, fontWeight: "700" },
});
