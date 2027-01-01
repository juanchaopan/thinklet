import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildNarrationInstruct,
  DEFAULT_SPEECH_TONE,
  NARRATION_MANIFEST,
  NARRATION_VOICE,
  narrationHash,
  type SpokenLine,
  type VoiceSettings,
} from '@thinklet/engine';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  edgeTtsCommand,
  listTargetItems,
  NARRATION_PYTHON_VERSION,
  narrateItem,
  parseNarrationArgs,
  planNarrationFolder,
} from './narration.ts';

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const fixtureContentDir = join(repoRoot, 'apps', 'api', 'test', 'fixtures', 'lesson-content');

describe('edgeTtsCommand and CLI argument parsing', () => {
  it('invokes uvx with pinned voice settings and default rate/pitch', () => {
    const cmd = edgeTtsCommand('先看拍号', '/tmp/lines-intro.mp3');

    expect(cmd.command).toBe('uvx');
    expect(cmd.args).toEqual([
      '--python',
      NARRATION_PYTHON_VERSION,
      `${NARRATION_VOICE.model}@${NARRATION_VOICE.revision}`,
      '--voice',
      NARRATION_VOICE.voice,
      '--text',
      '先看拍号',
      '--write-media',
      '/tmp/lines-intro.mp3',
    ]);
    expect(cmd.args).not.toContain('--rate');
    expect(cmd.args).not.toContain('--pitch');
  });

  it('parses book, item, book/item and --content arguments', () => {
    expect(parseNarrationArgs([])).toEqual({});
    expect(parseNarrationArgs(['--', 'abrsm-theory-grade-5'])).toEqual({
      book: 'abrsm-theory-grade-5',
    });
    expect(parseNarrationArgs(['abrsm-theory-grade-5', 'rhythm-intro'])).toEqual({
      book: 'abrsm-theory-grade-5',
      item: 'rhythm-intro',
    });
    expect(parseNarrationArgs(['abrsm-theory-grade-5/rhythm-intro'])).toEqual({
      book: 'abrsm-theory-grade-5',
      item: 'rhythm-intro',
    });
    expect(parseNarrationArgs(['--content', '/custom/content', 'b1'])).toEqual({
      contentDir: '/custom/content',
      book: 'b1',
    });
    expect(() => parseNarrationArgs(['--content'])).toThrow(/--content/);
    expect(() => parseNarrationArgs(['a', 'b', 'c'])).toThrow(/at most/i);
    expect(() => parseNarrationArgs(['a/b/c'])).toThrow(/Invalid item filter/);
  });
});

describe('planNarrationFolder', () => {
  it('keeps unchanged lines, reuses moved hashes, records changed/missing lines and removes stale MP3s', () => {
    const defaultInstruct = buildNarrationInstruct();
    const lineKept: SpokenLine = {
      path: 'lines.intro',
      text: '欢迎来到第一节课。',
      tone: DEFAULT_SPEECH_TONE,
      instruct: defaultInstruct,
      file: 'lines-intro.mp3',
      hash: narrationHash('欢迎来到第一节课。'),
    };
    const lineMoved: SpokenLine = {
      path: 'lines.summary',
      text: '总结一下今天的重点。',
      tone: DEFAULT_SPEECH_TONE,
      instruct: defaultInstruct,
      file: 'lines-summary.mp3',
      hash: narrationHash('总结一下今天的重点。'),
    };
    const lineChanged: SpokenLine = {
      path: 'lines.ask',
      text: '4/4 拍每小节有几拍？',
      say: '四四拍每小节有几拍？',
      tone: DEFAULT_SPEECH_TONE,
      instruct: defaultInstruct,
      file: 'lines-ask.mp3',
      hash: narrationHash('四四拍每小节有几拍？'),
    };

    const oldManifest = {
      'lines-intro.mp3': { path: 'lines.intro', text: lineKept.text, hash: lineKept.hash },
      'lines-old-summary.mp3': {
        path: 'lines.oldSummary',
        text: lineMoved.text,
        hash: lineMoved.hash,
      },
      'lines-ask.mp3': { path: 'lines.ask', text: '旧台词', hash: narrationHash('旧台词') },
      'lines-obsolete.mp3': {
        path: 'lines.obsolete',
        text: '已删除',
        hash: narrationHash('已删除'),
      },
    };
    const existingMp3s = new Set([
      'lines-intro.mp3',
      'lines-old-summary.mp3',
      'lines-ask.mp3',
      'lines-obsolete.mp3',
    ]);

    const plan = planNarrationFolder([lineKept, lineMoved, lineChanged], oldManifest, existingMp3s);

    expect(plan.kept).toEqual(['lines-intro.mp3']);
    expect(plan.reused).toEqual([{ from: 'lines-old-summary.mp3', to: 'lines-summary.mp3' }]);
    expect(plan.toRecord).toEqual([lineChanged]);
    expect(plan.toRemove).toEqual(['lines-obsolete.mp3', 'lines-old-summary.mp3']);
    expect(plan.manifest).toEqual({
      'lines-intro.mp3': { path: 'lines.intro', text: lineKept.text, hash: lineKept.hash },
      'lines-summary.mp3': { path: 'lines.summary', text: lineMoved.text, hash: lineMoved.hash },
      'lines-ask.mp3': { path: 'lines.ask', text: lineChanged.text, hash: lineChanged.hash },
    });
  });
});

describe('listTargetItems and narrateItem', () => {
  let tempDir: string;

  beforeEach(() => {
    tempDir = mkdtempSync(join(tmpdir(), 'thinklet-narrate-'));
    cpSync(fixtureContentDir, tempDir, { recursive: true });
  });

  afterEach(() => {
    rmSync(tempDir, { recursive: true, force: true });
  });

  it('lists all items or filters by book and item name', () => {
    const all = listTargetItems(tempDir);
    expect(all.map((entry) => `${entry.bookId}/${entry.itemName}`)).toEqual([
      'abrsm-theory-grade-5/pitch-intro',
      'abrsm-theory-grade-5/pitch-practice-1',
      'abrsm-theory-grade-5/rhythm-intro',
      'abrsm-theory-grade-5/rhythm-practice-1',
      'abrsm-theory-grade-5/rhythm-practice-2',
    ]);

    expect(
      listTargetItems(tempDir, { book: 'abrsm-theory-grade-5', item: 'rhythm-intro' }),
    ).toEqual([{ bookId: 'abrsm-theory-grade-5', itemName: 'rhythm-intro' }]);

    expect(() => listTargetItems(tempDir, { book: 'missing-book' })).toThrow(/No matching item/);
  });

  it('skips unchanged lines, records only changed/missing lines using say text, removes stale MP3s and updates manifest', () => {
    const itemDir = join(tempDir, 'books', 'abrsm-theory-grade-5', 'items', 'rhythm-intro');
    const narrationDir = join(itemDir, 'narration');
    const recordedCalls: Array<{
      spoken: string;
      outputPath: string;
      voice: VoiceSettings;
    }> = [];
    const recordLine = vi.fn(
      (spoken: string, outputPath: string, voice: VoiceSettings = NARRATION_VOICE) => {
        recordedCalls.push({ spoken, outputPath, voice });
        writeFileSync(outputPath, `mp3:${spoken}`);
      },
    );

    // All 2 lines in fixture (`lines.intro` and `lines.finish`) are already up-to-date.
    const unchanged = narrateItem({
      contentDir: tempDir,
      bookId: 'abrsm-theory-grade-5',
      itemName: 'rhythm-intro',
      recordLine,
      log: () => {},
    });
    expect(unchanged).toMatchObject({ folders: 1, kept: 2, recorded: 0, reused: 0, removed: 0 });
    expect(recordLine).not.toHaveBeenCalled();

    // Alter `lines.finish` (with `say`), leave `lines.intro` intact, and add a stale MP3.
    writeFileSync(join(narrationDir, 'lines-stale.mp3'), 'stale');
    const itemYamlPath = join(itemDir, 'item.yaml');
    const updatedYaml = readFileSync(itemYamlPath, 'utf8').replace(
      'finish: 数对了，这就是四四拍。',
      'finish:\n      text: 数对了，这就是 4/4 拍。\n      say: 数对了，这就是四拍子。',
    );
    writeFileSync(itemYamlPath, updatedYaml, 'utf8');

    const updated = narrateItem({
      contentDir: tempDir,
      bookId: 'abrsm-theory-grade-5',
      itemName: 'rhythm-intro',
      recordLine,
      log: () => {},
    });

    expect(updated).toMatchObject({ folders: 1, kept: 1, recorded: 1, reused: 0, removed: 1 });
    expect(existsSync(join(narrationDir, 'lines-stale.mp3'))).toBe(false);
    expect(recordedCalls.map((call) => call.spoken)).toEqual(['数对了，这就是四拍子。']);
    expect(recordedCalls[0]).toMatchObject({
      voice: NARRATION_VOICE,
    });

    const manifest = JSON.parse(
      readFileSync(join(narrationDir, NARRATION_MANIFEST), 'utf8'),
    ) as Record<string, { path: string; text: string; hash: string }>;
    expect(manifest['lines-finish.mp3']).toEqual({
      path: 'lines.finish',
      text: '数对了，这就是 4/4 拍。',
      hash: narrationHash('数对了，这就是四拍子。'),
    });

    // Deleting an existing MP3 re-records only that missing file.
    unlinkSync(join(narrationDir, 'lines-intro.mp3'));
    const reRecorded = narrateItem({
      contentDir: tempDir,
      bookId: 'abrsm-theory-grade-5',
      itemName: 'rhythm-intro',
      recordLine,
      log: () => {},
    });
    expect(reRecorded).toMatchObject({ folders: 1, kept: 1, recorded: 1, reused: 0, removed: 0 });
  });

  it('reuses shifted (0->1, 1->2) and swapped (0<->1) lines without clobbering, and preserves disk on synthesis failure', () => {
    const workflowYaml = [
      'summary: 测试列表旁白的流程',
      'grades:',
      '  from: grade-4',
      '  to: grade-8',
      'params:',
      '  title:',
      '    type: text',
      '    required: true',
      '  narration:',
      '    type: folder',
      '    required: true',
      '  lines:',
      '    type: list',
      '    required: true',
      '    each:',
      '      line:',
      '        type: speech',
      'controls:',
      '  narrator:',
      '    needs: [narrate]',
      '    component: narration',
      '    inputs:',
      '      folder: $narration',
      'layouts:',
      '  stage:',
      '    place:',
      '      main: narrator',
      '    variants:',
      '      - columns: [1fr]',
      '        rows: [auto]',
      '        areas: [main]',
      'scenes:',
      '  s:',
      '    layout: stage',
      'sequence: [s]',
    ].join('\n');
    writeFileSync(join(tempDir, 'workflows', 'list-speech.yaml'), workflowYaml, 'utf8');

    const itemDir = join(tempDir, 'books', 'abrsm-theory-grade-5', 'items', 'shift-test');
    const narrationDir = join(itemDir, 'narration');
    mkdirSync(narrationDir, { recursive: true });
    const itemYamlPath = join(itemDir, 'item.yaml');

    const writeLines = (lines: readonly string[]) => {
      writeFileSync(
        itemYamlPath,
        [
          'workflow: list-speech',
          'theme: warm-paper',
          'params:',
          '  title: 移位测试',
          '  narration: narration',
          '  lines:',
          ...lines.map((line) => `    - line: ${line}`),
        ].join('\n'),
        'utf8',
      );
    };
    const readLines = (count: number) =>
      Array.from({ length: count }, (_, index) =>
        readFileSync(join(narrationDir, `lines-${index}-line.mp3`), 'utf8'),
      );
    const runItem = (recorder: (spoken: string, outputPath: string) => void) =>
      narrateItem({
        contentDir: tempDir,
        bookId: 'abrsm-theory-grade-5',
        itemName: 'shift-test',
        recordLine: recorder,
        log: () => {},
      });

    const recordLine = vi.fn((spoken: string, outputPath: string) => {
      writeFileSync(outputPath, `audio:${spoken}`, 'utf8');
    });

    // Initial recording: 0=A, 1=B.
    writeLines(['第一句', '第二句']);
    expect(runItem(recordLine)).toMatchObject({ kept: 0, reused: 0, recorded: 2, removed: 0 });
    expect(readLines(2)).toEqual(['audio:第一句', 'audio:第二句']);

    // Shift forward: insert new line at 0 so 0->1 and 1->2.
    recordLine.mockClear();
    writeLines(['新开头', '第一句', '第二句']);
    expect(runItem(recordLine)).toMatchObject({ kept: 0, reused: 2, recorded: 1, removed: 0 });
    expect(recordLine).toHaveBeenCalledTimes(1);
    expect(readLines(3)).toEqual(['audio:新开头', 'audio:第一句', 'audio:第二句']);

    // Swap 0<->1 while keeping index 2.
    recordLine.mockClear();
    writeLines(['第一句', '新开头', '第二句']);
    expect(runItem(recordLine)).toMatchObject({ kept: 1, reused: 2, recorded: 0, removed: 0 });
    expect(recordLine).not.toHaveBeenCalled();
    expect(readLines(3)).toEqual(['audio:第一句', 'audio:新开头', 'audio:第二句']);

    // Failing synthesis leaves existing MP3s and manifest intact and cleans up temp staging dir.
    const manifestBefore = readFileSync(join(narrationDir, NARRATION_MANIFEST), 'utf8');
    writeLines(['新开头', '第一句', '会失败的新句子']);
    expect(() =>
      runItem(() => {
        throw new Error('edge-tts failed');
      }),
    ).toThrow(/edge-tts failed/);
    expect(readLines(3)).toEqual(['audio:第一句', 'audio:新开头', 'audio:第二句']);
    expect(readFileSync(join(narrationDir, NARRATION_MANIFEST), 'utf8')).toBe(manifestBefore);
    expect(
      readdirSync(narrationDir).filter((entry) => entry.startsWith('.narrate-stage-')),
    ).toEqual([]);
  });

  it('skips practice items that have no narration folder cleanly', () => {
    const recordLine = vi.fn();
    const summary = narrateItem({
      contentDir: tempDir,
      bookId: 'abrsm-theory-grade-5',
      itemName: 'rhythm-practice-1',
      recordLine,
      log: () => {},
    });

    expect(summary).toEqual({
      bookId: 'abrsm-theory-grade-5',
      itemName: 'rhythm-practice-1',
      folders: 0,
      kept: 0,
      reused: 0,
      recorded: 0,
      removed: 0,
    });
    expect(recordLine).not.toHaveBeenCalled();
  });
});
