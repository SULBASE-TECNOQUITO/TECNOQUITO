export type ImageSource = "camera" | "gallery";

const ACCEPT = "image/jpeg,image/png,image/webp";

function openFileInput(options: {
  max: number;
  source: ImageSource;
}): Promise<File[]> {
  if (typeof document === "undefined") return Promise.resolve([]);
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = ACCEPT;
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
export async function pickImages(max = 1): Promise<File[]> {
  const source = await chooseImageSource();
  if (!source) return [];
  // La cámara del navegador suele entregar una sola captura por vez.
  const limit = source === "camera" ? 1 : Math.max(1, max);
  return openFileInput({ max: limit, source });
}

/** Una sola imagen; pregunta cámara o galería. */
export async function pickImageFile(): Promise<File | null> {
  const files = await pickImages(1);
  return files[0] ?? null;
}
