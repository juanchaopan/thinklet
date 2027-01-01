import { describe, expect, it } from 'vitest';
import { countGroups, countParams } from './fixtures/count-groups.js';
import {
  buildNarrationInstruct,
  DEFAULT_SPEECH_TONE,
  NARRATION_TONE_PROMPTS,
  NARRATION_VOICE,
  narrationFolders,
  narrationHash,
  readNarrationManifest,
  recordingFile,
  spokenLines,
} from './narration.js';

describe('buildNarrationInstruct', () => {
  it('returns the exact restrained template for each tone and defaults to explain', () => {
    expect(DEFAULT_SPEECH_TONE).toBe('explain');
    expect(buildNarrationInstruct()).toBe(NARRATION_TONE_PROMPTS.explain);
    expect(buildNarrationInstruct('explain')).toBe(
      '用自然平和、吐字清晰、语速适中的女老师讲课语气说，停顿自然，不要夸张。',
    );
    expect(buildNarrationInstruct('ask')).toBe(
      '用自然亲切、吐字清晰、语速适中的女老师提问语气说，停顿自然，不要夸张。',
    );
    expect(buildNarrationInstruct('praise')).toBe(
      '用温和微笑、吐字清晰、语速适中的女老师肯定语气说，停顿自然，不要夸张。',
    );
    expect(buildNarrationInstruct('hint')).toBe(
      '用温和耐心、吐字清晰、语速适中的女老师提示语气说，停顿自然，不要夸张。',
    );
  });

  it('appends trimmed focus words deterministically only when focus is non-empty', () => {
    expect(buildNarrationInstruct('explain', [])).toBe(NARRATION_TONE_PROMPTS.explain);
    expect(buildNarrationInstruct('explain', [' 四乘二十五 ', '天生', '直接放行'])).toBe(
      `${NARRATION_TONE_PROMPTS.explain}“四乘二十五”“天生”“直接放行”略作强调即可。`,
    );
    expect(buildNarrationInstruct('ask', ['哪个'])).toBe(
      `${NARRATION_TONE_PROMPTS.ask}“哪个”略作强调即可。`,
    );
  });
});

describe('narrationHash', () => {
  it('produces a deterministic 16-hex SHA-256 hash for Qwen3-TTS Serena voice settings', () => {
    expect(NARRATION_VOICE).toEqual({
      voice: 'Serena',
      model: 'Qwen/Qwen3-TTS-12Hz-1.7B-CustomVoice',
      revision: '0c0e3051f131929182e2c023b9537f8b1c68adfe',
      language: 'Chinese',
    });
    expect(narrationHash('这道题有两句话，(a) 和 (b)，每一句里缺一个数。')).toBe(
      '71ab2bef573a9a3b',
    );
  });

  it('changes with spoken text, instruct, and every voice setting field', () => {
    const defaultInstruct = buildNarrationInstruct();
    const base = narrationHash('先数一数。');
    expect(narrationHash('再数一数。')).not.toBe(base);
    expect(narrationHash('先数一数。', buildNarrationInstruct('ask'))).not.toBe(base);
    expect(narrationHash('先数一数。', buildNarrationInstruct('explain', ['先']))).not.toBe(base);
    expect(
      narrationHash('先数一数。', defaultInstruct, { ...NARRATION_VOICE, voice: 'Vivian' }),
    ).not.toBe(base);
    expect(
      narrationHash('先数一数。', defaultInstruct, {
        ...NARRATION_VOICE,
        model: 'Qwen/Qwen3-TTS-12Hz-0.6B-CustomVoice',
      }),
    ).not.toBe(base);
    expect(
      narrationHash('先数一数。', defaultInstruct, {
        ...NARRATION_VOICE,
        revision: '1111111111111111111111111111111111111111',
      }),
    ).not.toBe(base);
    expect(
      narrationHash('先数一数。', defaultInstruct, { ...NARRATION_VOICE, language: 'English' }),
    ).not.toBe(base);
  });
});

describe('recordingFile', () => {
  it('names a recording by its line’s path', () => {
    expect(recordingFile('groups.0.lines.read.question')).toBe('groups-0-lines-read-question.mp3');
    expect(recordingFile('lines.x_y')).toBe('lines-x-y.mp3');
  });
});

describe('spokenLines', () => {
  it('resolves string and structured speech values with tone, focus and instruct without inferring tone from path', () => {
    const params = {
      ...countParams,
      groups: [
        {
          ...countParams.groups[0],
          lines: {
            ask: '看这一组。',
            name: { text: 'pizz.', say: '拨弦', tone: 'ask', focus: [' 拨弦 '] },
            praise: { text: '答对啦！', tone: 'praise' },
          },
        },
      ],
    };
    const askInstruct = buildNarrationInstruct('ask', ['拨弦']);
    const praiseInstruct = buildNarrationInstruct('praise');
    expect(spokenLines(countGroups.params, params)).toEqual([
      {
        path: 'lines.read.question',
        text: '一共有几个？',
        tone: 'explain',
        instruct: buildNarrationInstruct('explain'),
        file: 'lines-read-question.mp3',
        hash: narrationHash('一共有几个？'),
      },
      {
        path: 'groups.0.lines.ask',
        text: '看这一组。',
        tone: 'explain',
        instruct: buildNarrationInstruct('explain'),
        file: 'groups-0-lines-ask.mp3',
        hash: narrationHash('看这一组。'),
      },
      {
        path: 'groups.0.lines.name',
        text: 'pizz.',
        say: '拨弦',
        tone: 'ask',
        focus: ['拨弦'],
        instruct: askInstruct,
        file: 'groups-0-lines-name.mp3',
        hash: narrationHash('拨弦', askInstruct),
      },
      {
        path: 'groups.0.lines.praise',
        text: '答对啦！',
        tone: 'praise',
        instruct: praiseInstruct,
        file: 'groups-0-lines-praise.mp3',
        hash: narrationHash('答对啦！', praiseInstruct),
      },
    ]);
  });

  it('skips invalid speech values', () => {
    const params = {
      ...countParams,
      lines: {
        missingText: { say: '没有字幕' },
        blank: '   ',
        badTone: { text: '字幕', tone: 'excited' },
        duplicateFocus: { text: '字幕', focus: ['重点', '重点'] },
        unknownKey: { text: '字幕', extra: true },
      },
    };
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
