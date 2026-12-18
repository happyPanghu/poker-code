import { useAudioPlayer } from "expo-audio";
import { impactAsync, ImpactFeedbackStyle } from "expo-haptics";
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
  void impactAsync(
    urgent ? ImpactFeedbackStyle.Heavy : ImpactFeedbackStyle.Medium,
  ).catch(() => {});
}

export function raiseSliderImpact(heavy: boolean) {
  void impactAsync(
    heavy ? ImpactFeedbackStyle.Heavy : ImpactFeedbackStyle.Medium,
  ).catch(() => {});
}

export function useActionFeedback() {
  const sfxPlayers: Record<SoundAction, ReturnType<typeof useAudioPlayer>> = {
    fold: useAudioPlayer(actionSounds.fold),
    check: useAudioPlayer(actionSounds.check),
    call: useAudioPlayer(actionSounds.call),
    raise: useAudioPlayer(actionSounds.raise),
    deal: useAudioPlayer(actionSounds.deal),
    flip: useAudioPlayer(actionSounds.flip),
    allin: useAudioPlayer(actionSounds.allin),
    pot: useAudioPlayer(actionSounds.pot),
    tick: useAudioPlayer(actionSounds.tick),
    slider: useAudioPlayer(actionSounds.slider),
    tap: useAudioPlayer(actionSounds.tap),
  };

  const femaleVoice: Record<VoiceCue, ReturnType<typeof useAudioPlayer>> = {
    check: useAudioPlayer(voiceSounds.female.check),
    call: useAudioPlayer(voiceSounds.female.call),
    raise: useAudioPlayer(voiceSounds.female.raise),
    fold: useAudioPlayer(voiceSounds.female.fold),
    allin: useAudioPlayer(voiceSounds.female.allin),
  };

  const maleVoice: Record<VoiceCue, ReturnType<typeof useAudioPlayer>> = {
    check: useAudioPlayer(voiceSounds.male.check),
    call: useAudioPlayer(voiceSounds.male.call),
    raise: useAudioPlayer(voiceSounds.male.raise),
    fold: useAudioPlayer(voiceSounds.male.fold),
    allin: useAudioPlayer(voiceSounds.male.allin),
  };

  function playVoice(cue: VoiceCue, packOverride?: VoicePack) {
    const pack = packOverride ?? audioPrefs.voice;
    if (pack === "off") return;
    const bank = pack === "male" ? maleVoice : femaleVoice;
    const player = bank[cue];
    if (!player) return;
    void player
      .seekTo(0)
      .then(() => player.play())
      .catch(() => {});
  }

  return {
    prepare(_action: SoundAction, _packOverride?: VoicePack) {},
    play(action: SoundAction, fromSlider = false, options?: ActionPlayOptions) {
      if (options?.haptic !== false) {
        if (fromSlider) raiseSliderImpact(true);
        else
          void impactAsync(
            action === "raise" || action === "allin"
              ? ImpactFeedbackStyle.Medium
              : ImpactFeedbackStyle.Light,
          ).catch(() => {});
      }

      if (audioPrefs.sfx) {
        const player = sfxPlayers[action];
        void player
          .seekTo(0)
          .then(() => player.play())
          .catch(() => {});
      }

      if (hasActionVoice(action)) playVoice(action, options?.voicePack);
    },
  };
}
