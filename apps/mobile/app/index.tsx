import { useState } from "react";
import { Text } from "react-native";
import { Link, router } from "expo-router";
import { homeFor, loadSession, signIn } from "../src/api";
import { saveToken } from "../src/session";
import { Button, Field, Note, Screen } from "../src/ui";

export default function Login() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");

  async function submit() {
    setError("");
    try {
      const token = await signIn(email.trim(), password);
      await saveToken(token);
      const session = await loadSession(token);
      router.replace(homeFor(session.role) as "/");
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo entrar");
    }
  }

  return (
    <Screen title="TecnoQuito">
      <Note text="Cliente, técnico u oficina. La misma app, en la web y después en el teléfono." />
      <Field autoCapitalize="none" placeholder="Correo" value={email} onChangeText={setEmail} />
      <Field secureTextEntry placeholder="Clave" value={password} onChangeText={setPassword} />
      {error ? <Text>{error}</Text> : null}
      <Button label="Entrar" onPress={() => void submit()} />
      <Link href="/forgot-password">Olvidé mi contraseña</Link>
    </Screen>
  );
}
