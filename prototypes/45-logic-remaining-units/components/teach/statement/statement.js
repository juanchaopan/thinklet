"use strict";
// Statement: a strip of paper with numbered sentences, one to a line: the
// tag, the sentence, and under it the same sentence as the paper words it
// (the gloss). Words in a sentence can be marked; a marked word is shown
// one of two ways the item picks when it is lit: lit in the accent
// (`glow`), or underlined with a stroke drawn in from the left (`line`).
// Given `only`, the strip shows that one sentence alone and larger. It
// knows nothing of what the sentences say. The look comes from the teach
// paper; every colour is a theme constant.
//
// Its width is the host's and the sentences wrap within it (it follows its
// width by itself); every length is a full size times the factor
// --tl-st-k, which fit(view) lowers, down to MIN_K, until the strip fits
// the height it is given.
//
// Inputs: lines ([{tag, parts: [{text | tex, mark, as: 'glow' | 'line'}],
// gloss}]), only (a sentence's tag). Interfaces: point, positions.
//   point.highlight [mark]   lights those marked words, each the way the
//                            item marked it
//   point.clear
//   positions.rect mark      a marked word's place on screen, so something
//                            can fly from it
// Events: point.tap {item: mark} for a marked word, {item: tag} for a
// sentence. State: {lit}.
//
// The script's top level is the page's global scope, so everything it
// declares stays inside this block.
{
    const MIN_K = 0.7;
    const LIGHT_MS = 450;
    const util = LessonComponents.util;
    const { element, text, record } = TeachPaper;
    const sentenceOf = (value) => {
        const sentence = record(value);
        return {
            tag: text(sentence['tag']),
            parts: util.list(sentence['parts']).map((part) => {
                const words = record(part);
                return {
                    text: text(words['text']),
                    tex: text(words['tex']),
                    mark: text(words['mark']),
                    line: words['as'] === 'line',
                };
            }),
            gloss: text(sentence['gloss']),
        };
    };
    class Statement extends LessonComponents.Base {
        root = element('div', 'tl-st tl-sheet tl-grain');
        lit = [];
        factor = 1;
        constructor(host, input) {
            super();
            TeachPaper.ui(host);
            const given = record(input);
            const only = given['only'];
            const lines = util
                .list(given['lines'])
                .map(sentenceOf)
                .filter((line) => only === null || only === undefined || line.tag === text(only));
            this.root.classList.toggle('tl-st-one', lines.length === 1);
            this.root.append(...lines.map((line) => this.sentence(line)));
            host.append(this.root);
            this.root.addEventListener('click', (event) => {
                this.press(event.target);
            });
            this.paint(true);
        }
        call(name, value, context) {
            const hurry = record(context)['hurry'] === true;
            if (name === 'point.highlight') {
                this.lit = util.list(value).map(text);
                this.paint(false);
                return hurry ? undefined : util.sleep(LIGHT_MS);
            }
            if (name === 'point.clear') {
                this.lit = [];
                this.paint(false);
                return undefined;
            }
            if (name === 'positions.rect')
                return TeachPaper.rect(this.markOf(text(value)));
            throw new Error(`statement: ${name}`);
        }
        fit(view) {
            let factor = 1;
            if (view !== null && view.height > 0) {
                this.root.classList.add('tl-still');
                this.root.style.setProperty('--tl-st-k', '1');
                const height = this.root.offsetHeight;
                if (height > view.height)
                    factor = Math.max(MIN_K, view.height / height);
            }
            this.factor = factor;
            this.paint(true);
            return null;
        }
        getState() {
            return { lit: [...this.lit] };
        }
        setState(state) {
            this.lit = util.list(record(state)['lit']).map(text);
            this.paint(true);
        }
        sentence(line) {
            const row = element('div', 'tl-st-line');
            row.dataset['tag'] = line.tag;
            const said = element('span', 'tl-st-said');
            for (const part of line.parts) {
                const words = part.mark === '' ? said : element('span', 'tl-st-mark');
                if (part.mark !== '') {
                    words.dataset['mark'] = part.mark;
                    words.dataset['as'] = part.line ? 'line' : 'glow';
                    said.append(words);
                }
                if (part.tex !== '') {
                    words.append(TeachPaper.mathNode(part.tex));
                }
                else {
                    TeachPaper.write(words, part.text);
                }
            }
            const body = element('span', 'tl-st-body');
            body.append(said);
            if (line.gloss !== '') {
                const gloss = element('span', 'tl-st-gloss', line.gloss);
                gloss.lang = 'en';
                body.append(gloss);
            }
            row.append(element('span', 'tl-st-tag', line.tag), body);
            return row;
        }
        press(target) {
            if (!(target instanceof Element))
                return;
            const mark = target.closest('.tl-st-mark')?.dataset['mark'];
            const tag = target.closest('.tl-st-line')?.dataset['tag'];
            const item = mark ?? tag;
            if (item !== undefined)
                this.emit({ name: 'point.tap', item });
        }
        markOf(mark) {
            return [...this.root.querySelectorAll('.tl-st-mark')].find((one) => one.dataset['mark'] === mark);
        }
        /** Lights the marks in state and sets the factor; at once, nothing gliding, when instant. */
        paint(instant) {
            if (instant)
                this.root.classList.add('tl-still');
            for (const mark of this.root.querySelectorAll('.tl-st-mark')) {
                mark.classList.toggle('tl-lit', this.lit.includes(mark.dataset['mark'] ?? ''));
            }
            this.root.style.setProperty('--tl-st-k', String(this.factor));
            if (!instant)
                return;
            // Reading the layout applies the new look while motion is held, so nothing glides to it.
            this.root.getBoundingClientRect();
            this.root.classList.remove('tl-still');
        }
    }
    LessonComponents.register('statement', {
        interfaces: ['point', 'positions'],
        fluid: true,
        create: (host, input) => new Statement(host, input),
    });
}
