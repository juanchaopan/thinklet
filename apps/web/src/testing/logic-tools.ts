import '../app/shared/lesson/components/base/anim-kit/anim-kit';
import '../app/shared/lesson/components/base/sound/sound';
import '../app/shared/lesson/components/teach/teach-paper/teach-paper';
import { lessonComponents } from '../app/shared/lesson/engine/registry';
import { useComponentStyles } from '../app/shared/lesson/engine/testing/stage-controls';

// Logic components under test stand on local KaTeX and the teach-paper
// stylesheet (never on abcjs or music components).

/** Loads KaTeX (with its fonts) and attaches the teach-paper and component stylesheets. */
export async function useLogicTools(...styles: string[]): Promise<void> {
  await lessonComponents.load(['katex']);
  await lessonComponents.preload(['katex']);
  await useComponentStyles('teach/teach-paper/teach-paper.css', ...styles);
  await document.fonts.ready;
}
