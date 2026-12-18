import { useEffect, useRef, useState } from "react";
import { Pressable, StyleSheet, Text, TextInput } from "react-native";
import { router } from "expo-router";
import { loadOrgHq, saveOrgHq } from "../../src/api";
import { Icon, PrimaryButton, Screen } from "../../src/chrome";
import { LocationPinControls, type LocationPinControlsHandle } from "../../src/location-pin-controls";
import { readToken } from "../../src/session";
import { radius, stitch, type } from "../../src/theme";

export default function OfficeSede() {
  const pinRef = useRef<LocationPinControlsHandle>(null);
  const [label, setLabel] = useState("TECNOQUITO Copiadoras Impresoras RICOH");
  const [address, setAddress] = useState("Av. de la Prensa, 170104 Quito, Ecuador");
  const [latitude, setLatitude] = useState<number | null>(-0.133758);
  const [longitude, setLongitude] = useState<number | null>(-78.494144);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    void (async () => {
      const token = await readToken();
      if (!token) return;
      try {
        const hq = await loadOrgHq(token);
        setLabel(hq.label);
        setAddress(hq.address);
        setLatitude(hq.latitude);
        setLongitude(hq.longitude);
      } catch (err) {
        setError(err instanceof Error ? err.message : "No se pudo cargar la sede");
      } finally {
        setLoaded(true);
      }
    })();
  }, []);

  async function save() {
    setError("");
    const token = await readToken();
    if (!token) return;
    const pin = pinRef.current?.ensureSelected() ?? null;
    const lat = pin?.latitude ?? latitude;
    const lng = pin?.longitude ?? longitude;
    if (!label.trim() || !address.trim()) {
      setError("Completa nombre y dirección");
      return;
    }
    if (lat == null || lng == null || !Number.isFinite(lat) || !Number.isFinite(lng)) {
      setError("Selecciona el punto en el mapa");
      return;
    }
    setSaving(true);
    try {
      const hq = await saveOrgHq(token, {
        label: label.trim(),
        address: address.trim(),
        latitude: lat,
        longitude: lng,
      });
      setLatitude(hq.latitude);
      setLongitude(hq.longitude);
      router.dismissTo("/office/administracion");
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo guardar");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Screen>
      <Pressable accessibilityRole="button" onPress={() => router.navigate("/office/administracion")} style={styles.back}>
        <Icon name="arrow-back" size={20} color={stitch.secondary} />
        <Text style={styles.backText}>Administración</Text>
      </Pressable>
      <Text style={styles.title}>Sede TecnoQuito</Text>

      <Text style={styles.label}>Nombre</Text>
      <TextInput style={styles.input} value={label} onChangeText={setLabel} placeholder="Nombre de la sede" />

      <Text style={styles.label}>Dirección</Text>
      <TextInput
        style={[styles.input, styles.multiline]}
        value={address}
        onChangeText={setAddress}
        placeholder="Dirección"
        multiline
      />

      {loaded ? (
        <LocationPinControls
          ref={pinRef}
          latitude={latitude}
          longitude={longitude}
          showError={Boolean(error && (latitude == null || longitude == null))}
          onChange={(coords) => {
            setLatitude(coords?.latitude ?? null);
            setLongitude(coords?.longitude ?? null);
          }}
        />
      ) : (
        <Text style={styles.sub}>Cargando mapa…</Text>
      )}

      {error ? <Text style={styles.error}>{error}</Text> : null}

      <PrimaryButton title={saving ? "Guardando…" : "Guardar sede"} onPress={() => void save()} disabled={saving} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  back: { flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 12 },
  backText: { ...type.labelMd, color: stitch.secondary },
  title: { ...type.headlineLg, color: stitch.onSurface },
  sub: { ...type.bodyMd, color: stitch.secondary, marginTop: -8 },
  label: { ...type.labelMd, color: stitch.onSurfaceVariant },
  input: {
    ...type.bodyMd,
    color: stitch.onSurface,
    backgroundColor: stitch.surfaceContainerLowest,
    borderWidth: 1,
    borderColor: stitch.surfaceContainerHigh,
    borderRadius: radius.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  multiline: { minHeight: 72, textAlignVertical: "top" },
  error: { ...type.bodyMd, color: stitch.error },
});
