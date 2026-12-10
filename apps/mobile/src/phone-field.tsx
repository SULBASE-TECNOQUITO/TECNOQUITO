import { useMemo, useState } from "react";
import { Pressable, ScrollView, Text, TextInput, View, StyleSheet } from "react-native";
import {
  PHONE_COUNTRIES,
  flagEmoji,
  phoneCountryById,
  type PhoneCountry,
} from "./phone-countries";
import { radius, stitch, type } from "./theme";

type Props = {
  countryId: string;
  national: string;
  onCountryChange: (countryId: string) => void;
  onNationalChange: (national: string) => void;
  placeholder?: string;
};

export function PhoneField({
  countryId,
  national,
  onCountryChange,
  onNationalChange,
  placeholder,
}: Props) {
  const [open, setOpen] = useState(false);
  const country = phoneCountryById(countryId);
  const maxDigits = country.maxNational;
  const resolvedPlaceholder = placeholder ?? country.example;

  const options = useMemo(
    () =>
      PHONE_COUNTRIES.map((item) => ({
        ...item,
        flag: flagEmoji(item.id),
        label: `${item.name} (+${item.dial})`,
        short: `+${item.dial}`,
      })),
    [],
  );

  function pick(next: PhoneCountry) {
    onCountryChange(next.id);
    onNationalChange(national.replace(/\D/g, "").slice(0, next.maxNational));
    setOpen(false);
  }

  return (
    <View style={styles.wrap}>
      <Text style={styles.label}>Teléfono</Text>
      <View style={styles.row}>
        <Pressable
          style={styles.codeTrigger}
          onPress={() => setOpen((current) => !current)}
          accessibilityRole="button"
          accessibilityLabel="Código de país"
        >
          <Text style={styles.flag}>{flagEmoji(country.id)}</Text>
          <Text style={styles.codeText}>+{country.dial}</Text>
          <Text style={styles.caret}>{open ? "▴" : "▾"}</Text>
        </Pressable>
        <View style={styles.inputShell}>
          <TextInput
            style={styles.input}
            value={national}
            onChangeText={(value) =>
              onNationalChange(value.replace(/\D/g, "").slice(0, maxDigits))
            }
            placeholder={resolvedPlaceholder}
            placeholderTextColor={stitch.secondary}
            keyboardType="phone-pad"
            maxLength={maxDigits}
          />
        </View>
      </View>
      {open ? (
        <View style={styles.menu}>
          <ScrollView
            style={styles.menuScroll}
            nestedScrollEnabled
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator
          >
            {options.map((item) => {
              const on = item.id === countryId;
              return (
                <Pressable
                  key={item.id}
                  style={[styles.option, on && styles.optionOn]}
                  onPress={() => pick(item)}
                >
                  <Text style={styles.flag}>{item.flag}</Text>
                  <Text style={[styles.optionText, on && styles.optionTextOn]} numberOfLines={1}>
                    {item.label}
                  </Text>
                  <Text style={[styles.optionDial, on && styles.optionTextOn]}>{item.short}</Text>
                </Pressable>
              );
            })}
          </ScrollView>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 6, width: "100%", alignSelf: "stretch", minWidth: 0 },
  label: { ...type.labelSm, color: stitch.secondary, letterSpacing: 0.2 },
  row: {
    flexDirection: "row",
    gap: 8,
    alignItems: "stretch",
    width: "100%",
    minWidth: 0,
  },
  codeTrigger: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    flexGrow: 0,
    flexShrink: 0,
    backgroundColor: "#fff",
    borderWidth: 1,
    borderColor: "rgba(183,0,12,0.14)",
    borderRadius: radius.md,
    paddingHorizontal: 8,
    paddingVertical: 14,
  },
  flag: { fontSize: 16, lineHeight: 20 },
  codeText: { ...type.labelMd, color: stitch.onSurface, fontWeight: "700" },
  caret: { color: stitch.primary, fontSize: 12 },
  inputShell: {
    flex: 1,
    minWidth: 0,
    backgroundColor: "#fff",
    borderWidth: 1,
    borderColor: "rgba(183,0,12,0.14)",
    borderRadius: radius.md,
    overflow: "hidden",
  },
  input: {
    width: "100%",
    minWidth: 0,
    paddingVertical: 14,
    paddingHorizontal: 12,
    fontSize: 16,
    color: stitch.onSurface,
    // Evita que el input nativo/web fuerce un min-width y desborde en móvil.
    ...( { outlineStyle: "none" } as object),
  },
  menu: {
    borderWidth: 1,
    borderColor: stitch.surfaceContainerHigh,
    borderRadius: radius.md,
    backgroundColor: stitch.surfaceContainerLowest,
    overflow: "hidden",
    width: "100%",
    minWidth: 0,
  },
  menuScroll: { maxHeight: 220 },
  option: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: stitch.surfaceContainer,
    minWidth: 0,
  },
  optionOn: { backgroundColor: "#fff1f1" },
  optionText: { ...type.bodyMd, color: stitch.onSurface, flex: 1, minWidth: 0 },
  optionDial: { ...type.labelMd, color: stitch.secondary, fontWeight: "700", flexShrink: 0 },
  optionTextOn: { color: stitch.primary, fontWeight: "700" },
});
