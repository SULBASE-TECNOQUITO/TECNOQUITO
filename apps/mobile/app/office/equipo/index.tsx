import { router } from "expo-router";
import { Screen } from "../../../src/chrome";
import { OfficeTeamPanel } from "../../../src/office-team-panel";

export default function EquipoTecnoQuito() {
  return (
    <Screen>
      <OfficeTeamPanel onCancel={() => router.navigate("/office/perfil")} />
    </Screen>
  );
}
