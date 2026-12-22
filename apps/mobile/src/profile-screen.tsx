import { randomUUID } from "expo-crypto";
import { useCallback, useEffect, useMemo, useRef, useState, type ComponentProps, type ReactNode } from "react";
import {
  Image,
  Platform,
  Pressable,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from "react-native";
import { router, usePreventRemove } from "expo-router";
import {
  changeMyPassword,
  inviteUser,
  loadMe,
  loadOrgHq,
  mediaObjectUrl,
  requestEmailChange,
  saveOrgHq,
  setMyNotifications,
  setUserImage,
  surfaceFor,
  updateMe,
  uploadProfileImage,
  uploadProfileSignature,
  type Me,
} from "./api";
import { Badge, Card, Icon, OutlineButton, PrimaryButton, Screen } from "./chrome";
import { askDiscard, setLeaveGuard } from "./leave-guard";
import { LocationPinControls, type LocationPinControlsHandle } from "./location-pin-controls";
import {
  DEFAULT_PHONE_COUNTRY_ID,
  formatE164,
  joinPersonName,
  parseStoredPhone,
  splitPersonName,
  validateNationalPhone,
} from "./phone-countries";
import { OfficeTeamPanel } from "./office-team-panel";
import { evaluatePassword, FieldError, PasswordField, PasswordStrengthPanel } from "./password-rules";
import { OfficeTermsPanel } from "./office-terms-panel";
import { PhoneField } from "./phone-field";
import { pickPhoto as selectPhoto, photoPreviewUri, releasePhotoPreview, type PickedPhoto } from "./pick-media";
import { clearToken, rememberProfile, readToken } from "./session";
import { SentSuccessOverlay } from "./sent-success";
import { SignaturePad } from "./signature-pad";
import { cardShadow, radius, space, stitch, type } from "./theme";

type Panel = "none" | "edit" | "password" | "email" | "invite" | "signature" | "team" | "terms";

type IconName = ComponentProps<typeof Icon>["name"];

function webPushPrefKey(userId: string) {
  return `tecnoquito.push.${userId}`;
}

function ProfileRow({
  icon,
  label,
  value,
  onPress,
  last,
}: {
  icon: IconName;
  label: string;
  value?: string;
  onPress?: () => void;
  last?: boolean;
}) {
  return (
    <Pressable
      disabled={!onPress}
      onPress={onPress}
      style={({ pressed }) => [styles.row, !last && styles.rowBorder, pressed && onPress ? styles.rowPressed : null]}
    >
      <View style={styles.rowIcon}>
        <Icon name={icon} size={20} color={stitch.primary} />
      </View>
      <Text style={styles.rowLabel}>{label}</Text>
      {value ? <Text style={styles.rowValue}>{value}</Text> : null}
      {onPress ? <Icon name="chevron-right" size={22} color={stitch.secondary} /> : null}
    </Pressable>
  );
}

export function ProfileScreen({
  allowInvite = false,
  showCompany = false,
  allowSignature = false,
  allowOrgHq = false,
  footer,
}: {
  allowInvite?: boolean;
  showCompany?: boolean;
  allowSignature?: boolean;
  /** Oficina: editar sede TecnoQuito (ubicación HQ) dentro de Editar información. */
  allowOrgHq?: boolean;
  footer?: ReactNode;
}) {
  const [leaveAllowed, setLeaveAllowed] = useState(false);
  const pinRef = useRef<LocationPinControlsHandle>(null);
  const [me, setMe] = useState<Me | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [panel, setPanel] = useState<Panel>("none");

  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [phoneCountryId, setPhoneCountryId] = useState(DEFAULT_PHONE_COUNTRY_ID);
  const [phoneNational, setPhoneNational] = useState("");
  const [imageKey, setImageKey] = useState<string | null>(null);
  const [localPreview, setLocalPreview] = useState<string | null>(null);
  const [editBaseline, setEditBaseline] = useState({
    name: "",
    phone: "",
    image: null as string | null,
    hqLabel: "",
    hqAddress: "",
    hqLat: null as number | null,
    hqLng: null as number | null,
  });

  const [hqLabel, setHqLabel] = useState("");
  const [hqAddress, setHqAddress] = useState("");
  const [hqLat, setHqLat] = useState<number | null>(null);
  const [hqLng, setHqLng] = useState<number | null>(null);
  const [hqLoaded, setHqLoaded] = useState(false);

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showCurrentPassword, setShowCurrentPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [newPasswordFocused, setNewPasswordFocused] = useState(false);
  const [passwordTouched, setPasswordTouched] = useState<{ new?: boolean; confirm?: boolean }>({});
  const [passwordSubmitted, setPasswordSubmitted] = useState(false);
  const [newEmail, setNewEmail] = useState("");
  const [emailChangeMessage, setEmailChangeMessage] = useState("");

  const [inviteFirstName, setInviteFirstName] = useState("");
  const [inviteLastName, setInviteLastName] = useState("");
  const [inviteEmail, setInviteEmail] = useState("");
  const [invitePhoneCountryId, setInvitePhoneCountryId] = useState(DEFAULT_PHONE_COUNTRY_ID);
  const [invitePhoneNational, setInvitePhoneNational] = useState("");
  const [invitePhotoFile, setInvitePhotoFile] = useState<PickedPhoto | null>(null);
  const [invitePhotoPreview, setInvitePhotoPreview] = useState<string | null>(null);
  const [inviteSent, setInviteSent] = useState(false);
  const [signaturePng, setSignaturePng] = useState<Uint8Array<ArrayBuffer> | null>(null);

  useEffect(() => () => releasePhotoPreview(invitePhotoPreview), [invitePhotoPreview]);
  useEffect(() => () => releasePhotoPreview(localPreview), [localPreview]);

  const dirty = useMemo(() => {
    if (panel === "edit") {
      const nextName = joinPersonName(firstName, lastName);
      const nextPhone = formatE164(phoneCountryId, phoneNational) ?? "";
      const profileDirty =
        nextName !== editBaseline.name ||
        nextPhone !== editBaseline.phone ||
        (imageKey ?? null) !== editBaseline.image;
      if (!allowOrgHq) return profileDirty;
      return (
        profileDirty ||
        hqLabel.trim() !== editBaseline.hqLabel ||
        hqAddress.trim() !== editBaseline.hqAddress ||
        hqLat !== editBaseline.hqLat ||
        hqLng !== editBaseline.hqLng
      );
    }
    if (panel === "password") {
      return Boolean(currentPassword || newPassword || confirmPassword);
    }
    if (panel === "invite") {
      return Boolean(
        inviteFirstName.trim() ||
          inviteLastName.trim() ||
          inviteEmail.trim() ||
          invitePhoneNational.trim() ||
          invitePhotoFile ||
          invitePhotoPreview,
      );
    }
    if (panel === "signature") {
      return Boolean(signaturePng);
    }
    return false;
  }, [
    panel,
    firstName,
    lastName,
    phoneCountryId,
    phoneNational,
    imageKey,
    editBaseline,
    allowOrgHq,
    hqLabel,
    hqAddress,
    hqLat,
    hqLng,
    currentPassword,
    newPassword,
    confirmPassword,
    inviteFirstName,
    inviteLastName,
    inviteEmail,
    invitePhoneNational,
    invitePhotoFile,
    invitePhotoPreview,
    signaturePng,
  ]);

  useEffect(() => {
    void refresh();
  }, []);

  const disablePrevention = usePreventRemove(dirty && !leaveAllowed, ({ repeat }) => {
    void askDiscard().then((ok) => {
      if (!ok) return;
      setLeaveAllowed(true);
      repeat();
    });
  });

  useEffect(() => {
    if (!dirty) {
      setLeaveGuard(null);
      return;
    }
    setLeaveGuard(async () => {
      const ok = await askDiscard();
      if (ok) {
        setLeaveAllowed(true);
        disablePrevention();
      }
      return ok;
    });
    return () => setLeaveGuard(null);
  }, [dirty, disablePrevention]);

  async function refresh() {
    const token = await readToken();
    if (!token) return;
    try {
      const next = await loadMe(token);
      setMe(next);
      rememberProfile({
        id: next.id,
        role: next.role,
        name: next.name,
        email: next.email,
        phone: next.phone,
        image: next.image,
      });
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo cargar el perfil");
    }
  }

  function openEdit() {
    if (!me) return;
    void (async () => {
      const parsedPhone = parseStoredPhone(me.phone);
      const parts = splitPersonName(me.name);
      const snap = {
        name: me.name.trim().replace(/\s+/g, " "),
        phone: formatE164(parsedPhone.countryId, parsedPhone.national) ?? "",
        image: me.image,
        hqLabel: "",
        hqAddress: "",
        hqLat: null as number | null,
        hqLng: null as number | null,
      };
      setFirstName(parts.firstName);
      setLastName(parts.lastName);
      setPhoneCountryId(parsedPhone.countryId);
      setPhoneNational(parsedPhone.national);
      setImageKey(snap.image);
      setLocalPreview(null);
      setHqLoaded(false);
      setPanel("edit");
      setError("");

      if (allowOrgHq) {
        const token = await readToken();
        if (token) {
          try {
            const hq = await loadOrgHq(token);
            snap.hqLabel = hq.label;
            snap.hqAddress = hq.address;
            snap.hqLat = hq.latitude;
            snap.hqLng = hq.longitude;
            setHqLabel(hq.label);
            setHqAddress(hq.address);
            setHqLat(hq.latitude);
            setHqLng(hq.longitude);
          } catch {
            setHqLabel("");
            setHqAddress("");
            setHqLat(null);
            setHqLng(null);
          }
        }
        setHqLoaded(true);
      }
      setEditBaseline(snap);
    })();
  }

  async function closePanel() {
    if (dirty) {
      const ok = await askDiscard();
      if (!ok) return;
    }
    setPanel("none");
    setCurrentPassword("");
    setNewPassword("");
    setConfirmPassword("");
    setShowCurrentPassword(false);
    setShowNewPassword(false);
    setShowConfirmPassword(false);
    setNewPasswordFocused(false);
    setPasswordTouched({});
    setPasswordSubmitted(false);
    setNewEmail("");
    setEmailChangeMessage("");
    setInviteFirstName("");
    setInviteLastName("");
    setInviteEmail("");
    setInvitePhoneCountryId(DEFAULT_PHONE_COUNTRY_ID);
    setInvitePhoneNational("");
    setInvitePhotoFile(null);
    setInvitePhotoPreview(null);
    setInviteSent(false);
    setSignaturePng(null);
    setLocalPreview(null);
    setError("");
  }

  function resetInviteForm() {
    setInviteFirstName("");
    setInviteLastName("");
    setInviteEmail("");
    setInvitePhoneCountryId(DEFAULT_PHONE_COUNTRY_ID);
    setInvitePhoneNational("");
    setInvitePhotoFile(null);
    setInvitePhotoPreview(null);
  }

  const finishInviteSent = useCallback(() => {
    setInviteSent(false);
    setPanel("none");
    setError("");
  }, []);

  async function pickInvitePhoto() {
    setError("");
    try {
      const photo = await selectPhoto();
      if (!photo) return;
      setInvitePhotoFile(photo);
      setInvitePhotoPreview(photoPreviewUri(photo));
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo seleccionar la foto");
    }
  }

  async function saveSignature() {
    const token = await readToken();
    if (!token || !me || !signaturePng) {
      setError("Dibuja tu firma antes de guardar");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const key = await uploadProfileSignature(
        token,
        me.id,
        signaturePng.buffer,
        "image/png",
        randomUUID(),
      );
      const next = await updateMe(token, {
        name: me.name,
        phone: me.phone,
        image: me.image,
        signatureKey: key,
      });
      setMe(next);
      setSignaturePng(null);
      setPanel("none");
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo guardar la firma");
    } finally {
      setBusy(false);
    }
  }

  async function pickPhoto() {
    if (!me) return;
    setBusy(true);
    setError("");
    try {
      const photo = await selectPhoto();
      if (!photo) return;
      const token = await readToken();
      if (!token) throw new Error("Sesión no válida");
      const key = await uploadProfileImage(token, me.id, photo.file, photo.contentType);
      setLocalPreview(photoPreviewUri(photo));
      if (panel === "edit") {
        setImageKey(key);
        return;
      }
      const next = await updateMe(token, {
        name: me.name,
        phone: me.phone,
        image: key,
      });
      setMe(next);
      setImageKey(next.image);
      rememberProfile({
        id: next.id,
        role: next.role,
        name: next.name,
        email: next.email,
        phone: next.phone,
        image: next.image,
      });
      setLocalPreview(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo subir la foto");
    } finally {
      setBusy(false);
    }
  }

  async function saveProfile() {
    const token = await readToken();
    if (!token || !me) return;
    setBusy(true);
    setError("");
    try {
      if (allowOrgHq) {
        const pin = pinRef.current?.ensureSelected() ?? null;
        const lat = pin?.latitude ?? hqLat;
        const lng = pin?.longitude ?? hqLng;
        if (!hqLabel.trim() || !hqAddress.trim()) {
          setError("Completa nombre y dirección de la sede");
          setBusy(false);
          return;
        }
        if (lat == null || lng == null || !Number.isFinite(lat) || !Number.isFinite(lng)) {
          setError("Selecciona el punto de la sede en el mapa");
          setBusy(false);
          return;
        }
        const hq = await saveOrgHq(token, {
          label: hqLabel.trim(),
          address: hqAddress.trim(),
          latitude: lat,
          longitude: lng,
        });
        setHqLat(hq.latitude);
        setHqLng(hq.longitude);
      }

      const fullName = joinPersonName(firstName, lastName);
      if (!firstName.trim() || !lastName.trim()) {
        setError("Completa nombre y apellido");
        setBusy(false);
        return;
      }
      const phoneError = validateNationalPhone(phoneCountryId, phoneNational);
      if (phoneError) {
        setError(phoneError);
        setBusy(false);
        return;
      }
      const e164 = formatE164(phoneCountryId, phoneNational);
      if (!e164) {
        setError("Teléfono no válido");
        setBusy(false);
        return;
      }

      const next = await updateMe(token, {
        name: fullName,
        phone: e164,
        image: imageKey,
      });
      setMe(next);
      rememberProfile({
        id: next.id,
        role: next.role,
        name: next.name,
        email: next.email,
        phone: next.phone,
        image: next.image,
      });
      setEditBaseline({
        name: next.name,
        phone: next.phone ?? "",
        image: next.image,
        hqLabel: hqLabel.trim(),
        hqAddress: hqAddress.trim(),
        hqLat,
        hqLng,
      });
      setLocalPreview(null);
      setPanel("none");
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo guardar");
    } finally {
      setBusy(false);
    }
  }

  const evalNewPwd = evaluatePassword(newPassword);
  const newPasswordError =
    (passwordTouched.new || passwordSubmitted) && !evalNewPwd.allPassed ? evalNewPwd.firstMissingMessage : null;
  const confirmPasswordError =
    (passwordTouched.confirm || passwordSubmitted) && confirmPassword !== newPassword
      ? "Las contraseñas no coinciden."
      : null;

  async function savePassword() {
    const token = await readToken();
    if (!token) return;
    setPasswordSubmitted(true);
    setError("");
    if (!currentPassword.trim()) {
      setError("Introduce tu contraseña actual");
      return;
    }
    if (!evalNewPwd.allPassed || newPassword !== confirmPassword) {
      return;
    }
    setBusy(true);
    try {
      await changeMyPassword(token, { currentPassword, newPassword });
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setShowCurrentPassword(false);
      setShowNewPassword(false);
      setShowConfirmPassword(false);
      setNewPasswordFocused(false);
      setPasswordTouched({});
      setPasswordSubmitted(false);
      setPanel("none");
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo cambiar la contraseña");
    } finally {
      setBusy(false);
    }
  }

  async function saveEmailChange() {
    const token = await readToken();
    if (!token || !me) return;
    const trimmed = newEmail.trim().toLowerCase();
    setError("");
    setEmailChangeMessage("");
    if (!trimmed.includes("@") || !trimmed.includes(".")) {
      setError("Escribe un correo electrónico válido.");
      return;
    }
    if (trimmed === me.email.trim().toLowerCase()) {
      setError("El nuevo correo debe ser distinto al actual.");
      return;
    }
    setBusy(true);
    try {
      await requestEmailChange(token, trimmed);
      setEmailChangeMessage(
        `Enviamos un enlace de confirmación a ${trimmed}. Ábrelo para completar el cambio de correo.`,
      );
      setNewEmail("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo solicitar el cambio de correo");
    } finally {
      setBusy(false);
    }
  }

  async function toggleNotifications(enabled: boolean) {
    const token = await readToken();
    if (!token || !me) return;
    setBusy(true);
    setError("");
    try {
      let deviceToken: string | undefined;
      if (enabled && typeof localStorage !== "undefined") {
        const stored = localStorage.getItem(webPushPrefKey(me.id));
        deviceToken = stored || `web:${me.id}:${randomUUID().slice(0, 8)}`;
        localStorage.setItem(webPushPrefKey(me.id), deviceToken);
        if (typeof Notification !== "undefined" && Notification.permission === "default") {
          await Promise.race([
            Notification.requestPermission().catch(() => "denied"),
            new Promise((resolve) => setTimeout(resolve, 2000)),
          ]);
        }
      }
      const next = await setMyNotifications(token, {
        enabled,
        token: deviceToken,
        platform: "web",
      });
      setMe({ ...me, notificationsEnabled: next.notificationsEnabled });
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo actualizar notificaciones");
    } finally {
      setBusy(false);
    }
  }

  async function sendInvite() {
    const token = await readToken();
    if (!token) return;
    if (!inviteFirstName.trim() || !inviteLastName.trim()) {
      setError("Ingresa nombre y apellido del técnico");
      return;
    }
    if (!inviteEmail.trim().includes("@")) {
      setError("Correo inválido");
      return;
    }
    const phoneError = validateNationalPhone(invitePhoneCountryId, invitePhoneNational);
    if (phoneError) {
      setError(phoneError);
      return;
    }
    const e164 = formatE164(invitePhoneCountryId, invitePhoneNational);
    if (!e164) {
      setError("Teléfono no válido");
      return;
    }

    setBusy(true);
    setError("");
    try {
      const created = await inviteUser(token, {
        name: joinPersonName(inviteFirstName, inviteLastName),
        email: inviteEmail.trim(),
        phone: e164,
      });
      if (invitePhotoFile) {
        const key = await uploadProfileImage(
          token,
          created.id,
          invitePhotoFile.file,
          invitePhotoFile.contentType,
        );
        await setUserImage(token, created.id, key);
      }
      resetInviteForm();
      setInviteSent(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo invitar");
    } finally {
      setBusy(false);
    }
  }

  async function logout() {
    if (dirty) {
      const ok = await askDiscard();
      if (!ok) return;
    }
    setLeaveAllowed(true);
    disablePrevention();
    await clearToken();
    router.replace("/");
  }

  const avatarUri = localPreview || (me?.image ? mediaObjectUrl(me.image) : null);
  const meta = [me?.email, me?.phone].filter(Boolean).join(" | ");

  if (inviteSent) {
    return (
      <SentSuccessOverlay
        title="Invitación enviada"
        subtitle="El técnico recibió un correo para activar su cuenta."
        onDone={finishInviteSent}
      />
    );
  }

  return (
    <Screen contentStyle={styles.screenContent}>
      <View style={styles.headerBlock}>
        <View style={styles.wave} pointerEvents="none" />
        <Pressable onPress={() => void pickPhoto()} disabled={busy || !me} style={styles.avatarWrap}>
          {avatarUri ? (
            <Image source={{ uri: avatarUri }} style={styles.avatarImage} />
          ) : (
            <View style={styles.avatarFallback}>
              <Icon name="person" size={48} color={stitch.secondary} />
            </View>
          )}
          <View style={styles.editBadge}>
            <Icon name="edit" size={16} color={stitch.onSurface} />
          </View>
        </Pressable>
        <Text style={styles.name}>{me?.name || "—"}</Text>
        {meta ? <Text style={styles.meta}>{meta}</Text> : null}
        {me ? (
          <View style={styles.roleWrap}>
            <Badge text={surfaceFor(me.role)} tone="type" />
          </View>
        ) : null}
      </View>

      {panel === "edit" ? (
        <Card>
          <Text style={styles.sectionTitle}>Editar información</Text>
          <Text style={styles.fieldLabel}>Nombre</Text>
          <TextInput
            placeholder="Nombre"
            placeholderTextColor={stitch.secondary}
            value={firstName}
            onChangeText={setFirstName}
            autoCapitalize="words"
            style={styles.input}
          />
          <Text style={styles.fieldLabel}>Apellido</Text>
          <TextInput
            placeholder="Apellido"
            placeholderTextColor={stitch.secondary}
            value={lastName}
            onChangeText={setLastName}
            autoCapitalize="words"
            style={styles.input}
          />
          <PhoneField
            countryId={phoneCountryId}
            national={phoneNational}
            onCountryChange={setPhoneCountryId}
            onNationalChange={setPhoneNational}
          />

          {allowOrgHq ? (
            <View style={styles.hqBlock}>
              <Text style={styles.sectionTitle}>Ubicación sede TecnoQuito</Text>
              <Text style={styles.help}>Aparece en el mapa de ruta del técnico como casita.</Text>
              <TextInput
                placeholder="Nombre de la sede"
                placeholderTextColor={stitch.secondary}
                value={hqLabel}
                onChangeText={setHqLabel}
                style={styles.input}
              />
              <TextInput
                placeholder="Dirección"
                placeholderTextColor={stitch.secondary}
                value={hqAddress}
                onChangeText={setHqAddress}
                style={[styles.input, styles.hqMultiline]}
                multiline
              />
              {hqLoaded ? (
                <LocationPinControls
                  ref={pinRef}
                  latitude={hqLat}
                  longitude={hqLng}
                  showError={Boolean(error && (hqLat == null || hqLng == null))}
                  onChange={(coords) => {
                    setHqLat(coords?.latitude ?? null);
                    setHqLng(coords?.longitude ?? null);
                  }}
                />
              ) : (
                <Text style={styles.help}>Cargando mapa…</Text>
              )}
            </View>
          ) : null}

          <View style={styles.actions}>
            <OutlineButton title="Cancelar" onPress={() => void closePanel()} />
            <PrimaryButton title={busy ? "Guardando…" : "Guardar"} onPress={() => void saveProfile()} disabled={busy} />
          </View>
        </Card>
      ) : null}

      {panel === "email" ? (
        <Card>
          <Text style={styles.sectionTitle}>Cambiar correo</Text>
          <Text style={styles.help}>
            Enviaremos un enlace de verificación a tu nuevo correo. Tu correo actual ({me?.email}) seguirá activo hasta
            que lo confirmes.
          </Text>
          <TextInput
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="email-address"
            placeholder="Nuevo correo electrónico"
            placeholderTextColor={stitch.secondary}
            value={newEmail}
            onChangeText={setNewEmail}
            style={styles.input}
          />
          {emailChangeMessage ? <Text style={styles.help}>{emailChangeMessage}</Text> : null}
          <View style={styles.actions}>
            <OutlineButton title="Cerrar" onPress={() => void closePanel()} />
            <PrimaryButton
              title={busy ? "Enviando…" : "Enviar confirmación"}
              onPress={() => void saveEmailChange()}
              disabled={busy}
            />
          </View>
        </Card>
      ) : null}

      {panel === "password" ? (
        <Card>
          <Text style={styles.sectionTitle}>Cambiar contraseña</Text>
          <PasswordField
            value={currentPassword}
            onChangeText={setCurrentPassword}
            placeholder="Contraseña actual"
            visible={showCurrentPassword}
            onToggleVisible={() => setShowCurrentPassword((v) => !v)}
            toggleLabel={showCurrentPassword ? "Ocultar contraseña actual" : "Mostrar contraseña actual"}
          />
          <View style={styles.passwordAnchor}>
            <PasswordStrengthPanel password={newPassword} visible={newPasswordFocused} />
            <PasswordField
              value={newPassword}
              onChangeText={setNewPassword}
              placeholder="Nueva contraseña"
              visible={showNewPassword}
              onToggleVisible={() => setShowNewPassword((v) => !v)}
              toggleLabel={showNewPassword ? "Ocultar nueva contraseña" : "Mostrar nueva contraseña"}
              hasError={Boolean(newPasswordError)}
              onFocus={() => setNewPasswordFocused(true)}
              onBlur={() => {
                setNewPasswordFocused(false);
                setPasswordTouched((prev) => ({ ...prev, new: true }));
              }}
            />
          </View>
          <FieldError message={newPasswordError} />
          <PasswordField
            value={confirmPassword}
            onChangeText={setConfirmPassword}
            placeholder="Confirmar nueva contraseña"
            visible={showConfirmPassword}
            onToggleVisible={() => setShowConfirmPassword((v) => !v)}
            toggleLabel={showConfirmPassword ? "Ocultar confirmación" : "Mostrar confirmación"}
            hasError={Boolean(confirmPasswordError)}
            onBlur={() => setPasswordTouched((prev) => ({ ...prev, confirm: true }))}
          />
          <FieldError message={confirmPasswordError} />
          <View style={styles.actions}>
            <OutlineButton title="Cancelar" onPress={() => void closePanel()} />
            <PrimaryButton title={busy ? "Guardando…" : "Actualizar"} onPress={() => void savePassword()} disabled={busy} />
          </View>
        </Card>
      ) : null}

      {panel === "invite" ? (
        <Card>
          <Text style={styles.sectionTitle}>Invitar técnico</Text>
          <Text style={styles.help}>
            Crea una cuenta de técnico. El cliente se registra desde Clientes. El correo no lo podrá cambiar.
          </Text>
          <Pressable onPress={() => void pickInvitePhoto()} disabled={busy} style={styles.inviteAvatarWrap}>
            {invitePhotoPreview ? (
              <Image source={{ uri: invitePhotoPreview }} style={styles.inviteAvatar} />
            ) : (
              <View style={[styles.inviteAvatar, styles.inviteAvatarFallback]}>
                <Icon name="add-a-photo" size={28} color={stitch.secondary} />
              </View>
            )}
            <Text style={styles.inviteAvatarHint}>{invitePhotoPreview ? "Cambiar foto" : "Tomar o subir foto"}</Text>
          </Pressable>
          <Text style={styles.fieldLabel}>Nombre</Text>
          <TextInput
            placeholder="Nombre"
            placeholderTextColor={stitch.secondary}
            value={inviteFirstName}
            onChangeText={setInviteFirstName}
            autoCapitalize="words"
            style={styles.input}
          />
          <Text style={styles.fieldLabel}>Apellido</Text>
          <TextInput
            placeholder="Apellido"
            placeholderTextColor={stitch.secondary}
            value={inviteLastName}
            onChangeText={setInviteLastName}
            autoCapitalize="words"
            style={styles.input}
          />
          <Text style={styles.fieldLabel}>Correo</Text>
          <TextInput
            autoCapitalize="none"
            keyboardType="email-address"
            placeholder="correo@ejemplo.com"
            placeholderTextColor={stitch.secondary}
            value={inviteEmail}
            onChangeText={setInviteEmail}
            style={styles.input}
          />
          <PhoneField
            countryId={invitePhoneCountryId}
            national={invitePhoneNational}
            onCountryChange={setInvitePhoneCountryId}
            onNationalChange={setInvitePhoneNational}
          />
          <View style={styles.actions}>
            <OutlineButton title="Cerrar" onPress={() => void closePanel()} />
            <PrimaryButton title={busy ? "Enviando…" : "Invitar"} onPress={() => void sendInvite()} disabled={busy} />
          </View>
        </Card>
      ) : null}

      {panel === "signature" && allowSignature ? (
        <Card>
          <Text style={styles.sectionTitle}>Firma del técnico</Text>
          <Text style={styles.help}>
            Esta firma se usa en los informes. Si aún no la tienes, guárdala antes de cerrar un servicio.
          </Text>
          {me?.signatureKey ? (
            <Image
              source={{ uri: mediaObjectUrl(me.signatureKey) }}
              style={styles.signaturePreview}
              resizeMode="contain"
            />
          ) : (
            <Text style={styles.help}>Aún no hay firma guardada.</Text>
          )}
          <SignaturePad onChange={setSignaturePng} />
          <View style={styles.actions}>
            <OutlineButton title="Cancelar" onPress={() => void closePanel()} />
            <PrimaryButton
              title={busy ? "Guardando…" : me?.signatureKey ? "Reemplazar firma" : "Guardar firma"}
              onPress={() => void saveSignature()}
              disabled={busy || !signaturePng}
            />
          </View>
        </Card>
      ) : null}

      {panel === "team" && allowInvite ? <OfficeTeamPanel onCancel={() => void closePanel()} /> : null}

      {panel === "terms" && allowOrgHq ? <OfficeTermsPanel onCancel={() => void closePanel()} /> : null}

      {panel === "none" ? (
        <>
          <Card style={styles.menuCard}>
            <Text style={styles.cardLabel}>Cuenta</Text>
            <ProfileRow icon="badge" label="Editar información" onPress={openEdit} />
            <View style={[styles.row, styles.rowBorder]}>
              <View style={styles.rowIcon}>
                <Icon name="notifications" size={20} color={stitch.primary} />
              </View>
              <Text style={styles.rowLabel}>Notificaciones</Text>
              <Text style={styles.rowValue}>{me?.notificationsEnabled ? "ON" : "OFF"}</Text>
              <Switch
                value={Boolean(me?.notificationsEnabled)}
                onValueChange={(value) => void toggleNotifications(value)}
                disabled={busy || !me}
                trackColor={{ false: stitch.surfaceContainerHigh, true: stitch.primaryContainer }}
                thumbColor={stitch.onPrimary}
              />
            </View>
            {allowSignature ? (
              <ProfileRow
                icon="gesture"
                label={me?.signatureKey ? "Cambiar firma" : "Guardar firma"}
                value={me?.signatureKey ? "Lista" : "Falta"}
                onPress={() => {
                  setSignaturePng(null);
                  setPanel("signature");
                  setError("");
                }}
              />
            ) : null}
            <ProfileRow icon="email" label="Cambiar correo" onPress={() => setPanel("email")} />
            <ProfileRow icon="lock" label="Cambiar contraseña" onPress={() => setPanel("password")} last />
          </Card>

          {allowInvite ? (
            <Card style={styles.menuCard}>
              <Text style={styles.cardLabel}>Equipo</Text>
              <ProfileRow
                icon="groups"
                label="Equipo TecnoQuito"
                onPress={() => {
                  setError("");
                  setPanel("team");
                }}
              />
              <ProfileRow
                icon="person-add"
                label="Invitar técnico"
                onPress={() => setPanel("invite")}
                last={!allowOrgHq}
              />
              {allowOrgHq ? (
                <ProfileRow
                  icon="description"
                  label="Términos y condiciones"
                  onPress={() => {
                    setError("");
                    setPanel("terms");
                  }}
                  last
                />
              ) : null}
            </Card>
          ) : null}

          {showCompany && me?.company ? (
            <Card>
              <Text style={styles.cardLabel}>Empresa</Text>
              <Text style={styles.name}>{me.company.name}</Text>
              {me.company.ruc ? <Text style={styles.meta}>RUC / cédula: {me.company.ruc}</Text> : null}
            </Card>
          ) : null}

          {footer}
        </>
      ) : null}

      {error ? <Text style={styles.error}>{error}</Text> : null}

      {panel === "none" ? (
        <OutlineButton title="Cerrar sesión" onPress={() => void logout()} />
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  screenContent: { paddingTop: 0 },
  headerBlock: {
    alignItems: "center",
    gap: 8,
    paddingTop: space.lg,
    paddingBottom: space.md,
    position: "relative",
    overflow: "hidden",
    marginHorizontal: -space.md,
    paddingHorizontal: space.md,
  },
  wave: {
    position: "absolute",
    top: 0,
    left: -72,
    right: -72,
    height: 168,
    borderBottomLeftRadius: 220,
    borderBottomRightRadius: 220,
    backgroundColor: stitch.surfaceContainer,
    zIndex: 0,
    ...(Platform.OS === "web"
      ? ({
          backgroundImage:
            "linear-gradient(180deg, #e4e4e4 0%, #ececec 42%, rgba(249,249,249,0.35) 78%, rgba(249,249,249,0) 100%)",
        } as object)
      : {}),
  },
  avatarWrap: { width: 112, height: 112, marginBottom: 4, zIndex: 1 },
  avatarImage: {
    width: 112,
    height: 112,
    borderRadius: 56,
    backgroundColor: stitch.surfaceContainerHigh,
  },
  avatarFallback: {
    width: 112,
    height: 112,
    borderRadius: 56,
    backgroundColor: stitch.surfaceContainerHigh,
    alignItems: "center",
    justifyContent: "center",
  },
  editBadge: {
    position: "absolute",
    right: 2,
    bottom: 2,
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: stitch.surfaceContainerLowest,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: stitch.surfaceContainerHigh,
    ...cardShadow,
  },
  name: { ...type.headlineMd, color: stitch.onSurface, textAlign: "center", zIndex: 1 },
  meta: { ...type.bodyMd, color: stitch.secondary, textAlign: "center", zIndex: 1 },
  roleWrap: { marginTop: 4, alignItems: "center", zIndex: 1 },
  menuCard: { paddingVertical: 8, gap: 0 },
  cardLabel: { ...type.labelSm, color: stitch.secondary, textTransform: "uppercase", marginBottom: 4 },
  sectionTitle: { ...type.headlineMd, color: stitch.onSurface },
  fieldLabel: { ...type.labelSm, color: stitch.secondary, letterSpacing: 0.2, marginTop: 4 },
  help: { ...type.bodyMd, color: stitch.secondary },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 14,
    minHeight: 52,
  },
  rowBorder: { borderBottomWidth: 1, borderBottomColor: stitch.surfaceContainer },
  rowPressed: { opacity: 0.85 },
  rowIcon: {
    width: 36,
    height: 36,
    borderRadius: radius.md,
    backgroundColor: stitch.surfaceContainerLow,
    alignItems: "center",
    justifyContent: "center",
  },
  rowLabel: { ...type.bodyMd, color: stitch.onSurface, flex: 1 },
  rowValue: { ...type.labelMd, color: stitch.secondary },
  input: {
    backgroundColor: "#fff",
    borderWidth: 1,
    borderColor: "rgba(183,0,12,0.14)",
    borderRadius: 12,
    paddingVertical: 15,
    paddingHorizontal: 16,
    fontSize: 16,
    color: stitch.onSurface,
  },
  hqBlock: { gap: space.sm, marginTop: 8, paddingTop: 8, borderTopWidth: 1, borderTopColor: stitch.surfaceContainer },
  hqMultiline: { minHeight: 72, textAlignVertical: "top" },
  actions: { gap: space.sm, marginTop: 4 },
  inviteAvatarWrap: { alignItems: "center", gap: 8, marginVertical: 8 },
  inviteAvatar: {
    width: 96,
    height: 96,
    borderRadius: 48,
    backgroundColor: stitch.surfaceContainerHigh,
  },
  inviteAvatarFallback: { alignItems: "center", justifyContent: "center" },
  inviteAvatarHint: { ...type.labelMd, color: stitch.secondary },
  signaturePreview: {
    width: "100%",
    height: 96,
    borderRadius: radius.md,
    backgroundColor: stitch.surfaceContainerHigh,
    borderWidth: 1,
    borderColor: stitch.outlineVariant,
  },
  passwordAnchor: { width: "100%", position: "relative", zIndex: 50 },
  error: { ...type.bodyMd, color: stitch.error },
});
