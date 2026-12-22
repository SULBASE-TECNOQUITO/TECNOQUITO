import { Platform, Pressable, StyleSheet, Text, TextInput, View, type TextInputProps } from "react-native";
import { MaterialIcons } from "@expo/vector-icons";

const RED = "#e60012";
const AMBER = "#d97706";
const GREEN = "#16a34a";
const INK = "#1a1c1c";
const MUTED = "#6b6b6b";

export type PasswordRuleResult = {
  key: "length" | "number" | "upper" | "lower" | "special";
  label: string;
  shortError: string;
  met: boolean;
};

export type PasswordEvaluation = {
  checks: PasswordRuleResult[];
  passedCount: number;
  strengthPct: number;
  allPassed: boolean;
  firstMissingMessage: string | null;
};

export function evaluatePassword(password: string): PasswordEvaluation {
  const checks: PasswordRuleResult[] = [
    {
      key: "length",
      label: "Al menos 8 caracteres.",
      shortError: "8 o más caracteres",
      met: password.length >= 8,
    },
    {
      key: "number",
      label: "Al menos 1 número.",
      shortError: "Agrega al menos 1 número",
      met: /\d/.test(password),
    },
    {
      key: "upper",
      label: "Al menos 1 letra mayúscula.",
      shortError: "Agrega al menos 1 mayúscula",
      met: /[A-Z]/.test(password),
    },
    {
      key: "lower",
      label: "Al menos 1 letra minúscula.",
      shortError: "Agrega al menos 1 minúscula",
      met: /[a-z]/.test(password),
    },
    {
      key: "special",
      label: "Al menos 1 carácter especial.",
      shortError: "Agrega al menos 1 carácter especial",
      met: /[^A-Za-z0-9]/.test(password),
    },
  ];
  const passedCount = checks.filter((c) => c.met).length;
  const strengthPct = Math.round((passedCount / checks.length) * 100);
  const firstMissing = checks.find((c) => !c.met) ?? null;
  return {
    checks,
    passedCount,
    strengthPct,
    allPassed: passedCount === checks.length,
    firstMissingMessage: firstMissing?.shortError ?? null,
  };
}

export function FieldError({ message }: { message?: string | null }) {
  if (!message) return null;
  return (
    <View style={styles.fieldErrorRow}>
      <MaterialIcons name="error-outline" size={15} color={RED} />
      <Text style={styles.fieldErrorText}>{message}</Text>
    </View>
  );
}

export function PasswordStrengthPanel({ password, visible }: { password: string; visible: boolean }) {
  if (!visible) return null;
  const evalResult = evaluatePassword(password);
  const barColor = evalResult.allPassed ? GREEN : evalResult.strengthPct >= 60 ? AMBER : RED;

  return (
    <View style={styles.popoverAnchor} pointerEvents="none">
      <View style={styles.panel}>
        <Text style={styles.strengthLabel}>Fortaleza: {evalResult.strengthPct}%</Text>
        <View style={styles.track}>
          <View style={[styles.fill, { width: `${evalResult.strengthPct}%`, backgroundColor: barColor }]} />
        </View>
        <Text style={styles.reqTitle}>Requisitos de contraseña</Text>
        <View style={styles.reqList}>
          {evalResult.checks.map((rule) => (
            <View key={rule.key} style={styles.reqRow}>
              {rule.met ? (
                <MaterialIcons name="check" size={15} color={GREEN} />
              ) : (
                <View style={styles.reqDot} />
              )}
              <Text style={[styles.reqText, rule.met && styles.reqTextMet]}>{rule.label}</Text>
            </View>
          ))}
        </View>
        <Text style={styles.tip}>
          Evita usar una contraseña que uses en otros sitios o que sea fácil de adivinar.
        </Text>
        <View style={styles.arrow} />
      </View>
    </View>
  );
}

export function PasswordField({
  value,
  onChangeText,
  placeholder,
  visible,
  onToggleVisible,
  toggleLabel,
  hasError,
  onFocus,
  onBlur,
}: {
  value: string;
  onChangeText: (text: string) => void;
  placeholder: string;
  visible: boolean;
  onToggleVisible: () => void;
  toggleLabel: string;
  hasError?: boolean;
  onFocus?: TextInputProps["onFocus"];
  onBlur?: TextInputProps["onBlur"];
}) {
  return (
    <View style={styles.passwordWrap}>
      <TextInput
        autoCapitalize="none"
        autoCorrect={false}
        secureTextEntry={!visible}
        placeholder={placeholder}
        placeholderTextColor={MUTED}
        value={value}
        onChangeText={onChangeText}
        onFocus={onFocus}
        onBlur={onBlur}
        style={[styles.input, styles.passwordInput, hasError && styles.inputError]}
      />
      <Pressable
        onPress={onToggleVisible}
        {...(Platform.OS === "web"
          ? {
              // Evita que el clic en el ojo quite el foco al input y oculte el globo de requisitos.
              onMouseDown: (e: { preventDefault?: () => void }) => e.preventDefault?.(),
              onPointerDown: (e: { preventDefault?: () => void }) => e.preventDefault?.(),
            }
          : null)}
        style={styles.eye}
        accessibilityLabel={toggleLabel}
      >
        <MaterialIcons name={visible ? "visibility-off" : "visibility"} size={22} color={MUTED} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  passwordWrap: { width: "100%" },
  input: {
    width: "100%",
    backgroundColor: "#fff",
    borderWidth: 1,
    borderColor: "rgba(183,0,12,0.14)",
    borderRadius: 12,
    paddingVertical: 15,
    paddingHorizontal: 16,
    fontSize: 16,
    color: INK,
  },
  passwordInput: { paddingRight: 48 },
  inputError: {
    borderColor: RED,
    borderWidth: 1.5,
  },
  eye: { position: "absolute", right: 12, top: 0, bottom: 0, justifyContent: "center" },
  eyeText: { fontSize: 18 },
  fieldErrorRow: {
    width: "100%",
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 4,
    marginTop: -6,
  },
  fieldErrorText: {
    color: RED,
    fontSize: 12.5,
    fontWeight: "600",
    flex: 1,
  },
  popoverAnchor: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: "100%",
    marginBottom: 10,
    zIndex: 50,
    elevation: 8,
  },
  panel: {
    width: "100%",
    backgroundColor: "#fff",
    borderWidth: 1,
    borderColor: "rgba(26,28,28,0.14)",
    borderRadius: 14,
    padding: 14,
    gap: 8,
    shadowColor: "#000",
    shadowOpacity: 0.14,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 6 },
    elevation: 8,
  },
  arrow: {
    position: "absolute",
    bottom: -7,
    left: 24,
    width: 12,
    height: 12,
    backgroundColor: "#fff",
    borderRightWidth: 1,
    borderBottomWidth: 1,
    borderColor: "rgba(26,28,28,0.14)",
    transform: [{ rotate: "45deg" }],
  },
  strengthLabel: {
    fontSize: 14,
    fontWeight: "700",
    color: INK,
  },
  track: {
    width: "100%",
    height: 6,
    borderRadius: 999,
    backgroundColor: "#e5e7eb",
    overflow: "hidden",
  },
  fill: {
    height: "100%",
    borderRadius: 999,
  },
  reqTitle: {
    fontSize: 13.5,
    fontWeight: "700",
    color: INK,
    marginTop: 2,
  },
  reqList: {
    gap: 4,
  },
  reqRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  reqDot: {
    width: 15,
    height: 15,
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: "#cbd5e1",
  },
  reqText: {
    fontSize: 13,
    color: MUTED,
  },
  reqTextMet: {
    color: GREEN,
    fontWeight: "600",
  },
  tip: {
    fontSize: 12,
    lineHeight: 17,
    color: MUTED,
    marginTop: 2,
  },
});
