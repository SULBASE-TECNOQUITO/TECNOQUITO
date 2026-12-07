import { useState } from "react";
import { Text } from "react-native";
import { requestPasswordReset } from "../src/api";
import { Button, Field, Note, Screen } from "../src/ui";

export default function ForgotPassword() {
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  async function submit() {
    setError("");
    try {
      await requestPasswordReset(email.trim());
      setMessage("Si el correo existe, enviamos el enlace para crear una clave nueva.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo enviar");
    }
  }

  return (
    <Screen title="Nueva clave">
      <Note text="Te llega un enlace. La oficina también invita cuentas por este camino." />
      <Field autoCapitalize="none" placeholder="Correo" value={email} onChangeText={setEmail} />
      {message ? <Text>{message}</Text> : null}
      {error ? <Text>{error}</Text> : null}
      <Button label="Enviar enlace" onPress={() => void submit()} />
    </Screen>
  );
}
