import { router } from "expo-router";
import { clearToken } from "../../src/session";
import { Button, Note, Screen } from "../../src/ui";

export default function Perfil() {
  return (
    <Screen title="Perfil">
      <Note text="La foto de rostro y el mapa en vivo se suman cuando el teléfono publique la app." />
      <Button label="Salir" onPress={() => void clearToken().then(() => router.replace("/"))} />
    </Screen>
  );
}
