import { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Image,
  NativeScrollEvent,
  NativeSyntheticEvent,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import { Icon } from "./chrome";
import { radius, stitch, type } from "./theme";

type Props = {
  url: string;
  fileName?: string;
};

function downloadPdf(url: string, fileName: string) {
  if (typeof document === "undefined") return;
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName.endsWith(".pdf") ? fileName : `${fileName}.pdf`;
  a.rel = "noopener";
  a.style.display = "none";
  document.body.appendChild(a);
  a.click();
  a.remove();

  const isiOS = /iPad|iPhone|iPod/.test(navigator.userAgent);
  if (isiOS) {
    window.open(url, "_blank", "noopener,noreferrer");
  }
}

/** PDF en carrusel (una página) + descarga. */
export function PdfViewer({ url, fileName = "informe-servicio.pdf" }: Props) {
  const { width: winW } = useWindowDimensions();
  const pageWidth = Math.min(Math.max(winW - 24, 280), 820);
  const pageHeight = pageWidth * (297 / 210);
  const scrollRef = useRef<ScrollView>(null);

  const [pages, setPages] = useState<string[]>([]);
  const [index, setIndex] = useState(0);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (Platform.OS !== "web" || typeof document === "undefined") {
      setLoading(false);
      setError("Vista PDF solo disponible en web");
      return;
    }

    let cancelled = false;

    void (async () => {
      setLoading(true);
      setError("");
      setPages([]);
      setIndex(0);
      try {
        const pdfjs = await import("pdfjs-dist");
        pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";

        const doc = await pdfjs.getDocument({ url, withCredentials: false }).promise;
        const out: string[] = [];
        const dpr = typeof window !== "undefined" ? Math.min(window.devicePixelRatio || 1, 2) : 1;

        for (let n = 1; n <= doc.numPages; n += 1) {
          if (cancelled) return;
          const page = await doc.getPage(n);
          const base = page.getViewport({ scale: 1 });
          const scale = (pageWidth / base.width) * dpr;
          const viewport = page.getViewport({ scale });
          const canvas = document.createElement("canvas");
          canvas.width = Math.ceil(viewport.width);
          canvas.height = Math.ceil(viewport.height);
          const ctx = canvas.getContext("2d");
          if (!ctx) throw new Error("No se pudo crear canvas");
          await page.render({ canvasContext: ctx, viewport, canvas }).promise;
          out.push(canvas.toDataURL("image/jpeg", 0.9));
        }
        if (!cancelled) setPages(out);
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "No se pudo mostrar el PDF");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [url, pageWidth]);

  function goTo(i: number) {
    const next = Math.max(0, Math.min(pages.length - 1, i));
    setIndex(next);
    scrollRef.current?.scrollTo({ x: next * pageWidth, animated: true });
  }

  function onScrollEnd(e: NativeSyntheticEvent<NativeScrollEvent>) {
    const x = e.nativeEvent.contentOffset.x;
    const i = Math.round(x / pageWidth);
    if (i !== index && i >= 0 && i < pages.length) setIndex(i);
  }

  return (
    <View style={styles.wrap}>
      {loading ? (
        <View style={[styles.box, { height: Math.min(pageHeight * 0.35, 180) }]}>
          <ActivityIndicator color={stitch.primary} />
          <Text style={styles.meta}>Cargando PDF…</Text>
        </View>
      ) : null}

      {error ? (
        <View style={styles.box}>
          <Text style={styles.error}>{error}</Text>
        </View>
      ) : null}

      {!loading && !error && pages.length > 0 ? (
        <View style={styles.carousel}>
          <View style={[styles.stage, { width: pageWidth, height: pageHeight }]}>
            <ScrollView
              ref={scrollRef}
              horizontal
              pagingEnabled
              decelerationRate="fast"
              showsHorizontalScrollIndicator={false}
              onMomentumScrollEnd={onScrollEnd}
              style={{ width: pageWidth, height: pageHeight }}
            >
              {pages.map((src, i) => (
                <View key={`${i}-${src.slice(0, 24)}`} style={{ width: pageWidth, height: pageHeight }}>
                  <Image
                    source={{ uri: src }}
                    style={styles.page}
                    resizeMode="contain"
                    accessibilityLabel={`Página ${i + 1} del informe`}
                  />
                </View>
              ))}
            </ScrollView>

            {pages.length > 1 && index > 0 ? (
              <Pressable
                onPress={() => goTo(index - 1)}
                style={[styles.navFab, styles.navLeft]}
                accessibilityLabel="Página anterior"
              >
                <Icon name="chevron-left" size={26} color="#fff" />
              </Pressable>
            ) : null}

            {pages.length > 1 && index < pages.length - 1 ? (
              <Pressable
                onPress={() => goTo(index + 1)}
                style={[styles.navFab, styles.navRight]}
                accessibilityLabel="Página siguiente"
              >
                <Icon name="chevron-right" size={26} color="#fff" />
              </Pressable>
            ) : null}
          </View>

          <Text style={styles.counter}>
            Página {index + 1} / {pages.length}
          </Text>

          {pages.length > 1 ? (
            <View style={styles.dots}>
              {pages.map((_, i) => (
                <Pressable
                  key={i}
                  onPress={() => goTo(i)}
                  style={[styles.dot, i === index && styles.dotActive]}
                  accessibilityLabel={`Ir a página ${i + 1}`}
                />
              ))}
            </View>
          ) : null}

          <Pressable
            onPress={() => downloadPdf(url, fileName)}
            style={({ pressed }) => [styles.downloadBtn, pressed && { opacity: 0.88 }]}
            accessibilityLabel="Descargar PDF"
          >
            <Icon name="file-download" size={20} color="#fff" />
            <Text style={styles.downloadText}>Descargar PDF</Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    gap: 10,
    marginBottom: 8,
  },
  downloadBtn: {
    alignSelf: "stretch",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    backgroundColor: stitch.primary,
    borderRadius: radius.md,
    paddingVertical: 12,
    paddingHorizontal: 16,
  },
  downloadText: {
    ...type.labelMd,
    color: "#fff",
    fontWeight: "700",
  },
  carousel: { gap: 8, alignItems: "center" },
  stage: {
    position: "relative",
    alignSelf: "center",
    overflow: "hidden",
    borderRadius: radius.md,
  },
  navFab: {
    position: "absolute",
    top: "50%",
    marginTop: -22,
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: "rgba(0,0,0,0.45)",
    alignItems: "center",
    justifyContent: "center",
    zIndex: 2,
  },
  navLeft: { left: 8 },
  navRight: { right: 8 },
  page: {
    width: "100%",
    height: "100%",
    backgroundColor: "#fff",
    borderWidth: 1,
    borderColor: stitch.outlineVariant,
    borderRadius: radius.md,
  },
  counter: {
    ...type.labelMd,
    color: stitch.secondary,
    textAlign: "center",
    fontWeight: "600",
  },
  dots: {
    flexDirection: "row",
    justifyContent: "center",
    gap: 6,
    flexWrap: "wrap",
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: stitch.outlineVariant,
  },
  dotActive: {
    backgroundColor: stitch.primary,
    width: 18,
  },
  box: {
    minHeight: 120,
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
    padding: 16,
    borderWidth: 1,
    borderColor: stitch.outlineVariant,
    borderRadius: radius.md,
    backgroundColor: "#fff",
  },
  meta: { ...type.labelMd, color: stitch.secondary },
  error: { ...type.bodyMd, color: stitch.error, textAlign: "center" },
});
