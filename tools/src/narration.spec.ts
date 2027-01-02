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
  parseNarrationSegments,
  type SpokenLine,
  type VoiceSettings,
} from '@thinklet/engine';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createQwenTtsWorker,
  DEFAULT_BATCH_SIZE,
  formatFlaggedReport,
  listTargetItems,
  narrateItem,
  parseNarrationArgs,
  planNarrationFolder,
  qwenTtsWorkerCommand,
  type SynthesisRequest,
  type SynthesisResult,
} from './narration.ts';

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const fixtureContentDir = join(repoRoot, 'apps', 'api', 'test', 'fixtures', 'lesson-content');

function mockSynthesizeResult(
  req: SynthesisRequest,
  overrides: Partial<SynthesisResult> = {},
): SynthesisResult {
  const effectiveChars = Math.max(1, req.text.length);
  const durationSec = Number((effectiveChars * 0.24).toFixed(3));
  return {
    id: req.id,
    outputPath: req.outputPath,
    durationSec,
    effectiveChars,
    secPerChar: 0.24,
    attempts: 1,
    flagged: false,
    ...overrides,
  };
}

describe('qwenTtsWorkerCommand and CLI argument parsing', () => {
  it('builds the uv run command with pinned Qwen3-TTS voice settings and batch size', () => {
    const cmd = qwenTtsWorkerCommand({ repoRoot });
    const projectDir = join(repoRoot, 'tools', 'narration-tts');

    expect(cmd.command).toBe('uv');
    expect(cmd.args).toEqual([
      'run',
      '--project',
      projectDir,
      '--frozen',
      'python',
      join(projectDir, 'synthesize.py'),
      '--model',
      NARRATION_VOICE.model,
      '--revision',
      NARRATION_VOICE.revision,
      '--speaker',
      NARRATION_VOICE.voice,
      '--language',
      NARRATION_VOICE.language,
      '--batch-size',
      String(DEFAULT_BATCH_SIZE),
    ]);

    const customCmd = qwenTtsWorkerCommand({ repoRoot, batchSize: 10 });
    expect(customCmd.args.slice(-2)).toEqual(['--batch-size', '10']);
  });

  it('parses book, item, book/item, --content and --batch-size arguments', () => {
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
    expect(parseNarrationArgs(['--content', '/custom/content', '--batch-size', '8', 'b1'])).toEqual(
      {
        contentDir: '/custom/content',
        batchSize: 8,
        book: 'b1',
      },
    );
    expect(() => parseNarrationArgs(['--content'])).toThrow(/--content/);
    expect(() => parseNarrationArgs(['--batch-size'])).toThrow(/positive integer/);
    expect(() => parseNarrationArgs(['--batch-size', '0'])).toThrow(/positive integer/);
    expect(() => parseNarrationArgs(['--batch-size', '-2'])).toThrow(/positive integer/);
    expect(() => parseNarrationArgs(['--batch-size', '1.5'])).toThrow(/positive integer/);
    expect(() => parseNarrationArgs(['--batch-size', 'abc'])).toThrow(/positive integer/);
    expect(() => parseNarrationArgs(['--unknown'])).toThrow(/Unknown option/);
    expect(() => parseNarrationArgs(['a', 'b', 'c'])).toThrow(/at most/i);
    expect(() => parseNarrationArgs(['a/b/c'])).toThrow(/Invalid item filter/);
  });
});

describe('createQwenTtsWorker JSONL protocol', () => {
  const fakeWorkerScript = [
    'const readline = require("node:readline");',
    'const fs = require("node:fs");',
    'process.stdout.write(JSON.stringify({ event: "ready" }) + "\\n");',
    'const rl = readline.createInterface({ input: process.stdin });',
    'rl.on("line", (line) => {',
    '  const req = JSON.parse(line);',
    '  if (req.type === "shutdown") { rl.close(); process.exit(0); }',
    '  if (req.items.some((i) => i.text === "BOOM")) {',
    '    process.stdout.write(JSON.stringify({ event: "error", message: "synthetic error" }) + "\\n");',
    '    return;',
    '  }',
    '  const results = req.items.map((i) => {',
    '    fs.writeFileSync(i.outputPath, "mp3:" + i.text);',
    '    return { id: i.id, outputPath: i.outputPath, durationSec: 1.2, effectiveChars: 5, secPerChar: 0.24, attempts: 1, flagged: false };',
    '  });',
    '  process.stdout.write(JSON.stringify({ event: "result", results }) + "\\n");',
    '});',
  ].join('\n');

  let tempDir: string;

  beforeEach(() => {
    tempDir = mkdtempSync(join(tmpdir(), 'thinklet-worker-'));
  });

  afterEach(() => {
    rmSync(tempDir, { recursive: true, force: true });
  });

  it('stays lazy on empty batches, synthesizes over JSONL, reports errors and shuts down cleanly', async () => {
    const worker = createQwenTtsWorker({
      repoRoot,
      commandOverride: { command: process.execPath, args: ['-e', fakeWorkerScript] },
    });

    // Empty batch does not spawn the child process; close is a safe no-op.
    expect(await worker.synthesizeBatch([])).toEqual([]);
    await worker.close();

    const outPath = join(tempDir, 'line.mp3');
    const results = await worker.synthesizeBatch([
      {
        id: 'lines.intro',
        text: '先看拍号。',
        instruct: buildNarrationInstruct(),
        outputPath: outPath,
      },
    ]);
    expect(results).toHaveLength(1);
    expect(readFileSync(outPath, 'utf8')).toBe('mp3:先看拍号。');

    await expect(
      worker.synthesizeBatch([
        {
          id: 'lines.boom',
          text: 'BOOM',
          instruct: buildNarrationInstruct(),
          outputPath: join(tempDir, 'boom.mp3'),
        },
      ]),
    ).rejects.toThrow(/synthetic error/);

    await worker.close();
  });

  it('rejects clearly when the worker emits an error during startup', async () => {
    const failingStartup =
      'process.stdout.write(JSON.stringify({ event: "error", message: "no cuda" }) + "\\n"); process.exit(1);';
    const worker = createQwenTtsWorker({
      repoRoot,
      commandOverride: { command: process.execPath, args: ['-e', failingStartup] },
    });

    await expect(
      worker.synthesizeBatch([
        {
          id: 'lines.a',
          text: '测试',
          instruct: buildNarrationInstruct(),
          outputPath: join(tempDir, 'a.mp3'),
        },
      ]),
    ).rejects.toThrow(/no cuda/);
    await worker.close();
  });

  it('closes cleanly without unhandled EPIPE when a worker emits an error and exits immediately', async () => {
    const crashAfterErrorScript = [
      'const readline = require("node:readline");',
      'process.stdout.write(JSON.stringify({ event: "ready" }) + "\\n");',
      'const rl = readline.createInterface({ input: process.stdin });',
      'rl.on("line", () => {',
      '  process.stdout.write(JSON.stringify({ event: "error", message: "CUDA out of memory" }) + "\\n", () => {',
      '    process.exit(1);',
      '  });',
      '});',
    ].join('\n');
    const worker = createQwenTtsWorker({
      repoRoot,
      commandOverride: { command: process.execPath, args: ['-e', crashAfterErrorScript] },
    });

    await expect(
      worker.synthesizeBatch([
        {
          id: 'lines.oom',
          text: '测试',
          instruct: buildNarrationInstruct(),
          outputPath: join(tempDir, 'oom.mp3'),
        },
      ]),
    ).rejects.toThrow(/CUDA out of memory/);

    // Even if close() races with or runs after child exit, no unhandled EPIPE occurs.
    await expect(worker.close()).resolves.toBeUndefined();
  });

  it('kills the worker subprocess when startup handshake prints non-JSON or an unexpected event', async () => {
    const isProcessAlive = (pid: number): boolean => {
      try {
        process.kill(pid, 0);
        return true;
      } catch {
        return false;
      }
    };

    const cases = [
      {
        label: 'non-json',
        firstLine: 'not valid json',
        expectedError: /Invalid JSONL/,
      },
      {
        label: 'unexpected-event',
        firstLine: JSON.stringify({ event: 'result', results: [] }),
        expectedError: /Expected 'ready'/,
      },
    ];

    for (const testCase of cases) {
      const pidFile = join(tempDir, `${testCase.label}.pid`);
      const hangingWorker = [
        'const fs = require("node:fs");',
        `fs.writeFileSync(${JSON.stringify(pidFile)}, String(process.pid));`,
        `process.stdout.write(${JSON.stringify(`${testCase.firstLine}\n`)});`,
        'setInterval(() => {}, 60_000);',
      ].join('\n');
      const worker = createQwenTtsWorker({
        repoRoot,
        commandOverride: { command: process.execPath, args: ['-e', hangingWorker] },
      });

      await expect(
        worker.synthesizeBatch([
          {
            id: 'lines.a',
            text: '测试',
            instruct: buildNarrationInstruct(),
            outputPath: join(tempDir, `${testCase.label}.mp3`),
          },
        ]),
      ).rejects.toThrow(testCase.expectedError);

      const pid = Number.parseInt(readFileSync(pidFile, 'utf8'), 10);
      expect(isProcessAlive(pid)).toBe(false);
      await worker.close();
    }
  });
});

describe('planNarrationFolder', () => {
  it('keeps unchanged lines, reuses moved hashes, detects tone/focus instruct changes and removes stale MP3s', () => {
    const defaultInstruct = buildNarrationInstruct();
    const askInstruct = buildNarrationInstruct('ask', ['几拍']);
    const lineKept: SpokenLine = {
      path: 'lines.intro',
      text: '欢迎来到第一节课。',
      tone: DEFAULT_SPEECH_TONE,
      instruct: defaultInstruct,
      segments: parseNarrationSegments('欢迎来到第一节课。'),
      file: 'lines-intro.mp3',
      hash: narrationHash('欢迎来到第一节课。', defaultInstruct),
    };
    const lineMoved: SpokenLine = {
      path: 'lines.summary',
      text: '总结一下今天的重点。',
      tone: DEFAULT_SPEECH_TONE,
      instruct: defaultInstruct,
      segments: parseNarrationSegments('总结一下今天的重点。'),
      file: 'lines-summary.mp3',
      hash: narrationHash('总结一下今天的重点。', defaultInstruct),
    };
    const lineChanged: SpokenLine = {
      path: 'lines.ask',
      text: '4/4 拍每小节有几拍？',
      say: '四四拍每小节有几拍？',
      tone: 'ask',
      focus: ['几拍'],
      instruct: askInstruct,
      segments: parseNarrationSegments('四四拍每小节有几拍？'),
      file: 'lines-ask.mp3',
      hash: narrationHash('四四拍每小节有几拍？', askInstruct),
    };

    const oldManifest = {
      'lines-intro.mp3': { path: 'lines.intro', text: lineKept.text, hash: lineKept.hash },
      'lines-old-summary.mp3': {
        path: 'lines.oldSummary',
        text: lineMoved.text,
        hash: lineMoved.hash,
      },
      // Same spoken text as lineChanged, but old default instruct -> must re-record!
      'lines-ask.mp3': {
        path: 'lines.ask',
        text: lineChanged.text,
        hash: narrationHash('四四拍每小节有几拍？', defaultInstruct),
      },
      'lines-obsolete.mp3': {
        path: 'lines.obsolete',
        text: '已删除',
        hash: narrationHash('已删除', defaultInstruct),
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

describe('listTargetItems, narrateItem and flagged report formatting', () => {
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

  it('skips unchanged lines, batch-records changed/missing lines with instruct, propagates flagged items and removes stale MP3s', async () => {
    const itemDir = join(tempDir, 'books', 'abrsm-theory-grade-5', 'items', 'rhythm-intro');
    const narrationDir = join(itemDir, 'narration');
    const recordedBatches: Array<{
      requests: readonly SynthesisRequest[];
      voice: VoiceSettings;
    }> = [];
    const synthesizeBatch = vi.fn(
      (requests: readonly SynthesisRequest[], voice: VoiceSettings = NARRATION_VOICE) => {
        recordedBatches.push({ requests, voice });
        const results = requests.map((req) => {
          writeFileSync(req.outputPath, `mp3:${req.text}`);
          const isFinish = req.id === 'lines.finish';
          return mockSynthesizeResult(req, {
            ...(isFinish
              ? {
                  durationSec: 5.5,
                  effectiveChars: 10,
                  secPerChar: 0.55,
                  attempts: 4,
                  flagged: true,
                }
              : {}),
          });
        });
        return Promise.resolve(results);
      },
    );

    // All 2 lines in fixture (`lines.intro` and `lines.finish`) are already up-to-date.
    const unchanged = await narrateItem({
      contentDir: tempDir,
      bookId: 'abrsm-theory-grade-5',
      itemName: 'rhythm-intro',
      synthesizeBatch,
      log: () => {},
    });
    expect(unchanged).toMatchObject({
      folders: 1,
      kept: 2,
      recorded: 0,
      reused: 0,
      removed: 0,
      flagged: [],
    });
    expect(synthesizeBatch).not.toHaveBeenCalled();

    // Alter `lines.finish` (with `say`, `tone`, `focus`, standalone letter + inline language tag), leave `lines.intro` intact, and add a stale MP3.
    writeFileSync(join(narrationDir, 'lines-stale.mp3'), 'stale');
    const itemYamlPath = join(itemDir, 'item.yaml');
    const updatedYaml = readFileSync(itemYamlPath, 'utf8').replace(
      'finish: 数对了，这就是四四拍。',
      [
        'finish:',
        '      text: 数对了，这就是 4/4 拍（a 段 pizzicato）。',
        '      say: 数对了，a 段标着 [it:pizzicato]，这就是四拍子。',
        '      tone: praise',
        '      focus: [a 段, 四拍子]',
      ].join('\n'),
    );
    writeFileSync(itemYamlPath, updatedYaml, 'utf8');

    const updated = await narrateItem({
      contentDir: tempDir,
      bookId: 'abrsm-theory-grade-5',
      itemName: 'rhythm-intro',
      synthesizeBatch,
      log: () => {},
    });

    const expectedInstruct = buildNarrationInstruct('praise', ['a 段', '四拍子']);
    expect(updated).toMatchObject({ folders: 1, kept: 1, recorded: 1, reused: 0, removed: 1 });
    expect(updated.flagged).toEqual([
      {
        bookId: 'abrsm-theory-grade-5',
        itemName: 'rhythm-intro',
        path: 'lines.finish',
        file: 'lines-finish.mp3',
        effectiveChars: 10,
        durationSec: 5.5,
        secPerChar: 0.55,
        attempts: 4,
      },
    ]);
    expect(formatFlaggedReport([])).toBe('');
    const report = formatFlaggedReport(updated.flagged);
    expect(report).toContain('异常时长待复听清单（共 1 条）');
    expect(report).toContain('abrsm-theory-grade-5/rhythm-intro');
    expect(report).toContain('lines.finish');
    expect(report).toContain('5.50s');
    expect(report).toContain('尝试 4 次');

    expect(existsSync(join(narrationDir, 'lines-stale.mp3'))).toBe(false);
    expect(
      recordedBatches[0]?.requests.map((req) => ({
        text: req.text,
        segments: req.segments,
        instruct: req.instruct,
      })),
    ).toEqual([
      {
        text: '数对了，A 段标着 [it:pizzicato]，这就是四拍子。',
        segments: [
          { text: '数对了，A 段标着', language: 'Chinese' },
          { text: 'pizzicato', language: 'Italian' },
          { text: '这就是四拍子。', language: 'Chinese' },
        ],
        instruct: expectedInstruct,
      },
    ]);
    expect(recordedBatches[0]?.voice).toEqual(NARRATION_VOICE);

    const manifest = JSON.parse(
      readFileSync(join(narrationDir, NARRATION_MANIFEST), 'utf8'),
    ) as Record<string, { path: string; text: string; hash: string }>;
    expect(manifest['lines-finish.mp3']).toEqual({
      path: 'lines.finish',
      text: '数对了，这就是 4/4 拍（a 段 pizzicato）。',
      hash: narrationHash('数对了，a 段标着 [it:pizzicato]，这就是四拍子。', expectedInstruct),
    });

    // Deleting an existing MP3 re-records only that missing file.
    unlinkSync(join(narrationDir, 'lines-intro.mp3'));
    const reRecorded = await narrateItem({
      contentDir: tempDir,
      bookId: 'abrsm-theory-grade-5',
      itemName: 'rhythm-intro',
      synthesizeBatch,
      log: () => {},
    });
    expect(reRecorded).toMatchObject({ folders: 1, kept: 1, recorded: 1, reused: 0, removed: 0 });
  });

  it('reuses shifted (0->1, 1->2) and swapped (0<->1) lines without clobbering, and preserves disk on synthesis failure', async () => {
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
    const runItem = (
      recorder: (requests: readonly SynthesisRequest[]) => Promise<readonly SynthesisResult[]>,
    ) =>
      narrateItem({
        contentDir: tempDir,
        bookId: 'abrsm-theory-grade-5',
        itemName: 'shift-test',
        synthesizeBatch: recorder,
        log: () => {},
      });

    const synthesizeBatch = vi.fn((requests: readonly SynthesisRequest[]) => {
      const results = requests.map((req) => {
        writeFileSync(req.outputPath, `audio:${req.text}`, 'utf8');
        return mockSynthesizeResult(req);
      });
      return Promise.resolve(results);
    });

    // Initial recording: 0=A, 1=B in a single batch call.
    writeLines(['第一句', '第二句']);
    expect(await runItem(synthesizeBatch)).toMatchObject({
      kept: 0,
      reused: 0,
      recorded: 2,
      removed: 0,
    });
    expect(synthesizeBatch).toHaveBeenCalledTimes(1);
    expect(readLines(2)).toEqual(['audio:第一句', 'audio:第二句']);

    // Shift forward: insert new line at 0 so 0->1 and 1->2.
    synthesizeBatch.mockClear();
    writeLines(['新开头', '第一句', '第二句']);
    expect(await runItem(synthesizeBatch)).toMatchObject({
      kept: 0,
      reused: 2,
      recorded: 1,
      removed: 0,
    });
    expect(synthesizeBatch).toHaveBeenCalledTimes(1);
    expect(readLines(3)).toEqual(['audio:新开头', 'audio:第一句', 'audio:第二句']);

    // Swap 0<->1 while keeping index 2.
    synthesizeBatch.mockClear();
    writeLines(['第一句', '新开头', '第二句']);
    expect(await runItem(synthesizeBatch)).toMatchObject({
      kept: 1,
      reused: 2,
      recorded: 0,
      removed: 0,
    });
    expect(synthesizeBatch).not.toHaveBeenCalled();
    expect(readLines(3)).toEqual(['audio:第一句', 'audio:新开头', 'audio:第二句']);

    // Failing synthesis leaves existing MP3s and manifest intact and cleans up temp staging dir.
    const manifestBefore = readFileSync(join(narrationDir, NARRATION_MANIFEST), 'utf8');
    writeLines(['新开头', '第一句', '会失败的新句子']);
    await expect(
      runItem(() => Promise.reject(new Error('qwen-tts synthesis failed'))),
    ).rejects.toThrow(/qwen-tts synthesis failed/);
    expect(readLines(3)).toEqual(['audio:第一句', 'audio:新开头', 'audio:第二句']);
    expect(readFileSync(join(narrationDir, NARRATION_MANIFEST), 'utf8')).toBe(manifestBefore);
    expect(
      readdirSync(narrationDir).filter((entry) => entry.startsWith('.narrate-stage-')),
    ).toEqual([]);
  });

  it('rejects invalid speech parameters before planning and leaves existing MP3s and manifest untouched', async () => {
    const itemDir = join(tempDir, 'books', 'abrsm-theory-grade-5', 'items', 'rhythm-intro');
    const narrationDir = join(itemDir, 'narration');
    const manifestBefore = readFileSync(join(narrationDir, NARRATION_MANIFEST), 'utf8');
    const filesBefore = readdirSync(narrationDir).sort();
    const itemYamlPath = join(itemDir, 'item.yaml');
    const invalidYaml = readFileSync(itemYamlPath, 'utf8').replace(
      'finish: 数对了，这就是四四拍。',
      ['finish:', '      text: 数对了，这就是四四拍。', '      tone: shout'].join('\n'),
    );
    writeFileSync(itemYamlPath, invalidYaml, 'utf8');

    const synthesizeBatch = vi.fn();
    await expect(
      narrateItem({
        contentDir: tempDir,
        bookId: 'abrsm-theory-grade-5',
        itemName: 'rhythm-intro',
        synthesizeBatch,
        log: () => {},
      }),
    ).rejects.toThrow(/abrsm-theory-grade-5\/rhythm-intro[\s\S]*lines\.finish/);

    expect(synthesizeBatch).not.toHaveBeenCalled();
    expect(readdirSync(narrationDir).sort()).toEqual(filesBefore);
    expect(readFileSync(join(narrationDir, NARRATION_MANIFEST), 'utf8')).toBe(manifestBefore);
  });

  it('skips practice items that have no narration folder cleanly', async () => {
    const synthesizeBatch = vi.fn();
    const summary = await narrateItem({
      contentDir: tempDir,
      bookId: 'abrsm-theory-grade-5',
      itemName: 'rhythm-practice-1',
      synthesizeBatch,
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
      flagged: [],
    });
    expect(synthesizeBatch).not.toHaveBeenCalled();
  });
});
