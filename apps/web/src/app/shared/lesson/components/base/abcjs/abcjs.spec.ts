import { lessonComponents } from '../../../engine/registry';
import './abcjs';

describe('abcjs', () => {
  it('registers as a component that draws nothing, implements nothing and preloads nothing', () => {
    expect(lessonComponents.get('abcjs')).toEqual({});
  });
});
