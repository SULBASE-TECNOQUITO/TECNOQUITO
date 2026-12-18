import { createAudioPlayer } from "expo-audio";

let player: ReturnType<typeof createAudioPlayer> | undefined;

export function enableScanAudio() {
  try {
    player ??= createAudioPlayer(require("../assets/scan-beep.wav"));
  } catch {
    // Audio is optional. Scanning still works if playback is unavailable.
  }
}

export function playScanBeep() {
  enableScanAudio();
  const audio = player;
  if (!audio) return;
  void (async () => {
    try {
      await audio.seekTo(0);
      audio.play();
    } catch {
      // The inventory flow does not depend on sound.
    }
  })();
}
