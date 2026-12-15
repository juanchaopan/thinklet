import { lessonComponents } from '../../../engine/registry';
import './font-cormorant-garamond';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('font-cormorant-garamond', () => {
  it('registers as a component that draws nothing and preloads every face of the family', async () => {
    const load = vi.spyOn(lessonComponents.util, 'loadFontFamily').mockResolvedValue();
    const progress = vi.fn();
    const font = lessonComponents.get('font-cormorant-garamond');

    await font?.preload?.(progress);

    expect(font?.interfaces).toBeUndefined();
    expect(load).toHaveBeenCalledWith('Cormorant Garamond', progress);
  });
});
