import { useEffect, useState } from "react";
import { ActivityIndicator, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import mammoth from "mammoth";
import { fetchMediaBlob } from "./api";
import { Icon } from "./chrome";
import { readToken } from "./session";
import { radius, space, stitch, type } from "./theme";

type Props = {
  visible: boolean;
  fileKey: string | null;
  fileName?: string | null;
  localFile?: Blob | null;
  onClose: () => void;
};

export function DocxPreviewModal({ visible, fileKey, fileName, localFile, onClose }: Props) {
  const [html, setHtml] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!visible) return;
    let cancelled = false;
    void (async () => {
      setLoading(true);
      setError("");
      setHtml("");
      try {
        let blob: Blob | null = localFile ?? null;
        if (!blob) {
          if (!fileKey) throw new Error("No hay archivo para previsualizar");
          const token = await readToken();
          if (!token) throw new Error("Sesión no válida");
          blob = await fetchMediaBlob(token, fileKey);
        }
        const arrayBuffer = await blob.arrayBuffer();
        const result = await mammoth.convertToHtml({ arrayBuffer });
        if (!cancelled) setHtml(result.value || "<p>(Documento vacío)</p>");
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : "No se pudo previsualizar");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [visible, fileKey, localFile]);

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <View style={styles.root}>
        <View style={styles.header}>
          <View style={styles.headerText}>
            <Text style={styles.title}>Vista previa</Text>
            <Text style={styles.sub} numberOfLines={1}>
              {fileName || "Documento Word"}
            </Text>
          </View>
          <Pressable onPress={onClose} style={styles.closeBtn} accessibilityLabel="Cerrar">
            <Icon name="close" size={24} color={stitch.onSurface} />
          </Pressable>
        </View>

        {loading ? (
          <View style={styles.center}>
            <ActivityIndicator color={stitch.primary} />
            <Text style={styles.hint}>Abriendo documento…</Text>
          </View>
        ) : null}

        {error ? (
          <View style={styles.center}>
            <Text style={styles.error}>{error}</Text>
          </View>
        ) : null}

        {!loading && !error && html ? (
          <ScrollView style={styles.scroll} contentContainerStyle={styles.scrollContent}>
            {Platform.OS === "web" ? (
              // @ts-expect-error web-only preview surface
              <div
                className="docx-preview"
                style={{
                  fontFamily: "Georgia, 'Times New Roman', serif",
                  fontSize: 15,
                  lineHeight: 1.55,
                  color: "#1a1a1a",
                }}
                dangerouslySetInnerHTML={{ __html: html }}
              />
            ) : (
              <Text style={styles.fallback}>{html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim()}</Text>
            )}
          </ScrollView>
        ) : null}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: stitch.surface },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: space.md,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: stitch.surfaceContainerHigh,
    backgroundColor: stitch.surfaceContainerLowest,
  },
  headerText: { flex: 1, minWidth: 0, gap: 2 },
  title: { ...type.headlineMd, fontSize: 18, color: stitch.onSurface },
  sub: { ...type.labelMd, color: stitch.secondary },
  closeBtn: {
    width: 40,
    height: 40,
    borderRadius: radius.md,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: stitch.surfaceContainerHigh,
  },
  center: { flex: 1, alignItems: "center", justifyContent: "center", gap: 10, padding: space.lg },
  hint: { ...type.bodyMd, color: stitch.secondary },
  error: { ...type.bodyMd, color: stitch.error, textAlign: "center" },
  scroll: { flex: 1 },
  scrollContent: {
    padding: space.lg,
    backgroundColor: "#fff",
    minHeight: "100%" as unknown as number,
  },
  fallback: { ...type.bodyMd, color: stitch.onSurface },
});
