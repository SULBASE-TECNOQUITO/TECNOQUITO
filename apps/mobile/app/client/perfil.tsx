import { router } from "expo-router";
import { clearToken } from "../../src/session";
import { Button, Note, Screen } from "../../src/ui";

export default function Perfil() {
  return (
    <Screen title="Perfil">
      <Note text="Sesión de cliente en este teléfono o en el navegador." />
      <Button
        label="Salir"
        onPress={() => {
          void clearToken().then(() => router.replace("/"));
        }}
      />
    </Screen>
  );
}
