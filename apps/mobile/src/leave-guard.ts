import { Alert } from "react-native";

type LeaveGuard = () => Promise<boolean>;

let guard: LeaveGuard | null = null;

export function setLeaveGuard(next: LeaveGuard | null) {
  guard = next;
}

export async function confirmLeaveIfNeeded(): Promise<boolean> {
  if (!guard) return true;
  return guard();
}

export function askDiscard(): Promise<boolean> {
  if (typeof window !== "undefined" && typeof window.confirm === "function") {
    return Promise.resolve(window.confirm("Se perderán los cambios. ¿Salir sin guardar?"));
  }
  return new Promise((resolve) => {
    Alert.alert("Cambios sin guardar", "Se perderán los cambios.", [
      { text: "Cancelar", style: "cancel", onPress: () => resolve(false) },
      { text: "Salir", style: "destructive", onPress: () => resolve(true) },
    ]);
  });
}
