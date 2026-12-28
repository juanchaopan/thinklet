"use strict";
// Word card: a row of index cards, one for each word, on the teach paper.
// Each card has a small tag ((a), (b)), the word in a large italic serif,
// and room kept under it for what the word is made of, so a card is as
// tall before its word is cut as after. A word can be cut into its parts:
// the letters slide apart at the cuts, a dashed cut runs down between
// them, each part's source word is written above it and a brace under it
// carries the part's meaning, column after column. A word can also be set
// against a kin word in another language: it is cut where the kin word is
// cut, the kin word is written under it part by part, the parts that
// differ lit, and a note under them. A stamp beside the tag names the
// language once it is known. The cards are warm card stock with grain and
// a folded corner; every colour is a theme constant.
//
// Size: every length is a full size times one factor, --tl-wc-k: the
// largest (up to 1) at which the cards shown fit the width with every word
// cut open, so cutting a word never pushes the row past its edge; the card
// in front alone when one is spotlit, which then grows into the room the
// others left. fit(view) may give less room, and the factor shrinks into
// that too. The factor stops at a floor (MIN_K), below which the words
// would be too small to read; cards that still do not fit go on to a next
// row. Widths are read in the component's own pixels: a stage may draw it
// scaled.
//
// Inputs: words ([{id, tag, text, parts: [{text, from, gloss}], kin:
// {parts: [text], note}}]); the parts' letters joined are the word, a part
// that is only a space gets no cut and no brace, and a word with a kin word
// has as many parts as it. Interfaces: point, word.
//   point.spotlight id | [id] | null  one card in front, the others folded away
//   point.highlight [{id, at}]        lights the letters `at` of a word (their
//                                     last place: an ending), or all of it
//   point.label {id: words}           stamps words beside a word's tag
//   point.clear
//   word.split id                     cuts a word and writes its parts in
//   word.kin id                       cuts it as its kin word is cut and
//                                     writes the kin word under it
// Events: point.tap {item, part}, the word tapped and which part (its
// index, or null). State: {spot, lit, labels, cut, kins}.
//
// The script's top level is the page's global scope, so everything it
// declares stays inside this block.
{
    const SVG = 'http://www.w3.org/2000/svg';
    /** The word's type at full size, as the stylesheet sets it. */
    const TERM_PX = 46;
    /** The gap a cut opens and the gap between cards, at full size. */
    const CUT_GAP = 16;
    const ROW_GAP = 18;
    const MIN_K = 0.5;
    const SMALL_K = 0.8;
    const SPLIT_MS = 620;
    const WRITE_MS = 520;
    const AFTER_MS = 200;
    const SPOT_MS = 450;
    const STAMP_MS = 500;
    const BRACE = 'M1 1 Q1 6 8 6 L44 6 Q50 6 50 11 Q50 6 56 6 L92 6 Q99 6 99 1';
    const util = LessonComponents.util;
    const { element, text, record } = TeachPaper;
    /** Words as the letters a reader sees, one by one. */
    const lettersOf = (words) => Array.from(words);
    const partOf = (value) => {
        const part = record(value);
        return { text: text(part['text']), from: text(part['from']), gloss: text(part['gloss']) };
    };
    const wordOf = (value) => {
        const word = record(value);
        const parts = util.list(word['parts']).map(partOf);
        const kin = record(word['kin']);
        const whole = text(word['text']);
        return {
            id: text(word['id']),
            tag: text(word['tag']),
            letters: lettersOf(whole),
            parts: parts.length > 0 ? parts : [{ text: whole, from: '', gloss: '' }],
            kin: word['kin'] === undefined
                ? null
                : { parts: util.list(kin['parts']).map(text), note: text(kin['note']) },
        };
    };
    const litOf = (value) => {
        const lit = record(value);
        const id = text(lit['id']);
        return id === '' ? [] : [{ id, at: text(lit['at']) }];
    };
    /** Where letters stand in a word at their last place, as the first letter and how many; none when they are not in it. */
    const placeOf = (letters, at) => {
        if (at === '')
            return { from: 0, length: letters.length };
        const wanted = lettersOf(at);
        for (let from = letters.length - wanted.length; from >= 0; from--) {
            if (wanted.every((letter, i) => letters[from + i] === letter)) {
                return { from, length: wanted.length };
            }
        }
        return null;
    };
    /** Makes a change at once with no motion when asked, and lets motion go again after it. */
    const atOnce = (target, instant, change) => {
        if (instant)
            target.classList.add('tl-wc-still');
        change();
        if (!instant)
            return;
        target.getBoundingClientRect();
        target.classList.remove('tl-wc-still');
    };
    class WordCard extends LessonComponents.Base {
        words;
        root = element('div', 'tl-wc');
        row = element('div', 'tl-wc-row');
        cards = new Map();
        widths = new Map();
        state = WordCard.blank();
        view = null;
        k = 1;
        width = 0;
        commands = {
            'point.spotlight': (value, hurry) => {
                this.spotlight(text(util.list(value).at(0)) || null, hurry);
                return hurry ? undefined : util.sleep(SPOT_MS);
            },
            'point.highlight': (value) => {
                this.highlight(util.list(value).flatMap(litOf));
            },
            'point.label': (value, hurry) => {
                this.label({ ...this.state.labels, ...TeachPaper.words(value) });
                return hurry ? undefined : util.sleep(STAMP_MS);
            },
            'point.clear': () => {
                this.highlight([]);
                this.spotlight(null, false);
            },
            'word.split': (value, hurry) => this.later(this.split(text(value), hurry)),
            'word.kin': (value, hurry) => this.later(this.kin(text(value), hurry)),
        };
        call = TeachPaper.commands('word-card', this.commands);
        constructor(holder, input) {
            super();
            this.words = util.list(record(input)['words']).map(wordOf);
            this.build(holder);
        }
        static blank() {
            return { spot: null, lit: [], labels: {}, cut: [], kins: [] };
        }
        fit(view) {
            this.view = TeachPaper.view(view);
            this.relayout(false);
            return null;
        }
        getState() {
            return util.clone(this.state);
        }
        /** Shows a state at once: cut and kinned words written in, the stamps, the lit letters and the card in front. */
        setState(state) {
            const given = { ...WordCard.blank(), ...util.clone(record(state)) };
            this.clear();
            for (const id of given.cut)
                this.split(id, true);
            for (const id of given.kins)
                this.kin(id, true);
            this.label(given.labels);
            this.highlight(given.lit);
            this.spotlight(given.spot, true);
        }
        later(milliseconds) {
            return milliseconds > 0 ? util.sleep(milliseconds) : undefined;
        }
        // ---------- Drawing ----------
        build(holder) {
            for (const word of this.words)
                this.row.append(this.card(word));
            this.root.append(this.row);
            TeachPaper.mount(holder, this.root);
            this.root.addEventListener('click', (event) => {
                this.tap(event);
            });
            this.measure();
            this.relayout(true);
            this.width = this.root.clientWidth;
            new ResizeObserver(() => {
                const width = this.root.clientWidth;
                if (Math.abs(width - this.width) < 1)
                    return;
                this.width = width;
                this.relayout(true);
            }).observe(this.root);
            // Widths are read in the loaded face; they are read again should a face arrive later.
            void document.fonts.ready.then(() => {
                this.measure();
                this.relayout(true);
            });
        }
        /**
         * One card: the tag and the stamp's place, then one column per part,
         * each keeping rows for the source word, the letters, the brace, the
         * meaning and the kin part, only those this word has.
         */
        card(word) {
            const card = element('div', 'tl-wc-card tl-sheet tl-grain tl-fold');
            card.dataset['id'] = word.id;
            card.setAttribute('role', 'group');
            card.setAttribute('aria-label', word.letters.join(''));
            const head = element('div', 'tl-wc-head');
            head.append(element('span', 'tl-wc-tag', word.tag), element('span', 'tl-wc-stamp'));
            const letters = element('div', 'tl-wc-word');
            let at = 0;
            word.parts.forEach((part, index) => {
                letters.append(this.column(word, part, index, at));
                at += lettersOf(part.text).length;
            });
            card.append(head, letters);
            if (word.kin !== null)
                card.append(element('div', 'tl-wc-note', word.kin.note));
            this.cards.set(word.id, card);
            return card;
        }
        column(word, part, index, at) {
            const blank = part.text.trim() === '';
            const column = element('div', blank ? 'tl-wc-col tl-wc-space' : 'tl-wc-col');
            column.dataset['index'] = String(index);
            if (word.parts.some((one) => one.from !== '')) {
                column.append(element('span', 'tl-wc-from', part.from));
            }
            const term = element('span', 'tl-wc-term');
            lettersOf(part.text).forEach((letter, i) => {
                const shown = element('span', 'tl-wc-ch', letter === ' ' ? ' ' : letter);
                shown.dataset['at'] = String(at + i);
                term.append(shown);
            });
            column.append(term);
            if (word.parts.some((one) => one.gloss !== ''))
                column.append(...this.brace(part));
            if (word.kin !== null)
                column.append(...this.kinPart(word.kin.parts.at(index) ?? '', part));
            return column;
        }
        brace(part) {
            const brace = document.createElementNS(SVG, 'svg');
            brace.setAttribute('class', 'tl-wc-brace');
            brace.setAttribute('viewBox', '0 0 100 12');
            brace.setAttribute('preserveAspectRatio', 'none');
            brace.setAttribute('aria-hidden', 'true');
            if (part.gloss !== '') {
                const path = document.createElementNS(SVG, 'path');
                path.setAttribute('d', BRACE);
                brace.append(path);
            }
            return [brace, element('span', 'tl-wc-gloss', part.gloss)];
        }
        kinPart(kin, part) {
            const link = element('span', 'tl-wc-link');
            link.setAttribute('aria-hidden', 'true');
            const differs = kin !== '' && kin !== part.text;
            return [link, element('span', differs ? 'tl-wc-kin tl-wc-differs' : 'tl-wc-kin', kin)];
        }
        // ---------- Size ----------
        /** The scale a transform above the component draws it at. */
        drawn() {
            const own = this.root.offsetWidth;
            const shown = this.root.getBoundingClientRect().width;
            return own > 0 && shown > 0 ? shown / own : 1;
        }
        /**
         * Measures at full size: each column whole (its letters) and cut open
         * (the widest of its letters, source word, meaning and kin part), in ems
         * of the word's type so they follow the factor; and each card with its
         * word cut open.
         */
        measure() {
            this.root.classList.add('tl-wc-still');
            this.root.style.setProperty('--tl-wc-k', '1');
            const drawn = this.drawn();
            for (const [id, card] of this.cards) {
                this.widths.set(id, this.widthsOf(card, drawn));
                this.place(id, true);
            }
            this.root.style.setProperty('--tl-wc-k', String(this.k));
            this.root.getBoundingClientRect();
            this.root.classList.remove('tl-wc-still');
        }
        widthsOf(card, drawn) {
            const word = card.querySelector('.tl-wc-word');
            const size = word === null ? 0 : Number.parseFloat(getComputedStyle(word).fontSize);
            const em = size > 0 ? size : TERM_PX;
            const own = [];
            const wide = [];
            for (const column of card.querySelectorAll('.tl-wc-col')) {
                const term = column.querySelector('.tl-wc-term');
                const letters = (term?.getBoundingClientRect().width ?? 0) / drawn;
                const under = [...column.querySelectorAll('.tl-wc-from, .tl-wc-gloss, .tl-wc-kin')];
                own.push(letters / em);
                wide.push(Math.max(letters, ...under.map((one) => one.scrollWidth + 2)) / em);
            }
            const style = getComputedStyle(card);
            const note = card.querySelector('.tl-wc-note')?.scrollWidth ?? 0;
            const head = card.querySelector('.tl-wc-head')?.scrollWidth ?? 0;
            const cut = wide.reduce((sum, one) => sum + one * em, 0) + CUT_GAP * (wide.length - 1);
            const padding = Number.parseFloat(style.paddingLeft) + Number.parseFloat(style.paddingRight);
            return { own, wide, open: Math.max(cut, head, note) + padding };
        }
        /** Picks the factor for the cards shown in the room there is. */
        relayout(instant) {
            let room = this.root.clientWidth;
            if (this.view !== null)
                room = room > 0 ? Math.min(room, this.view.width) : this.view.width;
            const shown = this.state.spot === null ? [...this.cards.keys()] : [this.state.spot];
            const gaps = ROW_GAP * Math.max(0, shown.length - 1);
            const full = shown.reduce((sum, id) => sum + (this.widths.get(id)?.open ?? 0), 0) + gaps;
            let k = room > 0 && full > 0 ? Math.min(1, room / full) : 1;
            const height = this.root.offsetHeight;
            if (this.view !== null && height > 0)
                k = Math.min(k, (this.k * this.view.height) / height);
            this.scale(Math.max(MIN_K, Math.floor(k * 100) / 100), instant);
        }
        scale(k, instant) {
            atOnce(this.root, instant, () => {
                this.k = k;
                this.root.style.setProperty('--tl-wc-k', String(k));
                this.root.classList.toggle('tl-wc-small', k < SMALL_K);
            });
        }
        /** Sets a word's columns to their whole or cut widths, in ems of the word's type. */
        place(id, instant) {
            const card = this.cards.get(id);
            const widths = this.widths.get(id);
            if (card === undefined || widths === undefined)
                return;
            const cut = this.state.cut.includes(id);
            const kinned = this.state.kins.includes(id);
            const gap = `${(CUT_GAP / TERM_PX).toFixed(4)}em`;
            const sizes = cut || kinned ? widths.wide : widths.own;
            atOnce(card, instant, () => {
                card.style.setProperty('--tl-wc-cut', gap);
                const word = card.querySelector('.tl-wc-word');
                if (word !== null)
                    word.style.columnGap = cut || kinned ? gap : '0';
                card.querySelectorAll('.tl-wc-col').forEach((column, index) => {
                    column.style.width = `${(sizes.at(index) ?? 0).toFixed(4)}em`;
                });
                card.classList.toggle('tl-wc-cut', cut);
                card.classList.toggle('tl-wc-kinned', kinned);
            });
        }
        // ---------- Commands ----------
        /** One card in front, the others folded away; none shows them all. */
        spotlight(id, instant) {
            const spot = id !== null && this.cards.has(id) ? id : null;
            this.state.spot = spot;
            for (const [key, card] of this.cards) {
                card.classList.toggle('tl-wc-away', spot !== null && key !== spot);
                card.classList.toggle('tl-wc-lead', key === spot);
            }
            this.relayout(instant);
        }
        /** Lights the letters of `at` in a word, at their last place, or the whole word. */
        highlight(lits) {
            this.state.lit = lits.filter((lit) => this.cards.has(lit.id));
            for (const letter of this.root.querySelectorAll('.tl-wc-ch.tl-lit')) {
                letter.classList.remove('tl-lit');
            }
            for (const lit of this.state.lit)
                this.light(lit);
        }
        light(lit) {
            const word = this.words.find((one) => one.id === lit.id);
            const place = word === undefined ? null : placeOf(word.letters, lit.at);
            const card = this.cards.get(lit.id);
            if (place === null || card === undefined)
                return;
            for (const letter of card.querySelectorAll('.tl-wc-ch')) {
                const at = Number(letter.dataset['at']);
                if (at >= place.from && at < place.from + place.length)
                    letter.classList.add('tl-lit');
            }
        }
        /** Stamps words beside the tags; a stamp that changed comes down again. */
        label(labels) {
            this.state.labels = Object.fromEntries(Object.entries(labels).filter(([id, said]) => this.cards.has(id) && said !== ''));
            for (const [id, card] of this.cards) {
                const stamp = card.querySelector('.tl-wc-stamp');
                const said = this.state.labels[id] ?? '';
                if (stamp === null || stamp.textContent === said)
                    continue;
                stamp.textContent = said;
                stamp.classList.remove('tl-wc-stamped');
                if (said === '')
                    continue;
                stamp.getBoundingClientRect();
                stamp.classList.add('tl-wc-stamped');
            }
        }
        /** Cuts a word into its parts; how long the writing takes. */
        split(id, instant) {
            const card = this.cards.get(id);
            if (card === undefined || this.state.cut.includes(id))
                return 0;
            this.state.cut.push(id);
            return this.open(card, id, 'tl-wc-written', instant);
        }
        /** Sets a word against its kin word; how long the writing takes. */
        kin(id, instant) {
            const card = this.cards.get(id);
            const word = this.words.find((one) => one.id === id);
            if (card === undefined || word?.kin == null || this.state.kins.includes(id))
                return 0;
            this.state.kins.push(id);
            return this.open(card, id, 'tl-wc-kin-written', instant);
        }
        /**
         * Slides the letters apart, then writes in what the cut shows, one
         * column after another; a word already open is written in without
         * waiting for its letters. Returns how long it takes.
         */
        open(card, id, written, instant) {
            const quick = instant || TeachPaper.still();
            const opened = card.classList.contains('tl-wc-cut') || card.classList.contains('tl-wc-kinned');
            this.place(id, quick);
            const columns = [...card.querySelectorAll('.tl-wc-col')];
            const start = quick || opened ? 0 : SPLIT_MS;
            const step = quick ? 0 : WRITE_MS;
            columns.forEach((column, i) => {
                column.style.setProperty('--tl-wc-delay', `${String(start + i * step)}ms`);
            });
            const end = start + columns.length * step;
            card.style.setProperty('--tl-wc-end', `${String(end)}ms`);
            atOnce(card, quick, () => {
                card.classList.add(written);
            });
            return quick ? 0 : end + AFTER_MS;
        }
        /** Every word whole again, nothing lit, stamped or in front. */
        clear() {
            this.highlight([]);
            this.label({});
            this.state.cut = [];
            this.state.kins = [];
            for (const [id, card] of this.cards) {
                card.classList.add('tl-wc-still');
                card.classList.remove('tl-wc-written', 'tl-wc-kin-written');
                this.place(id, true);
            }
            this.spotlight(null, true);
        }
        // ---------- The child ----------
        tap(event) {
            if (!(event.target instanceof Element))
                return;
            const card = event.target.closest('.tl-wc-card');
            if (card === null)
                return;
            const column = event.target.closest('.tl-wc-col');
            const part = column === null ? null : Number(column.dataset['index']);
            this.emit({ name: 'point.tap', item: card.dataset['id'] ?? '', part });
        }
    }
    LessonComponents.register('word-card', {
        interfaces: ['point', 'word'],
        fluid: true,
        create: (host, input) => new WordCard(host, input),
    });
}
