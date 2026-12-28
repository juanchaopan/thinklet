"use strict";
// Runtime (draws nothing): what every component's script stands on when it
// loads and runs. It sets the page's global LessonComponents, where each
// component registers under its name, with the class a drawn component
// extends (Base) and the helpers the components share (util), and the
// global LessonRuntime, which makes a runtime kept apart from the page's.
// It is the only script that sets them: the engine's registry loads it
// before any other component and builds its loading and its checks on it,
// and a component's demo page lists it first, so the app and the demo
// pages run the same code. A page that already has a runtime keeps it.
//
// The script's top level is the page's global scope, so everything it
// declares stays inside this block.
{
    /** The ground a drawn component's class stands on. */
    class ComponentBase {
        listeners = [];
        on(listener) {
            this.listeners.push(listener);
        }
        emit(event) {
            for (const listener of this.listeners)
                listener(event);
        }
        stop() {
            // Nothing sounds or moves until a component says so.
        }
        getState() {
            return {};
        }
        setState() {
            // A component without a state has nothing to set.
        }
        fit() {
            return null;
        }
    }
    /** A value as a list: nothing as an empty one, one value as a list of it. */
    const list = (value) => {
        if (value === null || value === undefined)
            return [];
        return Array.isArray(value) ? [...value] : [value];
    };
    /** Every face of a font family the page declares, loaded; faces that fail are left to the fallback. */
    const loadFontFamily = async (family, progress) => {
        const faces = [...document.fonts].filter((face) => face.family.replace(/["']/g, '') === family);
        if (faces.length === 0)
            return;
        let done = 0;
        progress(0, '字体');
        await Promise.all(faces.map(async (face) => {
            try {
                await face.load();
            }
            catch {
                // The text stays in the fallback face.
            }
            done += 1;
            progress(done / faces.length, '字体');
        }));
    };
    const utilities = {
        sleep: (milliseconds) => new Promise((resolve) => {
            setTimeout(resolve, milliseconds);
        }),
        clone: (value) => structuredClone(value),
        list,
        loadFontFamily,
    };
    /** The components registered on a page, or on a bench of their own. */
    class ComponentRuntime {
        Base = ComponentBase;
        util = utilities;
        definitions = new Map();
        register(name, definition) {
            this.definitions.set(name, definition);
        }
        get(name) {
            return this.definitions.get(name) ?? null;
        }
        names() {
            return [...this.definitions.keys()];
        }
    }
    const globals = globalThis;
    globals.LessonRuntime ??= ComponentRuntime;
    globals.LessonComponents ??= new ComponentRuntime();
    globals.LessonComponents.register('runtime', {});
}
