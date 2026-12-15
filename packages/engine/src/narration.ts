import type { ParamDeclarations, WorkflowFile } from '@thinklet/contracts';
import { valuesOfType } from './params.js';
import { isRecord, resolveInputs } from './references.js';
import { itemScope } from './sequence.js';
import { sha256 } from './sha256.js';

// Narration (decision 0043). Every value of the parameter type `speech` is
// a spoken line: a text, or `{ text, say }` when the voice reads `say`
// instead of the subtitle's text. Each is recorded into the item's
// narration folder under a file named by the value's path, and the
// folder's manifest records, for each file, the path, the text and a hash
// of what was said and the voice settings, so a check knows a recording
// still matches its line. The recording tool and the checks compute the
// hash here, so they always agree.

/** The parameter type of a spoken line. */
export const SPEECH_TYPE = 'speech';

/** The interface of the placeholder that speaks; its `folder` input is the narration folder. */
export const NARRATE_INTERFACE = 'narrate';

/** The manifest's file name in a narration folder. */
export const NARRATION_MANIFEST = 'manifest.json';

/** What a line is recorded with: the voice, and the tool that records it, pinned. */
export interface VoiceSettings {
  voice: string;
  tool: string;
}

/** The voice every line is recorded with, at its default rate and pitch. */
export const NARRATION_VOICE: VoiceSettings = {
  voice: 'zh-CN-XiaoxiaoNeural',
  tool: 'edge-tts==7.3.1',
};

/** A spoken line of an item. */
export interface SpokenLine {
  /** The value's path among the item's parameters: the line's id. */
  path: string;
  /** The subtitle. */
  text: string;
  /** What the voice reads, where it differs from the subtitle. */
  say?: string;
  /** The recording's file name in the narration folder. */
  file: string;
  /** The hash of what is said and the voice settings. */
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

/** The hash of a spoken text with the voice settings: 16 hex digits of SHA-256. */
export function narrationHash(spoken: string, voice: VoiceSettings = NARRATION_VOICE): string {
  return sha256(`${voice.voice}|${voice.tool}|${spoken}`).slice(0, 16);
}

/** Every spoken line of an item, in the order its parameters declare them. */
export function spokenLines(
  declarations: ParamDeclarations,
  params: Readonly<Record<string, unknown>>,
  voice: VoiceSettings = NARRATION_VOICE,
): SpokenLine[] {
  return Object.entries(valuesOfType(declarations, params, SPEECH_TYPE)).flatMap(
    ([path, value]) => {
      const text = typeof value === 'string' ? value : isRecord(value) ? value['text'] : undefined;
      if (typeof text !== 'string') return [];
      const say = isRecord(value) && typeof value['say'] === 'string' ? value['say'] : undefined;
      const line: SpokenLine = {
        path,
        text,
        file: recordingFile(path),
        hash: narrationHash(say ?? text, voice),
      };
      return [say === undefined ? line : { ...line, say }];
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
