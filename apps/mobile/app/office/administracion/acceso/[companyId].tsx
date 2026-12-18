import { useLocalSearchParams } from "expo-router";
import { OfficeAdminCompanyAccess } from "../../../../src/office-admin-company-access";
import { Screen } from "../../../../src/chrome";

export default function AdminAccesoDetalle() {
  const { companyId } = useLocalSearchParams<{ companyId: string }>();
  if (!companyId) return null;
  return (
    <Screen>
      <OfficeAdminCompanyAccess companyId={companyId} />
    </Screen>
  );
}