import { lessonComponents } from '../../../engine/registry';
import './font-caveat';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('font-caveat', () => {
  it('registers as a component that draws nothing and preloads every face of Caveat', async () => {
    const load = vi.spyOn(lessonComponents.util, 'loadFontFamily').mockResolvedValue();
    const progress = vi.fn();
    const font = lessonComponents.get('font-caveat');

    await font?.preload?.(progress);

    expect(font?.interfaces).toBeUndefined();
    expect(load).toHaveBeenCalledWith('Caveat', progress);
  });
});
