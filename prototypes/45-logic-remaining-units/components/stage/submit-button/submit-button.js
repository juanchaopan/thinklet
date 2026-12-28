"use strict";
// Submit: a glass pill with a word on it (stage-glass), for a practice's
// dock or top row. 提交 on a page not handed in yet; 已提交 on one handed
// in (the practice disables it); 看成绩 once a round is handed in (the part
// card comes back); 看答案 for a parent. It turns violet with a breathing
// ring (ready) once every answer of the page is given. A press is the
// child's own decision, so nothing asks first: a page handed in without an
// answer is one the child could not do. The word changes with a short
// slide; disabled, it cannot be pressed.
//
// Interface: submit. Commands: submit.set {mode: submit | sent | score |
// reveal, ready, enabled}. Events: submit.press.
//
// The script's top level is the page's global scope, so everything it
// declares stays inside this block.
{
    const WORDS = {
        submit: '提交',
        sent: '已提交',
        score: '看成绩',
        reveal: '看答案',
    };
    const SWAP_MS = 200;
    const isMode = (value) => typeof value === 'string' && value in WORDS;
    class SubmitButton extends LessonComponents.Base {
        state = { mode: 'submit', ready: false, enabled: true };
        button = StageGlass.element('button', 'st-pill st-glass');
        word = StageGlass.element('span', 'st-pill-word');
        swap;
        constructor(host) {
            super();
            StageGlass.ui(host);
            this.button.type = 'button';
            this.button.append(this.word);
            this.button.addEventListener('click', () => {
                if (!this.button.disabled)
                    this.emit({ name: 'submit.press' });
            });
            host.append(this.button);
            this.apply(false);
        }
        call(name, value) {
            if (name !== 'submit.set')
                throw new Error(`submit-button: ${name}`);
            this.take(value);
            this.apply(true);
        }
        getState() {
            return { ...this.state };
        }
        setState(state) {
            this.take(state);
            this.apply(false);
        }
        stop() {
            clearTimeout(this.swap);
            this.word.classList.remove('st-pill-swap');
            this.word.textContent = WORDS[this.state.mode];
        }
        take(value) {
            if (typeof value !== 'object' || value === null)
                return;
            const given = value;
            if (given.mode !== undefined)
                this.state.mode = isMode(given.mode) ? given.mode : 'submit';
            if (given.ready !== undefined)
                this.state.ready = given.ready === true;
            if (given.enabled !== undefined)
                this.state.enabled = given.enabled === true;
        }
        apply(animated) {
            const words = WORDS[this.state.mode];
            if (this.word.textContent !== words)
                this.change(words, animated);
            this.button.setAttribute('aria-label', words);
            this.button.disabled = !this.state.enabled;
            this.button.classList.toggle('st-ready', this.state.enabled && this.state.ready);
        }
        /** Puts the new word in, sliding the old one out first when animated. */
        change(words, animated) {
            clearTimeout(this.swap);
            if (!animated || this.word.textContent === '' || StageGlass.still()) {
                this.word.classList.remove('st-pill-swap');
                this.word.textContent = words;
                return;
            }
            this.word.classList.add('st-pill-swap');
            this.swap = setTimeout(() => {
                this.word.textContent = words;
                this.word.classList.remove('st-pill-swap');
            }, SWAP_MS);
        }
    }
    LessonComponents.register('submit-button', {
        interfaces: ['submit'],
        fluid: true,
        create: (host) => new SubmitButton(host),
    });
}
