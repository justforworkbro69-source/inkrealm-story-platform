/**
 * Shared reader appearance preferences for INKREALM reading surfaces (the
 * in-app reader on the home route and the standalone chapter page). Keeping
 * one definition means both surfaces show the same themes and typography and
 * both persist settings under the same localStorage key.
 */
export const READER_PALETTES = {
 parchment:{background:'#F7F0E3',ink:'#342D27',shell:'#EDE3D2',panel:'#F8F2E8',border:'#D8CBB6',accent:'#8A6735'},
 white:{background:'#F1F0EC',ink:'#292A2D',shell:'#E8E7E2',panel:'#F6F5F1',border:'#D3D2CC',accent:'#6256C7'},
 'warm-gray':{background:'#E9E8E4',ink:'#303238',shell:'#DEDED9',panel:'#F1F0EC',border:'#C9C9C2',accent:'#6256C7'},
 'soft-green':{background:'#E7EEE8',ink:'#29382F',shell:'#DCE7DE',panel:'#F0F5F0',border:'#C7D6C9',accent:'#47785D'},
 sepia:{background:'#F0E2C8',ink:'#493A27',shell:'#E5D4B6',panel:'#F7EBD5',border:'#D3BE99',accent:'#8B6533'},
 slate:{background:'#26313D',ink:'#E8EDF3',shell:'#202A35',panel:'#2D3946',border:'#465462',accent:'#8D9FEA'},
 night:{background:'#171B24',ink:'#EEF0F4',shell:'#1D2430',panel:'#232B38',border:'#394454',accent:'#9C8BEA'},
 lavender:{background:'#F0ECF6',ink:'#342D3E',shell:'#E5DDEC',panel:'#F7F3FA',border:'#D3C7DE',accent:'#7651B8'},
 inkstone:{background:'#E7F0F3',ink:'#20343D',shell:'#DCE9ED',panel:'#F1F7F8',border:'#C2D7DE',accent:'#176783'}
} as const;

export type ReaderTheme = keyof typeof READER_PALETTES;
export type ReaderTypeface = 'atkinson' | 'sans' | 'serif';

export type SpeechTone = 'balanced' | 'warm' | 'bright' | 'calm' | 'deep' | 'lively' | 'horror' | 'scifi' | 'fantasy' | 'mystery' | 'romance' | 'adventure' | 'drama' | 'comedy';

/** Voice family an engine routes a tone toward when the reader has not picked a voice. */
export type SpeechToneVoiceFamily = 'deep' | 'high' | 'neutral';

/** Narration tone presets for "Listen to Chapter". Each tone shapes voice family, rate, pitch and volume so tones sound distinctly different on every platform (some ignore pitch entirely, so voice + rate + volume carry the difference there). */
export const SPEECH_TONES: { id: SpeechTone; label: string; rate: number; pitch: number; volume: number; family: SpeechToneVoiceFamily; hint: string }[] = [
  { id: 'balanced', label: 'Balanced', rate: 1, pitch: 1, volume: 1, family: 'neutral', hint: 'Natural default narration' },
  { id: 'warm', label: 'Warm', rate: 0.88, pitch: 0.82, volume: 0.95, family: 'high', hint: 'Soft, gentle storyteller' },
  { id: 'bright', label: 'Bright', rate: 1.06, pitch: 1.35, volume: 1, family: 'high', hint: 'Clear and lifted' },
  { id: 'calm', label: 'Calm', rate: 0.8, pitch: 0.9, volume: 0.85, family: 'neutral', hint: 'Slow and soothing' },
  { id: 'deep', label: 'Deep', rate: 0.85, pitch: 0.55, volume: 1, family: 'deep', hint: 'Low and dramatic' },
  { id: 'lively', label: 'Lively', rate: 1.25, pitch: 1.25, volume: 1, family: 'high', hint: 'Energetic pace' },
  { id: 'horror', label: 'Horror', rate: 0.7, pitch: 0.5, volume: 0.8, family: 'deep', hint: 'Eerie dread \u00b7 slow and low' },
  { id: 'scifi', label: 'Sci-Fi', rate: 0.95, pitch: 0.75, volume: 0.95, family: 'neutral', hint: 'Cool, measured futurism' },
  { id: 'fantasy', label: 'Fantasy', rate: 0.82, pitch: 0.62, volume: 1, family: 'deep', hint: 'Grand epic storyteller' },
  { id: 'mystery', label: 'Mystery', rate: 0.78, pitch: 0.6, volume: 0.85, family: 'deep', hint: 'Hushed suspense' },
  { id: 'romance', label: 'Romance', rate: 0.85, pitch: 1.25, volume: 0.95, family: 'high', hint: 'Soft and intimate' },
  { id: 'adventure', label: 'Adventure', rate: 1.18, pitch: 0.85, volume: 1.05, family: 'deep', hint: 'Bold and daring' },
  { id: 'drama', label: 'Drama', rate: 0.82, pitch: 0.6, volume: 0.95, family: 'deep', hint: 'Somber and emotional' },
  { id: 'comedy', label: 'Comedy', rate: 1.3, pitch: 1.45, volume: 1.05, family: 'high', hint: 'Light and bouncy' },
];

export interface ReaderSettings {
  fontSize: number;
  typeface: ReaderTypeface;
  lineSpacing: number;
  width: number;
  widePage: boolean;
  theme: ReaderTheme;
  /** Auto-scroll speed 1..5 (shared with the cross-device preferences record). */
  scrollSpeed: number;
  /** Narration tone preset for Listen to Chapter (device-local). */
  speechTone?: SpeechTone;
  /** Preferred system voice URI for Listen to Chapter (device-local). */
  speechVoice?: string;
}

export const READER_SETTINGS_STORAGE_KEY = 'inkrealm-reader-settings';

export const DEFAULT_READER_SETTINGS: ReaderSettings = {
  fontSize: 18,
  typeface: 'atkinson',
  lineSpacing: 1.9,
  width: 980,
  widePage: true,
  theme: 'night',
  scrollSpeed: 2,
  speechTone: 'balanced',
  speechVoice: '',
};

/** Font-family CSS for a reader typeface choice. */
export function readerFontFamily(typeface: ReaderTypeface): string {
  return typeface === 'atkinson' ? 'Atkinson Hyperlegible, Arial, sans-serif' : typeface === 'serif' ? 'Georgia, Times New Roman, serif' : 'Inter, Helvetica Neue, sans-serif';
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** Loads locally stored reader settings, clamped to the supported ranges. */
export function loadLocalReaderSettings(): ReaderSettings {
  const fallback = { ...DEFAULT_READER_SETTINGS };
  try {
    const raw = window.localStorage.getItem(READER_SETTINGS_STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<ReaderSettings>;
    return {
      fontSize: clamp(Number(parsed.fontSize) || fallback.fontSize, 15, 30),
      typeface: (['atkinson', 'sans', 'serif'] as const).includes(parsed.typeface as ReaderTypeface) ? (parsed.typeface as ReaderTypeface) : fallback.typeface,
      lineSpacing: clamp(Number(parsed.lineSpacing) || fallback.lineSpacing, 1.3, 2.6),
      width: clamp(Number(parsed.width) || fallback.width, 480, 1100),
      widePage: Boolean(parsed.widePage),
      scrollSpeed: clamp(Math.round(Number(parsed.scrollSpeed) || fallback.scrollSpeed), 1, 5),
      theme: Object.prototype.hasOwnProperty.call(READER_PALETTES, parsed.theme ?? '') ? (parsed.theme as ReaderTheme) : fallback.theme,
      speechTone: SPEECH_TONES.some(t => t.id === parsed.speechTone) ? (parsed.speechTone as SpeechTone) : fallback.speechTone ?? 'balanced',
      speechVoice: typeof parsed.speechVoice === 'string' ? parsed.speechVoice.slice(0, 200) : fallback.speechVoice,
    };
  } catch {
    return fallback;
  }
}

/** Persists reader settings to localStorage (client only). */
export function saveLocalReaderSettings(settings: ReaderSettings): void {
  try {
    window.localStorage.setItem(READER_SETTINGS_STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Storage may be unavailable (private mode); reading still works for this session.
  }
}

/**
 * Chapter progress 0..100 from the page scroll position. Returns 100 when the
 * page cannot scroll (short chapters are finished once opened).
 */
export function computeReaderProgressPercent(): number {
  const doc = document.documentElement;
  const max = Math.max(1, doc.scrollHeight - window.innerHeight);
  return Math.min(100, Math.max(0, Math.round((window.scrollY / max) * 100)));
}
