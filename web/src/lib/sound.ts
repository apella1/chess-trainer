import { loadPreferences } from "@/lib/preferences";

/**
 * Short synthesized tones (Web Audio API: no audio files, no dependency). They play only when
 * the Sound setting is on, and fail silently where audio is unavailable.
 */
export type SoundKind = "move" | "correct" | "wrong" | "timeout";

/** Each tone: [frequency Hz, start s, duration s]. */
export const SOUND_NOTES: Record<SoundKind, [number, number, number][]> = {
  move: [[440, 0, 0.06]],
  correct: [[660, 0, 0.1], [880, 0.1, 0.16]],
  wrong: [[330, 0, 0.12], [247, 0.12, 0.2]],
  timeout: [[523, 0, 0.1], [392, 0.12, 0.1], [262, 0.24, 0.24]],
};

const VOLUME = 0.08;

let context: AudioContext | null = null;

export function playSound(kind: SoundKind, force = false) {
  if (!force && !loadPreferences().sound) return;
  try {
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    context ??= new Ctx();
    const ctx = context;
    if (ctx.state === "suspended") void ctx.resume();
    for (const [freq, start, duration] of SOUND_NOTES[kind]) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const t0 = ctx.currentTime + start;
      osc.type = "sine";
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(VOLUME, t0);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t0);
      osc.stop(t0 + duration);
    }
  } catch {
    // No audio available: sounds are optional.
  }
}
