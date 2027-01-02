import { describe, expect, it } from 'vitest';
import { countGroups, countParams } from './fixtures/count-groups.js';
import {
  buildNarrationInstruct,
  DEFAULT_SPEECH_TONE,
  NARRATION_INLINE_LANGUAGES,
  NARRATION_TONE_PROMPTS,
  NARRATION_VOICE,
  narrationFolders,
  narrationHash,
  normalizeSpokenForTts,
  parseNarrationSegments,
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

  it('appends trimmed focus words deterministically only when focus is non-empty and normalizes standalone letters', () => {
    expect(buildNarrationInstruct('explain', [])).toBe(NARRATION_TONE_PROMPTS.explain);
    expect(buildNarrationInstruct('explain', [' 四乘二十五 ', '天生', '直接放行'])).toBe(
      `${NARRATION_TONE_PROMPTS.explain}“四乘二十五”“天生”“直接放行”略作强调即可。`,
    );
    expect(buildNarrationInstruct('ask', ['哪个'])).toBe(
      `${NARRATION_TONE_PROMPTS.ask}“哪个”略作强调即可。`,
    );
    expect(buildNarrationInstruct('explain', [' x ', '把 a 写成 b', '[it:pizzicato]'])).toBe(
      `${NARRATION_TONE_PROMPTS.explain}“X”“把 A 写成 B”“[it:pizzicato]”略作强调即可。`,
    );
  });
});

describe('normalizeSpokenForTts', () => {
  it('uppercases standalone single lowercase ASCII letters outside foreign spans and inside zh spans', () => {
    expect(normalizeSpokenForTts('先数一数。')).toBe('先数一数。');
    expect(normalizeSpokenForTts('写 a 和 b，再求 x 加 y')).toBe('写 A 和 B，再求 X 加 Y');
    expect(normalizeSpokenForTts('(a) 和 (b)')).toBe('(A) 和 (B)');
    expect(normalizeSpokenForTts('abc 不改，a 要改，a1 改成 A1')).toBe(
      'abc 不改，A 要改，A1 改成 A1',
    );
    expect(normalizeSpokenForTts('意大利语 [it:Andante con moto] 和 [it:pizzicato] 表示速度')).toBe(
      '意大利语 [it:Andante con moto] 和 [it:pizzicato] 表示速度',
    );
    expect(normalizeSpokenForTts('中文标签 [zh:把 a 变成 b] 与 [it:a tempo]')).toBe(
      '中文标签 [zh:把 A 变成 B] 与 [it:a tempo]',
    );
    expect(normalizeSpokenForTts('未知括号 [foo:a] 和 [bar] 保持括号')).toBe(
      '未知括号 [foo:A] 和 [bar] 保持括号',
    );
  });
});

describe('parseNarrationSegments', () => {
  it('exports all supported inline language codes and splits multilingual text cleanly', () => {
    expect(NARRATION_INLINE_LANGUAGES).toEqual({
      zh: 'Chinese',
      en: 'English',
      it: 'Italian',
      de: 'German',
      fr: 'French',
      ja: 'Japanese',
      ko: 'Korean',
      es: 'Spanish',
      pt: 'Portuguese',
      ru: 'Russian',
    });

    expect(
      parseNarrationSegments('先看谱上的缩写，它代表意大利语 [it:pizzicato]，意思是拨弦演奏。'),
    ).toEqual([
      { text: '先看谱上的缩写，它代表意大利语', language: 'Chinese' },
      { text: 'pizzicato', language: 'Italian' },
      { text: '意思是拨弦演奏。', language: 'Chinese' },
    ]);
  });

  it('handles multiple tags, zh spans, unknown brackets, leading punctuation stripping and punctuation-only tails', () => {
    expect(
      parseNarrationSegments('对比 [de:haft]、[fr:très] 和 [en:live]，以及 [zh:a 音]。'),
    ).toEqual([
      { text: '对比', language: 'Chinese' },
      { text: 'haft', language: 'German' },
      { text: 'très', language: 'French' },
      { text: '和', language: 'Chinese' },
      { text: 'live', language: 'English' },
      { text: '以及', language: 'Chinese' },
      { text: 'A 音', language: 'Chinese' },
    ]);

    expect(parseNarrationSegments('未知标签 [xx:hello] 里的 a')).toEqual([
      { text: '未知标签 [xx:hello] 里的 A', language: 'Chinese' },
    ]);

    expect(parseNarrationSegments('跳过空标签 [it:   ] 后的 b')).toEqual([
      { text: '跳过空标签', language: 'Chinese' },
      { text: '后的 B', language: 'Chinese' },
    ]);

    expect(parseNarrationSegments('第一段标着 [it:pizzicato]。第二段标着 [it:arco]。')).toEqual([
      { text: '第一段标着', language: 'Chinese' },
      { text: 'pizzicato', language: 'Italian' },
      { text: '第二段标着', language: 'Chinese' },
      { text: 'arco', language: 'Italian' },
    ]);

    expect(parseNarrationSegments('谱上写着“[it:pizzicato]”，意思是拨弦。')).toEqual([
      { text: '谱上写着“', language: 'Chinese' },
      { text: 'pizzicato', language: 'Italian' },
      { text: '意思是拨弦。', language: 'Chinese' },
    ]);

    expect(parseNarrationSegments('([en:live])! 再听一遍')).toEqual([
      { text: 'live', language: 'English' },
      { text: '再听一遍', language: 'Chinese' },
    ]);

    expect(parseNarrationSegments('……')).toEqual([{ text: '……', language: 'Chinese' }]);
  });

  it('strips trailing continuation punctuation from plain segments before a following segment while preserving sentence endings and single-segment lines', () => {
    expect(parseNarrationSegments('开头写着，[it:Andante con moto]。')).toEqual([
      { text: '开头写着', language: 'Chinese' },
      { text: 'Andante con moto', language: 'Italian' },
    ]);

    expect(parseNarrationSegments('记号是：[it:pizzicato]；另一个是、[it:arco]')).toEqual([
      { text: '记号是', language: 'Chinese' },
      { text: 'pizzicato', language: 'Italian' },
      { text: '另一个是', language: 'Chinese' },
      { text: 'arco', language: 'Italian' },
    ]);

    expect(parseNarrationSegments('先听完整一句。[it:Andante con moto]')).toEqual([
      { text: '先听完整一句。', language: 'Chinese' },
      { text: 'Andante con moto', language: 'Italian' },
    ]);

    expect(parseNarrationSegments('单句没有标签，结尾保留逗号，')).toEqual([
      { text: '单句没有标签，结尾保留逗号，', language: 'Chinese' },
    ]);

    expect(parseNarrationSegments('[it:endo]、[it:oso]')).toEqual([
      { text: 'endo', language: 'Italian' },
      { text: 'oso', language: 'Italian' },
    ]);
  });
});

describe('narrationHash', () => {
  it('produces a deterministic 16-hex SHA-256 hash and normalizes standalone lowercase letters while preserving foreign spans', () => {
    expect(NARRATION_VOICE).toEqual({
      voice: 'Serena',
      model: 'Qwen/Qwen3-TTS-12Hz-1.7B-CustomVoice',
      revision: '0c0e3051f131929182e2c023b9537f8b1c68adfe',
      language: 'Chinese',
    });
    expect(narrationHash('这道题有两句话，(a) 和 (b)，每一句里缺一个数。')).toBe(
      narrationHash('这道题有两句话，(A) 和 (B)，每一句里缺一个数。'),
    );
    expect(narrationHash('写 a')).toBe(narrationHash('写 A'));
    expect(narrationHash('意语 [it:pizzicato]')).not.toBe(narrationHash('意语 [it:PIZZICATO]'));
    expect(narrationHash('意语 [it:a]')).not.toBe(narrationHash('意语 [it:A]'));
    expect(narrationHash('先数一数。')).toMatch(/^[0-9a-f]{16}$/);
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
        segments: [{ text: '一共有几个？', language: 'Chinese' }],
        file: 'lines-read-question.mp3',
        hash: narrationHash('一共有几个？'),
      },
      {
        path: 'groups.0.lines.ask',
        text: '看这一组。',
        tone: 'explain',
        instruct: buildNarrationInstruct('explain'),
        segments: [{ text: '看这一组。', language: 'Chinese' }],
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
        segments: [{ text: '拨弦', language: 'Chinese' }],
        file: 'groups-0-lines-name.mp3',
        hash: narrationHash('拨弦', askInstruct),
      },
      {
        path: 'groups.0.lines.praise',
        text: '答对啦！',
        tone: 'praise',
        instruct: praiseInstruct,
        segments: [{ text: '答对啦！', language: 'Chinese' }],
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
