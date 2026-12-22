import { useEffect, useMemo, useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { router } from "expo-router";
import {
  createMyCompany,
  homeFor,
  loadGeo,
  loadMe,
  postAuthRoute,
  type GeoCanton,
  type GeoProvince,
  type Me,
} from "../src/api";
import { Card, OutlineButton, PrimaryButton, Screen } from "../src/chrome";
import { FieldError } from "../src/password-rules";
import { clearToken, readToken } from "../src/session";
import { radius, space, stitch } from "../src/theme";

export default function SetupCompany() {
  const [me, setMe] = useState<Me | null>(null);
  const [companyType, setCompanyType] = useState<"natural" | "juridica">("natural");
  const [name, setName] = useState("");
  const [ruc, setRuc] = useState("");
  const [provinces, setProvinces] = useState<GeoProvince[]>([]);
  const [cantons, setCantons] = useState<GeoCanton[]>([]);
  const [provinceId, setProvinceId] = useState("");
  const [cantonId, setCantonId] = useState("");
  const [address, setAddress] = useState("");
  const [locationLabel, setLocationLabel] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const token = await readToken();
        if (!token) {
          router.replace("/");
          return;
        }
        const [profile, geo] = await Promise.all([loadMe(token), loadGeo(token)]);
        if (cancelled) return;
        const nextRoute = postAuthRoute(profile, profile.role);
        if (nextRoute !== "/setup-company") {
          router.replace(nextRoute as "/");
          return;
        }
        setMe(profile);
        setName(profile.name ?? "");
        setProvinces(geo.provinces);
        setCantons(geo.cantons);
        const firstProv = geo.provinces[0]?.id ?? "";
        setProvinceId(firstProv);
        const firstCanton = geo.cantons.find((c) => c.province_id === firstProv)?.id ?? "";
        setCantonId(firstCanton);
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : "No se pudieron cargar los datos");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const filteredCantons = useMemo(
    () => cantons.filter((c) => c.province_id === provinceId),
    [cantons, provinceId],
  );

  function selectType(next: "natural" | "juridica") {
    setCompanyType(next);
    setError("");
    if (next === "natural" && !name.trim() && me?.name) {
      setName(me.name);
    }
    if (next === "juridica" && me?.name && name.trim() === me.name.trim()) {
      setName("");
    }
  }

  function selectProvince(id: string) {
    setProvinceId(id);
    const first = cantons.find((c) => c.province_id === id)?.id ?? "";
    setCantonId(first);
  }

  const rucDigits = ruc.replace(/\D/g, "");
  const nameErr =
    submitted && name.trim().length < 2
      ? companyType === "natural"
        ? "Escribe tu nombre completo."
        : "Escribe la razón social o nombre de la empresa."
      : null;
  const rucErr =
    submitted &&
    (companyType === "natural" ? rucDigits.length !== 10 && rucDigits.length !== 13 : rucDigits.length !== 13)
      ? companyType === "natural"
        ? "Ingresa una cédula (10 dígitos) o RUC (13 dígitos)."
        : "Ingresa un RUC válido (13 dígitos)."
      : null;
  const addressErr = submitted && address.trim().length < 4 ? "Escribe la dirección principal." : null;
  const geoErr = submitted && (!provinceId || !cantonId) ? "Selecciona provincia y cantón." : null;

  async function submit() {
    if (!me || busy || loading) return;
    setError("");
    setSubmitted(true);
    const validRuc =
      companyType === "natural" ? rucDigits.length === 10 || rucDigits.length === 13 : rucDigits.length === 13;
    if (name.trim().length < 2 || !validRuc || address.trim().length < 4 || !provinceId || !cantonId) {
      return;
    }

    setBusy(true);
    try {
      const token = await readToken();
      if (!token) {
        router.replace("/");
        return;
      }
      await createMyCompany(token, {
        companyType,
        name: name.trim(),
        ruc: rucDigits,
        provinceId,
        cantonId,
        address: address.trim(),
        locationLabel: locationLabel.trim() || undefined,
      });
      router.replace(homeFor(me.role) as "/");
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo guardar tu ficha");
    } finally {
      setBusy(false);
    }
  }

  async function logout() {
    await clearToken();
    router.replace("/");
  }

  return (
    <Screen title="Configura tu cuenta">
      <Card>
        <Text style={styles.subtitle}>
          Indica tus datos para crear tu ficha de cliente y registrar tu dirección principal.
        </Text>

        <View style={styles.segment}>
          <Pressable
            onPress={() => selectType("natural")}
            style={[styles.segmentBtn, companyType === "natural" && styles.segmentBtnActive]}
          >
            <Text style={[styles.segmentText, companyType === "natural" && styles.segmentTextActive]}>
              Persona natural
            </Text>
          </Pressable>
          <Pressable
            onPress={() => selectType("juridica")}
            style={[styles.segmentBtn, companyType === "juridica" && styles.segmentBtnActive]}
          >
            <Text style={[styles.segmentText, companyType === "juridica" && styles.segmentTextActive]}>
              Empresa
            </Text>
          </Pressable>
        </View>

        <Text style={styles.label}>{companyType === "natural" ? "Nombre completo" : "Razón social"}</Text>
        <TextInput
          placeholder={companyType === "natural" ? "Tu nombre completo" : "Nombre de la empresa"}
          placeholderTextColor={stitch.outline}
          value={name}
          onChangeText={setName}
          editable={!loading && !busy}
          style={[styles.input, nameErr && styles.inputError]}
        />
        <FieldError message={nameErr} />

        <Text style={styles.label}>{companyType === "natural" ? "Cédula o RUC" : "RUC"}</Text>
        <TextInput
          keyboardType="number-pad"
          placeholder={companyType === "natural" ? "10 o 13 dígitos" : "13 dígitos"}
          placeholderTextColor={stitch.outline}
          value={ruc}
          onChangeText={(text) => setRuc(text.replace(/\D/g, "").slice(0, 13))}
          editable={!loading && !busy}
          style={[styles.input, rucErr && styles.inputError]}
        />
        <FieldError message={rucErr} />

        <Text style={styles.label}>Provincia</Text>
        <View style={styles.chipWrap}>
          {provinces.map((prov) => {
            const active = prov.id === provinceId;
            return (
              <Pressable
                key={prov.id}
                onPress={() => selectProvince(prov.id)}
                style={[styles.chip, active && styles.chipActive]}
              >
                <Text style={[styles.chipText, active && styles.chipTextActive]}>{prov.name}</Text>
              </Pressable>
            );
          })}
        </View>

        <Text style={styles.label}>Cantón</Text>
        <View style={styles.chipWrap}>
          {filteredCantons.map((canton) => {
            const active = canton.id === cantonId;
            return (
              <Pressable
                key={canton.id}
                onPress={() => setCantonId(canton.id)}
                style={[styles.chip, active && styles.chipActive]}
              >
                <Text style={[styles.chipText, active && styles.chipTextActive]}>{canton.name}</Text>
              </Pressable>
            );
          })}
        </View>
        <FieldError message={geoErr} />

        <Text style={styles.label}>Dirección principal</Text>
        <TextInput
          placeholder="Calle principal, número y referencia"
          placeholderTextColor={stitch.outline}
          value={address}
          onChangeText={setAddress}
          editable={!loading && !busy}
          style={[styles.input, addressErr && styles.inputError]}
        />
        <FieldError message={addressErr} />

        <Text style={styles.label}>Nombre de sede (opcional)</Text>
        <TextInput
          placeholder={companyType === "natural" ? "Ej: Sede única / Principal" : "Ej: Sede única / Matriz"}
          placeholderTextColor={stitch.outline}
          value={locationLabel}
          onChangeText={setLocationLabel}
          editable={!loading && !busy}
          style={styles.input}
        />

        {error ? <Text style={styles.error}>{error}</Text> : null}

        <View style={styles.actions}>
          <PrimaryButton
            title={busy ? "Guardando..." : "Finalizar y entrar"}
            onPress={() => void submit()}
            disabled={loading || busy}
          />
          <OutlineButton title="Cerrar sesión" onPress={() => void logout()} />
        </View>
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  subtitle: {
    fontSize: 14,
    lineHeight: 20,
    color: stitch.secondary,
    marginBottom: space.md,
  },
  segment: {
    flexDirection: "row",
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: stitch.outlineVariant,
    backgroundColor: stitch.surfaceContainerLow,
    padding: 3,
    gap: 4,
    marginBottom: space.md,
  },
  segmentBtn: {
    flex: 1,
    borderRadius: radius.sm,
    paddingVertical: 10,
    alignItems: "center",
  },
  segmentBtnActive: {
    backgroundColor: stitch.primary,
  },
  segmentText: {
    fontSize: 14,
    fontWeight: "600",
    color: stitch.onSurface,
  },
  segmentTextActive: {
    color: "#fff",
  },
  label: {
    fontSize: 13,
    fontWeight: "600",
    color: stitch.onSurface,
    marginBottom: space.xs,
    marginTop: space.sm,
  },
  input: {
    borderWidth: 1,
    borderColor: stitch.outlineVariant,
    borderRadius: radius.md,
    backgroundColor: stitch.surfaceContainerLowest,
    paddingHorizontal: space.md,
    paddingVertical: 14,
    fontSize: 16,
    color: stitch.onSurface,
    marginBottom: space.xs,
  },
  inputError: {
    borderColor: stitch.primary,
    borderWidth: 1.5,
  },
  chipWrap: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginBottom: space.xs,
  },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: stitch.outlineVariant,
    backgroundColor: stitch.surfaceContainerLowest,
  },
  chipActive: {
    borderColor: stitch.primary,
    backgroundColor: stitch.primaryFixed,
  },
  chipText: {
    fontSize: 13,
    fontWeight: "600",
    color: stitch.onSurface,
  },
  chipTextActive: {
    color: stitch.primary,
  },
  error: {
    fontSize: 13.5,
    lineHeight: 19,
    color: stitch.primary,
    marginTop: space.sm,
    fontWeight: "600",
  },
  actions: {
    gap: space.sm,
    marginTop: space.md,
  },
});
