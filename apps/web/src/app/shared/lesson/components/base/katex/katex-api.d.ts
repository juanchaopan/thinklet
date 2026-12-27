// Local KaTeX math renderer (base/katex) global declarations.
// `katex` is defined by the vendored katex.min.js script; `LessonKatex` is
// exposed by katex.ts for teach/ and logic/ components to render standalone
// formulas and mixed text with inline `$...$` spans without external requests.

/** Subset of KaTeX render options used by lesson components. */
interface KatexRenderOptions {
  readonly displayMode?: boolean;
  readonly throwOnError?: boolean;
  readonly strict?: boolean | string;
  readonly output?: 'html' | 'mathml' | 'htmlAndMathml';
  readonly trust?: boolean;
  readonly maxExpand?: number;
  readonly maxSize?: number;
}

/** The vendored KaTeX global set by katex.min.js. */
interface KatexLibrary {
  render(tex: string, element: HTMLElement, options?: KatexRenderOptions): void;
  renderToString(tex: string, options?: KatexRenderOptions): string;
}

/** Local math rendering helpers exposed by base/katex. */
interface LessonKatexApi {
  /** Renders a LaTeX expression into `target`, falling back safely to plain text on failure. */
  readonly render: (tex: string, target: HTMLElement, displayMode?: boolean) => void;
  /** Creates a span and renders a LaTeX expression into it. */
  readonly renderToNode: (tex: string, displayMode?: boolean) => HTMLSpanElement;
  /**
   * Appends `text` into `target`, rendering unescaped inline `$...$` spans
   * with KaTeX and writing plain segments via `writePlain` (or text nodes).
   */
  readonly renderRichText: (
    target: Element,
    text: string,
    writePlain?: (into: Element, plain: string) => void,
  ) => void;
  /** Preloads core KaTeX font faces so layout measurements stay stable from the first frame. */
  readonly preload: (progress?: LessonProgress) => Promise<void>;
}

/** The vendored KaTeX library global, once katex.min.js has run. */
declare var katex: KatexLibrary | undefined;

/** The local math helper global, once katex.js has run. */
declare var LessonKatex: LessonKatexApi | undefined;
