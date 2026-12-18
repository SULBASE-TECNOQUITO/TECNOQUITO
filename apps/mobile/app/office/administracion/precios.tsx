import { Fragment, useEffect, useState } from "react";
import { router } from "expo-router";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { loadGeo, loadServicePrices, saveServicePrices, type GeoCanton, type GeoProvince, type ServicePrices } from "../../../src/api";
import { Icon, PrimaryButton, Screen } from "../../../src/chrome";
import { readToken } from "../../../src/session";
import { SentSuccessOverlay } from "../../../src/sent-success";
import { stitch, type } from "../../../src/theme";

type DraftRate = { enabled: boolean; price: string };
const normalize = (value: string) =>
  value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
const validPrice = /^\d{1,6}(\.\d{1,2})?$/;
const returnToAdministration = () => router.dismissTo("/office/administracion");

function Check({ label, checked, onPress }: { label: string; checked: boolean; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="checkbox" accessibilityLabel={label} accessibilityState={{ checked }}
      onPress={onPress} style={styles.check}>
      <Icon name={checked ? "check-box" : "check-box-outline-blank"} size={24}
        color={checked ? stitch.primary : stitch.secondary} />
    </Pressable>
  );
}

export default function AdminServicePrices() {
  const [geo, setGeo] = useState<{ provinces: GeoProvince[]; cantons: GeoCanton[] } | null>(null);
  const [enabled, setEnabled] = useState(false);
  const [rates, setRates] = useState<Record<string, DraftRate>>({});
  const [search, setSearch] = useState("");
  const [expanded, setExpanded] = useState("");
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    void (async () => {
      const token = await readToken();
      if (!token) throw new Error("Sesión no válida");
      const [locations, settings] = await Promise.all([loadGeo(token), loadServicePrices(token)]);
      if (!active) return;
      const initial: Record<string, DraftRate> = {};
      for (const group of ["provinces", "cantons"] as const) {
        for (const [id, rate] of Object.entries(settings[group])) {
          initial[`${group}:${id}`] = {
            enabled: rate.enabled,
            price: rate.cents === null ? "" : (rate.cents / 100).toFixed(2),
          };
        }
      }
      setRates(initial);
      setEnabled(settings.enabled);
      setGeo(locations);
    })().catch((err: Error) => { if (active) setError(err.message); });
    return () => { active = false; };
  }, []);

  async function save() {
    setBusy(true);
    setError("");
    try {
      const token = await readToken();
      if (!token) throw new Error("Sesión no válida");
      const settings: ServicePrices = { enabled, provinces: {}, cantons: {} };
      for (const group of ["provinces", "cantons"] as const) {
        for (const { id, name } of geo?.[group] ?? []) {
          const rate = rates[`${group}:${id}`];
          if (!rate) continue;
          const price = rate.price.trim().replace(",", ".");
          if (price && !validPrice.test(price)) {
            throw new Error(`Escribe un precio válido para ${name}.`);
          }
          const [dollars, decimals = ""] = price.split(".");
          settings[group][id] = { enabled: rate.enabled, cents: price ? Number(dollars) * 100 + Number(decimals.padEnd(2, "0")) : null };
        }
      }
      await saveServicePrices(token, settings);
      setSaved(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudieron guardar los precios.");
    } finally {
      setBusy(false);
    }
  }

  function row(group: "provinces" | "cantons", id: string, name: string) {
    const province = group === "provinces";
    const key = `${group}:${id}`;
    const rate = rates[key] ?? { enabled: !province, price: "" };
    function update(patch: Partial<DraftRate>) {
      setRates((current) => ({ ...current, [key]: { ...(current[key] ?? rate), ...patch } }));
    }
    return (
      <View key={id} style={[styles.row, !province && styles.child]}>
        {province ? (
          <Pressable accessibilityRole="button" accessibilityState={{ expanded: expanded === id }}
            style={styles.name} onPress={() => setExpanded(expanded === id ? "" : id)}>
            <Icon name={expanded === id ? "expand-less" : "expand-more"} size={22} color={stitch.secondary} />
            <Text style={styles.province}>{name}</Text>
          </Pressable>
        ) : <Text style={styles.name}>{name}</Text>}
        <TextInput accessibilityLabel={`Precio en dólares para ${name}`} style={styles.price}
          keyboardType="decimal-pad" maxLength={9} editable={!busy} value={rate.price}
          placeholder={province ? "0.00" : "Heredar"} onChangeText={(price) => update({ price })}
          onBlur={() => {
            const price = rate.price.trim().replace(",", ".");
            if (validPrice.test(price)) update({ price: Number(price).toFixed(2) });
          }} />
        <Check label={`Mostrar precio en ${name}`} checked={rate.enabled}
          onPress={() => { if (!busy) update({ enabled: !rate.enabled }); }} />
      </View>
    );
  }

  const query = normalize(search.trim());
  if (saved) return <SentSuccessOverlay title="Precios guardados" onDone={returnToAdministration} />;

  return (
    <Screen>
      <Pressable accessibilityRole="button" onPress={() => router.navigate("/office/administracion")} style={styles.back}>
        <Icon name="arrow-back" size={20} color={stitch.secondary} />
        <Text style={styles.secondary}>Administración</Text>
      </Pressable>
      <Text style={styles.title}>Precios de servicio técnico</Text>
      {geo ? (
        <>
          <View style={[styles.table, styles.row]}>
            <Text style={styles.name}>Mostrar precios de referencia</Text>
            <Check label="Mostrar precios de referencia" checked={enabled}
              onPress={() => { if (!busy) setEnabled(!enabled); }} />
          </View>
          <View style={[styles.table, styles.row]}>
            <Icon name="search" size={20} color={stitch.secondary} />
            <TextInput accessibilityLabel="Buscar provincia o cantón" placeholder="Buscar provincia o cantón"
              style={styles.name} value={search} onChangeText={setSearch} />
          </View>
          <View style={styles.table}>
            <View style={[styles.row, styles.header]}>
              <Text style={[styles.name, styles.secondary]}>PROVINCIA / CANTÓN</Text>
              <Text style={[styles.secondary, styles.priceColumn]}>USD</Text>
              <Text style={[styles.secondary, styles.checkColumn]}>VISIBLE</Text>
            </View>
            {geo.provinces.map((province) => {
              const match = normalize(province.name).includes(query);
              const cantons = geo.cantons.filter((canton) =>
                canton.province_id === province.id && (match || normalize(canton.name).includes(query)));
              if (!match && !cantons.length) return null;
              return (
                <Fragment key={province.id}>
                  {row("provinces", province.id, province.name)}
                  {(expanded === province.id || Boolean(query)) &&
                    cantons.map((canton) => row("cantons", canton.id, canton.name))}
                </Fragment>
              );
            })}
          </View>
          <PrimaryButton title={busy ? "Guardando…" : "Guardar precios"} disabled={busy} onPress={() => void save()} />
        </>
      ) : !error ? <Text>Cargando precios…</Text> : null}
      {error ? <Text accessibilityLiveRegion="polite" style={{ color: stitch.error }}>{error}</Text> : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  back: { flexDirection: "row", alignItems: "center", gap: 8 },
  title: { ...type.headlineLg, color: stitch.onSurface },
  secondary: { ...type.labelMd, color: stitch.secondary },
  table: { backgroundColor: stitch.surfaceContainerLowest, borderWidth: 1, borderColor: stitch.surfaceContainerHigh, borderRadius: 16, overflow: "hidden" },
  row: { flexDirection: "row", alignItems: "center", gap: 12, padding: 12, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: stitch.surfaceContainerHigh },
  header: { backgroundColor: stitch.surfaceContainerHigh },
  child: { paddingLeft: 28 },
  name: { flex: 1, flexDirection: "row", alignItems: "center", gap: 6, color: stitch.onSurface },
  province: { ...type.labelMd, color: stitch.onSurface, flexShrink: 1 },
  priceColumn: { width: 78, textAlign: "center" },
  checkColumn: { width: 48, textAlign: "center" },
  price: { width: 78, minHeight: 36, borderWidth: 1, borderColor: stitch.surfaceContainerHigh, borderRadius: 8, paddingHorizontal: 8, color: stitch.onSurface, textAlign: "center" },
  check: { width: 48, minHeight: 44, alignItems: "center", justifyContent: "center" },
});
