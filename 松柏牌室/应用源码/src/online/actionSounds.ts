export const actionSounds = {
  fold: require("../../assets/feedback/fold.wav"),
  check: require("../../assets/feedback/check.wav"),
  call: require("../../assets/feedback/call.wav"),
  raise: require("../../assets/feedback/raise.wav"),
  deal: require("../../assets/feedback/deal.wav"),
  flip: require("../../assets/feedback/flip.wav"),
  allin: require("../../assets/feedback/allin.wav"),
  pot: require("../../assets/feedback/pot.wav"),
  tick: require("../../assets/feedback/tick.wav"),
  slider: require("../../assets/feedback/slider.wav"),
  tap: require("../../assets/feedback/tap.wav"),
} as const;

export type SoundAction = keyof typeof actionSounds;

export type VoicePack = "female" | "male" | "off";

export const voiceSounds = {
  female: {
    check: require("../../assets/feedback/voice/female/01-check.mp3"),
    call: require("../../assets/feedback/voice/female/02-call.mp3"),
    raise: require("../../assets/feedback/voice/female/03-raise.mp3"),
    fold: require("../../assets/feedback/voice/female/04-fold.mp3"),
    allin: require("../../assets/feedback/voice/female/05-all-in.mp3"),
  },
  male: {
    check: require("../../assets/feedback/voice/male/01-check.mp3"),
    call: require("../../assets/feedback/voice/male/02-call.mp3"),
    raise: require("../../assets/feedback/voice/male/03-raise.mp3"),
    fold: require("../../assets/feedback/voice/male/04-fold.mp3"),
    allin: require("../../assets/feedback/voice/male/05-all-in.mp3"),
  },
} as const;

export type VoiceCue = keyof typeof voiceSounds.female;

export function hasActionVoice(action: SoundAction): action is VoiceCue {
  return Object.hasOwn(voiceSounds.female, action);
}

export type ActionPlayOptions = {
  voicePack?: VoicePack;
  haptic?: boolean;
};

/** 对手使用与本人不同的声线，清晰区分「我」与「对手」的行动播报 */
export function opponentVoicePack(pack: VoicePack): VoicePack {
  if (pack === "female") return "male";
  if (pack === "male") return "female";
  return "off";
}

/** 音频全局偏好（默认：物理音效开 + 女声中文播报开） */
export const audioPrefs = {
  sfx: true,
  voice: "female" as VoicePack,
};

export function setAudioPrefs(next: Partial<{ sfx: boolean; voice: VoicePack }>) {
  if (next.sfx !== undefined) audioPrefs.sfx = next.sfx;
  if (next.voice !== undefined) audioPrefs.voice = next.voice;
}
