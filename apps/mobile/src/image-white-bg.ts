/** Dibuja la imagen sobre fondo blanco y exporta JPEG (útil para PNG/WebP transparentes). */
export async function flattenImageToWhite(file: Blob): Promise<{ blob: Blob; contentType: string }> {
  if (typeof document === "undefined" || typeof createImageBitmap !== "function") {
    return { blob: file, contentType: file.type || "image/jpeg" };
  }

  const bitmap = await createImageBitmap(file);
  try {
    const canvas = document.createElement("canvas");
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return { blob: file, contentType: file.type || "image/jpeg" };
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bitmap, 0, 0);
    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (next) => (next ? resolve(next) : reject(new Error("No se pudo procesar la imagen"))),
        "image/jpeg",
        0.92,
      );
    });
    return { blob, contentType: "image/jpeg" };
  } finally {
    bitmap.close();
  }
}
