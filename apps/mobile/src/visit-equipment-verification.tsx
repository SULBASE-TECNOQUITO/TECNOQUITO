import { useRef, useState } from "react";
import { StyleSheet, Text, TextInput } from "react-native";
import { verifyVisitEquipment, type EquipmentVerification, type Ticket } from "./api";
import { Card, OutlineButton, PrimaryButton } from "./chrome";
import { InventoryCamera } from "./inventory-camera";
import { readToken } from "./session";
import { stitch, type } from "./theme";

export function VisitEquipmentVerification({ ticket, openCamera, onVerified }: {
  ticket: Ticket;
  openCamera: boolean;
  onVerified: () => Promise<void>;
}) {
  const [camera, setCamera] = useState(openCamera);
  const [serial, setSerial] = useState("");
  const [reason, setReason] = useState("");
  const [result, setResult] = useState<EquipmentVerification | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);

  async function verify(value: string, action: "check" | "confirm" | "report") {
    if (pending.current || !value.trim()) return;
    pending.current = true;
    setBusy(true);
    setError("");
    setCamera(false);
    setSerial(value);
    try {
      const token = await readToken();
      if (!token) throw new Error("Sesión no válida");
      const next = await verifyVisitEquipment(token, ticket.id, value, action, reason);
      setResult(next);
      if (next.status === "verified") await onVerified();
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo verificar la serie");
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  return (
    <Card>
      <Text style={styles.title}>Verifica la impresora</Text>
      <Text>Equipo solicitado: {ticket.equipment_name} · {ticket.equipment_serial}</Text>
      {camera ? (
        <InventoryCamera onCode={(code) => void verify(code, "check")} onClose={() => setCamera(false)} />
      ) : (
        <OutlineButton title="Escanear serie" onPress={busy ? undefined : () => setCamera(true)} />
      )}
      <TextInput accessibilityLabel="Número de serie" placeholder="Escribir número de serie" style={styles.input}
        value={serial} maxLength={150} editable={!busy} autoCapitalize="characters" autoCorrect={false}
        onChangeText={(value) => { setSerial(value); setResult(null); setReason(""); setError(""); }}
        onSubmitEditing={() => void verify(serial, "check")} />
      <PrimaryButton title={busy ? "Verificando…" : "Verificar serie"}
        disabled={busy || !serial.trim()} onPress={() => void verify(serial, "check")} />
      {result?.status === "correction" ? (
        <>
          <Text>Equipo escaneado: {result.equipmentName} · {serial}</Text>
          <TextInput accessibilityLabel="Motivo de la corrección" placeholder="Motivo de la corrección"
            style={styles.input} value={reason} maxLength={300} editable={!busy} onChangeText={setReason} />
          <PrimaryButton title="Confirmar equipo correcto" disabled={busy || !reason.trim()}
            onPress={() => void verify(serial, "confirm")} />
        </>
      ) : null}
      {result?.status === "review" ? (
        <>
          <Text>La serie no coincide con un equipo registrado en esta sede. Oficina debe revisarla.</Text>
          <OutlineButton title="Reportar a Oficina" onPress={busy ? undefined : () => void verify(serial, "report")} />
        </>
      ) : null}
      {result?.status === "reported" ? <Text accessibilityLiveRegion="polite">Diferencia reportada a Oficina.</Text> : null}
      {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  title: { ...type.headlineMd, color: stitch.onSurface },
  input: { ...type.bodyMd, borderWidth: 1, borderColor: stitch.outlineVariant, borderRadius: 12, padding: 12, color: stitch.onSurface },
  error: { color: stitch.error },
});
