import { router } from "expo-router";
import { useEffect } from "react";

/** Redirección de compatibilidad: el éxito vive en Cierre. */
export default function InformeEnviado() {
  useEffect(() => {
    router.replace("/tech");
  }, []);
  return null;
}
