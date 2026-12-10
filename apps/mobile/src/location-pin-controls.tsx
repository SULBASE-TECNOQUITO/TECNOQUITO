import { forwardRef, useCallback, useEffect, useImperativeHandle, useState } from "react";
import { Text, View, StyleSheet } from "react-native";
import { QUITO_CENTER, type Coords } from "./geo";
import { OutlineButton, PrimaryButton } from "./chrome";
import { LocationMapPicker } from "./location-map-picker";
import { radius, stitch, type as typography } from "./theme";

type Props = {
  latitude?: number | null;
  longitude?: number | null;
  showError?: boolean;
  onChange: (coords: Coords | null) => void;
  /** Texto bajo el título. */
  hint?: string;
  /**
   * confirm: hay que pulsar Seleccionar (oficina).
   * live: el pin actual se usa al guardar, sin botón Seleccionar.
   */
  mode?: "confirm" | "live";
};

export type LocationPinControlsHandle = {
  /** Devuelve el punto actual del mapa (confirmado o en vivo). */
  ensureSelected: () => Coords | null;
};

/**
 * Selector de pin: modo confirm (Seleccionar) o live (posición al guardar).
 */
export const LocationPinControls = forwardRef<LocationPinControlsHandle, Props>(
  function LocationPinControls(
    {
      latitude,
      longitude,
      showError,
      onChange,
      mode = "confirm",
      hint =
        mode === "live"
          ? "Obligatoria. Mueve el mapa o usa tu ubicación; al guardar se toma el pin actual."
          : "Obligatoria. Así el técnico puede llegar con Google Maps. Mueve el mapa y pulsa Seleccionar.",
    },
    ref,
  ) {
    const live = mode === "live";
    const hasConfirmed =
      latitude != null && longitude != null && Number.isFinite(latitude) && Number.isFinite(longitude);

    const [locked, setLocked] = useState(live ? false : hasConfirmed);
    const [locateNonce, setLocateNonce] = useState(0);
    const [draft, setDraft] = useState<Coords | null>(
      hasConfirmed ? { latitude: latitude!, longitude: longitude! } : { ...QUITO_CENTER },
    );

    const onCenterChange = useCallback(
      (c: Coords) => {
        setDraft(c);
        if (live) onChange(c);
      },
      [live, onChange],
    );

    useEffect(() => {
      if (!live || !draft) return;
      onChange(draft);
      // Solo al montar / cambiar a live con draft inicial.
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [live]);

    function select() {
      if (!draft) return;
      onChange(draft);
      setLocked(true);
    }

    function change() {
      setLocked(false);
      onChange(null);
    }

    useImperativeHandle(
      ref,
      () => ({
        ensureSelected: () => {
          if (
            !live &&
            locked &&
            latitude != null &&
            longitude != null &&
            Number.isFinite(latitude) &&
            Number.isFinite(longitude)
          ) {
            return { latitude, longitude };
          }
          if (draft && Number.isFinite(draft.latitude) && Number.isFinite(draft.longitude)) {
            onChange(draft);
            if (!live) setLocked(true);
            return draft;
          }
          return null;
        },
      }),
      [live, locked, latitude, longitude, draft, onChange],
    );

    return (
      <View style={styles.panel}>
        <Text style={styles.title}>Ubicación en el mapa</Text>
        <Text style={styles.hint}>{hint}</Text>

        <LocationMapPicker
          initialLatitude={hasConfirmed ? latitude : draft?.latitude}
          initialLongitude={hasConfirmed ? longitude : draft?.longitude}
          locked={locked}
          locateNonce={locateNonce}
          onCenterChange={onCenterChange}
        />

        {live ? (
          <OutlineButton title="Usar mi ubicación" onPress={() => setLocateNonce((n) => n + 1)} />
        ) : locked ? (
          <>
            <Text style={styles.status}>Ubicación seleccionada</Text>
            <OutlineButton title="Cambiar" onPress={change} />
          </>
        ) : (
          <View style={styles.actions}>
            <OutlineButton title="Usar mi ubicación" onPress={() => setLocateNonce((n) => n + 1)} />
            <PrimaryButton title="Seleccionar" onPress={select} disabled={!draft} />
          </View>
        )}

        {showError && !(live ? draft : hasConfirmed) ? (
          <Text style={styles.error}>Coloca el punto en el mapa para continuar.</Text>
        ) : null}
      </View>
    );
  },
);

const styles = StyleSheet.create({
  panel: {
    gap: 10,
    marginTop: 4,
    padding: 14,
    borderRadius: radius.lg,
    backgroundColor: stitch.surfaceContainerLow,
    borderWidth: 1,
    borderColor: stitch.outlineVariant,
  },
  title: { ...typography.labelMd, color: stitch.primary, fontWeight: "700" },
  hint: { ...typography.bodyMd, color: stitch.onSurfaceVariant },
  status: { ...typography.bodyMd, color: stitch.onSurface, fontWeight: "700" },
  error: { ...typography.bodyMd, color: stitch.error, fontWeight: "600" },
  actions: { gap: 8 },
});
