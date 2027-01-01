import {
  speechValueSchema,
  type ParamDeclarations,
  type SpeechTone,
  type WorkflowFile,
} from '@thinklet/contracts';
import { valuesOfType } from './params.js';
import { isRecord, resolveInputs } from './references.js';
import { itemScope } from './sequence.js';
import { sha256 } from './sha256.js';

// Narration (decision 0043). Every value of the parameter type `speech` is
// a spoken line: a non-empty string, or `{ text, say?, tone?, focus? }`.
// Each line is recorded into the item's narration folder under a file named
// by the value's path, and the folder's manifest records, for each file,
// the path, the text and a hash of what was said, the resolved instruction
// prompt and the pinned Qwen3-TTS voice settings, so a check knows a
// recording still matches its line.

/** The parameter type of a spoken line. */
export const SPEECH_TYPE = 'speech';

/** The interface of the placeholder that speaks; its `folder` input is the narration folder. */
export const NARRATE_INTERFACE = 'narrate';

/** The manifest's file name in a narration folder. */
export const NARRATION_MANIFEST = 'manifest.json';

/** Default tone when a speech parameter omits `tone` (never inferred from path). */
export const DEFAULT_SPEECH_TONE: SpeechTone = 'explain';

/** Symmetric restrained teacher tone templates for Qwen3-TTS `instruct` (decision 0043). */
export const NARRATION_TONE_PROMPTS: Readonly<Record<SpeechTone, string>> = {
  explain: '用自然平和、吐字清晰、语速适中的女老师讲课语气说，停顿自然，不要夸张。',
  ask: '用自然亲切、吐字清晰、语速适中的女老师提问语气说，停顿自然，不要夸张。',
  praise: '用温和微笑、吐字清晰、语速适中的女老师肯定语气说，停顿自然，不要夸张。',
  hint: '用温和耐心、吐字清晰、语速适中的女老师提示语气说，停顿自然，不要夸张。',
};

/**
 * Builds the deterministic Qwen3-TTS `instruct` prompt from a speech line's
 * tone and optional semantic focus words.
 */
export function buildNarrationInstruct(
  tone: SpeechTone = DEFAULT_SPEECH_TONE,
  focus?: readonly string[],
): string {
  const base = NARRATION_TONE_PROMPTS[tone];
  if (!focus || focus.length === 0) return base;
  return `${base}${focus.map((word) => `“${word.trim()}”`).join('')}略作强调即可。`;
}

/** What a line is recorded with: speaker, pinned model and revision, and language. */
export interface VoiceSettings {
  readonly voice: string;
  readonly model: string;
  readonly revision: string;
  readonly language: string;
}

/** The pinned Qwen3-TTS voice settings every line is recorded with (decision 0043). */
export const NARRATION_VOICE: VoiceSettings = {
  voice: 'Serena',
  model: 'Qwen/Qwen3-TTS-12Hz-1.7B-CustomVoice',
  revision: '0c0e3051f131929182e2c023b9537f8b1c68adfe',
  language: 'Chinese',
};

/** A spoken line of an item. */
export interface SpokenLine {
  /** The value's path among the item's parameters: the line's id. */
  path: string;
  /** The subtitle. */
  text: string;
  /** What the voice reads, where it differs from the subtitle. */
  say?: string;
  /** The explicit or default speech tone. */
  tone: SpeechTone;
  /** Optional semantic focus words to emphasize slightly. */
  focus?: readonly string[];
  /** The deterministic TTS instruction prompt built from `tone` and `focus`. */
  instruct: string;
  /** The recording's file name in the narration folder. */
  file: string;
  /** The hash of what is said, the instruction prompt and the voice settings. */
  hash: string;
}

/** One recording as the manifest records it. */
export interface ManifestEntry {
  path: string;
  text: string;
  hash: string;
}

/** A narration folder's manifest: each recording by its file name. */
export type NarrationManifest = Record<string, ManifestEntry>;

/** The recording's file name for a value's path: each run of other characters becomes a hyphen. */
export function recordingFile(path: string): string {
  return `${path.replace(/[^A-Za-z0-9]+/g, '-')}.mp3`;
}

/** The hash of a spoken text, its instruction prompt and the voice settings: 16 hex digits of SHA-256. */
export function narrationHash(
  spoken: string,
  instruct: string = buildNarrationInstruct(),
  voice: VoiceSettings = NARRATION_VOICE,
): string {
  return sha256(
    `${voice.voice}|${voice.model}@${voice.revision}|${voice.language}|${instruct}|${spoken}`,
  ).slice(0, 16);
}

function toSpokenLine(path: string, value: unknown, voice: VoiceSettings): SpokenLine | null {
  const parsed = speechValueSchema.safeParse(value);
  if (!parsed.success) return null;
  const speech = typeof parsed.data === 'string' ? { text: parsed.data } : parsed.data;
  const tone = speech.tone ?? DEFAULT_SPEECH_TONE;
  const focus = speech.focus?.map((word) => word.trim());
  const instruct = buildNarrationInstruct(tone, focus);
  return {
    path,
    text: speech.text,
    ...(speech.say === undefined ? {} : { say: speech.say }),
    tone,
    ...(focus === undefined ? {} : { focus }),
    instruct,
    file: recordingFile(path),
    hash: narrationHash(speech.say ?? speech.text, instruct, voice),
  };
}

/** Every spoken line of an item, in the order its parameters declare them. */
export function spokenLines(
  declarations: ParamDeclarations,
  params: Readonly<Record<string, unknown>>,
  voice: VoiceSettings = NARRATION_VOICE,
): SpokenLine[] {
  return Object.entries(valuesOfType(declarations, params, SPEECH_TYPE)).flatMap(
    ([path, value]) => {
      const line = toSpokenLine(path, value, voice);
      return line === null ? [] : [line];
    },
  );
}

/**
 * The narration folders of an item: the `folder` input of each placeholder
 * that needs the narrate interface, as a path inside the item's folder
 * without a trailing `/`.
 */
export function narrationFolders(
  workflow: Pick<WorkflowFile, 'params' | 'controls'>,
  params: Readonly<Record<string, unknown>>,
): string[] {
  const scope = itemScope(workflow, params, { name: '', book: [] });
  const folders = new Set<string>();
  for (const control of Object.values(workflow.controls)) {
    if (!control.needs?.includes(NARRATE_INTERFACE)) continue;
    const inputs = resolveInputs(control.inputs, scope).value;
    const folder = isRecord(inputs) ? inputs['folder'] : undefined;
    if (typeof folder === 'string' && folder !== '') folders.add(folder.replace(/\/+$/, ''));
  }
  return [...folders];
}

function isEntry(value: unknown): value is ManifestEntry {
  return (
    isRecord(value) &&
    typeof value['path'] === 'string' &&
    typeof value['text'] === 'string' &&
    typeof value['hash'] === 'string'
  );
}

/** A manifest read from its file, or null when it is not one: each file name with its path, text and hash. */
export function readNarrationManifest(value: unknown): NarrationManifest | null {
  if (!isRecord(value)) return null;
  const entries = Object.entries(value);
  return entries.every(([, entry]) => isEntry(entry)) ? (value as NarrationManifest) : null;
}
