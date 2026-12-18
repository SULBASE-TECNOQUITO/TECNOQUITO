import { Alert, Platform } from "react-native";

export type ConfirmPrompt = {
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
};

/** Diálogo nativo / `window.confirm` en web. */
export function askConfirm(prompt: ConfirmPrompt): Promise<boolean> {
  const confirmLabel = prompt.confirmLabel ?? "Confirmar";
  const cancelLabel = prompt.cancelLabel ?? "Cancelar";
  if (Platform.OS === "web" && typeof window !== "undefined") {
    const text = prompt.message ? `${prompt.title}\n\n${prompt.message}` : prompt.title;
    return Promise.resolve(window.confirm(text));
  }
  return new Promise((resolve) => {
    Alert.alert(prompt.title, prompt.message, [
      { text: cancelLabel, style: "cancel", onPress: () => resolve(false) },
      {
        text: confirmLabel,
        style: prompt.destructive ? "destructive" : "default",
        onPress: () => resolve(true),
      },
    ]);
  });
}