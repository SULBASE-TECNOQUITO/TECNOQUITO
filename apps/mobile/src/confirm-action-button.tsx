import type { ComponentProps } from "react";
import { Keyboard } from "react-native";
import { PrimaryButton } from "./chrome";
import { askConfirm, type ConfirmPrompt } from "./confirm-action";

type Props = {
  title: string;
  busyTitle?: string;
  disabled?: boolean;
  busy?: boolean;
  icon?: ComponentProps<typeof PrimaryButton>["icon"];
  /** Si se define, se pide confirmación antes de ejecutar `onConfirm`. */
  confirm?: ConfirmPrompt;
  onConfirm: () => void;
};

export function ConfirmActionButton({
  title,
  busyTitle,
  disabled = false,
  busy = false,
  icon,
  confirm,
  onConfirm,
}: Props) {
  const label = busy && busyTitle ? busyTitle : title;
  const blocked = disabled || busy;

  return (
    <PrimaryButton
      title={label}
      icon={icon}
      disabled={blocked}
      onPress={() => {
        void (async () => {
          if (blocked) return;
          Keyboard.dismiss();
          if (confirm) {
            const ok = await askConfirm(confirm);
            if (!ok) return;
          }
          onConfirm();
        })();
      }}
    />
  );
}