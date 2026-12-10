import { useLocalSearchParams, router } from "expo-router";
import { useEffect, useState } from "react";
import { StyleSheet, Text, TextInput, View } from "react-native";
import { loadTickets, transitionTicket, updateTicket, type Ticket } from "../../../src/api";
import { OutlineButton, PrimaryButton, Screen, TicketCard } from "../../../src/chrome";
import { readToken } from "../../../src/session";
import { radius, space, stitch, type } from "../../../src/theme";

function partsText(ticket: Ticket | null): string {
  if (!ticket?.parts_bringing_json) return "";
  try {
    const parsed = JSON.parse(ticket.parts_bringing_json) as unknown;
    if (!Array.isArray(parsed)) return "";
    return parsed
      .map((item) => {
        if (typeof item === "string") return item;
        if (item && typeof item === "object" && "name" in item) return String((item as { name: string }).name);
        return "";
      })
      .filter(Boolean)
      .join("\n");
  } catch {
    return "";
  }
}

export default function OfficeTicket() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [ticket, setTicket] = useState<Ticket | null>(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [notes, setNotes] = useState("");
  const [parts, setParts] = useState("");

  async function reload() {
    const token = await readToken();
    if (!token) return;
    const found = (await loadTickets(token)).tickets.find((row) => row.id === id) ?? null;
    setTicket(found);
    setNotes(found?.notes?.trim() || "");
    setParts(partsText(found));
  }

  useEffect(() => {
    void reload();
  }, [id]);

  async function schedule() {
    const token = await readToken();
    if (!token || !ticket) return;
    try {
      await transitionTicket(token, ticket.id, "scheduled");
      setMessage("Agendado");
      setTicket({ ...ticket, visit_status: "scheduled" });
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "No se pudo agendar");
    }
  }

  async function saveVisitDetails() {
    const token = await readToken();
    if (!token || !ticket) return;
    setSaving(true);
    setError("");
    setMessage("");
    try {
      const partsBringing = parts
        .split(/\n|,|;/)
        .map((line) => line.trim())
        .filter(Boolean);
      await updateTicket(token, ticket.id, {
        notes: notes.trim() || null,
        partsBringing,
      });
      setMessage("Detalle de visita guardado");
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo guardar");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Screen>
      <OutlineButton title="Volver" onPress={() => router.back()} />
      {ticket ? <TicketCard ticket={ticket} /> : null}

      {ticket && ticket.type !== "supplies" ? (
        <View style={styles.form}>
          <Text style={styles.section}>Datos para el técnico (Has Llegado)</Text>
          <Text style={styles.label}>Problema / diagnóstico</Text>
          <TextInput
            value={notes}
            onChangeText={setNotes}
            style={[styles.input, styles.multiline]}
            multiline
            placeholder="Ej. Error 50.2 Fusor"
            placeholderTextColor={stitch.secondary}
          />
          <Text style={styles.label}>Partes a llevar</Text>
          <TextInput
            value={parts}
            onChangeText={setParts}
            style={[styles.input, styles.multiline]}
            multiline
            placeholder={"Una por línea\nEj. Kit Fusor (RM2-6308)"}
            placeholderTextColor={stitch.secondary}
          />
          <Text style={styles.hint}>
            Las instrucciones de acceso se editan en la sede del cliente (Clientes → sede).
          </Text>
          <PrimaryButton
            title={saving ? "Guardando…" : "Guardar problema y partes"}
            icon="save"
            disabled={saving}
            onPress={() => void saveVisitDetails()}
          />
        </View>
      ) : null}

      {ticket?.visit_status === "requested" ? (
        <PrimaryButton title="Agendar" icon="event" onPress={() => void schedule()} />
      ) : null}
      {error ? <Text style={styles.error}>{error}</Text> : null}
      {message ? <Text style={styles.note}>{message}</Text> : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  form: { gap: 10, marginTop: space.sm },
  section: { ...type.headlineMd, fontSize: 16, color: stitch.onSurface },
  label: { ...type.labelSm, color: stitch.secondary },
  hint: { ...type.labelSm, color: stitch.secondary },
  input: {
    backgroundColor: stitch.surfaceContainerLowest,
    borderWidth: 1,
    borderColor: "rgba(183,0,12,0.14)",
    borderRadius: radius.md,
    paddingVertical: 12,
    paddingHorizontal: 14,
    ...type.bodyMd,
    color: stitch.onSurface,
    outlineStyle: "none",
  } as never,
  multiline: { minHeight: 88, textAlignVertical: "top" },
  note: { ...type.bodyMd, color: stitch.secondary },
  error: { ...type.bodyMd, color: stitch.error },
});
