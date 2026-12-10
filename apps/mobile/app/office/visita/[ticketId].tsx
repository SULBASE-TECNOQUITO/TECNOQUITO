import { router, useLocalSearchParams } from "expo-router";
import { OfficeVisitDetail } from "../../../src/office-visit-detail";

export default function OfficeVisitaFromSolicitud() {
  const { ticketId, fromSolicitud } = useLocalSearchParams<{
    ticketId: string;
    fromSolicitud?: string;
  }>();

  return (
    <OfficeVisitDetail
      ticketId={ticketId || ""}
      backLabel="← Volver"
      onBack={() => {
        if (fromSolicitud) {
          router.navigate({
            pathname: "/office/solicitud/[id]",
            params: { id: fromSolicitud },
          });
        } else {
          router.replace("/office?section=calendar");
        }
      }}
    />
  );
}
