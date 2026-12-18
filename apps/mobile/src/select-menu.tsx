import { useState } from "react";
import { Pressable, ScrollView, Text, View, StyleSheet } from "react-native";
import { radius, stitch, type } from "./theme";

export type SelectOption = { id: string; label: string; description?: string };

export function companyLocationOption(loc: {
  id: string;
  label: string;
  address?: string;
  province_name?: string;
  canton_name?: string;
}): SelectOption {
  const address = loc.address?.trim() || [loc.province_name, loc.canton_name].filter(Boolean).join(", ");
  return address ? { id: loc.id, label: loc.label, description: address } : { id: loc.id, label: loc.label };
}

type Props = {
  label: string;
  value: string;
  options: SelectOption[];
  onChange: (id: string) => void;
  placeholder?: string;
  maxHeight?: number;
};

export function SelectMenu({
  label,
  value,
  options,
  onChange,
  placeholder = "Elegir",
  maxHeight = 220,
}: Props) {
  const [open, setOpen] = useState(false);
  const selected = options.find((item) => item.id === value);

  return (
    <View style={styles.wrap}>
      <Text style={styles.label}>{label}</Text>
      <Pressable style={styles.trigger} onPress={() => setOpen((current) => !current)}>
        <View style={styles.triggerBody}>
          <Text style={[styles.triggerText, !selected && styles.placeholder]} numberOfLines={1}>
            {selected?.label || placeholder}
          </Text>
          {selected?.description ? (
            <Text style={styles.triggerDetail} numberOfLines={2}>
              {selected.description}
            </Text>
          ) : null}
        </View>
        <Text style={styles.caret}>{open ? "▴" : "▾"}</Text>
      </Pressable>
      {open ? (
        <View style={styles.menu}>
          <ScrollView
            style={{ maxHeight }}
            nestedScrollEnabled
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator
          >
            {options.length === 0 ? (
              <Text style={styles.empty}>Sin opciones</Text>
            ) : (
              options.map((item) => {
                const on = item.id === value;
                return (
                  <Pressable
                    key={item.id}
                    style={[styles.row, on && styles.rowOn]}
                    onPress={() => {
                      onChange(item.id);
                      setOpen(false);
                    }}
                  >
                    <Text style={[styles.rowText, on && styles.rowTextOn]} numberOfLines={2}>
                      {item.label}
                    </Text>
                    {item.description ? (
                      <Text style={[styles.rowDetail, on && styles.rowDetailOn]} numberOfLines={2}>
                        {item.description}
                      </Text>
                    ) : null}
                  </Pressable>
                );
              })
            )}
          </ScrollView>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 6 },
  label: { ...type.labelSm, color: stitch.secondary, letterSpacing: 0.2 },
  trigger: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
    backgroundColor: stitch.surfaceContainerLowest,
    borderWidth: 1,
    borderColor: "rgba(183,0,12,0.14)",
    borderRadius: radius.md,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  triggerBody: { flex: 1, gap: 2, minWidth: 0 },
  triggerText: { ...type.bodyMd, color: stitch.onSurface, fontWeight: "600" },
  triggerDetail: { ...type.labelSm, color: stitch.secondary },
  placeholder: { color: stitch.secondary, fontWeight: "400" },
  caret: { color: stitch.primary, fontSize: 14 },
  menu: {
    borderWidth: 1,
    borderColor: stitch.surfaceContainerHigh,
    borderRadius: radius.md,
    backgroundColor: stitch.surfaceContainerLowest,
    overflow: "hidden",
  },
  row: {
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: stitch.surfaceContainer,
  },
  rowOn: { backgroundColor: "#fff1f1" },
  rowText: { ...type.bodyMd, color: stitch.onSurface },
  rowTextOn: { color: stitch.primary, fontWeight: "700" },
  rowDetail: { ...type.labelSm, color: stitch.secondary, marginTop: 2 },
  rowDetailOn: { color: stitch.primary },
  empty: { ...type.bodyMd, color: stitch.secondary, padding: 14 },
});
