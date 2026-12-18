import { useEffect, useState } from "react";
import { Image, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { inviteUser, setUserImage, uploadProfileImage } from "./api";
import { Card, Icon, OutlineButton, PrimaryButton } from "./chrome";
import {
  DEFAULT_PHONE_COUNTRY_ID,
  formatE164,
  joinPersonName,
  validateNationalPhone,
} from "./phone-countries";
import { PhoneField } from "./phone-field";
import { pickPhoto as selectPhoto, photoPreviewUri, releasePhotoPreview, type PickedPhoto } from "./pick-media";
import { readToken } from "./session";
import { SentSuccessOverlay } from "./sent-success";
import { space, stitch, type } from "./theme";

export function OfficeInviteTechnician({ onCancel }: { onCancel: () => void }) {
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [email, setEmail] = useState("");
  const [phoneCountryId, setPhoneCountryId] = useState(DEFAULT_PHONE_COUNTRY_ID);
  const [phoneNational, setPhoneNational] = useState("");
  const [photoFile, setPhotoFile] = useState<PickedPhoto | null>(null);
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [sent, setSent] = useState(false);

  useEffect(() => () => releasePhotoPreview(photoPreview), [photoPreview]);

  async function pickPhoto() {
    setError("");
    try {
      const photo = await selectPhoto();
      if (!photo) return;
      setPhotoFile(photo);
      setPhotoPreview(photoPreviewUri(photo));
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo seleccionar la foto");
    }
  }

  async function submit() {
    const token = await readToken();
    if (!token) return;
    if (!firstName.trim() || !lastName.trim()) {
      setError("Ingresa nombre y apellido del técnico");
      return;
    }
    if (!email.trim().includes("@")) {
      setError("Correo inválido");
      return;
    }
    const phoneError = validateNationalPhone(phoneCountryId, phoneNational);
    if (phoneError) {
      setError(phoneError);
      return;
    }
    const e164 = formatE164(phoneCountryId, phoneNational);
    if (!e164) {
      setError("Teléfono no válido");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const created = await inviteUser(token, {
        name: joinPersonName(firstName, lastName),
        email: email.trim(),
        phone: e164,
      });
      if (photoFile) {
        const key = await uploadProfileImage(token, created.id, photoFile.file, photoFile.contentType);
        await setUserImage(token, created.id, key);
      }
      setSent(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo invitar");
    } finally {
      setBusy(false);
    }
  }

  if (sent) {
    return (
      <SentSuccessOverlay
        title="Invitación enviada"
        subtitle="El técnico recibió un correo para activar su cuenta."
        onDone={onCancel}
      />
    );
  }

  return (
    <Card>
      <Text style={styles.sectionTitle}>Invitar técnico</Text>

      <Pressable onPress={() => void pickPhoto()} disabled={busy} style={styles.inviteAvatarWrap}>
        {photoPreview ? (
          <Image source={{ uri: photoPreview }} style={styles.inviteAvatar} />
        ) : (
          <View style={[styles.inviteAvatar, styles.inviteAvatarFallback]}>
            <Icon name="add-a-photo" size={28} color={stitch.secondary} />
          </View>
        )}
        <Text style={styles.inviteAvatarHint}>{photoPreview ? "Cambiar foto" : "Tomar o subir foto"}</Text>
      </Pressable>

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
      <Text style={styles.fieldLabel}>Correo</Text>
      <TextInput
        autoCapitalize="none"
        keyboardType="email-address"
        placeholder="correo@ejemplo.com"
        placeholderTextColor={stitch.secondary}
        value={email}
        onChangeText={setEmail}
        style={styles.input}
      />
      <PhoneField
        countryId={phoneCountryId}
        national={phoneNational}
        onCountryChange={setPhoneCountryId}
        onNationalChange={setPhoneNational}
      />

      {error ? <Text style={styles.error}>{error}</Text> : null}

      <View style={styles.actions}>
        <OutlineButton title="Cancelar" onPress={onCancel} />
        <PrimaryButton title={busy ? "Enviando…" : "Invitar"} onPress={() => void submit()} disabled={busy} />
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  sectionTitle: { ...type.headlineMd, color: stitch.onSurface },
  fieldLabel: { ...type.labelSm, color: stitch.secondary, letterSpacing: 0.2, marginTop: 4 },
  inviteAvatarWrap: { alignItems: "center", gap: 8, marginVertical: 8 },
  inviteAvatar: {
    width: 96,
    height: 96,
    borderRadius: 48,
    backgroundColor: stitch.surfaceContainerHigh,
  },
  inviteAvatarFallback: { alignItems: "center", justifyContent: "center" },
  inviteAvatarHint: { ...type.labelMd, color: stitch.secondary },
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
  actions: { gap: space.sm, marginTop: 4 },
  error: { ...type.bodyMd, color: stitch.error, marginTop: 4 },
});
