export type ExpressionKey = 'neutral' | 'happy' | 'talking' | 'surprised';

export interface FaceCrop {
  /** Normalized horizontal offset (-0.5 to 0.5) */
  x: number;
  /** Normalized vertical offset (-0.5 to 0.5) */
  y: number;
  /** Zoom multiplier (0.6 to 2.4) */
  scale: number;
}

export interface PhotoSlot {
  key: ExpressionKey;
  label: string;
  prompt: string;
  hint: string;
  imageDataUrl: string | null;
  crop: FaceCrop;
}

export type RenderStyle = 'toon' | 'classic' | 'comic' | 'neon';
export type SceneTheme = 'livingroom' | 'stage' | 'space' | 'park';
export type Accessory = 'none' | 'sunglasses' | 'crown' | 'headphones' | 'partyhat';
export type VoicePreset = 'tom' | 'chipmunk' | 'normal' | 'deep' | 'robot';

export interface CharacterConfig {
  name: string;
  photos: Record<ExpressionKey, PhotoSlot>;
  style: RenderStyle;
  outfitColor: string;
  scene: SceneTheme;
  accessory: Accessory;
  voicePreset: VoicePreset;
  pitchSemitones: number;
}

export type CharacterMood =
  | 'idle'
  | 'listening'
  | 'talking'
  | 'giggling'
  | 'dizzy'
  | 'surprised';

export const EXPRESSION_SLOTS: Array<{
  key: ExpressionKey;
  label: string;
  prompt: string;
  hint: string;
  emoji: string;
}> = [
  {
    key: 'neutral',
    label: 'Neutral',
    prompt: 'Look straight ahead, relaxed face',
    hint: 'Used when your character is idle & blinking',
    emoji: '😐',
  },
  {
    key: 'talking',
    label: 'Mouth Open',
    prompt: 'Say "AAAH!" with your mouth open',
    hint: 'Drives realistic lip-sync when speaking',
    emoji: '😮',
  },
  {
    key: 'happy',
    label: 'Big Smile',
    prompt: 'Give a huge cheerful smile!',
    hint: 'Shown when laughing, giggling, or happy',
    emoji: '😄',
  },
  {
    key: 'surprised',
    label: 'Silly / Shocked',
    prompt: 'Raise your eyebrows or make a funny face',
    hint: 'Triggered when poked or surprised',
    emoji: '😲',
  },
];

export const DEFAULT_CROP: FaceCrop = { x: 0, y: 0, scale: 1.05 };

export function createInitialCharacterConfig(): CharacterConfig {
  const photos = {} as Record<ExpressionKey, PhotoSlot>;
  for (const slot of EXPRESSION_SLOTS) {
    photos[slot.key] = {
      key: slot.key,
      label: slot.label,
      prompt: slot.prompt,
      hint: slot.hint,
      imageDataUrl: null,
      crop: { ...DEFAULT_CROP },
    };
  }
  return {
    name: 'Mini Me',
    photos,
    style: 'toon',
    outfitColor: '#6366f1',
    scene: 'livingroom',
    accessory: 'none',
    voicePreset: 'tom',
    pitchSemitones: 5,
  };
}
