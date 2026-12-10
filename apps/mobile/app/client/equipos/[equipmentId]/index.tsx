import { router, useLocalSearchParams } from "expo-router";
import { ClientEquipmentHistory } from "../../../../src/client-equipment-history";

export default function ClientEquipoHistorial() {
  const { equipmentId } = useLocalSearchParams<{ equipmentId: string }>();

  return (
    <ClientEquipmentHistory
      equipmentId={String(equipmentId || "")}
      onBack={() => {
        if (router.canGoBack()) router.back();
        else router.replace("/client/equipos");
      }}
      visitPath={(ticketId) =>
        `/client/equipos/${encodeURIComponent(String(equipmentId))}/visita/${encodeURIComponent(ticketId)}`
      }
    />
  );
}
