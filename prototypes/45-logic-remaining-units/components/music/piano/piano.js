"use strict";
// Piano (draws nothing): plays MIDI pitches with sampled piano through the
// sound component's audio output. It knows nothing about scores, keyboards
// or grids; a component whose notes sound names "piano" in its manifest's
// needs and plays them on the global Piano (piano-api.d.ts).
//
// Its samples are its own: 21 piano notes from C2 to C7, three semitones
// apart, in piano.json beside this script (MIDI number to base64 MP3),
// found from where the script is served. A note between samples is the
// nearest sample played faster or slower. Tiered preparation (decision
// 0049) never blocks the opening screen (`prepareInitial` resolves at once),
// downloads and decodes `piano.json` in the background (`prepareBackground`),
// and awaits readiness on demand only for lecture scenes whose commands play
// piano (`prepareScene`). `preload(progress)` stays registered for standalone
// demos and direct callers; `play()` before samples are ready is silent.
//
// play(midi, delay, duration, velocity) schedules a note ahead on the audio
// clock and returns a voice whose stop() silences it, whether it is
// sounding or still waiting to start. A component keeps the voices it
// scheduled and stops them when it is told to stop, so pausing a playback
// silences the notes already queued, and one component never silences
// another's.
//
// The script's top level is the page's global scope, so everything it
// declares stays inside this block.
{
    const script = document.currentScript;
    const SAMPLES_URL = new URL('piano.json', script instanceof HTMLScriptElement ? script.src : document.baseURI).href;
    // How long a note takes to die away after its duration, and to fade when stopped.
    const RELEASE = 0.3;
    const CUT = 0.04;
    const SILENT_VOICE = { stop: () => undefined };
    /** Interface commands that schedule piano playback during a lecture scene. */
    const SOUNDING_COMMANDS = new Set([
        'play.run',
        'count.run',
        'trace.draw',
        'chord.stand',
        'chord.play',
        'feedback.play',
        'answer.demo',
    ]);
    const abortError = (signal) => signal?.reason instanceof Error ? signal.reason : new DOMException('Aborted', 'AbortError');
    const throwIfAborted = (signal) => {
        if (signal.aborted)
            throw abortError(signal);
    };
    const sceneNeedsPiano = (scene) => scene.calls.some((step) => SOUNDING_COMMANDS.has(step.call));
    /** Reads a body chunk by chunk, telling the bytes so far and the length when the response gives it. */
    const readWithProgress = async (response, onBytes, signal) => {
        const total = Number(response.headers.get('content-length')) || 0;
        if (response.body === null)
            return response.text();
        const reader = response.body.getReader();
        const chunks = [];
        let got = 0;
        for (let chunk = await reader.read(); !chunk.done; chunk = await reader.read()) {
            if (signal?.aborted)
                throw abortError(signal);
            chunks.push(chunk.value);
            got += chunk.value.length;
            onBytes(got, total);
        }
        const all = new Uint8Array(got);
        let at = 0;
        for (const chunk of chunks) {
            all.set(chunk, at);
            at += chunk.length;
        }
        return new TextDecoder().decode(all);
    };
    const decode = (audio, base64) => {
        const binary = atob(base64);
        const bytes = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i++)
            bytes[i] = binary.charCodeAt(i);
        return audio.decodeAudioData(bytes.buffer);
    };
    class SampledPiano {
        buffers = new Map();
        keys = [];
        attempt = null;
        watchers = [];
        sounding = 0;
        phase = 'idle';
        detail = '';
        constructor() {
            Sound.watch(() => {
                this.report();
            });
        }
        preload(progress = () => undefined) {
            return this.ensureLoaded(progress);
        }
        prepareBackground(progress, signal) {
            if (signal.aborted)
                return Promise.resolve();
            return this.ensureLoaded(progress, signal).catch(() => undefined);
        }
        prepareScene(scene, progress, context) {
            if (context.mode === 'practice' || !sceneNeedsPiano(scene))
                return Promise.resolve();
            return this.ensureLoaded(progress, context.signal);
        }
        play(midi, delay = 0, duration = 1, velocity = 0.8) {
            const audio = Sound.context();
            const sample = this.nearestSample(midi);
            if (audio === null || this.phase !== 'ready' || sample === undefined)
                return SILENT_VOICE;
            const start = audio.currentTime + delay;
            const length = Math.max(0.08, duration);
            const source = audio.createBufferSource();
            source.buffer = sample.buffer;
            source.playbackRate.value = 2 ** ((midi - sample.key) / 12);
            const gain = audio.createGain();
            gain.gain.setValueAtTime(velocity, start);
            gain.gain.setValueAtTime(velocity, start + length);
            gain.gain.exponentialRampToValueAtTime(0.001, start + length + RELEASE);
            source.connect(gain);
            gain.connect(audio.destination);
            source.start(start);
            source.stop(start + length + RELEASE + 0.05);
            return this.voice(audio, source, gain, start);
        }
        watch(listener) {
            this.watchers.push(listener);
            listener(this.status());
        }
        status() {
            const output = Sound.status();
            return {
                phase: this.phase,
                detail: this.detail,
                voices: this.sounding,
                engine: output.engine,
                media: output.media,
            };
        }
        /** Aborts any in-flight sample download and drops watchers before replacement. */
        dispose() {
            const active = this.attempt;
            if (active !== null) {
                this.attempt = null;
                active.controller.abort(new DOMException('Reset', 'AbortError'));
            }
            this.watchers.length = 0;
        }
        /** Shares one in-flight sample download across callers; aborts only when all callers abort. */
        ensureLoaded(progress = () => undefined, signal) {
            if (signal?.aborted)
                return Promise.reject(abortError(signal));
            if (this.phase === 'ready') {
                progress(1, '');
                return Promise.resolve();
            }
            const attempt = this.startDownload();
            if (attempt === null)
                return Promise.reject(new Error('no Web Audio'));
            return this.joinDownload(attempt, progress, signal);
        }
        startDownload() {
            if (this.attempt !== null && !this.attempt.controller.signal.aborted) {
                return this.attempt;
            }
            const audio = Sound.context();
            if (audio === null) {
                this.report('failed', '这个浏览器不支持 Web Audio');
                return null;
            }
            const controller = new AbortController();
            const attempt = {
                controller,
                promise: Promise.resolve(),
                callers: 0,
                listeners: new Set(),
            };
            this.attempt = attempt;
            attempt.promise = this.download(audio, attempt).then(() => {
                if (this.attempt === attempt)
                    this.attempt = null;
            }, (error) => {
                if (this.attempt === attempt) {
                    this.attempt = null;
                    if (controller.signal.aborted) {
                        this.report('idle', '');
                    }
                    else {
                        this.report('failed', `采样没有加载出来（${String(error)}）`);
                    }
                }
                throw error;
            });
            // Prevent unhandled rejection when all callers already rejected on abort.
            attempt.promise.catch(() => undefined);
            return attempt;
        }
        joinDownload(attempt, progress, signal) {
            attempt.callers += 1;
            attempt.listeners.add(progress);
            let released = false;
            const release = () => {
                if (released)
                    return;
                released = true;
                attempt.listeners.delete(progress);
                attempt.callers = Math.max(0, attempt.callers - 1);
            };
            return new Promise((resolve, reject) => {
                const onAbort = () => {
                    release();
                    if (attempt.callers === 0 && this.attempt === attempt && this.phase !== 'ready') {
                        this.attempt = null;
                        this.report('idle', '');
                        attempt.controller.abort(abortError(signal));
                    }
                    reject(abortError(signal));
                };
                signal?.addEventListener('abort', onAbort, { once: true });
                attempt.promise.then(() => {
                    signal?.removeEventListener('abort', onAbort);
                    release();
                    resolve();
                }, (error) => {
                    signal?.removeEventListener('abort', onAbort);
                    release();
                    reject(error instanceof Error ? error : new Error(String(error)));
                });
            });
        }
        notifyProgress(attempt, fraction, text) {
            if (this.attempt !== attempt)
                return;
            for (const listener of attempt.listeners)
                listener(fraction, text);
        }
        report(phase, detail = '') {
            if (phase !== undefined) {
                this.phase = phase;
                this.detail = detail;
            }
            const status = this.status();
            for (const watcher of this.watchers)
                watcher(status);
        }
        /** Downloads every sample (four fifths of the progress) and decodes it (the last fifth). */
        async download(audio, attempt) {
            const { signal } = attempt.controller;
            this.report('loading', '下载中');
            const response = await fetch(SAMPLES_URL, { signal });
            if (!response.ok)
                throw new Error(`HTTP ${response.status}`);
            const text = await readWithProgress(response, (got, total) => {
                if (this.attempt !== attempt)
                    return;
                const size = `${Math.round(got / 1024)}${total ? ` / ${Math.round(total / 1024)}` : ''} KB`;
                this.notifyProgress(attempt, total ? (0.8 * got) / total : null, `钢琴声音 ${size}`);
                this.report('loading', `已下载 ${Math.round(got / 1024)} KB`);
            }, signal);
            throwIfAborted(signal);
            const samples = Object.entries(JSON.parse(text));
            const decoded = new Map();
            let done = 0;
            await Promise.all(samples.map(async ([key, base64]) => {
                const buffer = await decode(audio, base64);
                throwIfAborted(signal);
                decoded.set(Number(key), buffer);
                done += 1;
                this.notifyProgress(attempt, 0.8 + (0.2 * done) / samples.length, `准备钢琴声音 ${done} / ${samples.length}`);
            }));
            throwIfAborted(signal);
            if (this.attempt !== attempt)
                throw abortError(signal);
            this.buffers.clear();
            for (const [key, buffer] of decoded)
                this.buffers.set(key, buffer);
            this.keys = [...this.buffers.keys()].sort((a, b) => a - b);
            this.attempt = null;
            this.report('ready', `${this.keys.length} 个采样`);
        }
        nearestSample(midi) {
            let nearest;
            for (const key of this.keys) {
                if (nearest === undefined || Math.abs(key - midi) < Math.abs(nearest - midi))
                    nearest = key;
            }
            const buffer = nearest === undefined ? undefined : this.buffers.get(nearest);
            return nearest === undefined || buffer === undefined ? undefined : { key: nearest, buffer };
        }
        /** The voice of a scheduled note, counted while it sounds. */
        voice(audio, source, gain, start) {
            let ended = false;
            this.sounding += 1;
            source.onended = () => {
                if (!ended) {
                    ended = true;
                    this.sounding -= 1;
                }
                gain.disconnect();
            };
            return {
                stop: () => {
                    if (ended)
                        return;
                    const now = audio.currentTime;
                    if (now < start) {
                        source.stop(now);
                        return;
                    }
                    // A hard cut clicks, so the note fades out in a few milliseconds.
                    gain.gain.cancelScheduledValues(now);
                    gain.gain.setValueAtTime(gain.gain.value, now);
                    gain.gain.linearRampToValueAtTime(0, now + CUT);
                    source.stop(now + CUT + 0.01);
                },
            };
        }
    }
    const PIANO_INTERNAL = Symbol.for('thinklet.piano.internal');
    const PIANO_RESET = Symbol.for('thinklet.piano.reset');
    const pianoInstances = globalThis;
    const pianoResets = globalThis;
    const installPiano = () => {
        const instance = new SampledPiano();
        pianoInstances[PIANO_INTERNAL] = instance;
        globalThis.Piano = instance;
        return instance;
    };
    const currentPiano = () => pianoInstances[PIANO_INTERNAL] ?? installPiano();
    // Internal test hook: replaces the page's SampledPiano with a fresh idle instance.
    pianoResets[PIANO_RESET] = () => {
        pianoInstances[PIANO_INTERNAL]?.dispose();
        installPiano();
    };
    currentPiano();
    if (LessonComponents.get('piano') === null) {
        LessonComponents.register('piano', {
            preload: (progress) => currentPiano().preload(progress),
            prepareInitial: () => Promise.resolve(),
            prepareBackground: (_input, progress, context) => currentPiano().prepareBackground(progress, context.signal),
            prepareScene: (_input, scene, progress, context) => currentPiano().prepareScene(scene, progress, context),
        });
    }
}
