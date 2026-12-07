import type { ReactNode } from "react";
import { Pressable, ScrollView, Text, TextInput, View, type TextInputProps } from "react-native";

export function Screen({ title, children }: { title: string; children: ReactNode }) {
  return (
    <ScrollView contentContainerStyle={{ padding: 20, gap: 12 }}>
      <Text style={{ fontSize: 24, fontWeight: "700" }}>{title}</Text>
      {children}
    </ScrollView>
  );
}

export function Field(props: TextInputProps) {
  return <TextInput {...props} style={{ borderWidth: 1, borderColor: "#ccc", padding: 12, borderRadius: 8 }} />;
}

export function Button({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={{ backgroundColor: "#E60012", padding: 14, borderRadius: 8 }}>
      <Text style={{ color: "white", textAlign: "center", fontWeight: "700" }}>{label}</Text>
    </Pressable>
  );
}

export function Line({ text, onPress }: { text: string; onPress?: () => void }) {
  return (
    <Pressable onPress={onPress} style={{ paddingVertical: 10, borderBottomWidth: 1, borderColor: "#eee" }}>
      <Text>{text}</Text>
    </Pressable>
  );
}

export function Note({ text }: { text: string }) {
  return <Text style={{ color: "#5F5E5E" }}>{text}</Text>;
}

export function Empty() {
  return <View />;
}
