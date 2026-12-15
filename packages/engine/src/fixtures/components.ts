import type { ComponentIndex } from '../component-index.js';

// A component index written only for the engine's tests: made-up
// components, each implementing a few interfaces.

export const testComponents: ComponentIndex = {
  voice: { category: 'stage', implements: ['narrate'], needs: ['beep'] },
  beep: { category: 'base', implements: [], needs: [] },
  board: { category: 'teach', implements: ['show', 'positions'], needs: [] },
  slate: { category: 'teach', implements: ['show'], needs: [] },
  picker: { category: 'teach', implements: ['answer'], needs: ['beep'] },
  'hand-in': { category: 'stage', implements: ['submit'], needs: [] },
  tally: { category: 'stage', implements: ['card'], needs: [] },
};
