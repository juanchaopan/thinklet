"use strict";
// Stage glass (placed nowhere by itself): the look and the parts the stage
// controls are built from. Every control of the stage (close, the question
// menu, the part switch, the title, the scene buttons, the subtitle, the
// submit button, the part card, the feedback sound) names "stage-glass" in
// its manifest's needs and adds only what is its own. Its stylesheet holds
// the look (stage-glass.css, class names starting with st-); its script
// sets the global StageGlass (stage-glass-api.d.ts): a host made one of the
// controls (the look and the press sound of the sound component), icons,
// labels, showing and hiding so the eye follows, a layer over the whole
// screen, a row that slides inside its frame, and the round icon button
// components are made from.
//
// The script's top level is the page's global scope, so everything it
// declares stays inside this block.
{
    const ICONS = {
        close: '<path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/>',
        prev: '<path d="M14.5 5.5L8 12l6.5 6.5"/>',
        next: '<path d="M9.5 5.5L16 12l-6.5 6.5"/>',
        replay: '<path d="M5.6 12.6a6.6 6.6 0 1 0 2-5.3"/><path d="M5.2 4.4v4.2h4.2"/>',
        list: '<path d="M8.5 7h10M8.5 12h10M8.5 17h10"/><circle cx="5" cy="7" r=".6"/><circle cx="5" cy="12" r=".6"/><circle cx="5" cy="17" r=".6"/>',
        down: '<path d="M7 10l5 5 5-5"/>',
    };
    /** Words that read like a tag, such as (a), 3 or (ii). */
    const TAG = /^\(?[a-z0-9]+\)?$/i;
    const ENTER_MS = 520;
    const LEAVE_MS = 260;
    const OPEN_MS = 280;
    const CLOSE_MS = 200;
    /** How far a press must move before it is a drag, and the most one turn of the wheel slides. */
    const DRAG_PX = 6;
    const WHEEL_PX = 160;
    const EASE = 'cubic-bezier(.6, 0, .25, 1)';
    const SMALL = { opacity: 0, transform: 'scale(.7)' };
    const WHOLE = { opacity: 1, transform: 'none' };
    const element = (tag, className = '', text) => {
        const made = document.createElement(tag);
        if (className !== '')
            made.className = className;
        if (text !== undefined)
            made.textContent = text;
        return made;
    };
    const text = (value) => typeof value === 'string' || typeof value === 'number' ? String(value) : '';
    const drawing = (into, markup, viewBox = '0 0 24 24') => {
        into.innerHTML = `<svg viewBox="${viewBox}" aria-hidden="true">${markup}</svg>`;
    };
    const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
    const label = (words) => TAG.test(words) ? element('span', 'st-tag', words) : document.createTextNode(words);
    /** Shows or hides an element: it grows in from a little smaller, and fades out before it leaves its place. */
    const show = (target, on, animated) => {
        if (on === !target.hidden)
            return;
        const moving = animated && !still();
        if (on) {
            target.hidden = false;
            if (moving)
                target.animate([SMALL, WHOLE], { duration: ENTER_MS, easing: EASE });
            return;
        }
        if (!moving) {
            target.hidden = true;
            return;
        }
        const fade = target.animate([WHOLE, { opacity: 0, transform: 'scale(.8)' }], {
            duration: LEAVE_MS,
            easing: 'ease-in',
        });
        fade.onfinish = () => {
            target.hidden = true;
        };
    };
    const listen = (host, target, type, handler) => {
        const listener = (event) => {
            if (!host.isConnected) {
                target.removeEventListener(type, listener, true);
                return;
            }
            handler(event);
        };
        target.addEventListener(type, listener, true);
    };
    /** A layer over the whole screen. */
    class Layer {
        root = element('div', 'st-layer');
        shade = element('div', 'st-layer-shade');
        panel = element('div', 'st-layer-panel st-glass');
        shown = false;
        moving = [];
        constructor(inside, name, dismiss) {
            this.root.hidden = true;
            this.root.setAttribute('role', 'dialog');
            this.root.setAttribute('aria-modal', 'true');
            this.root.setAttribute('aria-label', name);
            this.root.append(this.shade, this.panel);
            inside.append(this.root);
            this.shade.addEventListener('click', dismiss);
            listen(inside, document, 'keydown', (event) => {
                if (event.key === 'Escape' && this.shown)
                    dismiss();
            });
        }
        get open() {
            return this.shown;
        }
        show(on, animated) {
            const was = this.shown && !this.root.hidden;
            this.cancel();
            this.shown = on;
            const quick = !animated || still();
            if (on) {
                this.root.hidden = false;
                if (!quick && !was)
                    this.rise();
                return;
            }
            if (quick || this.root.hidden) {
                this.root.hidden = true;
                return;
            }
            this.fall();
        }
        hide() {
            this.cancel();
            this.shown = false;
            this.root.hidden = true;
        }
        rise() {
            this.moving = [
                this.shade.animate([{ opacity: 0 }, { opacity: 1 }], {
                    duration: OPEN_MS,
                    easing: 'ease-out',
                }),
                this.panel.animate([{ opacity: 0, transform: 'translateY(14px) scale(.97)' }, WHOLE], {
                    duration: OPEN_MS,
                    easing: EASE,
                }),
            ];
        }
        fall() {
            const settings = {
                duration: CLOSE_MS,
                easing: 'ease-in',
                fill: 'forwards',
            };
            const panel = this.panel.animate([WHOLE, { opacity: 0, transform: 'translateY(10px) scale(.97)' }], settings);
            const shade = this.shade.animate([{ opacity: 1 }, { opacity: 0 }], settings);
            this.moving = [panel, shade];
            panel.onfinish = () => {
                if (this.shown)
                    return;
                this.cancel();
                this.root.hidden = true;
            };
        }
        cancel() {
            for (const animation of this.moving)
                animation.cancel();
            this.moving = [];
        }
    }
    /** A row that slides inside its frame. */
    class Slide {
        frame;
        row;
        axis;
        moved = 0;
        press = null;
        busy = false;
        swiped = false;
        constructor(frame, row, axis, wheel) {
            this.frame = frame;
            this.row = row;
            this.axis = axis;
            frame.classList.add('st-slide');
            frame.dataset['axis'] = axis;
            row.classList.add('st-slide-row', 'st-still');
            frame.addEventListener('pointerdown', (event) => {
                this.down(event);
            });
            frame.addEventListener('pointermove', (event) => {
                this.drag(event);
            });
            frame.addEventListener('pointerup', () => {
                this.up();
            });
            frame.addEventListener('pointercancel', () => {
                this.up();
            });
            frame.addEventListener('click', (event) => {
                if (!this.swiped)
                    return;
                event.stopPropagation();
                event.preventDefault();
            }, true);
            if (wheel) {
                frame.addEventListener('wheel', (event) => {
                    this.turn(event);
                }, { passive: false });
            }
        }
        get offset() {
            return this.moved;
        }
        get pressing() {
            return this.busy;
        }
        get dragged() {
            return this.swiped;
        }
        room() {
            const frame = this.axis === 'x' ? this.frame.clientWidth : this.frame.clientHeight;
            const row = this.axis === 'x' ? this.row.offsetWidth : this.row.offsetHeight;
            return Math.min(0, frame - row);
        }
        moveTo(offset, animated) {
            const least = this.room();
            this.moved = Math.max(least, Math.min(0, offset));
            this.row.classList.toggle('st-still', !animated || still());
            const shift = this.axis === 'x' ? 'translateX' : 'translateY';
            this.row.style.transform = this.moved === 0 ? '' : `${shift}(${this.moved.toFixed(1)}px)`;
            this.frame.classList.toggle('st-cut-start', this.moved < -0.5);
            this.frame.classList.toggle('st-cut-end', this.moved > least + 0.5);
        }
        startOf(target) {
            let at = 0;
            let node = target;
            while (node !== null && node !== this.row) {
                at += this.axis === 'x' ? node.offsetLeft : node.offsetTop;
                node = node.offsetParent instanceof HTMLElement ? node.offsetParent : null;
            }
            return at;
        }
        along(event) {
            return this.axis === 'x' ? event.clientX : event.clientY;
        }
        across(event) {
            return this.axis === 'x' ? event.clientY : event.clientX;
        }
        down(event) {
            if (event.button > 0)
                return;
            this.busy = true;
            this.swiped = false;
            this.press = {
                from: this.along(event),
                across: this.across(event),
                start: this.moved,
                id: event.pointerId,
                drag: false,
            };
        }
        drag(event) {
            const press = this.press;
            if (press === null)
                return;
            const moved = this.along(event) - press.from;
            if (!press.drag) {
                const across = this.across(event) - press.across;
                if (Math.abs(moved) <= DRAG_PX || Math.abs(moved) < Math.abs(across) || this.room() >= 0) {
                    return;
                }
                press.drag = true;
                this.swiped = true;
                this.capture(press.id);
            }
            event.preventDefault();
            this.moveTo(press.start + moved, false);
        }
        /** Keeps the pointer's moves on the frame while it drags, if the pointer is still down. */
        capture(id) {
            try {
                this.frame.setPointerCapture(id);
            }
            catch {
                // The pointer is already gone; the drag goes on while its moves reach the frame.
            }
        }
        up() {
            this.press = null;
            setTimeout(() => {
                this.busy = false;
                this.swiped = false;
            }, 0);
        }
        turn(event) {
            if (this.room() >= 0)
                return;
            event.preventDefault();
            const delta = event.deltaMode === 1 ? event.deltaY * 16 : event.deltaY;
            this.moveTo(this.moved - Math.sign(delta) * Math.min(Math.abs(delta), WHEEL_PX), true);
        }
    }
    const ui = (host) => {
        host.classList.add('st-ui');
        Sound.pressable(host);
    };
    /** A round icon button: one press event, and a state the engine sets (enabled, ready, shown). */
    class IconButton extends LessonComponents.Base {
        options;
        state;
        button = element('button', 'st-btn st-glass');
        constructor(host, options) {
            super();
            this.options = options;
            ui(host);
            this.state = { enabled: true, ready: false, shown: options.shown !== false };
            this.button.type = 'button';
            this.button.setAttribute('aria-label', options.label);
            drawing(this.button, ICONS[options.icon]);
            this.button.addEventListener('click', () => {
                if (!this.button.disabled)
                    this.emit({ name: `${options.face}.press` });
            });
            host.append(this.button);
            this.apply(false);
        }
        call(name, value) {
            if (name !== `${this.options.face}.set`)
                throw new Error(`${this.options.face}: ${name}`);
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
        take(value) {
            if (typeof value !== 'object' || value === null)
                return;
            const given = value;
            for (const key of ['enabled', 'ready', 'shown']) {
                if (given[key] !== undefined)
                    this.state[key] = given[key] === true;
            }
        }
        apply(animated) {
            this.button.disabled = !this.state.enabled;
            this.button.classList.toggle('st-ready', this.state.enabled && this.state.ready);
            show(this.button, this.state.shown, animated);
        }
    }
    const look = {
        ui,
        element,
        text,
        icon: (into, name) => {
            drawing(into, ICONS[name]);
        },
        drawing,
        label,
        still,
        show,
        listen,
        layer: (inside, name, dismiss) => new Layer(inside, name, dismiss),
        slide: (frame, row, axis, wheel) => new Slide(frame, row, axis, wheel),
        button: (name, options) => {
            LessonComponents.register(name, {
                interfaces: [options.face],
                fluid: true,
                create: (host) => new IconButton(host, options),
            });
        },
    };
    globalThis.StageGlass = look;
    LessonComponents.register('stage-glass', {});
}
