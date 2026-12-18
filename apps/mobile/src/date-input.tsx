import { createElement } from "react";
import { Platform, StyleSheet, TextInput } from "react-native";
import { stitch } from "./theme";

export function DateInput({
  value,
  onChange,
  min,
  accessibilityLabel,
  editable = true,
}: {
  value: string;
  onChange: (next: string) => void;
  min?: string;
  accessibilityLabel: string;
  editable?: boolean;
}) {
  if (Platform.OS === "web") {
    return createElement("input", {
      type: "date",
      value,
      min,
      disabled: !editable,
      "aria-label": accessibilityLabel,
      onChange: (event: { target: { value: string } }) => onChange(event.target.value),
      style: {
        width: "100%",
        boxSizing: "border-box",
        backgroundColor: editable ? "#fff" : stitch.surfaceContainerHigh,
        borderWidth: 1,
        borderStyle: "solid",
        borderColor: stitch.surfaceContainerHigh,
        borderRadius: 8,
        paddingTop: 10,
        paddingBottom: 10,
        paddingLeft: 10,
        paddingRight: 10,
        fontSize: 16,
        lineHeight: "22px",
        color: stitch.onSurface,
        fontFamily: "inherit",
        minHeight: 44,
      },
    });
  }

  return (
    <TextInput
      accessibilityLabel={accessibilityLabel}
      placeholder="AAAA-MM-DD"
      value={value}
      onChangeText={onChange}
      keyboardType="numbers-and-punctuation"
      editable={editable}
      style={[styles.input, !editable && styles.inputDisabled]}
    />
  );
}

const styles = StyleSheet.create({
  input: {
    borderWidth: 1,
    borderColor: stitch.surfaceContainerHigh,
    borderRadius: 8,
    padding: 10,
    color: stitch.onSurface,
  },
  inputDisabled: { backgroundColor: stitch.surfaceContainerHigh },
});