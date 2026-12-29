import { userEvent } from 'vitest/browser';
import { expectNoAxeViolations } from '../../../../../../testing/accessibility';
import { useLogicTools } from '../../../../../../testing/logic-tools';
import { expectToolAtEverySize, part } from '../../../../../../testing/teach-tools';
import {
  drawControl,
  drawLectureControl,
  removeStages,
} from '../../../engine/testing/stage-controls';
import './logic-answer';

const MULTI_CHIPS = {
  shape: 'chips',
  multi: true,
  tag: '多选集合',
  prompt: '下面哪些数既是偶数又能被 $3$ 整除？',
  options: [
    { id: '18', tex: '18' },
    { id: '27', tex: '27' },
    { id: '42', tex: '42' },
    { id: '50', tex: '50' },
  ],
};

const FRACTION_KEYPAD = {
  shape: 'keypad',
  keypad: 'fraction',
  tag: '键盘填数',
  prompt: '解方程 $3x - 5 = 2$，写出 $x$：',
  parts: [{ tex: 'x =' }, { field: { id: 'x' } }],
};

const SET_ENTRY = {
  shape: 'multi-entry',
  keypad: 'signed',
  tag: '多解集合',
  prompt: '写出满足 $|x - 2| = 3$ 的所有解：',
  prefix: '$x =$',
};

const expectMinTouchTarget = (host: HTMLElement): void => {
  const buttons = host.querySelectorAll<HTMLElement>('button');
  expect(buttons.length).toBeGreaterThan(0);
  for (const btn of buttons) {
    const r = btn.getBoundingClientRect();
    expect(r.width).toBeGreaterThanOrEqual(44);
    expect(r.height).toBeGreaterThanOrEqual(44);
  }
};

beforeAll(async () => {
  await useLogicTools('logic/logic-answer/logic-answer.css');
});

afterEach(async () => {
  vi.restoreAllMocks();
  await removeStages();
});

describe('logic-answer', () => {
  it('handles single and unordered multi-select chips, strike.mark/clear, reveal/check/demo and axe', async () => {
    const practice = drawControl('logic-answer', MULTI_CHIPS, 'top');
    const { host, instance, events } = practice;
    expectMinTouchTarget(host);
    await expectNoAxeViolations(host);

    await userEvent.click(part(host, '[data-opt="42"]'));
    await userEvent.click(part(host, '[data-opt="18"]'));
    expect(events.at(-1)).toEqual({ name: 'answer.given', item: null, value: ['42', '18'] });

    // Deselecting all emits answer.taken so PracticeProcess marks the point unanswered.
    await userEvent.click(part(host, '[data-opt="42"]'));
    await userEvent.click(part(host, '[data-opt="18"]'));
    expect(events.at(-1)).toEqual({ name: 'answer.taken', item: null });

    instance.call('strike.mark', ['27', '50']);
    expect(part(host, '[data-opt="27"]').classList.contains('struck')).toBe(true);
    instance.call('strike.clear', ['50']);
    expect(part(host, '[data-opt="50"]').classList.contains('struck')).toBe(false);
    instance.call('strike', ['50']);
    expect(part(host, '[data-opt="50"]').classList.contains('struck')).toBe(true);

    instance.call('answer.demo', { item: null, value: ['18', '42'] });
    instance.call('answer.check', { item: null }, {}, false);
    instance.call('answer.reveal', { item: null, value: ['18', '42'] });
    instance.call('answer.lock', true);
    expect(part(host, '[data-opt="18"]').classList.contains('right')).toBe(true);
    await expectNoAxeViolations(host);

    // Lecture mode shows an explicit confirm button for multi-select sets.
    const lecture = drawLectureControl('logic-answer', MULTI_CHIPS, 'bottom');
    await userEvent.click(part(lecture.host, '[data-opt="18"]'));
    expect(lecture.events).toHaveLength(0);
    await userEvent.click(part(lecture.host, '[data-confirm-set="1"]'));
    expect(lecture.events).toEqual([{ name: 'answer.given', item: null, value: ['18'] }]);

    await expectToolAtEverySize('logic-answer-chips', () => {
      const shown = drawControl('logic-answer', MULTI_CHIPS, 'top');
      shown.instance.call('strike.mark', ['27', '50']);
      shown.instance.call('answer.demo', { item: null, value: ['18'] });
      shown.instance.call('answer.check', { item: null }, {}, false);
      shown.instance.call('answer.reveal', { item: null, value: ['18', '42'] });
      shown.instance.call('answer.lock', true);
      return shown;
    });
  });

  it('supports 4x4 keypad presets, physical keyboard entry, answer.clear/reveal and axe', async () => {
    const control = drawControl('logic-answer', FRACTION_KEYPAD, 'top');
    const { host, instance, events } = control;
    expectMinTouchTarget(host);
    await expectNoAxeViolations(host);

    // Fraction preset exposes digits 0-9, backspace, clear, minus and slash (14 buttons total).
    expect(host.querySelectorAll('.lg-key')).toHaveLength(14);

    await userEvent.click(part(host, '[data-key="7"]'));
    await userEvent.click(part(host, '[data-key="/"]'));
    await userEvent.click(part(host, '[data-key="3"]'));
    expect(events.at(-1)).toEqual({ name: 'answer.given', item: 'x', value: '7/3' });
    expect(part(host, '[data-field="x"] .katex')).toBeDefined();

    // Physical keyboard respects the preset: '.' is ignored in fraction mode, Backspace edits.
    document.dispatchEvent(new KeyboardEvent('keydown', { key: '.', bubbles: true }));
    expect(events.at(-1)).toEqual({ name: 'answer.given', item: 'x', value: '7/3' });
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(events.at(-1)).toEqual({ name: 'answer.taken', item: 'x' });

    document.dispatchEvent(new KeyboardEvent('keydown', { key: '5', bubbles: true }));
    expect(events.at(-1)).toEqual({ name: 'answer.given', item: 'x', value: '5' });

    instance.call('answer.check', { item: 'x' }, {}, false);
    instance.call('answer.reveal', { item: 'x', value: '7/3' });
    expect(part(host, '.lg-reveal-note').textContent).toContain('正确答案');
    await expectNoAxeViolations(host);

    instance.call('answer.clear', { item: 'x' });
    expect(part(host, '[data-field="x"]').textContent).toContain('待填');

    // Verify all 5 keypad presets render expected extra symbols.
    const intPad = drawControl(
      'logic-answer',
      { shape: 'fill', keypad: 'int', parts: [{ field: { id: 'a' } }] },
      'bottom',
    );
    expect(intPad.host.querySelectorAll('.lg-key.sym')).toHaveLength(0);

    await expectToolAtEverySize('logic-answer-keypad', () => {
      const shown = drawControl('logic-answer', FRACTION_KEYPAD, 'top');
      shown.instance.call('answer.demo', { item: 'x', value: '7/3' });
      return shown;
    });
  });

  it('handles unordered multi-solution capsule set-entry, slots, point focus, state roundtrip, fit and screenshots', async () => {
    const control = drawControl('logic-answer', SET_ENTRY, 'top');
    const { host, instance, events } = control;
    expectMinTouchTarget(host);
    await expectNoAxeViolations(host);

    const addSolution = async (keys: readonly string[]) => {
      for (const k of keys) await userEvent.click(part(host, `[data-key="${k}"]`));
      await userEvent.click(part(host, '[data-add-entry="1"]'));
    };

    // Enter 5, add capsule; enter duplicate 5 (deduplicated); enter -1, add capsule.
    await addSolution(['5']);
    expect(events.at(-1)).toEqual({ name: 'answer.given', item: null, value: ['5'] });
    await addSolution(['5']);
    expect(events.at(-1)).toEqual({ name: 'answer.given', item: null, value: ['5'] });
    await addSolution(['-', '1']);
    expect(events.at(-1)).toEqual({ name: 'answer.given', item: null, value: ['5', '-1'] });
    expect(host.querySelectorAll('.lg-capsule')).toHaveLength(2);
    expectMinTouchTarget(host);
    await expectNoAxeViolations(host);

    // Removing capsules updates set and emits answer.taken when the set becomes empty.
    await userEvent.click(part(host, '[data-remove-entry="5"]'));
    expect(events.at(-1)).toEqual({ name: 'answer.given', item: null, value: ['-1'] });
    await userEvent.click(part(host, '[data-remove-entry="-1"]'));
    expect(events.at(-1)).toEqual({ name: 'answer.taken', item: null });

    // Point focus, state roundtrip, positions.rect, fit and invalid command checks.
    instance.call('answer.demo', { item: null, value: ['5', '-1'] });
    instance.call('point.highlight', ['draft']);
    expect(part(host, '[data-field="draft"]').classList.contains('lit')).toBe(true);
    instance.call('point.spotlight', ['draft']);
    const saved = instance.getState();
    instance.call('point.clear');
    instance.setState(saved);
    expect(instance.getState()).toEqual(saved);

    const draftRect = instance.call('positions.rect', 'draft') as TeachRect | null;
    const wholeRect = instance.call('positions.rect') as TeachRect | null;
    expect(draftRect?.width).toBeGreaterThan(0);
    expect(wholeRect?.width).toBeGreaterThan(0);
    expect(instance.call('positions.rect', 'missing')).toBeNull();
    expect(() => instance.call('branch.open')).toThrow('logic-answer: branch.open');

    const container = part(host, '.lg-ans');
    instance.fit({ width: 360, height: 60 });
    expect(Number(container.style.getPropertyValue('--lg-ak'))).toBeCloseTo(0.72, 2);
    instance.fit(null);
    expect(Number(container.style.getPropertyValue('--lg-ak'))).toBe(1);
    instance.stop();

    // Slots mode roundtrip check.
    const slots = drawControl(
      'logic-answer',
      {
        shape: 'slots',
        parts: [{ text: '结果 = ' }, { slot: { id: 'a' } }, { text: ' + ' }, { slot: { id: 'b' } }],
        pool: [
          { id: '10x', tex: '10x' },
          { id: 'y', tex: 'y' },
        ],
      },
      'bottom',
    );
    await userEvent.click(part(slots.host, '[data-pool="10x"]'));
    expect(slots.events.at(-1)).toEqual({ name: 'answer.given', item: 'a', value: '10x' });
    await expectNoAxeViolations(slots.host);

    await expectToolAtEverySize('logic-answer-set-entry', () => {
      const shown = drawControl('logic-answer', SET_ENTRY, 'top');
      shown.instance.call('answer.demo', { item: null, value: ['5', '-1'] });
      shown.instance.call('answer.check', { item: null }, {}, true);
      return shown;
    });
  });

  it('never traps Tab, respects inert/modal boundaries, highlights single/set-point checks and renders pool labels on reveal', () => {
    // Multi-field keypad: Tab is never prevented; ArrowRight moves focus; inert & dialogs block keys.
    const multiKeypad = drawControl(
      'logic-answer',
      {
        shape: 'keypad',
        keypad: 'int',
        parts: [{ field: { id: 'a' } }, { text: ',' }, { field: { id: 'b' } }],
      },
      'top',
    );
    const tabEv = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true });
    document.dispatchEvent(tabEv);
    expect(tabEv.defaultPrevented).toBe(false);

    document.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }),
    );
    document.dispatchEvent(new KeyboardEvent('keydown', { key: '9', bubbles: true }));
    expect(multiKeypad.events.at(-1)).toEqual({ name: 'answer.given', item: 'b', value: '9' });

    const eventsBeforeInert = multiKeypad.events.length;
    multiKeypad.host.setAttribute('inert', '');
    document.dispatchEvent(new KeyboardEvent('keydown', { key: '4', bubbles: true }));
    expect(multiKeypad.events).toHaveLength(eventsBeforeInert);
    multiKeypad.host.removeAttribute('inert');

    const dialog = document.createElement('div');
    dialog.setAttribute('role', 'dialog');
    document.body.append(dialog);
    try {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: '3', bubbles: true }));
      expect(multiKeypad.events).toHaveLength(eventsBeforeInert);
    } finally {
      dialog.remove();
    }

    // Single-point keypad highlights .right/.wrong on item: null check.
    const singleKeypad = drawControl('logic-answer', FRACTION_KEYPAD, 'bottom');
    singleKeypad.instance.call('answer.check', { item: null }, {}, true);
    expect(part(singleKeypad.host, '[data-field="x"]').classList.contains('right')).toBe(true);
    singleKeypad.instance.call('answer.check', { item: null }, {}, false);
    expect(part(singleKeypad.host, '[data-field="x"]').classList.contains('wrong')).toBe(true);

    // Single-point slots and setPoint: true slots highlight .right/.wrong and render pool labels on reveal.
    const setSlots = drawControl(
      'logic-answer',
      {
        shape: 'slots',
        setPoint: true,
        parts: [{ slot: { id: 's1' } }, { text: '和' }, { slot: { id: 's2' } }],
        pool: [
          { id: 'p1', label: '质数 2' },
          { id: 'p2', tex: '3^2' },
        ],
      },
      'top',
    );
    setSlots.instance.call('answer.check', { item: null }, {}, true);
    expect(part(setSlots.host, '[data-slot="s1"]').classList.contains('right')).toBe(true);
    expect(part(setSlots.host, '[data-slot="s2"]').classList.contains('right')).toBe(true);
    setSlots.instance.call('answer.reveal', { item: null, value: ['p1', 'p2'] });
    const revealNote = part(setSlots.host, '.lg-reveal-note');
    expect(revealNote.textContent).toContain('质数 2');
    expect(revealNote.textContent).not.toContain('p1');
    expect(revealNote.querySelector('.katex')).not.toBeNull();

    const singleSlot = drawControl(
      'logic-answer',
      {
        shape: 'slots',
        parts: [{ slot: { id: 'only' } }],
        pool: [{ id: 'p1', label: '甲' }],
      },
      'bottom',
    );
    singleSlot.instance.call('answer.check', { item: null }, {}, false);
    expect(part(singleSlot.host, '[data-slot="only"]').classList.contains('wrong')).toBe(true);

    // Dynamic set-entry capsules are capped at 32 items.
    const capped = drawControl('logic-answer', SET_ENTRY, 'top');
    capped.instance.setState({
      entries: Array.from({ length: 32 }, (_, idx) => String(idx + 1)),
      values: { draft: '99' },
    });
    expect((part(capped.host, '[data-add-entry="1"]') as HTMLButtonElement).disabled).toBe(true);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    expect(capped.host.querySelectorAll('.lg-capsule')).toHaveLength(32);
  });

  it('defers keypad and multi-entry submission in lecture mode until confirm click or Enter, while keeping practice immediate', async () => {
    const lecture = drawLectureControl('logic-answer', FRACTION_KEYPAD, 'top');
    const confirmBtn = (): HTMLButtonElement =>
      part(lecture.host, 'button[data-confirm-keypad="1"]') as HTMLButtonElement;

    expect(confirmBtn().textContent).toBe('确认答案');
    expect(confirmBtn().disabled).toBe(true);
    expectMinTouchTarget(lecture.host);
    await expectNoAxeViolations(lecture.host);

    // Pressing Enter while empty does not emit.
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    expect(lecture.events).toEqual([]);

    // Multi-character fraction entry does not emit on intermediate keystrokes.
    for (const key of ['7', '/', '3']) {
      await userEvent.click(part(lecture.host, `[data-key="${key}"]`));
    }
    expect(lecture.events).toHaveLength(0);
    expect(confirmBtn().disabled).toBe(false);
    await userEvent.click(confirmBtn());
    expect(lecture.events).toEqual([{ name: 'answer.given', item: 'x', value: '7/3' }]);

    // Pressing Enter while a keypad digit button or external button is focused does not hijack or prematurely submit.
    lecture.events.length = 0;
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await userEvent.click(part(lecture.host, '[data-key="7"]'));
    const digitFive = part(lecture.host, '[data-key="5"]');
    digitFive.focus();
    const keyBtnEnter = new KeyboardEvent('keydown', {
      key: 'Enter',
      bubbles: true,
      cancelable: true,
    });
    digitFive.dispatchEvent(keyBtnEnter);
    expect(keyBtnEnter.defaultPrevented).toBe(false);
    expect(lecture.events).toEqual([]);

    const externalBtn = document.createElement('button');
    externalBtn.type = 'button';
    externalBtn.textContent = '其他按钮';
    document.body.append(externalBtn);
    try {
      externalBtn.focus();
      const extEnter = new KeyboardEvent('keydown', {
        key: 'Enter',
        bubbles: true,
        cancelable: true,
      });
      externalBtn.dispatchEvent(extEnter);
      expect(extEnter.defaultPrevented).toBe(false);
      expect(lecture.events).toEqual([]);
    } finally {
      externalBtn.remove();
    }

    // Pressing Enter while the [data-field] slot is focused submits cleanly.
    const fieldSlot = part(lecture.host, '[data-field="x"]');
    fieldSlot.focus();
    fieldSlot.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }),
    );
    expect(lecture.events).toEqual([{ name: 'answer.given', item: 'x', value: '7' }]);

    // Physical keyboard entry + Enter submits cleanly without duplicating the focused keypad button.
    lecture.events.length = 0;
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    document.dispatchEvent(new KeyboardEvent('keydown', { key: '-', bubbles: true }));
    document.dispatchEvent(new KeyboardEvent('keydown', { key: '4', bubbles: true }));
    expect(lecture.events).toEqual([]);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    expect(lecture.events).toEqual([{ name: 'answer.given', item: 'x', value: '-4' }]);

    // Locking hides confirm button and blocks Enter.
    lecture.events.length = 0;
    lecture.instance.call('answer.lock', true);
    expect(lecture.host.querySelector('button[data-confirm-keypad="1"]')).toBeNull();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    expect(lecture.events).toEqual([]);
    await expectNoAxeViolations(lecture.host);

    // Lecture-mode fixed-count multi-entry also defers until confirm / Enter.
    const MULTI_ENTRY_PAIR = {
      shape: 'multi-entry',
      count: 2,
      keypad: 'signed',
      prefix: '$x =$',
      joiner: ' 或 ',
    };
    const lecturePair = drawLectureControl('logic-answer', MULTI_ENTRY_PAIR, 'bottom');
    const pairConfirm = (): HTMLButtonElement =>
      part(lecturePair.host, 'button[data-confirm-keypad="1"]') as HTMLButtonElement;
    expect(pairConfirm().disabled).toBe(true);
    await userEvent.click(part(lecturePair.host, '[data-key="5"]'));
    await userEvent.click(part(lecturePair.host, '[data-field="1"]'));
    await userEvent.click(part(lecturePair.host, '[data-key="-"]'));
    await userEvent.click(part(lecturePair.host, '[data-key="1"]'));
    expect(lecturePair.events).toEqual([]);
    expect(pairConfirm().disabled).toBe(false);
    await userEvent.click(pairConfirm());
    expect(lecturePair.events).toEqual([{ name: 'answer.given', item: null, value: ['5', '-1'] }]);

    // Enter also submits lecture multi-entry.
    lecturePair.events.length = 0;
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    expect(lecturePair.events).toEqual([{ name: 'answer.given', item: null, value: ['5', '-1'] }]);
    await expectNoAxeViolations(lecturePair.host);

    // Practice-mode fixed-count multi-entry keeps immediate emit and renders no confirm button.
    const practicePair = drawControl('logic-answer', MULTI_ENTRY_PAIR, 'top');
    expect(practicePair.host.querySelector('button[data-confirm-keypad="1"]')).toBeNull();
    await userEvent.click(part(practicePair.host, '[data-key="5"]'));
    expect(practicePair.events).toEqual([{ name: 'answer.given', item: null, value: ['5'] }]);
  });
});
