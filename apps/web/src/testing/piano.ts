// The piano the music components play on, in their tests. A test file
// that draws a component needing the piano does not load the piano's
// script, which starts on the sound's as it runs; it stands in a piano
// that plays nothing, unless a test file before it loaded the real one,
// and records what the component hands it.

/** Puts a piano that plays nothing on the page, unless the real one is there. */
export function usePiano(): void {
  if ('Piano' in globalThis) return;
  Reflect.set(globalThis, 'Piano', { play: () => ({ stop: () => undefined }) });
}

/** Records the notes handed to the piano (MIDI number, delay, length, velocity), each giving back a voice that can be stopped. */
export function spyPiano(voice: LessonPianoVoice = { stop: vi.fn() }) {
  return vi.spyOn(Piano, 'play').mockReturnValue(voice);
}
