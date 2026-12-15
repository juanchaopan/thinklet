import { describe, expect, it } from 'vitest';
import { countGroups, countParams } from './fixtures/count-groups.js';
import {
  NARRATION_VOICE,
  narrationFolders,
  narrationHash,
  readNarrationManifest,
  recordingFile,
  spokenLines,
} from './narration.js';

describe('narrationHash', () => {
  it('is the hash the recordings already made carry, for the same words and voice', () => {
    expect(narrationHash('这道题有两句话，(a) 和 (b)，每一句里缺一个数。')).toBe(
      '8dd557bd5a9b63f9',
    );
  });

  it('changes with what is said and with the voice settings', () => {
    const base = narrationHash('先数一数。');
    const otherVoice = { ...NARRATION_VOICE, voice: 'zh-CN-YunxiNeural' };
    const otherTool = { ...NARRATION_VOICE, tool: 'edge-tts==7.4.0' };
    expect(narrationHash('再数一数。')).not.toBe(base);
    expect(narrationHash('先数一数。', otherVoice)).not.toBe(base);
    expect(narrationHash('先数一数。', otherTool)).not.toBe(base);
  });
});

describe('recordingFile', () => {
  it('names a recording by its line’s path', () => {
    expect(recordingFile('groups.0.lines.read.question')).toBe('groups-0-lines-read-question.mp3');
    expect(recordingFile('lines.x_y')).toBe('lines-x-y.mp3');
  });
});

describe('spokenLines', () => {
  it('finds every spoken line by its path, with what the voice says where it differs', () => {
    const params = {
      ...countParams,
      groups: [
        {
          ...countParams.groups[0],
          lines: { look: '看这一组。', name: { text: 'pizz.', say: '拨弦' } },
        },
      ],
    };
    expect(spokenLines(countGroups.params, params)).toEqual([
      {
        path: 'lines.read.question',
        text: '一共有几个？',
        file: 'lines-read-question.mp3',
        hash: narrationHash('一共有几个？'),
      },
      {
        path: 'groups.0.lines.look',
        text: '看这一组。',
        file: 'groups-0-lines-look.mp3',
        hash: narrationHash('看这一组。'),
      },
      {
        path: 'groups.0.lines.name',
        text: 'pizz.',
        say: '拨弦',
        file: 'groups-0-lines-name.mp3',
        hash: narrationHash('拨弦'),
      },
    ]);
  });

  it('skips a spoken value that has no text', () => {
    const params = { ...countParams, lines: { a: { say: '没有字幕' } } };
    expect(spokenLines(countGroups.params, params)).toEqual([]);
  });
});

describe('narrationFolders', () => {
  it('takes the folder input of each placeholder that needs narrate, without a trailing slash', () => {
    expect(narrationFolders(countGroups, { ...countParams, voice: 'voice/' })).toEqual(['voice']);
  });

  it('finds none when the input names no folder', () => {
    const params = Object.fromEntries(
      Object.entries(countParams).filter(([name]) => name !== 'voice'),
    );
    expect(narrationFolders(countGroups, params)).toEqual([]);
  });
});

describe('readNarrationManifest', () => {
  it('reads each file’s path, text and hash', () => {
    const manifest = { 'a.mp3': { path: 'a', text: '甲', hash: '0123' } };
    expect(readNarrationManifest(manifest)).toEqual(manifest);
  });

  it('is null for anything else', () => {
    expect(readNarrationManifest([])).toBeNull();
    expect(readNarrationManifest({ 'a.mp3': { path: 'a', text: '甲' } })).toBeNull();
  });
});
