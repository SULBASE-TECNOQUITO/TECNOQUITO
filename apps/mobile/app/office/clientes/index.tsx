import { useCallback, useState } from "react";
import { Pressable, Text, TextInput, View, StyleSheet } from "react-native";
import { router } from "expo-router";
import { createCompany } from "../../../src/api";
import { Card, PrimaryButton, Screen } from "../../../src/chrome";
import { OfficeClientSearch } from "../../../src/office-client-search";
import {
  DEFAULT_PHONE_COUNTRY_ID,
  formatE164,
  joinPersonName,
  validateNationalPhone,
} from "../../../src/phone-countries";
import { PhoneField } from "../../../src/phone-field";
import { SentSuccessOverlay } from "../../../src/sent-success";
import { readToken } from "../../../src/session";
import { cardShadow, radius, stitch, type } from "../../../src/theme";

type Tab = "buscar" | "registrar";
type PersonType = "natural" | "juridica";

function digitsOnly(value: string) {
  return value.replace(/\D/g, "");
}

export default function Clientes() {
  const [tab, setTab] = useState<Tab>("buscar");
  const [searchSeed, setSearchSeed] = useState("");
  const [clientCount, setClientCount] = useState(0);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const [personType, setPersonType] = useState<PersonType | null>(null);
  const [companyName, setCompanyName] = useState("");
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [taxId, setTaxId] = useState("");
  const [email, setEmail] = useState("");
  const [phoneCountryId, setPhoneCountryId] = useState(DEFAULT_PHONE_COUNTRY_ID);
  const [phoneNational, setPhoneNational] = useState("");
  const [sending, setSending] = useState(false);
  const [inviteSent, setInviteSent] = useState(false);

  function resetForm() {
    setPersonType(null);
    setCompanyName("");
    setFirstName("");
    setLastName("");
    setTaxId("");
    setEmail("");
    setPhoneCountryId(DEFAULT_PHONE_COUNTRY_ID);
    setPhoneNational("");
  }

  const finishInviteSent = useCallback(() => {
    setInviteSent(false);
    setTab("buscar");
  }, []);

  async function submit() {
    setMessage("");
    setError("");
    if (!personType) {
      setError("Elige persona natural o jurídica");
      return;
    }
    if (personType === "juridica" && !companyName.trim()) {
      setError("Ingresa la razón social");
      return;
    }
    if (!firstName.trim() || !lastName.trim()) {
      setError(
        personType === "juridica"
          ? "Ingresa nombre y apellido del contacto"
          : "Ingresa nombre y apellido",
      );
      return;
    }
    const personFull = joinPersonName(firstName, lastName);
    const tax = digitsOnly(taxId);
    if (personType === "juridica" && tax.length !== 13) {
      setError("El RUC debe tener 13 dígitos");
      return;
    }
    if (personType === "natural" && tax.length !== 10) {
      setError("La cédula debe tener 10 dígitos");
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

    const token = await readToken();
    if (!token) return;
    setSending(true);
    try {
      const created = await createCompany(token, {
        name: personType === "juridica" ? companyName.trim() : personFull,
        companyType: personType,
        ruc: tax,
        phone: e164,
        email: email.trim(),
        contactName: personFull,
      });
      setMessage(created.message);
      resetForm();
      setSearchSeed(created.name);
      if (created.inviteOk) {
        setInviteSent(true);
      } else {
        setTab("buscar");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo registrar");
    } finally {
      setSending(false);
    }
  }

  if (inviteSent) {
    return (
      <SentSuccessOverlay
        title="Invitación enviada"
        subtitle="El cliente recibió un correo para activar su cuenta."
        onDone={finishInviteSent}
      />
    );
  }

  return (
    <Screen>
      {tab === "buscar" ? <Text style={styles.sub}>{clientCount} clientes registrados</Text> : null}

      <View style={styles.tabs}>
        <Pressable
          onPress={() => setTab("buscar")}
          style={[styles.tab, tab === "buscar" && styles.tabOn]}
        >
          <Text style={[styles.tabText, tab === "buscar" && styles.tabTextOn]}>Buscar</Text>
        </Pressable>
        <Pressable
          onPress={() => setTab("registrar")}
          style={[styles.tab, tab === "registrar" && styles.tabOn]}
        >
          <Text style={[styles.tabText, tab === "registrar" && styles.tabTextOn]}>Registrar</Text>
        </Pressable>
      </View>

      {error ? <Text style={styles.error}>{error}</Text> : null}
      {message ? <Text style={styles.ok}>{message}</Text> : null}

      {tab === "buscar" ? (
        <OfficeClientSearch
          querySeed={searchSeed}
          hideCountLine
          onCountChange={setClientCount}
          onSelect={(id) => router.push(`/office/clientes/${id}`)}
        />
      ) : (
        <Card style={styles.form}>
          <Text style={styles.step}>Tipo de persona</Text>
          <View style={styles.chips}>
            <Pressable
              onPress={() => {
                setPersonType("natural");
                setTaxId("");
                setCompanyName("");
              }}
              style={[styles.chip, personType === "natural" && styles.chipOn]}
            >
              <Text style={[styles.chipText, personType === "natural" && styles.chipTextOn]}>Persona natural</Text>
            </Pressable>
            <Pressable
              onPress={() => {
                setPersonType("juridica");
                setTaxId("");
              }}
              style={[styles.chip, personType === "juridica" && styles.chipOn]}
            >
              <Text style={[styles.chipText, personType === "juridica" && styles.chipTextOn]}>Persona jurídica</Text>
            </Pressable>
          </View>

          {personType ? (
            <>
              {personType === "juridica" ? (
                <>
                  <Text style={styles.label}>Razón social</Text>
                  <TextInput
                    value={companyName}
                    onChangeText={setCompanyName}
                    placeholder="Nombre de la empresa"
                    placeholderTextColor={stitch.secondary}
                    style={styles.input}
                    autoCapitalize="words"
                  />
                </>
              ) : null}
              <Text style={styles.label}>
                {personType === "juridica" ? "Nombre del contacto" : "Nombre"}
              </Text>
              <TextInput
                value={firstName}
                onChangeText={setFirstName}
                placeholder="Nombre"
                placeholderTextColor={stitch.secondary}
                style={styles.input}
                autoCapitalize="words"
              />
              <Text style={styles.label}>
                {personType === "juridica" ? "Apellido del contacto" : "Apellido"}
              </Text>
              <TextInput
                value={lastName}
                onChangeText={setLastName}
                placeholder="Apellido"
                placeholderTextColor={stitch.secondary}
                style={styles.input}
                autoCapitalize="words"
              />
              <Text style={styles.label}>{personType === "juridica" ? "RUC" : "Cédula"}</Text>
              <TextInput
                value={taxId}
                onChangeText={(value) => setTaxId(digitsOnly(value).slice(0, personType === "juridica" ? 13 : 10))}
                placeholder={personType === "juridica" ? "13 dígitos" : "10 dígitos"}
                placeholderTextColor={stitch.secondary}
                keyboardType="number-pad"
                style={styles.input}
              />
              <Text style={styles.label}>Correo</Text>
              <TextInput
                value={email}
                onChangeText={setEmail}
                autoCapitalize="none"
                placeholder="cliente@empresa.com"
                placeholderTextColor={stitch.secondary}
                style={styles.input}
              />
              <PhoneField
                countryId={phoneCountryId}
                national={phoneNational}
                onCountryChange={setPhoneCountryId}
                onNationalChange={setPhoneNational}
              />
              <PrimaryButton
                title={sending ? "Registrando…" : "Registrar cliente"}
                onPress={() => void submit()}
                disabled={sending}
              />
            </>
          ) : null}
        </Card>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  sub: { ...type.bodyMd, color: stitch.secondary },
  tabs: {
    flexDirection: "row",
    backgroundColor: stitch.surfaceContainer,
    borderRadius: radius.full,
    padding: 4,
    gap: 4,
  },
  tab: { flex: 1, paddingVertical: 10, borderRadius: radius.full, alignItems: "center" },
  tabOn: { backgroundColor: stitch.surfaceContainerLowest, ...cardShadow },
  tabText: { ...type.labelMd, color: stitch.secondary },
  tabTextOn: { color: stitch.onSurface, fontWeight: "700" },
  error: { color: stitch.primary, fontWeight: "600" },
  ok: { color: stitch.successText, fontWeight: "600" },
  form: { gap: 10 },
  step: { ...type.labelMd, color: stitch.onSurface },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: {
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: stitch.outlineVariant,
    paddingHorizontal: 14,
    paddingVertical: 8,
    backgroundColor: stitch.surfaceContainerLowest,
  },
  chipOn: { backgroundColor: stitch.errorContainer, borderColor: stitch.primary },
  chipText: { ...type.labelMd, color: stitch.secondary },
  chipTextOn: { color: stitch.primary, fontWeight: "700" },
  label: { ...type.labelSm, color: stitch.secondary, letterSpacing: 0.2 },
  input: {
    backgroundColor: stitch.surfaceContainerLowest,
    borderWidth: 1,
    borderColor: "rgba(183,0,12,0.14)",
    borderRadius: radius.md,
    paddingVertical: 14,
    paddingHorizontal: 14,
    ...type.bodyMd,
    color: stitch.onSurface,
    outlineStyle: "none",
  } as never,
});
