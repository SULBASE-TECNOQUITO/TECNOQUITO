import { router, useLocalSearchParams } from "expo-router";
import { ClientEquipmentHistory } from "../../../../../../src/client-equipment-history";

export default function ClientImpresoraHistorial() {
  const { id, equipmentId } = useLocalSearchParams<{ id: string; equipmentId: string }>();

  return (
    <ClientEquipmentHistory
      equipmentId={String(equipmentId || "")}
      onBack={() => {
        if (router.canGoBack()) router.back();
        else router.replace(`/client/sedes/${encodeURIComponent(String(id))}`);
      }}
      visitPath={(ticketId) =>
        `/client/sedes/${encodeURIComponent(String(id))}/impresora/${encodeURIComponent(String(equipmentId))}/visita/${encodeURIComponent(ticketId)}`
      }
    />
  );
}
