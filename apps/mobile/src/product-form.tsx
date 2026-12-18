import { randomUUID } from "expo-crypto";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Alert, Image, Pressable, Text, TextInput, View, StyleSheet } from "react-native";
import { router, usePreventRemove } from "expo-router";
import {
  loadCatalogLookup,
  mediaObjectUrl,
  uploadCatalogImage,
  type CatalogLookup,
  type CatalogProduct,
  type CatalogProductInput,
} from "./api";
import { LookupField } from "./lookup-field";
import { Icon, OutlineButton, PrimaryButton } from "./chrome";
import { flattenImageToWhite } from "./image-white-bg";
import { askDiscard, setLeaveGuard } from "./leave-guard";
import { pickPhoto, releasePhotoPreview } from "./pick-media";
import { readToken } from "./session";
import { stitch, type } from "./theme";

type Props = {
  initial?: CatalogProduct | null;
  submitLabel: string;
  onSubmit: (body: CatalogProductInput) => Promise<void>;
};

type Snapshot = {
  sku: string;
  name: string;
  categoryId: string;
  brandId: string;
  seriesId: string;
  ppm: string;
  maxFormatId: string;
  unitCost: string;
  salePrice: string;
  listPrice: string;
  imageKey: string | null;
  rating: string;
  soldLastMonth: string;
};

function defaultsFrom(initial?: CatalogProduct | null): Snapshot {
  return {
    sku: initial?.sku ?? "",
    name: initial?.name ?? "",
    categoryId: initial?.category_id ?? "impresoras",
    brandId: initial?.brand_id ?? "ricoh",
    seriesId: initial?.series_id ?? "IM_C",
    ppm: initial?.ppm != null ? String(initial.ppm) : "",
    maxFormatId: initial?.max_format_id ?? "a3",
    unitCost: initial?.unit_cost != null ? String(initial.unit_cost) : "",
    salePrice: initial?.sale_price != null ? String(initial.sale_price) : "",
    listPrice: initial?.list_price != null ? String(initial.list_price) : "",
    imageKey: initial?.image_key ?? null,
    rating: initial?.rating != null ? String(initial.rating) : "4.5",
    soldLastMonth: initial?.sold_last_month != null ? String(initial.sold_last_month) : "25",
  };
}

export function ProductForm({ initial, submitLabel, onSubmit }: Props) {
  const [leaveAllowed, setLeaveAllowed] = useState(false);
  const [categories, setCategories] = useState<CatalogLookup[]>([]);
  const [brands, setBrands] = useState<CatalogLookup[]>([]);
  const [series, setSeries] = useState<CatalogLookup[]>([]);
  const [formats, setFormats] = useState<CatalogLookup[]>([]);
  const [draftId] = useState(() => initial?.id ?? randomUUID());
  const [baseline, setBaseline] = useState<Snapshot>(() => defaultsFrom(initial));
  const [sku, setSku] = useState(baseline.sku);
  const [name, setName] = useState(baseline.name);
  const [categoryId, setCategoryId] = useState(baseline.categoryId);
  const [brandId, setBrandId] = useState(baseline.brandId);
  const [seriesId, setSeriesId] = useState(baseline.seriesId);
  const [ppm, setPpm] = useState(baseline.ppm);
  const [maxFormatId, setMaxFormatId] = useState(baseline.maxFormatId);
  const [unitCost, setUnitCost] = useState(baseline.unitCost);
  const [salePrice, setSalePrice] = useState(baseline.salePrice);
  const [listPrice, setListPrice] = useState(baseline.listPrice);
  const [imageKey, setImageKey] = useState<string | null>(baseline.imageKey);
  const [rating, setRating] = useState(baseline.rating);
  const [soldLastMonth, setSoldLastMonth] = useState(baseline.soldLastMonth);
  const [localPreview, setLocalPreview] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const isPrinter = categoryId === "impresoras";
  const previewUri = localPreview || (imageKey ? mediaObjectUrl(imageKey) : null);

  useEffect(() => {
    return () => {
      releasePhotoPreview(localPreview);
    };
  }, [localPreview]);

  const current = useMemo<Snapshot>(
    () => ({
      sku,
      name,
      categoryId,
      brandId,
      seriesId,
      ppm,
      maxFormatId,
      unitCost,
      salePrice,
      listPrice,
      imageKey,
      rating,
      soldLastMonth,
    }),
    [
      sku,
      name,
      categoryId,
      brandId,
      seriesId,
      ppm,
      maxFormatId,
      unitCost,
      salePrice,
      listPrice,
      imageKey,
      rating,
      soldLastMonth,
    ],
  );

  const dirty = JSON.stringify(current) !== JSON.stringify(baseline);

  const reloadLookups = useCallback(async () => {
    const token = await readToken();
    if (!token) return;
    const [cats, brandRows, seriesRows, formatRows] = await Promise.all([
      loadCatalogLookup(token, "categories"),
      loadCatalogLookup(token, "brands"),
      loadCatalogLookup(token, "series"),
      loadCatalogLookup(token, "formats"),
    ]);
    setCategories(cats.items);
    setBrands(brandRows.items);
    setSeries(seriesRows.items);
    setFormats(formatRows.items);
  }, []);

  useEffect(() => {
    void reloadLookups();
  }, [reloadLookups]);

  useEffect(() => {
    if (!initial) return;
    const next = defaultsFrom(initial);
    setBaseline(next);
    setSku(next.sku);
    setName(next.name);
    setCategoryId(next.categoryId);
    setBrandId(next.brandId);
    setSeriesId(next.seriesId);
    setPpm(next.ppm);
    setMaxFormatId(next.maxFormatId);
    setUnitCost(next.unitCost);
    setSalePrice(next.salePrice);
    setListPrice(next.listPrice);
    setImageKey(next.imageKey);
    setRating(next.rating);
    setSoldLastMonth(next.soldLastMonth);
    setLocalPreview(null);
  }, [initial]);

  const disablePrevention = usePreventRemove(dirty && !leaveAllowed, ({ repeat }) => {
    void askDiscard().then((ok) => {
      if (!ok) return;
      setLeaveAllowed(true);
      repeat();
    });
  });

  const canLeave = useCallback(async () => {
    if (leaveAllowed || !dirty) return true;
    return askDiscard();
  }, [dirty, leaveAllowed]);

  useEffect(() => {
    setLeaveGuard(async () => {
      const ok = await canLeave();
      if (!ok) return false;
      setLeaveAllowed(true);
      disablePrevention();
      router.replace("/office/catalogo");
      return true;
    });
    return () => setLeaveGuard(null);
  }, [canLeave, disablePrevention]);

  async function goCatalog() {
    const ok = await canLeave();
    if (!ok) return;
    setLeaveAllowed(true);
    disablePrevention();
    router.replace("/office/catalogo/productos");
  }

  async function changeImage() {
    setUploading(true);
    setError("");
    try {
      const photo = await pickPhoto();
      if (!photo) return;
      const token = await readToken();
      if (!token) throw new Error("Sesión no válida");
      const productId = initial?.id ?? draftId;
      if (photo.uri !== undefined) {
        setImageKey(await uploadCatalogImage(token, productId, photo.file, photo.contentType));
        setLocalPreview(photo.uri);
      } else {
        const flat = await flattenImageToWhite(photo.file);
        setImageKey(await uploadCatalogImage(token, productId, flat.blob, flat.contentType));
        setLocalPreview(URL.createObjectURL(flat.blob));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo subir la imagen");
    } finally {
      setUploading(false);
    }
  }

  async function save() {
    if (!sku.trim()) {
      setError("El SKU es obligatorio.");
      return;
    }
    if (!name.trim()) {
      setError("El nombre es obligatorio.");
      return;
    }
    if (!categoryId) {
      setError("Elige una categoría.");
      return;
    }
    if (!brandId) {
      setError("Elige una marca.");
      return;
    }
    const price = Number(String(salePrice).replace(",", "."));
    if (!Number.isFinite(price) || price < 0) {
      setError("El precio de venta es obligatorio.");
      return;
    }
    const listed = listPrice.trim() ? Number(String(listPrice).replace(",", ".")) : null;
    if (listPrice.trim() && (listed == null || !Number.isFinite(listed) || listed < 0)) {
      setError("El precio listado no es válido.");
      return;
    }
    if (isPrinter && !seriesId) {
      setError("Elige la serie.");
      return;
    }
    if (isPrinter && (!Number.isInteger(Number(ppm)) || Number(ppm) < 1)) {
      setError("La velocidad ppm es obligatoria para impresoras.");
      return;
    }
    if (isPrinter && !maxFormatId) {
      setError("El formato máximo es obligatorio para impresoras.");
      return;
    }
    const ratingValue = Number(String(rating).replace(",", "."));
    if (!Number.isFinite(ratingValue) || ratingValue < 0 || ratingValue > 5) {
      setError("La calificación debe estar entre 0 y 5.");
      return;
    }
    const soldValue = Number(soldLastMonth);
    if (!Number.isInteger(soldValue) || soldValue < 0) {
      setError("Indica cuántos se vendieron el mes pasado.");
      return;
    }

    setBusy(true);
    setError("");
    try {
      setLeaveAllowed(true);
      disablePrevention();
      await onSubmit({
        sku: sku.trim(),
        name: name.trim(),
        categoryId,
        brandId,
        seriesId: isPrinter ? seriesId : null,
        ppm: ppm.trim() ? Number(ppm) : null,
        maxFormatId: maxFormatId || null,
        unitCost: unitCost.trim() ? Number(String(unitCost).replace(",", ".")) : null,
        salePrice: price,
        listPrice: listed,
        imageKey,
        rating: Math.round(ratingValue * 10) / 10,
        soldLastMonth: soldValue,
      });
    } catch (err) {
      setLeaveAllowed(false);
      setError(err instanceof Error ? err.message : "No se pudo guardar");
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={{ gap: 16 }}>
      <View style={styles.block}>
        <Text style={styles.blockTitle}>Imagen</Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={previewUri ? "Toca la foto para cambiarla" : "Toca para elegir imagen"}
          onPress={() => void changeImage()}
          disabled={uploading || busy}
          style={({ pressed }) => [styles.imageBox, pressed && !uploading && !busy && { opacity: 0.85 }]}
        >
          {previewUri ? (
            <Image source={{ uri: previewUri }} style={styles.image} resizeMode="contain" />
          ) : (
            <View style={styles.imageEmpty}>
              <Icon name="image" size={36} color={stitch.secondary} />
              <Text style={styles.imageHint}>{uploading ? "Subiendo…" : "Toca para elegir"}</Text>
            </View>
          )}
          {uploading && previewUri ? (
            <View style={styles.imageBusy}>
              <Text style={styles.imageBusyText}>Subiendo…</Text>
            </View>
          ) : null}
        </Pressable>
      </View>

      <View style={styles.block}>
        <Text style={styles.blockTitle}>Datos principales</Text>
        <Field label="SKU *" value={sku} onChangeText={setSku} placeholder="IM-C3000" autoCapitalize="characters" />
        <Field label="Nombre *" value={name} onChangeText={setName} placeholder="Ricoh IM C3000" />
        <LookupField
          label="Categoría"
          kind="categories"
          items={categories}
          value={categoryId}
          onChange={setCategoryId}
          onReload={reloadLookups}
          addLabel="Agregar categoría"
          required
        />
      </View>

      <View style={styles.block}>
        <Text style={styles.blockTitle}>Marca y medidas</Text>
        <LookupField
          label="Marca"
          kind="brands"
          items={brands}
          value={brandId}
          onChange={setBrandId}
          onReload={reloadLookups}
          addLabel="Agregar marca"
          required
        />
        {isPrinter ? (
          <LookupField
            label="Serie"
            kind="series"
            items={series}
            value={seriesId}
            onChange={setSeriesId}
            onReload={reloadLookups}
            addLabel="Agregar serie"
            required
          />
        ) : null}
        <Field
          label={isPrinter ? "Velocidad ppm *" : "Velocidad ppm"}
          value={ppm}
          onChangeText={setPpm}
          placeholder="30"
          keyboardType="number-pad"
        />
        <LookupField
          label="Formato máximo"
          kind="formats"
          items={formats}
          value={maxFormatId}
          onChange={setMaxFormatId}
          onReload={reloadLookups}
          addLabel="Agregar formato"
          required={isPrinter}
        />
      </View>

      <View style={styles.block}>
        <Text style={styles.blockTitle}>Precios y stock</Text>
        <Field label="Costo unitario" value={unitCost} onChangeText={setUnitCost} placeholder="0.00" keyboardType="decimal-pad" />
        <Field label="Precio de venta *" value={salePrice} onChangeText={setSalePrice} placeholder="0.00" keyboardType="decimal-pad" />
        <Field
          label="Precio listado"
          value={listPrice}
          onChangeText={setListPrice}
          placeholder="Precio anterior (tachado)"
          keyboardType="decimal-pad"
        />
        <Field
          label="Calificación (0–5) *"
          value={rating}
          onChangeText={setRating}
          placeholder="4.5"
          keyboardType="decimal-pad"
        />
        <Field
          label="Vendidos el mes pasado *"
          value={soldLastMonth}
          onChangeText={setSoldLastMonth}
          placeholder="25"
          keyboardType="number-pad"
        />
        <View style={{ gap: 6 }}>
          <Text style={styles.label}>Stock actual</Text>
          <Text style={styles.stockValue}>{initial?.stock_qty ?? 0}</Text>
          <Text style={styles.label}>Las existencias se actualizan desde Inventario.</Text>
        </View>
      </View>

      {error ? <Text style={styles.error}>{error}</Text> : null}
      <PrimaryButton title={busy ? "Guardando…" : submitLabel} onPress={() => void save()} disabled={busy || uploading} />
      <OutlineButton title="Volver a inventario" onPress={() => void goCatalog()} />
    </View>
  );
}

function Field({
  label,
  ...props
}: {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  placeholder?: string;
  keyboardType?: "default" | "number-pad" | "decimal-pad";
  autoCapitalize?: "none" | "characters";
}) {
  return (
    <View style={{ gap: 6 }}>
      <Text style={styles.label}>{label}</Text>
      <TextInput placeholderTextColor={stitch.secondary} style={styles.input} {...props} />
    </View>
  );
}

const styles = StyleSheet.create({
  block: {
    backgroundColor: "#fff",
    borderWidth: 1,
    borderColor: "#e6e6e6",
    borderRadius: 12,
    padding: 14,
    gap: 12,
  },
  blockTitle: { ...type.headlineMd, fontSize: 16, color: stitch.onSurface },
  label: { ...type.labelMd, color: stitch.secondary },
  input: {
    backgroundColor: "#fff",
    borderWidth: 1,
    borderColor: "rgba(183,0,12,0.14)",
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 16,
    color: stitch.onSurface,
  },
  imageBox: {
    width: 112,
    height: 112,
    borderRadius: 10,
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: "#e6e6e6",
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
    alignSelf: "flex-start",
  },
  image: { width: "100%", height: "100%" },
  imageEmpty: { alignItems: "center", justifyContent: "center", gap: 6, paddingHorizontal: 8 },
  imageHint: { ...type.labelSm, color: stitch.secondary, textAlign: "center", letterSpacing: 0 },
  imageBusy: {
    ...StyleSheet.absoluteFill,
    backgroundColor: "rgba(26,28,28,0.45)",
    alignItems: "center",
    justifyContent: "center",
  },
  imageBusyText: { color: "#fff", fontWeight: "700", fontSize: 12 },
  stockValue: { color: stitch.onSurface, fontWeight: "600", fontSize: 16 },
  error: { color: stitch.primary, fontWeight: "600", textAlign: "center" },
});
