import { router } from "expo-router";
import { Screen } from "../../src/chrome";
import { OfficeTermsPanel } from "../../src/office-terms-panel";

export default function OfficeTermsEditor() {
  return (
    <Screen>
      <OfficeTermsPanel onCancel={() => router.navigate("/office/perfil")} />
    </Screen>
  );
}
