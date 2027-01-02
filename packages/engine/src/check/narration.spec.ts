import { describe, expect, it } from 'vitest';
import { contentOf } from '../fixtures/content.js';
import {
  buildNarrationInstruct,
  DEFAULT_SPEECH_TONE,
  narrationHash,
  parseNarrationSegments,
  type SpokenLine,
} from '../narration.js';
import { folderOf } from './files.js';
import { checkNarration } from './narration.js';

const line = (
  path: string,
  text: string,
  file = `${path.replace(/\./g, '-')}.mp3`,
): SpokenLine => ({
  path,
  text,
  tone: DEFAULT_SPEECH_TONE,
  instruct: buildNarrationInstruct(),
  segments: parseNarrationSegments(text),
  file,
  hash: narrationHash(text),
});

const one = line('lines.read', '先读题。');
const manifest = { [one.file]: { path: one.path, text: one.text, hash: one.hash } };

/** The problems of some lines against a narration folder `voice` holding some files. */
function problemsOf(lines: SpokenLine[], files: Record<string, unknown>): string[] {
  const folder = folderOf(contentOf(files), 'voice');
  return checkNarration(lines, [folder], 'item.yaml').map(
    (problem) => `${problem.file}：${problem.message}`,
  );
}

describe('checkNarration', () => {
  it('finds nothing wrong when every line has its recording, as the manifest records it', () => {
    const files = { 'voice/manifest.json': manifest, [`voice/${one.file}`]: null };
    expect(problemsOf([one], files)).toEqual([]);
  });

  it('asks nothing of an item with no lines', () => {
    expect(checkNarration([], [], 'item.yaml')).toEqual([]);
  });

  it('reports lines with no folder to be recorded into', () => {
    expect(checkNarration([one], [], 'item.yaml')).toEqual([
      {
        file: 'item.yaml',
        message:
          '有台词，但没有录音文件夹：要有一个实现 narrate 的占位，它的输入 folder 写录音文件夹',
      },
    ]);
  });

  it('reports a manifest that is missing, unreadable or not a manifest', () => {
    expect(problemsOf([one], {})).toEqual([
      'voice/manifest.json：录音清单不存在，运行 task narrate 重新录',
    ]);
    const unreadable = folderOf(
      { paths: [], documents: { 'voice/manifest.json': { error: '不是 JSON' } } },
      'voice',
    );
    expect(checkNarration([one], [unreadable], 'item.yaml')[0]?.message).toBe(
      '读不出来：不是 JSON',
    );
    expect(problemsOf([one], { 'voice/manifest.json': [1] })).toEqual([
      'voice/manifest.json：不是录音清单：每个录音文件名对应 { path, text, hash }',
    ]);
  });

  it('reports a line with no recording, a changed line or voice, a changed subtitle and a recording of another line', () => {
    const changed = { ...one, hash: narrationHash('再读题。') };
    const subtitle = { ...one, text: '先读一读题。' };
    const moved = { ...one, path: 'lines.other' };
    const missing = line('lines.ask', '问什么？');
    const files = { 'voice/manifest.json': manifest, [`voice/${one.file}`]: null };
    const found = problemsOf([missing, changed, subtitle, moved], files);
    expect(found.filter((problem) => problem.startsWith('voice/'))).toEqual([
      'voice/manifest.json：台词 lines.ask 没有录音，运行 task narrate 重新录',
      'voice/manifest.json：台词 lines.read 的录音和现在的台词或声音设置不一致，运行 task narrate 重新录',
      'voice/manifest.json：台词 lines.read 的字幕和清单里记的不一样，运行 task narrate 重新录',
      'voice/manifest.json：录音 lines-read.mp3 记的是 lines.read 的台词，不是 lines.other，运行 task narrate 重新录',
    ]);
  });

  it('reports a recording the manifest names that is not in the folder', () => {
    expect(problemsOf([one], { 'voice/manifest.json': manifest })).toEqual([
      'voice/manifest.json：台词 lines.read 的录音文件 lines-read.mp3 不存在，运行 task narrate 重新录',
    ]);
  });

  it('reports lines whose recordings would share a file', () => {
    const a = line('lines.a-b', '甲', 'lines-a-b.mp3');
    const b = line('lines.a.b', '乙', 'lines-a-b.mp3');
    expect(checkNarration([a, b], [], 'item.yaml')[0]?.message).toBe(
      '台词 lines.a-b、lines.a.b 的录音会是同一个文件 lines-a-b.mp3，改一个键的名字',
    );
  });
});
