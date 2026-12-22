import { fromByteArray } from "base64-js";
import { randomUUID } from "expo-crypto";
import { router, useLocalSearchParams, useNavigation } from "expo-router";
import { useEffect, useRef, useState } from "react";
import {
  Animated,
  Easing,
  Image,
  Platform,
  Pressable,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from "react-native";
import {
  TEXT_MAX,
  apiUrl,
  loadMe,
  loadTicketReport,
  mediaObjectUrl,
  saveTicketReport,
  uploadReportAsset,
  type Ticket,
  type VisitReport,
} from "../../../../src/api";
import { Icon, OutlineButton, PrimaryButton, Screen, useStitchTabOptions } from "../../../../src/chrome";
import { buildServiceSheetPdf } from "../../../../src/service-sheet-pdf";
import { OpenReportPdfButton } from "../../../../src/open-report-pdf-button";
import { ensureReportPdf } from "../../../../src/ensure-report-pdf";
import { SignaturePad } from "../../../../src/signature-pad";
import { ConfirmActionButton } from "../../../../src/confirm-action-button";
import { pickPhoto, photoPreviewUri, releasePhotoPreview } from "../../../../src/pick-media";
import { readToken } from "../../../../src/session";
import { radius, space, stitch, type } from "../../../../src/theme";

const MAX_PHOTOS = 10;
const PAYMENT_OPTIONS = ["Efectivo", "Cheque", "Transferencia", "No Pago", "Otro"] as const;
const SUCCESS = "#9fd6a1";

function registeredSigner(ticket: Ticket | null): { name: string; title: string } {
  const name = ticket?.location_access_contact?.trim() || ticket?.contact_name?.trim() || "";
  const title =
    ticket?.location_access_contact_title?.trim() ||
    (ticket?.location_access_contact?.trim()
      ? "Contacto de sede"
      : ticket?.contact_name?.trim()
        ? "Contacto del cliente"
        : "");
  return { name, title };
}

export default function CierreConformidad() {
  const { id, stop, of } = useLocalSearchParams<{ id: string; stop?: string; of?: string }>();
  const navigation = useNavigation();
  const { tabBarStyle: defaultTabBar } = useStitchTabOptions();
  const [report, setReport] = useState<VisitReport | null>(null);
  const [ticket, setTicket] = useState<Ticket | null>(null);
  const [photos, setPhotos] = useState<{ key: string; preview: string; headers?: Record<string, string> }[]>([]);
  const [signaturePng, setSignaturePng] = useState<Uint8Array<ArrayBuffer> | null>(null);
  const [otherSigner, setOtherSigner] = useState(false);
  const [signerName, setSignerName] = useState("");
  const [signerTitle, setSignerTitle] = useState("");
  const [paymentMethod, setPaymentMethod] = useState("");
  const [paymentOther, setPaymentOther] = useState("");
  const [paymentProof, setPaymentProof] = useState<{
    key: string;
    preview: string;
    headers?: Record<string, string>;
  } | null>(null);
  const [needsSignature, setNeedsSignature] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [previewingPdf, setPreviewingPdf] = useState(false);
  const [sent, setSent] = useState(false);
  const scale = useRef(new Animated.Value(0.4)).current;
  const opacity = useRef(new Animated.Value(0)).current;
  const check = useRef(new Animated.Value(0)).current;
  const content = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const tabs = navigation.getParent();
    if (sent) {
      tabs?.setOptions({
        tabBarStyle: { display: "none", height: 0, overflow: "hidden" },
      });
    } else {
      tabs?.setOptions({ tabBarStyle: defaultTabBar });
    }
    return () => {
      tabs?.setOptions({ tabBarStyle: defaultTabBar });
    };
  }, [sent, navigation, defaultTabBar]);

  useEffect(() => {
    if (!sent) return;
    scale.setValue(0.4);
    opacity.setValue(0);
    check.setValue(0);
    content.setValue(0);
    Animated.sequence([
      Animated.parallel([
        Animated.spring(scale, { toValue: 1, friction: 5, tension: 90, useNativeDriver: true }),
        Animated.timing(opacity, { toValue: 1, duration: 280, useNativeDriver: true }),
      ]),
      Animated.timing(check, {
        toValue: 1,
        duration: 220,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(content, { toValue: 1, duration: 280, useNativeDriver: true }),
    ]).start();
  }, [sent, scale, opacity, check, content]);

  useEffect(() => {
    void (async () => {
      const token = await readToken();
      if (!token || !id) return;
      try {
        const [data, me] = await Promise.all([loadTicketReport(token, id), loadMe(token)]);
        if (!me.signatureKey) {
          setNeedsSignature(true);
          setError("Guarda tu firma en Perfil antes de finalizar");
        }
        if (!data.report) {
          setError("Guarda primero el informe técnico");
          return;
        }
        setReport(data.report);
        setTicket(data.ticket);
        setPaymentMethod(data.report.payment_method || "");
        setPaymentOther(data.report.payment_other || "");
        const proofKey = data.report.payment_proof_key?.trim() || "";
        const authHeaders = Platform.OS === "web" ? undefined : { Authorization: `Bearer ${token}` };
        setPaymentProof(proofKey ? { key: proofKey, preview: mediaObjectUrl(proofKey), headers: authHeaders } : null);
        try {
          const parsed = JSON.parse(data.report.photos_json || "[]") as unknown;
          const keys = Array.isArray(parsed) ? parsed.map(String).slice(0, MAX_PHOTOS) : [];
          const headers = Platform.OS === "web" ? undefined : { Authorization: `Bearer ${token}` };
          setPhotos(keys.map((key) => ({ key, preview: mediaObjectUrl(key), headers })));
        } catch {
          setPhotos([]);
        }

        const registered = registeredSigner(data.ticket);
        if (data.report.signer_name?.trim()) {
          const isRegistered =
            data.report.signer_name.trim() === registered.name &&
            (data.report.signer_title || "").trim() === registered.title;
          setOtherSigner(!isRegistered && Boolean(registered.name));
          setSignerName(data.report.signer_name);
          setSignerTitle(data.report.signer_title || "");
        } else {
          setOtherSigner(false);
          setSignerName(registered.name);
          setSignerTitle(registered.title);
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : "No se pudo cargar el cierre");
      }
    })();
  }, [id]);

  function toggleOtherSigner(value: boolean) {
    setOtherSigner(value);
    if (value) {
      setSignerName("");
      setSignerTitle("");
    } else {
      const registered = registeredSigner(ticket);
      setSignerName(registered.name);
      setSignerTitle(registered.title);
    }
  }

  async function addPhoto() {
    if (photos.length >= MAX_PHOTOS) {
      setError(`Máximo ${MAX_PHOTOS} fotos de evidencia`);
      return;
    }
    const token = await readToken();
    if (!token || !id) return;
    setBusy(true);
    setError("");
    try {
      const photo = await pickPhoto();
      if (!photo) return;
      const key = await uploadReportAsset(token, id, "photo", photo.file, photo.contentType, randomUUID());
      const preview = photoPreviewUri(photo);
      setPhotos((prev) => [...prev, { key, preview }].slice(0, MAX_PHOTOS));
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo subir la foto");
    } finally {
      setBusy(false);
    }
  }

  function removePhoto(key: string) {
    setPhotos((prev) => {
      const next = prev.filter((p) => p.key !== key);
      const removed = prev.find((p) => p.key === key);
      releasePhotoPreview(removed?.preview);
      return next;
    });
    setError("");
  }

  async function pickPaymentProof() {
    const token = await readToken();
    if (!token || !id) return;
    setBusy(true);
    setError("");
    try {
      const photo = await pickPhoto();
      if (!photo) return;
      const key = await uploadReportAsset(token, id, "photo", photo.file, photo.contentType, randomUUID());
      const preview = photoPreviewUri(photo);
      setPaymentProof((prev) => {
        if (prev?.preview) releasePhotoPreview(prev.preview);
        return { key, preview };
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo subir el comprobante");
    } finally {
      setBusy(false);
    }
  }

  function clearPaymentProof() {
    setPaymentProof((prev) => {
      if (prev?.preview) releasePhotoPreview(prev.preview);
      return null;
    });
    setError("");
  }

  async function finalize() {
    const token = await readToken();
    if (!token || !id || !report) return;
    if (needsSignature) {
      setError("Guarda tu firma en Perfil antes de finalizar");
      return;
    }
    if (!photos.length) {
      setError("Agrega al menos una foto de evidencia");
      return;
    }
    if (!signaturePng) {
      setError("La firma del cliente es requerida");
      return;
    }
    if (!signerName.trim()) {
      setError(otherSigner ? "Escribe el nombre del firmante" : "No hay contacto registrado para firmar");
      return;
    }
    if (otherSigner && !signerTitle.trim()) {
      setError("Escribe el cargo del firmante");
      return;
    }
    if (!paymentMethod) {
      setError("Selecciona la forma de pago");
      return;
    }
    if (paymentMethod === "Otro" && !paymentOther.trim()) {
      setError("Describe la forma de pago (Otro)");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const signatureKey = await uploadReportAsset(
        token,
        id,
        "signature",
        signaturePng.buffer,
        "image/png",
        randomUUID(),
      );
      let tasks: string[] = [];
      try {
        const parsed = JSON.parse(report.tasks_json || "[]") as unknown;
        tasks = Array.isArray(parsed) ? parsed.map(String) : [];
      } catch {
        tasks = [];
      }
      let checklist: Record<string, boolean> = {};
      let tonerLevels: Record<string, string> = {};
      try {
        const parsed = JSON.parse(report.checklist_json || "{}") as unknown;
        if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
          checklist = parsed as Record<string, boolean>;
        }
      } catch {
        checklist = {};
      }
      try {
        const parsed = JSON.parse(report.toner_levels_json || "{}") as unknown;
        if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
          tonerLevels = Object.fromEntries(
            Object.entries(parsed as Record<string, unknown>).map(([k, v]) => [k, String(v ?? "")]),
          );
        }
      } catch {
        tonerLevels = {};
      }

      const me = await loadMe(token);
      const leftAt = new Date().toISOString();
      const reportForPdf: VisitReport = {
        ...report,
        signer_name: signerName.trim().slice(0, TEXT_MAX),
        signer_title: signerTitle.trim().slice(0, TEXT_MAX),
        payment_method: paymentMethod,
        payment_other: paymentMethod === "Otro" ? paymentOther.trim().slice(0, TEXT_MAX) : "",
        signature_key: signatureKey,
        tech_signature_key: me.signatureKey || null,
        left_at: leftAt,
        checklist_json: JSON.stringify(checklist),
        toner_levels_json: JSON.stringify(tonerLevels),
      };
      let outputPdfKey: string | null = null;
      if (ticket) {
        try {
          const pdf = await buildServiceSheetPdf({
            ticket: {
              ...ticket,
              technician_name: ticket.technician_name || me.name,
            },
            report: reportForPdf,
            logoUrl: `${apiUrl()}/logo-tecnoquito.png`,
            techSignatureUrl: me.signatureKey ? mediaObjectUrl(me.signatureKey) : null,
            clientSignatureUrl: `data:image/png;base64,${fromByteArray(signaturePng)}`,
          });
          outputPdfKey = await uploadReportAsset(token, id, "pdf", pdf, "application/pdf", randomUUID());
        } catch {
          outputPdfKey = null;
        }
      }

      await saveTicketReport(token, id, {
        symptom: report.symptom,
        tasks,
        technicalNotes: report.technical_notes,
        parts: report.parts,
        counterBn: report.counter_bn,
        counterColor: report.counter_color,
        photos: photos.map((p) => p.key),
        signatureKey,
        signerName: signerName.trim().slice(0, TEXT_MAX),
        signerTitle: signerTitle.trim().slice(0, TEXT_MAX),
        checklist,
        tonerLevels,
        tonerType: report.toner_type || "",
        wornParts: report.worn_parts || "",
        observations: report.observations || "",
        result: report.result || "",
        paymentMethod,
        paymentOther: paymentMethod === "Otro" ? paymentOther.trim().slice(0, TEXT_MAX) : "",
        paymentProofKey: paymentMethod === "No Pago" ? null : paymentProof?.key ?? null,
        outputPdfKey,
        submit: true,
      });
      if (!outputPdfKey) {
        await ensureReportPdf(token, id).catch(() => {});
      }
      setSent(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo finalizar el servicio");
    } finally {
      setBusy(false);
    }
  }

  async function previewPdf() {
    if (!report || !ticket) return;
    setPreviewingPdf(true);
    setError("");
    try {
      const token = await readToken();
      if (!token) throw new Error("Inicia sesión para previsualizar el PDF.");
      const me = await loadMe(token);
      const previewReport: VisitReport = {
        ...report,
        signer_name: signerName.trim().slice(0, TEXT_MAX) || registered.name || "",
        signer_title: signerTitle.trim().slice(0, TEXT_MAX) || registered.title || "",
        payment_method: paymentMethod || report.payment_method || "",
        payment_other: paymentMethod === "Otro" ? paymentOther.trim().slice(0, TEXT_MAX) : "",
        tech_signature_key: me.signatureKey || null,
        left_at: report.left_at || new Date().toISOString(),
      };
      const pdfBytes = await buildServiceSheetPdf({
        ticket: { ...ticket, technician_name: ticket.technician_name || me.name },
        report: previewReport,
        logoUrl: `${apiUrl()}/logo-tecnoquito.png`,
        techSignatureUrl: me.signatureKey ? mediaObjectUrl(me.signatureKey) : null,
        clientSignatureUrl: signaturePng ? `data:image/png;base64,${fromByteArray(signaturePng)}` : null,
      });
      if (Platform.OS === "web" && typeof window !== "undefined") {
        const url = URL.createObjectURL(new Blob([pdfBytes], { type: "application/pdf" }));
        const opened = window.open(url, "_blank", "noopener,noreferrer");
        if (!opened) {
          const link = document.createElement("a");
          link.href = url;
          link.download = `informe-${ticket.number || id}.pdf`;
          document.body.appendChild(link);
          link.click();
          link.remove();
        }
        setTimeout(() => URL.revokeObjectURL(url), 60_000);
      } else {
        throw new Error("En móvil envía el informe primero para abrir/descargar el PDF.");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo generar la vista previa del PDF");
    } finally {
      setPreviewingPdf(false);
    }
  }

  const registered = registeredSigner(ticket);
  const checkScale = check.interpolate({ inputRange: [0, 1], outputRange: [0.5, 1] });

  if (sent) {
    return (
      <View style={styles.successScreen}>
        <View style={styles.successCenter}>
          <Animated.View style={[styles.successBadge, { opacity, transform: [{ scale }] }]}>
            <Animated.View style={{ opacity: check, transform: [{ scale: checkScale }] }}>
              <Icon name="check" size={56} color="#fff" />
            </Animated.View>
          </Animated.View>
          <Animated.View
            style={[
              styles.successCopy,
              {
                opacity: content,
                transform: [
                  {
                    translateY: content.interpolate({
                      inputRange: [0, 1],
                      outputRange: [12, 0],
                    }),
                  },
                ],
              },
            ]}
          >
            <Text style={styles.successTitle}>El informe fue enviado</Text>
            <Text style={styles.successSub}>Gracias. El servicio quedó registrado correctamente.</Text>
          </Animated.View>
        </View>
        <Animated.View style={{ opacity: content, gap: 12 }}>
          <OpenReportPdfButton ticketId={id} />
          <Pressable
            onPress={() => {
              navigation.getParent()?.setOptions({ tabBarStyle: defaultTabBar });
              router.replace("/tech");
            }}
            style={({ pressed }) => [styles.successButton, pressed && { opacity: 0.9 }]}
          >
            <Text style={styles.successButtonText}>Continuar</Text>
          </Pressable>
        </Animated.View>
      </View>
    );
  }

  return (
    <Screen>
      <View style={styles.header}>
        <Text style={styles.title}>Cierre y Conformidad</Text>
        <Text style={styles.sub}>Evidencia fotográfica, pago y firma del cliente</Text>
      </View>

      {needsSignature ? (
        <View style={styles.warnBox}>
          <Text style={styles.warnText}>Guarda tu firma de técnico en Perfil para poder finalizar.</Text>
          <PrimaryButton title="Ir a Perfil" icon="person" onPress={() => router.push("/tech/perfil")} />
        </View>
      ) : null}

      <Text style={styles.label}>Forma de pago</Text>
      <View style={styles.chipRow}>
        {PAYMENT_OPTIONS.map((option) => {
          const on = paymentMethod === option;
          return (
            <Pressable
              key={option}
              onPress={() => setPaymentMethod(on ? "" : option)}
              style={[styles.chip, on && styles.chipOn]}
            >
              <Text style={[styles.chipText, on && styles.chipTextOn]}>{option}</Text>
            </Pressable>
          );
        })}
      </View>
      {paymentMethod === "Otro" ? (
        <>
          <TextInput
            value={paymentOther}
            onChangeText={(v) => setPaymentOther(v.slice(0, TEXT_MAX))}
            maxLength={TEXT_MAX}
            style={styles.input}
            placeholder="Describe el pago…"
            placeholderTextColor={stitch.secondary}
          />
          <Text style={styles.hint}>
            {paymentOther.length}/{TEXT_MAX}
          </Text>
        </>
      ) : null}

      {paymentMethod && paymentMethod !== "No Pago" ? (
        <View style={{ gap: 8 }}>
          <Text style={styles.label}>Comprobante de pago (opcional)</Text>
          {paymentProof ? (
            <View style={styles.thumbWrap}>
              <Image
                source={{ uri: paymentProof.preview, headers: paymentProof.headers }}
                style={styles.thumb}
              />
              <Pressable
                onPress={clearPaymentProof}
                style={styles.removeBtn}
                accessibilityLabel="Eliminar comprobante de pago"
              >
                <Icon name="close" size={16} color="#fff" />
              </Pressable>
            </View>
          ) : (
            <Pressable
              onPress={() => void pickPaymentProof()}
              style={[styles.addPhoto, { width: "100%", height: 76, flexDirection: "row", gap: 8 }]}
              disabled={busy}
            >
              <Icon name="receipt-long" size={24} color={stitch.secondary} />
              <Text style={styles.addPhotoText}>Subir foto de comprobante</Text>
            </Pressable>
          )}
        </View>
      ) : null}

      <Text style={styles.label}>
        Evidencia fotográfica ({photos.length}/{MAX_PHOTOS})
      </Text>
      <View style={styles.photos}>
        {photos.map((photo) => (
          <View key={photo.key} style={styles.thumbWrap}>
            <Image source={{ uri: photo.preview, headers: photo.headers }} style={styles.thumb} />
            <Pressable
              onPress={() => removePhoto(photo.key)}
              style={styles.removeBtn}
              accessibilityLabel="Eliminar foto"
            >
              <Icon name="close" size={16} color="#fff" />
            </Pressable>
          </View>
        ))}
        {photos.length < MAX_PHOTOS ? (
          <Pressable onPress={() => void addPhoto()} style={styles.addPhoto} disabled={busy}>
            <Icon name="photo-camera" size={28} color={stitch.secondary} />
            <Text style={styles.addPhotoText}>Agregar foto</Text>
          </Pressable>
        ) : null}
      </View>

      <Text style={styles.label}>Firma del cliente</Text>
      <SignaturePad onChange={setSignaturePng} />

      <View style={styles.switchRow}>
        <Text style={styles.switchLabel}>Firmará otra persona</Text>
        <Switch
          value={otherSigner}
          onValueChange={toggleOtherSigner}
          trackColor={{ false: stitch.surfaceContainerHigh, true: stitch.primaryContainer }}
          thumbColor={stitch.onPrimary}
        />
      </View>

      {!otherSigner ? (
        <View style={styles.registeredBox}>
          <Text style={styles.registeredName}>{signerName || "Sin contacto registrado"}</Text>
          <Text style={styles.registeredTitle}>{signerTitle || "—"}</Text>
          {!registered.name ? (
            <Text style={styles.hint}>Configura el contacto de acceso en la sede del cliente.</Text>
          ) : null}
        </View>
      ) : (
        <>
          <Text style={styles.label}>Nombre del firmante</Text>
          <TextInput value={signerName} onChangeText={setSignerName} style={styles.input} />
          <Text style={styles.label}>Cargo</Text>
          <TextInput value={signerTitle} onChangeText={setSignerTitle} style={styles.input} />
        </>
      )}

      {error ? <Text style={styles.error}>{error}</Text> : null}

      <OutlineButton
        title={previewingPdf ? "Generando vista previa…" : "Vista previa / Imprimir PDF"}
        onPress={() => {
          if (busy || previewingPdf || !report) return;
          void previewPdf();
        }}
      />

      <ConfirmActionButton
        title="Finalizar servicio y enviar informe"
        busyTitle="Enviando…"
        busy={busy}
        disabled={busy || needsSignature}
        confirm={{
          title: "¿Finalizar esta visita?",
          message: "Se enviará el informe al cliente. Revisa firma y datos antes de continuar.",
        }}
        onConfirm={() => void finalize()}
      />

      <Pressable onPress={() => router.back()}>
        <Text style={styles.back}>Volver al informe</Text>
      </Pressable>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { gap: 4 },
  title: { ...type.headlineMd, color: stitch.onSurface },
  sub: { ...type.bodyMd, color: stitch.secondary },
  label: { ...type.labelMd, color: stitch.onSurface, fontWeight: "700", marginTop: 8 },
  warnBox: {
    gap: 10,
    padding: 14,
    borderRadius: radius.md,
    backgroundColor: stitch.surfaceContainerHigh,
    borderWidth: 1,
    borderColor: stitch.outlineVariant,
    marginTop: 8,
  },
  warnText: { ...type.bodyMd, color: stitch.onSurface },
  chipRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: stitch.outlineVariant,
    backgroundColor: stitch.surfaceContainerLowest,
  },
  chipOn: {
    borderColor: stitch.primary,
    backgroundColor: stitch.primaryContainer,
  },
  chipText: { ...type.labelMd, color: stitch.onSurface },
  chipTextOn: { color: stitch.onPrimaryContainer, fontWeight: "700" },
  photos: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  thumbWrap: { width: 96, height: 96, borderRadius: radius.md, overflow: "hidden", position: "relative" },
  thumb: { width: 96, height: 96, backgroundColor: stitch.surfaceContainerHigh },
  removeBtn: {
    position: "absolute",
    top: 4,
    right: 4,
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: "rgba(0,0,0,0.55)",
    alignItems: "center",
    justifyContent: "center",
  },
  addPhoto: {
    width: 96,
    height: 96,
    borderRadius: radius.md,
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: stitch.outlineVariant,
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
    backgroundColor: stitch.surfaceContainerLowest,
  },
  addPhotoText: { ...type.labelSm, color: stitch.secondary, textAlign: "center" },
  switchRow: {
    marginTop: 10,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
  },
  switchLabel: { ...type.labelMd, color: stitch.onSurface, flex: 1 },
  registeredBox: {
    gap: 2,
    padding: 14,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: stitch.outlineVariant,
    backgroundColor: stitch.surfaceContainerLowest,
  },
  registeredName: { ...type.bodyMd, color: stitch.onSurface, fontWeight: "700" },
  registeredTitle: { ...type.labelMd, color: stitch.secondary },
  hint: { ...type.labelSm, color: stitch.secondary, marginTop: 4 },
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
  error: { ...type.bodyMd, color: stitch.error },
  back: { ...type.labelMd, color: stitch.secondary, textAlign: "center", marginTop: space.sm },
  successScreen: {
    flex: 1,
    backgroundColor: "#ffffff",
    paddingHorizontal: 28,
    paddingBottom: 36,
    paddingTop: 48,
    justifyContent: "space-between",
    ...(Platform.OS === "web"
      ? ({
          position: "fixed",
          top: 0,
          right: 0,
          bottom: 0,
          left: 0,
          zIndex: 1000,
        } as object)
      : { position: "absolute", top: 0, right: 0, bottom: 0, left: 0, zIndex: 1000 }),
  },
  successCenter: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 28,
  },
  successBadge: {
    width: 120,
    height: 120,
    borderRadius: 60,
    backgroundColor: SUCCESS,
    alignItems: "center",
    justifyContent: "center",
  },
  successCopy: { alignItems: "center", gap: 8, paddingHorizontal: 12 },
  successTitle: {
    ...type.headlineLg,
    fontSize: 26,
    lineHeight: 32,
    fontWeight: "700",
    color: stitch.onSurface,
    textAlign: "center",
  },
  successSub: {
    ...type.bodyMd,
    color: stitch.secondary,
    textAlign: "center",
  },
  successButton: {
    backgroundColor: SUCCESS,
    borderRadius: radius.full,
    paddingVertical: 16,
    alignItems: "center",
    justifyContent: "center",
    boxShadow: "0 8px 20px rgba(0,0,0,0.08)",
  } as never,
  successButtonText: {
    ...type.bodyMd,
    fontWeight: "700",
    color: stitch.onSurface,
  },
});
