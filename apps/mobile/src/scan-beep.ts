let scanAudio: AudioContext | null = null;

function resumeScanAudio() {
  try {
    if (typeof window === "undefined" || !window.AudioContext) return;
    scanAudio ??= new window.AudioContext();
    if (scanAudio.state !== "running") {
      return scanAudio.resume().catch(() => undefined);
    }
  } catch {
    // El mensaje en pantalla sigue confirmando la lectura.
  }
}

export function enableScanAudio() {
  void resumeScanAudio();
}

export async function playScanBeep() {
  const requestedAt = Date.now();
  await resumeScanAudio();
  const audio = scanAudio;
  if (audio?.state !== "running" || Date.now() - requestedAt > 500) return;
  const tone = audio.createOscillator();
  const volume = audio.createGain();
  const time = audio.currentTime;
  tone.frequency.value = 1040;
  volume.gain.setValueAtTime(0, time);
  volume.gain.linearRampToValueAtTime(0.23, time + 0.012);
  volume.gain.exponentialRampToValueAtTime(0.001, time + 0.14);
  tone.connect(volume).connect(audio.destination);
  tone.onended = () => {
    tone.disconnect();
    volume.disconnect();
  };
  tone.start(time);
  tone.stop(time + 0.15);
}
