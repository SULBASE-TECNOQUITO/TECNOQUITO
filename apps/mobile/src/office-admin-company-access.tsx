import { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Modal,
  Pressable,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from "react-native";
import { router } from "expo-router";
import {
  adminSendPasswordReset,
  adminUpdateUserEmail,
  adminUpdateCompanyLegal,
  loadAdminCompanyAccess,
  type AdminCompanyAccess,
} from "./api";
import { Badge, Card, Icon, OutlineButton, PrimaryButton } from "./chrome";
import {
  DEFAULT_PHONE_COUNTRY_ID,
  formatE164,
  joinPersonName,
  parseStoredPhone,
  splitPersonName,
  validateNationalPhone,
} from "./phone-countries";
import { PhoneField } from "./phone-field";
import { readToken } from "./session";
import { SentSuccessOverlay } from "./sent-success";
import { SelectMenu } from "./select-menu";
import { space, stitch, type } from "./theme";

function companyTypeLabel(value: string | null | undefined) {
  if (value === "juridica") return "Persona jurídica";
  if (value === "natural") return "Persona natural";
  return "Cliente";
}

export function OfficeAdminCompanyAccess({ companyId }: { companyId: string }) {
  const [data, setData] = useState<AdminCompanyAccess | null>(null);
  const [error, setError] = useState("");
  const [successTitle, setSuccessTitle] = useState("");
  const [successSubtitle, setSuccessSubtitle] = useState("");
  const [busy, setBusy] = useState(false);

  const [editData, setEditData] = useState(false);
  const [legalName, setLegalName] = useState("");
  const [legalType, setLegalType] = useState<"natural" | "juridica" | "">("");
  const [legalRuc, setLegalRuc] = useState("");
  const [dataConfirm, setDataConfirm] = useState(false);

  const [contactFirst, setContactFirst] = useState("");
  const [contactLast, setContactLast] = useState("");
  const [phoneCountryId, setPhoneCountryId] = useState(DEFAULT_PHONE_COUNTRY_ID);
  const [phoneNational, setPhoneNational] = useState("");

  const [newEmail, setNewEmail] = useState("");
  const [emailConfirm, setEmailConfirm] = useState(false);
  const [notifyEmail, setNotifyEmail] = useState(true);
  const [emailAuthOpen, setEmailAuthOpen] = useState(false);
  const [supervisorPassword, setSupervisorPassword] = useState("");

  const apply = useCallback((row: AdminCompanyAccess) => {
    setData(row);
    const c = row.company;
    setLegalName(c.name);
    setLegalType((c.company_type as "natural" | "juridica") ?? "");
    setLegalRuc(c.ruc ?? "");
    if (row.contact) {
      const parts = splitPersonName(row.contact.name);
      setContactFirst(parts.firstName);
      setContactLast(parts.lastName);
      const parsed = parseStoredPhone(row.contact.phone);
      setPhoneCountryId(parsed.countryId);
      setPhoneNational(parsed.national);
      setNewEmail("");
    }
  }, []);

  const reload = useCallback(async () => {
    const token = await readToken();
    if (!token) return;
    setError("");
    try {
      const row = await loadAdminCompanyAccess(token, companyId);
      apply(row);
    } catch (err) {
      setData(null);
      setError(err instanceof Error ? err.message : "No se pudo cargar");
    }
  }, [apply, companyId]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const contact = data?.contact;
  const contactId = contact?.id;

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError("");
    try {
      await action();
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo completar");
    } finally {
      setBusy(false);
    }
  }

  function showSuccess(title: string, subtitle?: string) {
    setSuccessSubtitle(subtitle ?? "");
    setSuccessTitle(title);
  }

  function closeSuccess() {
    setSuccessTitle("");
    setSuccessSubtitle("");
  }

  if (successTitle) {
    return (
      <SentSuccessOverlay title={successTitle} subtitle={successSubtitle || undefined} onDone={closeSuccess} />
    );
  }

  return (
    <View style={styles.stack}>
      <Pressable onPress={() => router.navigate("/office/administracion")} style={styles.back}>
        <Icon name="arrow-back" size={20} color={stitch.secondary} />
        <Text style={styles.backText}>Administración</Text>
      </Pressable>

      {error ? <Text style={styles.error}>{error}</Text> : null}
      {!data && !error ? <ActivityIndicator color={stitch.primaryContainer} /> : null}

      {data ? (
        <>
          <Card>
            <Text style={styles.section}>Datos del cliente</Text>
            <Text style={styles.title}>{data.company.name}</Text>
            <Badge text={companyTypeLabel(data.company.company_type)} tone="type" />
            {!editData ? (
              <>
                <Text style={styles.meta}>RUC / cédula: {data.company.ruc || "—"}</Text>
                <Text style={styles.meta}>Contacto: {contact?.name || "—"}</Text>
                <Text style={styles.meta}>Teléfono: {contact?.phone || "—"}</Text>
                <Text style={styles.meta}>Correo actual: {contact?.email || "—"}</Text>
                <View style={styles.primaryActions}>
                  <OutlineButton title="Modificar datos" onPress={() => setEditData(true)} />
                  {contactId ? (
                    <PrimaryButton
                      title="Enviar enlace para nueva contraseña"
                      icon="mail"
                      disabled={busy}
                      onPress={() =>
                        void run(async () => {
                          const token = await readToken();
                          if (!token) return;
                          await adminSendPasswordReset(token, contactId);
                          showSuccess(
                            "Enlace enviado",
                            "Enviamos un enlace al correo registrado para elegir una nueva contraseña.",
                          );
                        })
                      }
                    />
                  ) : (
                    <Text style={styles.metaMuted}>Sin usuario de acceso vinculado.</Text>
                  )}
                </View>
              </>
            ) : (
              <View style={styles.form}>
                <SelectMenu
                  label="Tipo"
                  value={legalType}
                  options={[
                    { id: "natural", label: "Persona natural" },
                    { id: "juridica", label: "Persona jurídica" },
                  ]}
                  onChange={(v) => setLegalType(v as "natural" | "juridica")}
                  maxHeight={120}
                />
                <Text style={styles.label}>
                  {legalType === "juridica" ? "Razón social" : "Nombre (empresa / titular)"}
                </Text>
                <TextInput value={legalName} onChangeText={setLegalName} style={styles.input} />
                <Text style={styles.label}>{legalType === "juridica" ? "RUC" : "Cédula"}</Text>
                <TextInput
                  value={legalRuc}
                  onChangeText={(v) => setLegalRuc(v.replace(/\D/g, "").slice(0, legalType === "juridica" ? 13 : 10))}
                  style={styles.input}
                  keyboardType="number-pad"
                />
                <Text style={styles.label}>
                  {legalType === "juridica" ? "Nombre del contacto" : "Nombre"}
                </Text>
                <TextInput value={contactFirst} onChangeText={setContactFirst} style={styles.input} placeholder="Nombre" />
                <Text style={styles.label}>
                  {legalType === "juridica" ? "Apellido del contacto" : "Apellido"}
                </Text>
                <TextInput value={contactLast} onChangeText={setContactLast} style={styles.input} placeholder="Apellido" />
                <Text style={styles.label}>Teléfono</Text>
                <PhoneField
                  countryId={phoneCountryId}
                  national={phoneNational}
                  onCountryChange={setPhoneCountryId}
                  onNationalChange={setPhoneNational}
                />
                <View style={styles.confirmRow}>
                  <Switch value={dataConfirm} onValueChange={setDataConfirm} />
                  <Text style={styles.confirmText}>Confirmo la modificación de estos datos</Text>
                </View>
                <View style={styles.row}>
                  <OutlineButton
                    title="Cancelar"
                    onPress={() => {
                      apply(data);
                      setDataConfirm(false);
                      setEditData(false);
                    }}
                  />
                  <PrimaryButton
                    title={busy ? "Guardando…" : "Guardar"}
                    disabled={busy || !dataConfirm}
                    onPress={() =>
                      void run(async () => {
                        const token = await readToken();
                        if (!token) return;
                        const phoneError = validateNationalPhone(phoneCountryId, phoneNational);
                        if (phoneError) throw new Error(phoneError);
                        const e164 = formatE164(phoneCountryId, phoneNational);
                        if (!e164) throw new Error("Teléfono no válido");
                        if (!contactFirst.trim() || !contactLast.trim()) {
                          throw new Error("Nombre y apellido del contacto son obligatorios");
                        }
                        const personFull = joinPersonName(contactFirst, contactLast);
                        const companyName =
                          legalType === "natural" ? personFull : legalName.trim();
                        if (legalType === "juridica" && !legalName.trim()) {
                          throw new Error("Ingresa la razón social");
                        }
                        await adminUpdateCompanyLegal(token, companyId, {
                          name: companyName,
                          companyType: legalType || null,
                          ruc: legalRuc.replace(/\D/g, "") || null,
                          contactName: personFull,
                          phone: e164,
                          confirmModify: true,
                        });
                        setDataConfirm(false);
                        setEditData(false);
                        showSuccess("Datos actualizados");
                        await reload();
                      })
                    }
                  />
                </View>
              </View>
            )}
          </Card>

          {contactId ? (
            <Card>
              <Text style={styles.section}>Cambiar correo de acceso</Text>
              <TextInput
                value={newEmail}
                onChangeText={setNewEmail}
                autoCapitalize="none"
                keyboardType="email-address"
                placeholder="nuevo@correo.com"
                style={styles.input}
              />
              <View style={styles.confirmRow}>
                <Switch value={emailConfirm} onValueChange={setEmailConfirm} />
                <Text style={styles.confirmText}>Confirmo con el cliente este cambio de correo</Text>
              </View>
              <View style={styles.confirmRow}>
                <Switch value={notifyEmail} onValueChange={setNotifyEmail} />
                <Text style={styles.confirmText}>Avisar al correo anterior y al nuevo</Text>
              </View>
              <PrimaryButton
                title="Actualizar correo"
                disabled={busy || !emailConfirm || !newEmail.includes("@")}
                onPress={() => {
                  setSupervisorPassword("");
                  setEmailAuthOpen(true);
                }}
              />
            </Card>
          ) : null}
        </>
      ) : null}

      <Modal
        visible={emailAuthOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setEmailAuthOpen(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Confirma tu contraseña</Text>
            <Text style={styles.modalHint}>
              Para cambiar el correo de acceso del cliente, vuelve a ingresar tu contraseña de supervisor.
            </Text>
            {error ? <Text style={styles.error}>{error}</Text> : null}
            <TextInput
              value={supervisorPassword}
              onChangeText={(value) => {
                setSupervisorPassword(value);
                if (error) setError("");
              }}
              placeholder="Tu contraseña"
              placeholderTextColor={stitch.secondary}
              secureTextEntry
              autoCapitalize="none"
              style={styles.input}
            />
            <View style={styles.row}>
              <OutlineButton
                title="Cancelar"
                onPress={() => {
                  setEmailAuthOpen(false);
                  setSupervisorPassword("");
                  setError("");
                }}
              />
              <PrimaryButton
                title={busy ? "Actualizando…" : "Confirmar"}
                disabled={busy || supervisorPassword.length < 1}
                onPress={() =>
                  void run(async () => {
                    const token = await readToken();
                    if (!token || !contactId) return;
                    await adminUpdateUserEmail(token, contactId, {
                      email: newEmail.trim(),
                      notify: notifyEmail,
                      supervisorPassword,
                    });
                    setEmailAuthOpen(false);
                    setSupervisorPassword("");
                    setEmailConfirm(false);
                    showSuccess("Correo de acceso actualizado");
                    await reload();
                  })
                }
              />
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  stack: { gap: space.md },
  back: { flexDirection: "row", alignItems: "center", gap: 8 },
  backText: { ...type.labelMd, color: stitch.secondary },
  section: { ...type.labelMd, color: stitch.secondary, marginBottom: 6 },
  title: { ...type.headlineMd, color: stitch.onSurface },
  meta: { ...type.bodyMd, color: stitch.onSurfaceVariant, marginTop: 4 },
  metaMuted: { ...type.labelSm, color: stitch.secondary, marginTop: 8 },
  error: { color: stitch.error, fontWeight: "600" },
  form: { gap: space.sm, marginTop: space.sm },
  label: { ...type.labelMd, color: stitch.secondary },
  input: {
    borderWidth: 1,
    borderColor: stitch.outlineVariant,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    color: stitch.onSurface,
  },
  confirmRow: { flexDirection: "row", alignItems: "center", gap: 10, marginTop: 4 },
  confirmText: { ...type.labelSm, color: stitch.onSurface, flex: 1 },
  row: { flexDirection: "row", gap: 12, justifyContent: "flex-end", marginTop: 8 },
  primaryActions: { gap: 10, marginTop: space.md },
  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.45)",
    justifyContent: "center",
    padding: 24,
  },
  modalCard: {
    backgroundColor: stitch.surface,
    borderRadius: 16,
    padding: 20,
    gap: 12,
    borderWidth: 1,
    borderColor: stitch.surfaceContainerHigh,
  },
  modalTitle: { ...type.headlineMd, color: stitch.onSurface },
  modalHint: { ...type.labelSm, color: stitch.secondary },
});
