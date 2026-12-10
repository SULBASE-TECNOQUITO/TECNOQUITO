import { router, useLocalSearchParams } from "expo-router";
import { OfficeVisitDetail } from "../../../../../../../../../src/office-visit-detail";

export default function VisitaDetalle() {
  const { id, locationId, equipmentId, ticketId } = useLocalSearchParams<{
    id: string;
    locationId: string;
    equipmentId: string;
    ticketId: string;
  }>();

  return (
    <OfficeVisitDetail
      ticketId={ticketId || ""}
      backLabel="← Historial"
      onBack={() =>
        router.replace(`/office/clientes/${id}/sede/${locationId}/impresora/${equipmentId}`)
      }
    />
  );
}