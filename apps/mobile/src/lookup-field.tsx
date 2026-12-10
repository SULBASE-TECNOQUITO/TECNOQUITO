import { useState } from "react";
import { Alert, Pressable, ScrollView, Text, TextInput, View, StyleSheet } from "react-native";
import {
  createCatalogLookup,
  deleteCatalogLookup,
  type CatalogLookup,
  type CatalogLookupKind,
} from "./api";
import { Icon } from "./chrome";
import { readToken } from "./session";
import { stitch, type } from "./theme";

type Props = {
  label: string;
  kind: CatalogLookupKind;
  items: CatalogLookup[];
  value: string;
  onChange: (id: string) => void;
  onReload: () => Promise<void>;
  addLabel?: string;
  required?: boolean;
};

export function LookupField({
  label,
  kind,
  items,
  value,
  onChange,
  onReload,
  addLabel = "Agregar categoría",
  required,
}: Props) {
  const [open, setOpen] = useState(false);
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState("");
  const selected = items.find((item) => item.id === value);

  async function accept() {
    const token = await readToken();
    if (!token || !draft.trim()) return;
    setError("");
    try {
      const created = await createCatalogLookup(token, kind, draft.trim());
      setDraft("");
      setAdding(false);
      await onReload();
      onChange(created.id);
      setOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo guardar");
    }
  }

  function confirmDelete(item: CatalogLookup) {
    Alert.alert("Borrar", `¿Borrar “${item.name}”?`, [
      { text: "Cancelar", style: "cancel" },
      {
        text: "Borrar",
        style: "destructive",
        onPress: () => {
          void (async () => {
            const token = await readToken();
            if (!token) return;
            setError("");
            try {
              await deleteCatalogLookup(token, kind, item.id);
              if (value === item.id) onChange("");
              await onReload();
            } catch (err) {
              setError(err instanceof Error ? err.message : "No se pudo borrar");
            }
          })();
        },
      },
    ]);
  }

  return (
    <View style={styles.wrap}>
      <Text style={styles.label}>
        {label}
        {required ? " *" : ""}
      </Text>
      <Pressable style={styles.trigger} onPress={() => setOpen((value) => !value)}>
        <Text style={styles.triggerText}>{selected?.name || "Elegir"}</Text>
        <Text style={styles.caret}>{open ? "▴" : "▾"}</Text>
      </Pressable>
      {open ? (
        <View style={styles.menu}>
          <ScrollView style={styles.menuScroll} nestedScrollEnabled keyboardShouldPersistTaps="handled">
            {items.map((item) => (
              <View key={item.id} style={[styles.row, item.id === value && styles.rowOn]}>
                <Pressable
                  style={styles.rowMain}
                  onPress={() => {
                    onChange(item.id);
                    setOpen(false);
                    setAdding(false);
                  }}
                >
                  <Text style={[styles.rowText, item.id === value && styles.rowTextOn]}>{item.name}</Text>
                </Pressable>
                {item.protected === 1 ? null : (
                  <Pressable onPress={() => confirmDelete(item)} accessibilityLabel={`Borrar ${item.name}`} style={styles.trash}>
                    <Icon name="delete-outline" size={20} color={stitch.primary} />
                  </Pressable>
                )}
              </View>
            ))}
          </ScrollView>
          {adding ? (
            <View style={styles.addBox}>
              <TextInput
                value={draft}
                onChangeText={setDraft}
                placeholder="Nombre"
                placeholderTextColor={stitch.secondary}
                style={styles.input}
                autoFocus
              />
              <View style={styles.addActions}>
                <Pressable onPress={() => setAdding(false)}>
                  <Text style={styles.cancel}>Cancelar</Text>
                </Pressable>
                <Pressable style={styles.accept} onPress={() => void accept()}>
                  <Text style={styles.acceptText}>Aceptar</Text>
                </Pressable>
              </View>
            </View>
          ) : (
            <Pressable style={styles.addLink} onPress={() => setAdding(true)}>
              <Text style={styles.addLinkText}>{addLabel}</Text>
            </Pressable>
          )}
        </View>
      ) : null}
      {error ? <Text style={styles.error}>{error}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 6 },
  label: { ...type.labelMd, color: stitch.secondary },
  trigger: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: "#fff",
    borderWidth: 1,
    borderColor: "rgba(183,0,12,0.18)",
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  triggerText: { ...type.bodyMd, color: stitch.onSurface, fontWeight: "600" },
  caret: { color: stitch.primary, fontSize: 14 },
  menu: {
    borderWidth: 1,
    borderColor: stitch.surfaceContainerHigh,
    borderRadius: 12,
    backgroundColor: "#fff",
    overflow: "hidden",
  },
  menuScroll: {
    maxHeight: 220,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    borderBottomWidth: 1,
    borderBottomColor: stitch.surfaceContainer,
  },
  rowOn: { backgroundColor: "#fff1f1" },
  rowMain: { flex: 1, paddingHorizontal: 14, paddingVertical: 12 },
  rowText: { ...type.bodyMd, color: stitch.onSurface },
  rowTextOn: { color: stitch.primary, fontWeight: "700" },
  trash: { paddingHorizontal: 12, paddingVertical: 10 },
  addLink: { paddingHorizontal: 14, paddingVertical: 12 },
  addLinkText: { color: stitch.primaryContainer, fontWeight: "700" },
  addBox: { padding: 12, gap: 10, backgroundColor: "#fafafa" },
  input: {
    borderWidth: 1,
    borderColor: "rgba(183,0,12,0.14)",
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 16,
    color: stitch.onSurface,
    backgroundColor: "#fff",
  },
  addActions: { flexDirection: "row", justifyContent: "flex-end", gap: 16, alignItems: "center" },
  cancel: { color: stitch.secondary, fontWeight: "600" },
  accept: {
    backgroundColor: stitch.primaryContainer,
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  acceptText: { color: "#fff", fontWeight: "700" },
  error: { color: stitch.primary, fontWeight: "600", fontSize: 13 },
});
