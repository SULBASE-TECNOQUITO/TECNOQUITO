import { useCallback, useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { router, useFocusEffect } from "expo-router";
import {
  createAdminAccount,
  loadAdmins,
  setAdminAccountActive,
  type AdminAccount,
} from "../../../../src/api";
import {
  Badge,
  Card,
  EmptyBanner,
  Icon,
  OutlineButton,
  PrimaryButton,
  Screen,
} from "../../../../src/chrome";
import { currentProfile, readToken } from "../../../../src/session";
import { cardShadow, radius, space, stitch, type } from "../../../../src/theme";

export default function AdminManagersScreen() {
  const isSuperAdmin = currentProfile()?.role === "supervisor";
  const [rows, setRows] = useState<AdminAccount[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const reload = useCallback(async () => {
    const token = await readToken();
    if (!token || !isSuperAdmin) {
      setLoading(false);
      return;
    }
    setError("");
    try {
      const res = await loadAdmins(token);
      setRows(res.admins);
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudieron cargar los administradores");
    } finally {
      setLoading(false);
    }
  }, [isSuperAdmin]);

  useFocusEffect(
    useCallback(() => {
      void reload();
    }, [reload]),
  );

  async function onCreate() {
    setError("");
    setNotice("");
    const trimmedName = name.trim();
    const trimmedEmail = email.trim().toLowerCase();
    if (trimmedName.length < 2 || !trimmedEmail.includes("@")) {
      setError("Ingresa un nombre y correo electrónico válidos.");
      return;
    }
    const token = await readToken();
    if (!token) return;
    setCreating(true);
    try {
      const created = await createAdminAccount(token, {
        name: trimmedName,
        email: trimmedEmail,
        phone: phone.trim() || null,
      });
      setName("");
      setEmail("");
      setPhone("");
      setNotice(created.message);
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo crear el administrador");
    } finally {
      setCreating(false);
    }
  }

  async function onToggle(admin: AdminAccount) {
    const token = await readToken();
    if (!token) return;
    setBusyId(admin.id);
    setError("");
    setNotice("");
    try {
      const next = !admin.active;
      await setAdminAccountActive(token, admin.id, next);
      setRows((prev) => prev.map((row) => (row.id === admin.id ? { ...row, active: next } : row)));
      setNotice(next ? `${admin.name} reactivado.` : `${admin.name} desactivado.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo actualizar el estado");
    } finally {
      setBusyId(null);
    }
  }

  if (!isSuperAdmin) {
    return (
      <Screen>
        <Card>
          <Text style={styles.sectionTitle}>Acceso restringido</Text>
          <Text style={styles.help}>Solo el Superadmin puede asignar o gestionar administradores.</Text>
        </Card>
      </Screen>
    );
  }

  return (
    <Screen>
      <Pressable onPress={() => router.navigate("/office/administracion")} style={styles.back}>
        <Icon name="arrow-back" size={20} color={stitch.secondary} />
        <Text style={styles.backText}>Administración</Text>
      </Pressable>

      <Card style={styles.card}>
        <Text style={styles.sectionTitle}>Asignar administrador</Text>
        <Text style={styles.help}>
          Los administradores pueden gestionar tickets, clientes, inventario, rutas e informes. No tienen acceso a precios, términos, plantillas, equipo ni a esta sección.
        </Text>
        <Text style={styles.label}>Nombre *</Text>
        <TextInput
          value={name}
          onChangeText={setName}
          placeholder="Nombre completo"
          placeholderTextColor={stitch.secondary}
          style={styles.input}
        />
        <Text style={styles.label}>Correo electrónico *</Text>
        <TextInput
          value={email}
          onChangeText={setEmail}
          placeholder="admin@empresa.com"
          placeholderTextColor={stitch.secondary}
          autoCapitalize="none"
          keyboardType="email-address"
          autoCorrect={false}
          style={styles.input}
        />
        <Text style={styles.label}>Teléfono (opcional)</Text>
        <TextInput
          value={phone}
          onChangeText={setPhone}
          placeholder="+593999999999"
          placeholderTextColor={stitch.secondary}
          keyboardType="phone-pad"
          style={styles.input}
        />
        {error ? <Text style={styles.error}>{error}</Text> : null}
        {notice ? <Text style={styles.notice}>{notice}</Text> : null}
        <PrimaryButton
          title={creating ? "Asignando…" : "Asignar administrador"}
          disabled={creating}
          onPress={() => void onCreate()}
        />
      </Card>

      <Card style={styles.card}>
        <Text style={styles.sectionTitle}>Administradores actuales</Text>
        <Text style={styles.help}>{rows.length} registrados</Text>

        {!loading && rows.length === 0 ? (
          <EmptyBanner message="Aún no has asignado administradores" icon="shield" />
        ) : null}

        <View style={styles.list}>
          {rows.map((admin) => (
            <View key={admin.id} style={styles.rowCard}>
              <View style={styles.rowBody}>
                <Text style={styles.name} numberOfLines={1}>
                  {admin.name}
                </Text>
                <Text style={styles.meta} numberOfLines={1}>
                  {admin.email}
                </Text>
                {admin.phone ? (
                  <Text style={styles.meta} numberOfLines={1}>
                    {admin.phone}
                  </Text>
                ) : null}
              </View>
              <View style={styles.rowRight}>
                <Badge text={admin.active ? "Activo" : "Inactivo"} tone={admin.active ? "ok" : "warn"} />
                <OutlineButton
                  title={
                    busyId === admin.id
                      ? "Guardando…"
                      : admin.active
                        ? "Desactivar"
                        : "Activar"
                  }
                  onPress={() => {
                    if (busyId) return;
                    void onToggle(admin);
                  }}
                />
              </View>
            </View>
          ))}
        </View>
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  back: { flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 12 },
  backText: { ...type.labelMd, color: stitch.secondary },
  card: { gap: 10, marginBottom: space.md },
  sectionTitle: { ...type.headlineMd, color: stitch.onSurface },
  help: { ...type.bodyMd, color: stitch.secondary },
  label: { ...type.labelMd, color: stitch.secondary },
  input: {
    backgroundColor: stitch.surfaceContainerLowest,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: "rgba(183,0,12,0.14)",
    paddingHorizontal: space.md,
    paddingVertical: 10,
    ...type.bodyMd,
    color: stitch.onSurface,
  },
  error: { ...type.labelMd, color: stitch.error },
  notice: { ...type.labelMd, color: stitch.successText },
  list: { gap: space.sm },
  rowCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.md,
    padding: space.sm,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: "#ebebeb",
    backgroundColor: "#fff",
    ...cardShadow,
  },
  rowBody: { flex: 1, minWidth: 0, gap: 2 },
  name: { ...type.bodyMd, color: stitch.onSurface, fontWeight: "600" },
  meta: { ...type.labelSm, color: stitch.secondary },
  rowRight: { alignItems: "flex-end", gap: 6 },
});
