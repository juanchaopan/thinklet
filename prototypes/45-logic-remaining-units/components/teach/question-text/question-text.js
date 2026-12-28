"use strict";
// Question text: the question's words on a strip of the teach paper, laid
// open where the question is answered: the Chinese, and under it the
// paper's own words (the gloss), smaller, in the italic serif. It knows
// nothing of what they say, and nothing in it is pressed.
//
// Its width is the host's and the words wrap within it (it follows its
// width by itself); fit(view) makes the writing smaller, down to MIN_K of
// its size, until the strip fits the height it is given.
//
// Inputs: text, gloss. It implements no interface.
//
// The script's top level is the page's global scope, so everything it
// declares stays inside this block.
{
    const MIN_K = 0.72;
    const { element, text, record } = TeachPaper;
    class QuestionText extends LessonComponents.Base {
        root = element('div', 'tl-qx tl-sheet tl-grain');
        constructor(host, input) {
            super();
            TeachPaper.ui(host);
            const given = record(input);
            const words = element('p', 'tl-qx-text');
            words.lang = 'zh-CN';
            TeachPaper.write(words, text(given['text']));
            this.root.append(words);
            const gloss = text(given['gloss']);
            if (gloss !== '') {
                const paper = element('p', 'tl-qx-gloss', gloss);
                paper.lang = 'en';
                this.root.append(paper);
            }
            host.append(this.root);
        }
        call(name) {
            throw new Error(`question-text: ${name}`);
        }
        /** Lowers the writing's size until the strip fits the height given, down to the floor; full size again without a view. */
        fit(view) {
            this.root.style.setProperty('--tl-qx-k', '1');
            const height = this.root.offsetHeight;
            const factor = view !== null && view.height > 0 && height > view.height
                ? Math.max(MIN_K, view.height / height)
                : 1;
            this.root.style.setProperty('--tl-qx-k', factor.toFixed(3));
            return null;
        }
    }
    LessonComponents.register('question-text', {
        interfaces: [],
        fluid: true,
        create: (host, input) => new QuestionText(host, input),
    });
}
