import { router } from "expo-router";
import { useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { loadReportTemplates, type ReportTemplate } from "../../src/api";
import { Icon, OutlineButton, Screen } from "../../src/chrome";
import { DocxPreviewModal } from "../../src/docx-preview-modal";
import { readToken } from "../../src/session";
import { radius, space, stitch, type } from "../../src/theme";

export default function PlantillasInforme() {
  const [template, setTemplate] = useState<ReportTemplate | null>(null);
  const [error, setError] = useState("");
  const [preview, setPreview] = useState(false);

  useEffect(() => {
    void (async () => {
      const token = await readToken();
      if (!token) return;
      try {
        const data = await loadReportTemplates(token);
        setTemplate(data.templates[0] ?? null);
      } catch (err) {
        setError(err instanceof Error ? err.message : "No se pudo cargar la ficha");
      }
    })();
  }, []);

  return (
    <Screen>
      <Pressable onPress={() => router.back()} style={styles.backRow}>
        <Text style={styles.back}>← Perfil</Text>
      </Pressable>

      <Text style={styles.title}>Ficha de informe</Text>
      <Text style={styles.sub}>
        Hay una sola ficha oficial. Solo puedes consultarla; no se edita desde el admin.
      </Text>

      {template ? (
        <View style={styles.card}>
          <Text style={styles.name}>{template.name}</Text>
          <Text style={styles.meta}>{template.file_name || "Documento oficial"}</Text>
          {template.extracted_text ? (
            <Text style={styles.body} numberOfLines={18}>
              {template.extracted_text}
            </Text>
          ) : null}
          {template.file_key ? (
            <OutlineButton title="Previsualizar Word" onPress={() => setPreview(true)} />
          ) : (
            <Text style={styles.meta}>El Word oficial se publica con el despliegue.</Text>
          )}
        </View>
      ) : (
        <Text style={styles.meta}>No hay ficha configurada.</Text>
      )}

      {error ? <Text style={styles.error}>{error}</Text> : null}
      <OutlineButton title="Volver al perfil" onPress={() => router.back()} />

      <DocxPreviewModal
        visible={preview}
        fileKey={template?.file_key ?? null}
        fileName={template?.file_name}
        localFile={null}
        onClose={() => setPreview(false)}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  backRow: { marginBottom: 4 },
  back: { ...type.labelMd, color: stitch.secondary },
  title: { ...type.headlineMd, color: stitch.onSurface },
  sub: { ...type.bodyMd, color: stitch.secondary, marginBottom: space.sm },
  card: {
    gap: 10,
    padding: 16,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: stitch.outlineVariant,
    backgroundColor: stitch.surfaceContainerLowest,
  },
  name: { ...type.bodyMd, fontWeight: "700", color: stitch.onSurface },
  meta: { ...type.labelMd, color: stitch.secondary },
  body: { ...type.bodyMd, color: stitch.onSurface, lineHeight: 22 },
  error: { ...type.bodyMd, color: stitch.error },
});
