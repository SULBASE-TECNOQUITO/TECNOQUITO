import { toByteArray } from "base64-js";
import { File as NativeFile } from "expo-file-system";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import * as ImagePicker from "expo-image-picker";
import { Alert, Platform } from "react-native";

export type ImageSource = "camera" | "gallery";

export type PickedPhoto =
  | { file: File; contentType: string; uri?: undefined }
  | { file: ArrayBuffer; contentType: "image/jpeg"; uri: string };

const ACCEPT = "image/jpeg,image/png,image/webp";

function openFileInput(options: {
  max: number;
  source: ImageSource;
  accept?: string;
}): Promise<File[]> {
  if (typeof document === "undefined") return Promise.resolve([]);
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = options.accept ?? ACCEPT;
    const multiple = options.source === "gallery" && options.max > 1;
    input.multiple = multiple;
    if (options.source === "camera") {
      input.capture = "environment";
    }
    let settled = false;
    const finish = (files: File[]) => {
      if (settled) return;
      settled = true;
      resolve(files);
    };
    input.onchange = () => {
      const files = Array.from(input.files ?? []).slice(0, options.max);
      finish(files);
    };
    input.addEventListener("cancel", () => finish([]));
    input.click();
  });
}

/** Sheet nativo-web: Tomar foto / Galería / Cancelar. */
export function chooseImageSource(): Promise<ImageSource | null> {
  if (typeof document === "undefined") return Promise.resolve(null);
  return new Promise((resolve) => {
    const overlay = document.createElement("div");
    overlay.setAttribute("role", "dialog");
    overlay.setAttribute("aria-label", "Elegir origen de imagen");
    Object.assign(overlay.style, {
      position: "fixed",
      inset: "0",
      background: "rgba(0,0,0,0.45)",
      zIndex: "2147483647",
      display: "flex",
      alignItems: "flex-end",
      justifyContent: "center",
      padding: "16px",
      fontFamily: "system-ui, -apple-system, Segoe UI, sans-serif",
    });

    const sheet = document.createElement("div");
    Object.assign(sheet.style, {
      width: "100%",
      maxWidth: "420px",
      background: "#fff",
      borderRadius: "16px",
      overflow: "hidden",
      boxShadow: "0 12px 40px rgba(0,0,0,0.25)",
    });

    const title = document.createElement("div");
    title.textContent = "Agregar imagen";
    Object.assign(title.style, {
      padding: "14px 16px 8px",
      fontSize: "13px",
      fontWeight: "600",
      color: "#667085",
      textTransform: "uppercase",
      letterSpacing: "0.4px",
    });
    sheet.appendChild(title);

    const close = (value: ImageSource | null) => {
      overlay.remove();
      resolve(value);
    };

    const makeBtn = (label: string, value: ImageSource | null, primary = false) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.textContent = label;
      Object.assign(btn.style, {
        display: "block",
        width: "100%",
        border: "0",
        borderTop: "1px solid #eee",
        background: primary ? "#fff5f5" : "#fff",
        color: primary ? "#e60012" : "#111",
        fontSize: "16px",
        fontWeight: primary ? "700" : "600",
        padding: "16px",
        cursor: "pointer",
        textAlign: "left",
      });
      btn.onclick = () => close(value);
      sheet.appendChild(btn);
    };

    makeBtn("Tomar foto", "camera", true);
    makeBtn("Elegir de la galería", "gallery");
    makeBtn("Cancelar", null);

    overlay.onclick = (event) => {
      if (event.target === overlay) close(null);
    };

    overlay.appendChild(sheet);
    document.body.appendChild(overlay);
  });
}

/** Una o varias imágenes; pregunta cámara o galería. */
async function pickImages(max = 1): Promise<File[]> {
  const source = await chooseImageSource();
  if (!source) return [];
  // La cámara del navegador suele entregar una sola captura por vez.
  const limit = source === "camera" ? 1 : Math.max(1, max);
  return openFileInput({ max: limit, source });
}

function chooseNativeImageSource(): Promise<ImageSource | null> {
  return new Promise((resolve) => {
    Alert.alert("Agregar foto", undefined, [
      { text: "Tomar foto", onPress: () => resolve("camera") },
      { text: "Elegir de la galería", onPress: () => resolve("gallery") },
      { text: "Cancelar", style: "cancel", onPress: () => resolve(null) },
    ], { cancelable: true, onDismiss: () => resolve(null) });
  });
}

async function prepareNativePhoto(asset: ImagePicker.ImagePickerAsset): Promise<PickedPhoto> {
  const context = ImageManipulator.manipulate(asset.uri);
  if (Math.max(asset.width, asset.height) > 1280) {
    context.resize(asset.width >= asset.height ? { width: 1280 } : { height: 1280 });
  }
  const image = await context.renderAsync();
  const saved = await image.saveAsync({ format: SaveFormat.JPEG, compress: 0.8, base64: true });
  if (!saved.base64) throw new Error("No se pudo preparar la foto");
  const bytes = new Uint8Array(toByteArray(saved.base64));
  return { file: bytes.buffer, contentType: "image/jpeg", uri: saved.uri };
}

export async function pickPhotos(max = 1): Promise<PickedPhoto[]> {
  if (max < 1) return [];
  if (Platform.OS === "web") {
    return (await pickImages(max)).map((file) => ({ file, contentType: file.type || "image/jpeg" }));
  }
  const source = await chooseNativeImageSource();
  if (!source) return [];
  const options = { mediaTypes: ["images"] } satisfies ImagePicker.ImagePickerOptions;
  let selection: ImagePicker.ImagePickerResult;
  if (source === "camera") {
    const permission = await ImagePicker.requestCameraPermissionsAsync();
    if (!permission.granted) throw new Error("Permite el acceso a la cámara o elige una foto de la galería");
    selection = await ImagePicker.launchCameraAsync(options);
  } else {
    selection = await ImagePicker.launchImageLibraryAsync({
      ...options,
      allowsMultipleSelection: max > 1,
      selectionLimit: max,
    });
  }
  if (selection.canceled) return [];

  const photos: PickedPhoto[] = [];
  for (const asset of selection.assets.slice(0, max)) photos.push(await prepareNativePhoto(asset));
  return photos;
}

export async function pickPhoto(): Promise<PickedPhoto | null> {
  return (await pickPhotos())[0] ?? null;
}

export function photoPreviewUri(photo: PickedPhoto): string {
  if (photo.uri !== undefined) return photo.uri;
  return URL.createObjectURL(photo.file);
}

export function releasePhotoPreview(uri: string | null | undefined) {
  if (uri?.startsWith("blob:")) URL.revokeObjectURL(uri);
}

export type PickedPdf = { name: string; file: Blob | ArrayBuffer };

export async function pickPdfFile(): Promise<PickedPdf | null> {
  const picked = Platform.OS === "web"
    ? (await openFileInput({ max: 1, source: "gallery", accept: ".pdf,application/pdf" }))[0]
    : await NativeFile.pickFileAsync({ mimeTypes: ["application/pdf"] }).then((selection) =>
        selection.canceled ? undefined : selection.result,
      );
  if (!picked) return null;
  if (!picked.name.toLowerCase().endsWith(".pdf") || !picked.size || picked.size > 8_000_000) {
    throw new Error("Selecciona un PDF de hasta 8 MB.");
  }
  return { name: picked.name, file: Platform.OS === "web" ? picked : await picked.arrayBuffer() };
}
