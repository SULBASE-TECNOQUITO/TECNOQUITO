import { randomUUID } from "expo-crypto";
import { useCallback, useEffect, useRef, useState } from "react";
import { Alert, Image, Keyboard, Platform, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { useFocusEffect } from "expo-router";
import { ApiError, loadCatalogProducts, lookupInventoryCode, mediaObjectUrl, receiveInventorySupply, type CatalogProduct } from "./api";
import { Card, Icon, OutlineButton, Screen } from "./chrome";
import { InventoryCamera } from "./inventory-camera";
import { SelectMenu } from "./select-menu";
import { SentSuccessOverlay } from "./sent-success";
import { enableScanAudio, playScanBeep } from "./scan-beep";
import { readToken } from "./session";
import { ConfirmActionButton } from "./confirm-action-button";
import { stitch, type } from "./theme";

const maxQuantity = 100_000;
type SupplyRow = { product: CatalogProduct; quantity: string; barcode?: string; movementId?: string };

export function SupplyInventory({ onBack }: { onBack: () => void }) {
  const [products, setProducts] = useState<CatalogProduct[]>([]);
  const [rows, setRows] = useState<SupplyRow[]>([]);
  const [camera, setCamera] = useState(true);
  const [code, setCode] = useState("");
  const [unknownCode, setUnknownCode] = useState("");
  const [lookingUp, setLookingUp] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [savedText, setSavedText] = useState("");
  const closeSaved = useCallback(() => setSavedText(""), []);
  const lookupPending = useRef(false);
  const saving = useRef(false);

  useEffect(() => {
    let active = true;
    void (async () => {
      const token = await readToken();
      if (!token) throw new Error("Inicia sesión para recibir suministros.");
      const result = await loadCatalogProducts(token);
      if (active) setProducts(result.products);
    })().catch((err: Error) => { if (active) setError(err.message); });
    return () => { active = false; };
  }, []);

  useFocusEffect(useCallback(() => () => setCamera(false), []));

  const supplies = products.filter((product) => product.category_id !== "impresoras");
  const canSave = rows.length > 0 && rows.every(({ quantity }) =>
    Number.isInteger(Number(quantity)) && Number(quantity) > 0 && Number(quantity) <= maxQuantity,
  );

  function addSupply(product: CatalogProduct, barcode?: string) {
    setRows((current) => {
      const row = current.find((item) => item.product.id === product.id);
      if (!row) return [{ product, quantity: "1", barcode }, ...current];
      return current.map((item) => item !== row || item.movementId ? item : {
        ...item,
        quantity: String(Math.min(maxQuantity, Number(item.quantity) + 1)),
        barcode: item.barcode ?? barcode,
      });
    });
    setCode("");
    setUnknownCode("");
    setError("");
    setMessage("");
  }

  async function scan(raw: string, fromCamera = false) {
    const value = raw.trim();
    if (!value || value.length > 150 || lookupPending.current || saving.current || unknownCode || !products.length) return;
    lookupPending.current = true;
    setLookingUp(true);
    setError("");
    try {
      const token = await readToken();
      if (!token) throw new Error("Inicia sesión para recibir suministros.");
      const { product } = await lookupInventoryCode(token, value);
      if (!product) {
        setUnknownCode(value);
        return;
      }
      const supply = supplies.find((item) => item.id === product.id);
      if (!supply) throw new Error("Este código corresponde a un producto fuera de Suministros.");
      if (rows.some((row) => row.product.id === supply.id && row.movementId)) {
        throw new Error("Confirma primero la entrada pendiente de este producto.");
      }
      addSupply(supply);
      if (!fromCamera) playScanBeep();
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo buscar el código.");
    } finally {
      lookupPending.current = false;
      setLookingUp(false);
    }
  }

  function changeQuantity(row: SupplyRow, quantity: string) {
    if (saving.current || row.movementId || !/^\d{0,6}$/.test(quantity) || Number(quantity) > maxQuantity) return;
    setRows((current) => current.map((item) => item.product.id === row.product.id ? { ...item, quantity } : item));
  }

  function back() {
    if (saving.current || lookupPending.current) return;
    if (!rows.length && !unknownCode) { onBack(); return; }
    const warning = "Se descartará la lista de suministros pendiente. ¿Quieres salir?";
    if (Platform.OS === "web" && typeof window !== "undefined") {
      if (window.confirm(warning)) onBack();
    } else {
      Alert.alert("¿Salir del registro?", warning, [
        { text: "Seguir registrando", style: "cancel" },
        { text: "Salir", style: "destructive", onPress: onBack },
      ]);
    }
  }

  async function apply() {
    if (!canSave || saving.current || lookupPending.current || unknownCode) return;
    saving.current = true;
    setBusy(true);
    setError("");
    setMessage("");
    Keyboard.dismiss();
    let saved = 0;
    let completed = false;
    try {
      const token = await readToken();
      if (!token) throw new Error("Inicia sesión para recibir suministros.");
      for (const row of rows) {
        const id = row.movementId ?? randomUUID();
        setRows((current) => current.map((item) => item === row ? { ...item, movementId: id } : item));
        try {
          await receiveInventorySupply(token, {
            id, productId: row.product.id, quantity: Number(row.quantity), barcode: row.barcode,
          });
        } catch (err) {
          if (!row.movementId && err instanceof ApiError && err.status >= 400 && err.status < 500) {
            setRows((current) => current.map((item) => item.movementId === id ? { ...item, movementId: undefined } : item));
          }
          throw err;
        }
        saved += Number(row.quantity);
        setRows((current) => current.filter((item) => item.product.id !== row.product.id));
      }
      completed = true;
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo actualizar el stock.");
    } finally {
      if (saved && completed) setSavedText(`Unidades registradas: ${saved}.`);
      else if (saved) setMessage(`Unidades registradas: ${saved}.`);
      saving.current = false;
      setBusy(false);
    }
  }

  if (savedText) {
    return <SentSuccessOverlay title="Inventario actualizado" subtitle={savedText} onDone={closeSaved} />;
  }

  return (
    <Screen>
      <Pressable accessibilityRole="button" accessibilityLabel="Volver a registrar inventario" onPress={back} style={styles.back}>
        <Icon name="arrow-back" size={16} color={stitch.primary} />
        <Text style={styles.backText}>Volver a registrar inventario</Text>
      </Pressable>
      <Card style={styles.card}>
        <Text accessibilityRole="header" style={styles.title}>Suministros</Text>
        {camera ? (
          <InventoryCamera repeatAfterRemoval onClose={() => setCamera(false)} onCode={(value) => { void scan(value, true); }} />
        ) : <OutlineButton title="Abrir cámara" onPress={() => { enableScanAudio(); setCamera(true); }} />}
        <View style={styles.codeRow}>
          <TextInput accessibilityLabel="Código de barras o referencia" placeholder="Código de barras o referencia"
            value={code} onChangeText={setCode} onSubmitEditing={() => { void scan(code); }}
            autoCorrect={false} maxLength={150} editable={!busy && !unknownCode} style={[styles.input, styles.codeInput]} />
          <Pressable accessibilityRole="button" accessibilityLabel="Buscar código" disabled={busy || lookingUp || !!unknownCode}
            onPress={() => { void scan(code); }} style={styles.step}>
            <Icon name="search" size={20} color={stitch.primary} />
          </Pressable>
        </View>
        {unknownCode ? <Text>Asocia el código {unknownCode} con un suministro del catálogo.</Text> : null}
        {!busy && !lookingUp ? (
          <SelectMenu label={unknownCode ? "Producto para asociar" : "Añadir desde el catálogo"} placeholder="Seleccionar suministro"
            value="" options={supplies.map((item) => ({ id: item.id, label: `${item.name} · ${item.sku}` }))}
            onChange={(id) => {
              const product = supplies.find((item) => item.id === id);
              if (!product) return;
              const existing = rows.find((row) => row.product.id === id);
              if (existing?.movementId || (unknownCode && existing?.barcode && existing.barcode !== unknownCode)) {
                setError("Confirma primero la entrada pendiente de este producto.");
                return;
              }
              addSupply(product, unknownCode || undefined);
            }} />
        ) : null}
        {unknownCode ? <OutlineButton title="Cancelar asociación" onPress={() => { setUnknownCode(""); setCode(""); setError(""); }} /> : null}
        {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
        {message ? <Text accessibilityLiveRegion="polite">{message}</Text> : null}
        {rows.map((row) => {
          const disabled = busy || !!row.movementId;
          return (
            <View key={row.product.id} style={styles.row}>
              <View style={styles.thumbnail}>
                {row.product.image_key ?
                  <Image source={{ uri: mediaObjectUrl(row.product.image_key) }} style={styles.photo} resizeMode="contain" /> :
                  <Icon name="inventory-2" size={23} color={stitch.primary} />}
              </View>
              <View style={styles.product}>
                <Text style={styles.name}>{row.product.name}</Text>
                <Text>{row.product.sku}</Text>
                {row.movementId ? <Text>Por confirmar</Text> : null}
              </View>
              <View style={styles.count}>
                <Pressable accessibilityRole="button" accessibilityLabel={`Restar unidad de ${row.product.name}`}
                  disabled={disabled || Number(row.quantity) <= 1} style={styles.step}
                  onPress={() => changeQuantity(row, String(Number(row.quantity) - 1))}>
                  <Icon name="remove" size={20} color={stitch.primary} />
                </Pressable>
                <TextInput accessibilityLabel={`Cantidad de ${row.product.name}`} inputMode="numeric"
                  value={row.quantity} onChangeText={(value) => changeQuantity(row, value)} editable={!disabled}
                  style={[styles.input, styles.quantity]} />
                <Pressable accessibilityRole="button" accessibilityLabel={`Sumar unidad de ${row.product.name}`}
                  disabled={disabled || Number(row.quantity) >= maxQuantity} style={styles.step}
                  onPress={() => changeQuantity(row, String(Number(row.quantity) + 1))}>
                  <Icon name="add" size={20} color={stitch.primary} />
                </Pressable>
                {!disabled ? (
                  <Pressable accessibilityRole="button" accessibilityLabel={`Quitar ${row.product.name}`} style={styles.step}
                    onPress={() => setRows((current) => current.filter((item) => item !== row))}>
                    <Icon name="close" size={16} color={stitch.primary} />
                  </Pressable>
                ) : null}
              </View>
            </View>
          );
        })}
        <ConfirmActionButton
          title="Actualizar stock"
          busyTitle="Actualizando…"
          busy={busy}
          disabled={busy || lookingUp || !!unknownCode || !canSave}
          onConfirm={() => void apply()}
        />
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  back: { alignSelf: "flex-start", flexDirection: "row", alignItems: "center", gap: 6, minHeight: 36 },
  backText: { fontSize: 13, fontWeight: "600", color: stitch.primary },
  card: { gap: 12 },
  title: { ...type.headlineMd, color: stitch.onSurface },
  codeRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  input: { borderWidth: 1, borderColor: stitch.outlineVariant, borderRadius: 8, padding: 8, color: stitch.onSurface },
  codeInput: { flex: 1, fontSize: 16 },
  row: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8, paddingVertical: 10, borderBottomWidth: 1, borderColor: stitch.outlineVariant },
  thumbnail: { width: 44, height: 44, alignItems: "center", justifyContent: "center", borderRadius: 8, backgroundColor: stitch.surfaceContainerLowest },
  photo: { width: "100%", height: "100%" },
  product: { flex: 1, minWidth: 100 },
  name: { ...type.labelMd, color: stitch.onSurface },
  count: { flexDirection: "row", alignItems: "center", gap: 4, marginLeft: "auto" },
  quantity: { minWidth: 54, fontSize: 16, textAlign: "center" },
  step: { minWidth: 36, minHeight: 36, alignItems: "center", justifyContent: "center", borderRadius: 18, backgroundColor: "rgba(183,0,12,0.08)" },
  error: { color: stitch.primary, fontWeight: "600" },
});
