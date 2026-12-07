import { useState } from "react";
import { Text } from "react-native";
import { router } from "expo-router";
import { inviteUser } from "../../src/api";
import { clearToken, readToken } from "../../src/session";
import { Button, Field, Note, Screen } from "../../src/ui";

export default function Perfil() {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<"client" | "technician">("technician");
  const [message, setMessage] = useState("");

  async function invite() {
    const token = await readToken();
    if (!token) return;
    try {
      await inviteUser(token, { name, email, role });
      setMessage("Invitación lista. La persona define su clave con el enlace del correo.");
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "No se pudo invitar");
    }
  }

  return (
    <Screen title="Oficina">
      <Note text="Invita un cliente o un técnico. No hay registro público." />
      <Field placeholder="Nombre" value={name} onChangeText={setName} />
      <Field autoCapitalize="none" placeholder="Correo" value={email} onChangeText={setEmail} />
      <Button label={role === "technician" ? "Rol: técnico" : "Rol: cliente"} onPress={() => setRole(role === "technician" ? "client" : "technician")} />
      <Button label="Invitar" onPress={() => void invite()} />
      {message ? <Text>{message}</Text> : null}
      <Button label="Salir" onPress={() => void clearToken().then(() => router.replace("/"))} />
    </Screen>
  );
}
