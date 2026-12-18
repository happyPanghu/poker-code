import { useEffect, useRef } from "react";
import { Asset } from "expo-asset";
import {
  actionSounds,
  audioPrefs,
  hasActionVoice,
  voiceSounds,
  type ActionPlayOptions,
  type SoundAction,
  type VoiceCue,
  type VoicePack,
} from "./actionSounds";

export function warnTurnEnding(urgent: boolean) {
  navigator.vibrate?.(urgent ? 150 : 80);
}

export function raiseSliderImpact(heavy: boolean) {
  navigator.vibrate?.(heavy ? 85 : 32);
}

export function useActionFeedback() {
  const context = useRef<AudioContext | null>(null);
  const buffers = useRef(new Map<string, Promise<AudioBuffer>>());

  useEffect(
    () => () => {
      void context.current?.close().catch(() => {});
      context.current = null;
    },
    [],
  );

  function ensureAudio() {
    if (typeof AudioContext === "undefined") return null;
    const audio = (context.current ??= new AudioContext());
    if (audio.state === "suspended") void audio.resume().catch(() => {});
    return audio;
  }

  function loadBuffer(key: string, mod: number) {
    const audio = ensureAudio();
    if (!audio) return null;
    if (!buffers.current.has(key)) {
      const p = fetch(Asset.fromModule(mod).uri)
        .then((r) => r.arrayBuffer())
        .then((bytes) => audio.decodeAudioData(bytes));
      buffers.current.set(key, p);
      void p.catch(() => buffers.current.delete(key));
    }
    return { audio, promise: buffers.current.get(key)! };
  }

  function playKey(key: string, mod: number) {
    const loaded = loadBuffer(key, mod);
    if (!loaded) return;
    void loaded.promise
      .then((buffer) => {
        if (loaded.audio.state !== "running") return;
        const source = loaded.audio.createBufferSource();
        source.buffer = buffer;
        source.connect(loaded.audio.destination);
        source.start();
      })
      .catch(() => {});
  }

  function playVoice(cue: VoiceCue, packOverride?: VoicePack) {
    const pack = packOverride ?? audioPrefs.voice;
    if (pack === "off") return;
    playKey(`voice:${pack}:${cue}`, voiceSounds[pack][cue]);
  }

  return {
    prepare(action: SoundAction, packOverride?: VoicePack) {
      if (audioPrefs.sfx) loadBuffer(`sfx:${action}`, actionSounds[action]);
      const pack = packOverride ?? audioPrefs.voice;
      if (pack !== "off" && hasActionVoice(action)) {
        loadBuffer(`voice:${pack}:${action}`, voiceSounds[pack][action]);
      }
    },
    play(action: SoundAction, fromSlider = false, options?: ActionPlayOptions) {
      if (options?.haptic !== false) {
        if (fromSlider) raiseSliderImpact(true);
        else
          navigator.vibrate?.(
            action === "raise" || action === "allin" ? 35 : 18,
          );
      }

      if (audioPrefs.sfx) {
        playKey(`sfx:${action}`, actionSounds[action]);
      }

      if (hasActionVoice(action)) playVoice(action, options?.voicePack);
    },
  };
}
