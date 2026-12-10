import { useCallback, useMemo, useState } from "react";
import { ActivityIndicator, Image, Pressable, Text, TextInput, View, StyleSheet } from "react-native";
import { router, useFocusEffect } from "expo-router";
import { createCompany, loadCompanies, mediaObjectUrl, type CompanyListItem } from "../../../src/api";
import { Card, EmptyBanner, Icon, PrimaryButton, Screen } from "../../../src/chrome";
import {
  DEFAULT_PHONE_COUNTRY_ID,
  formatE164,
  joinPersonName,
  validateNationalPhone,
} from "../../../src/phone-countries";
import { PhoneField } from "../../../src/phone-field";
import { SentSuccessOverlay } from "../../../src/sent-success";
import { readToken } from "../../../src/session";
import { cardShadow, radius, space, stitch, type } from "../../../src/theme";

type Tab = "buscar" | "registrar";
type PersonType = "natural" | "juridica";

const PAGE_SIZE = 20;

function formatRegisteredAt(iso: string) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat("es-CO", {
    timeZone: "America/Bogota",
    month: "short",
    year: "numeric",
  }).format(date);
}

function digitsOnly(value: string) {
  return value.replace(/\D/g, "");
}

function PersonAvatar({ imageKey, size = 40 }: { imageKey?: string | null; size?: number }) {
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
      <Icon name="person" size={Math.round(size * 0.55)} color={stitch.secondary} />
    </View>
  );
}

export default function Clientes() {
  const [tab, setTab] = useState<Tab>("buscar");
  const [rows, setRows] = useState<CompanyListItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(0);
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

  const reload = useCallback(async () => {
    const token = await readToken();
    if (!token) {
      setLoading(false);
      return;
    }
    setError("");
    try {
      setRows((await loadCompanies(token)).items);
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo cargar");
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void reload();
    }, [reload]),
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const digits = digitsOnly(query);
    const list = [...rows].sort((a, b) => a.name.localeCompare(b.name, "es"));
    if (!q && !digits) return list;
    return list.filter((row) => {
      const byName = row.name.toLowerCase().includes(q);
      const byContact = (row.contact_name ?? "").toLowerCase().includes(q);
      const byRuc = (row.ruc ?? "").toLowerCase().includes(q) || (digits && (row.ruc ?? "").includes(digits));
      return byName || byContact || byRuc;
    });
  }, [rows, query]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, pageCount - 1);
  const visible = useMemo(() => {
    const start = safePage * PAGE_SIZE;
    return filtered.slice(start, start + PAGE_SIZE);
  }, [filtered, safePage]);

  function onQueryChange(value: string) {
    setQuery(value);
    setPage(0);
  }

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
      setQuery(created.name);
      await reload();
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
      <Text style={styles.sub}>{rows.length} clientes registrados</Text>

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
        <>
          <View style={styles.search}>
            <Icon name="search" size={18} color={stitch.secondary} />
            <TextInput
              value={query}
              onChangeText={onQueryChange}
              placeholder="Buscar por nombre o RUC/cédula"
              placeholderTextColor={stitch.secondary}
              style={styles.searchInput}
            />
          </View>
          {loading && rows.length === 0 ? (
            <View style={{ paddingVertical: 40, alignItems: "center" }}>
              <ActivityIndicator size="large" color={stitch.primary} />
            </View>
          ) : rows.length === 0 && !error ? (
            <EmptyBanner message="Aún no hay empresas" icon="groups" />
          ) : null}
          {rows.length > 0 ? (
            <>
              <View style={styles.table}>
                <View style={styles.head}>
                  <Text style={[styles.headCell, styles.colClient]}>Cliente</Text>
                  <Text style={[styles.headCell, styles.colDate]}>Registro</Text>
                </View>
                {filtered.length === 0 ? (
                  <Text style={styles.emptyFilter}>Sin coincidencias</Text>
                ) : (
                  visible.map((row) => (
                    <Pressable
                      key={row.id}
                      onPress={() => router.push(`/office/clientes/${row.id}`)}
                      style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
                    >
                      <View style={[styles.cell, styles.colClient]}>
                        <PersonAvatar imageKey={row.contact_image} />
                        <View style={styles.nameWrap}>
                          <Text style={styles.name} numberOfLines={1}>
                            {row.name}
                          </Text>
                          {row.contact_name && row.contact_name !== row.name ? (
                            <Text style={styles.subName} numberOfLines={1}>
                              {row.contact_name}
                            </Text>
                          ) : null}
                        </View>
                      </View>
                      <Text style={[styles.cellText, styles.colDate]} numberOfLines={1}>
                        {formatRegisteredAt(row.created_at)}
                      </Text>
                    </Pressable>
                  ))
                )}
              </View>
              {filtered.length > PAGE_SIZE ? (
                <View style={styles.pager}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Página anterior"
                    disabled={safePage <= 0}
                    onPress={() => setPage((prev) => Math.max(0, Math.min(prev, pageCount - 1) - 1))}
                    style={({ pressed }) => [
                      styles.pageBtn,
                      safePage <= 0 && styles.pageBtnDisabled,
                      pressed && safePage > 0 && { opacity: 0.75 },
                    ]}
                  >
                    <Icon name="chevron-left" size={22} color={stitch.onSurface} />
                  </Pressable>
                  <Text style={styles.pageLabel}>
                    {safePage + 1} / {pageCount}
                  </Text>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Página siguiente"
                    disabled={safePage >= pageCount - 1}
                    onPress={() => setPage((prev) => Math.min(pageCount - 1, Math.min(prev, pageCount - 1) + 1))}
                    style={({ pressed }) => [
                      styles.pageBtn,
                      safePage >= pageCount - 1 && styles.pageBtnDisabled,
                      pressed && safePage < pageCount - 1 && { opacity: 0.75 },
                    ]}
                  >
                    <Icon name="chevron-right" size={22} color={stitch.onSurface} />
                  </Pressable>
                </View>
              ) : null}
            </>
          ) : null}
        </>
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
  search: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: stitch.surfaceContainerLowest,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: stitch.surfaceContainerHigh,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  searchInput: { flex: 1, ...type.bodyMd, color: stitch.onSurface, outlineStyle: "none" } as never,
  error: { color: stitch.primary, fontWeight: "600" },
  ok: { color: stitch.successText, fontWeight: "600" },
  table: {
    backgroundColor: stitch.surfaceContainerLowest,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: stitch.surfaceContainerHigh,
    overflow: "hidden",
    ...cardShadow,
  },
  head: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 14,
    paddingVertical: 12,
    backgroundColor: stitch.surfaceContainerLow,
    borderBottomWidth: 1,
    borderBottomColor: stitch.surfaceContainerHigh,
    gap: 8,
  },
  headCell: { ...type.labelSm, color: stitch.secondary, textTransform: "uppercase" },
  row: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: stitch.surfaceContainer,
    gap: 8,
  },
  rowPressed: { backgroundColor: stitch.surfaceContainerLow },
  cell: { flexDirection: "row", alignItems: "center", gap: 10 },
  cellText: { ...type.bodyMd, color: stitch.onSurface },
  colClient: { flex: 1, minWidth: 0 },
  colDate: { flex: 0.45, minWidth: 0, textAlign: "right" as const },
  nameWrap: { flex: 1, minWidth: 0, gap: 2 },
  name: { ...type.labelMd, color: stitch.onSurface, fontWeight: "700" },
  subName: { ...type.labelSm, color: stitch.secondary, letterSpacing: 0 },
  emptyFilter: { ...type.bodyMd, color: stitch.secondary, padding: space.md, textAlign: "center" },
  pager: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 16,
    paddingVertical: 4,
  },
  pageBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: stitch.surfaceContainerLowest,
    borderWidth: 1,
    borderColor: stitch.surfaceContainerHigh,
  },
  pageBtnDisabled: { opacity: 0.35 },
  pageLabel: { ...type.labelMd, color: stitch.onSurface, fontWeight: "700", minWidth: 64, textAlign: "center" },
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
