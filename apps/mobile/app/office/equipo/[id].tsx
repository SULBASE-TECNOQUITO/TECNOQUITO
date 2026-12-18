import { useCallback, useState } from "react";
import { ActivityIndicator, Alert, Image, Modal, Pressable, Switch, Text, TextInput, View, StyleSheet } from "react-native";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import {
  adminUpdateUserEmail,
  loadTeamTechnician,
  mediaObjectUrl,
  setTechnicianAccess,
  type TeamTechnician,
} from "../../../src/api";
import { Badge, Card, Icon, OutlineButton, PrimaryButton, Screen } from "../../../src/chrome";
import { readToken } from "../../../src/session";
import { SentSuccessOverlay } from "../../../src/sent-success";
import { space, stitch, type } from "../../../src/theme";

const returnToAdministration = () => router.dismissTo("/office/administracion");

function formatDate(iso?: string | null) {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat("es-CO", {
    timeZone: "America/Bogota",
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(date);
}

function TechAvatar({ imageKey, size = 72 }: { imageKey?: string | null; size?: number }) {
  if (imageKey) {
    return (
      <Image
        source={{ uri: mediaObjectUrl(imageKey) }}
        style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: stitch.surfaceContainerHigh }}
        resizeMode="cover"
      />
    );
  }
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: stitch.surfaceContainerHigh,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Icon name="person" size={Math.round(size * 0.5)} color={stitch.secondary} />
    </View>
  );
}

export default function TecnicoDetalle() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [tech, setTech] = useState<TeamTechnician | null>(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [emailAuthOpen, setEmailAuthOpen] = useState(false);
  const [emailConfirmed, setEmailConfirmed] = useState(false);
  const [notifyEmail, setNotifyEmail] = useState(true);
  const [emailSaved, setEmailSaved] = useState(false);
  const [emailError, setEmailError] = useState("");
  const [newEmail, setNewEmail] = useState("");
  const [password, setPassword] = useState("");

  function closeEmailAuth() {
    if (saving) return;
    setEmailAuthOpen(false);
    setPassword("");
    setEmailError("");
  }

  async function changeEmail() {
    if (!id || saving || !emailConfirmed || !password) return;
    setSaving(true);
    setEmailError("");
    try {
      const token = await readToken();
      if (!token) throw new Error("Sesión no válida");
      await adminUpdateUserEmail(token, id, {
        email: newEmail, supervisorPassword: password, notify: notifyEmail,
      });
      setEmailAuthOpen(false);
      setEmailSaved(true);
    } catch (err) {
      setEmailError(err instanceof Error ? err.message : "No se pudo actualizar el correo");
    } finally {
      setPassword("");
      setSaving(false);
    }
  }

  const reload = useCallback(async () => {
    const token = await readToken();
    if (!token || !id) return;
    setError("");
    try {
      setTech((await loadTeamTechnician(token, id)).technician);
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo cargar");
      setTech(null);
    } finally {
      setLoading(false);
    }
  }, [id]);

  useFocusEffect(
    useCallback(() => {
      void reload();
    }, [reload]),
  );

  async function applyAccess(accessAllowed: boolean) {
    const token = await readToken();
    if (!token || !id) return;
    setSaving(true);
    setError("");
    setMessage("");
    try {
      const result = await setTechnicianAccess(token, id, accessAllowed);
      setTech((prev) => (prev ? { ...prev, accessAllowed: result.accessAllowed } : prev));
      setMessage(accessAllowed ? "Acceso reactivado" : "Acceso restringido");
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo actualizar el acceso");
    } finally {
      setSaving(false);
    }
  }

  function confirmRestrict() {
    const message =
      "El técnico no podrá iniciar sesión ni aparecer en asignaciones hasta que reactives el acceso. ¿Restringir?";
    if (typeof window !== "undefined" && typeof window.confirm === "function") {
      if (window.confirm(message)) void applyAccess(false);
      return;
    }
    Alert.alert("Restringir acceso", message, [
      { text: "Cancelar", style: "cancel" },
      { text: "Restringir", style: "destructive", onPress: () => void applyAccess(false) },
    ]);
  }

  if (emailSaved) {
    return <SentSuccessOverlay title="Correo de acceso actualizado" onDone={returnToAdministration} />;
  }

  if (loading) {
    return (
      <Screen>
        <ActivityIndicator color={stitch.primary} />
      </Screen>
    );
  }

  if (!tech) {
    return (
      <Screen>
        <Pressable onPress={() => router.navigate("/office/administracion/equipo")} style={styles.back} hitSlop={8}>
          <Icon name="arrow-back" size={22} color={stitch.onSurface} />
          <Text style={styles.backText}>Equipo TecnoQuito</Text>
        </Pressable>
        <Text style={styles.error}>{error || "Técnico no encontrado"}</Text>
      </Screen>
    );
  }

  return (
    <Screen>
      <Pressable onPress={() => router.navigate("/office/administracion/equipo")} style={styles.back} hitSlop={8}>
        <Icon name="arrow-back" size={22} color={stitch.onSurface} />
        <Text style={styles.backText}>Equipo TecnoQuito</Text>
      </Pressable>

      <Card style={styles.hero}>
        <TechAvatar imageKey={tech.image} />
        <View style={styles.heroBody}>
          <Text style={styles.name}>{tech.name}</Text>
          <Badge text={tech.accessAllowed ? "Acceso activo" : "Acceso restringido"} tone={tech.accessAllowed ? "ok" : "warn"} />
        </View>
      </Card>

      <Card style={styles.block}>
        <Text style={styles.label}>Correo</Text>
        <Text style={styles.value}>{tech.email}</Text>
        <Text style={styles.label}>Teléfono</Text>
        <Text style={styles.value}>{tech.phone?.trim() || "—"}</Text>
        <Text style={styles.label}>Especialidad</Text>
        <Text style={styles.value}>{tech.specialty?.trim() || "—"}</Text>
        <Text style={styles.label}>Alta</Text>
        <Text style={styles.value}>{formatDate(tech.createdAt)}</Text>
        <Text style={styles.label}>Última asignación</Text>
        <Text style={[styles.value, styles.valueLast]}>{formatDate(tech.lastAssignedAt)}</Text>
      </Card>

      {error ? <Text style={styles.error}>{error}</Text> : null}
      {message ? <Text style={styles.ok}>{message}</Text> : null}

      <Card>
        <Text style={styles.section}>Cambiar correo de acceso</Text>
        <TextInput accessibilityLabel="Nuevo correo de acceso" style={styles.input} value={newEmail}
          placeholder="nuevo@correo.com" autoCapitalize="none" autoCorrect={false} keyboardType="email-address"
          editable={!saving} onChangeText={setNewEmail} />
        <View style={styles.confirmRow}>
          <Switch accessibilityLabel="Confirmo con el técnico este cambio de correo" disabled={saving}
            value={emailConfirmed} onValueChange={setEmailConfirmed} />
          <Text>Confirmo con el técnico este cambio de correo</Text>
        </View>
        <View style={styles.confirmRow}>
          <Switch accessibilityLabel="Avisar al correo anterior y al nuevo" disabled={saving}
            value={notifyEmail} onValueChange={setNotifyEmail} />
          <Text>Avisar al correo anterior y al nuevo</Text>
        </View>
        <PrimaryButton title="Actualizar correo" disabled={saving || !emailConfirmed ||
          !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(newEmail.trim()) ||
          newEmail.trim().toLowerCase() === tech.email?.toLowerCase()}
          onPress={() => setEmailAuthOpen(true)} />
      </Card>

      <View style={styles.actions}>
        {tech.accessAllowed ? (
          <OutlineButton title={saving ? "Guardando…" : "Restringir acceso"} onPress={saving ? undefined : confirmRestrict} />
        ) : (
          <PrimaryButton title={saving ? "Guardando…" : "Reactivar acceso"} onPress={saving ? undefined : () => void applyAccess(true)} />
        )}
      </View>

      <Modal visible={emailAuthOpen} transparent animationType="fade" onRequestClose={closeEmailAuth}>
        <View style={styles.modalBackdrop}>
          <Card style={styles.modalCard}>
            <Text style={styles.name}>Confirma tu contraseña</Text>
            <Text style={styles.section}>Ingresa tu contraseña para actualizar el correo del técnico.</Text>
            <TextInput accessibilityLabel="Tu contraseña de administrador" style={styles.input} value={password}
              placeholder="Tu contraseña" secureTextEntry editable={!saving}
              onChangeText={(value) => { setPassword(value); setEmailError(""); }} />
            {emailError ? <Text accessibilityLiveRegion="polite" style={styles.error}>{emailError}</Text> : null}
            <View style={styles.confirmRow}>
              <OutlineButton title="Cancelar" onPress={saving ? undefined : closeEmailAuth} />
              <PrimaryButton title={saving ? "Actualizando…" : "Confirmar"} disabled={saving || !password}
                onPress={() => void changeEmail()} />
            </View>
          </Card>
        </View>
      </Modal>
    </Screen>
  );
}

const styles = StyleSheet.create({
  back: { flexDirection: "row", alignItems: "center", gap: 6, marginBottom: space.md },
  backText: { ...type.labelMd, color: stitch.onSurface },
  hero: { flexDirection: "row", alignItems: "center", gap: space.md, padding: space.md, marginBottom: space.md },
  heroBody: { flex: 1, gap: space.sm },
  name: { ...type.headlineMd, color: stitch.onSurface },
  block: { padding: space.md, marginBottom: space.md, gap: 4 },
  label: { ...type.labelSm, color: stitch.secondary, marginTop: space.sm, textTransform: "uppercase" },
  value: { ...type.bodyMd, color: stitch.onSurface },
  section: { ...type.labelMd, color: stitch.secondary },
  input: { ...type.bodyMd, color: stitch.onSurface, borderWidth: 1, borderColor: stitch.outlineVariant, borderRadius: 12, padding: 12 },
  confirmRow: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 10 },
  modalBackdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.35)", alignItems: "center", justifyContent: "center", padding: 20 },
  modalCard: { width: "100%", maxWidth: 460 },
  valueLast: { marginBottom: 0 },
  error: { ...type.labelMd, color: stitch.error, marginBottom: space.sm },
  ok: { ...type.labelMd, color: stitch.successText, marginBottom: space.sm },
  actions: { gap: space.sm, marginTop: space.sm },
});
