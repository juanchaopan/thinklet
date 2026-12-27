// What the anim-kit component gives the components that need it, as the
// global its script sets (anim-kit.ts). Its parts are plain functions, so a
// component may take them off the global and call them on their own.

/** Measured container rect and CSS zoom scale factors along both axes. */
interface LessonAnimScale {
  readonly rect: DOMRect;
  readonly sx: number;
  readonly sy: number;
}

/** Element bounds expressed in a container's unscaled local coordinates. */
interface LessonAnimBox {
  readonly l: number;
  readonly r: number;
  readonly t: number;
  readonly b: number;
  readonly w: number;
  readonly h: number;
  readonly cx: number;
  readonly cy: number;
}

/** One SVG arrow marker definition: marker id and fill color. */
type LessonAnimArrowEntry = readonly [id: string, fill: string];

/** Optional SVG arrow marker dimensions and anchor coordinates. */
interface LessonAnimArrowOptions {
  readonly width?: number;
  readonly height?: number;
  readonly refX?: number;
  readonly refY?: number;
}

/** Shared easing/Bezier math, zoom-compensated measurement and SVG arrow builders. */
interface LessonAnimKit {
  /** Clamps a progress value into [0, 1]. */
  readonly clamp01: (t: number) => number;
  /** Cubic ease-out curve for clamped progress in [0, 1]. */
  readonly easeOut: (t: number) => number;
  /** Cubic ease-in-out curve for clamped progress in [0, 1]. */
  readonly easeInOut: (t: number) => number;
  /** Linear interpolation between a and b at t. */
  readonly lerp: (a: number, b: number, t: number) => number;
  /** Quadratic Bezier interpolation across (p0, p1, p2) at t. */
  readonly quad: (p0: number, p1: number, p2: number, t: number) => number;
  /** Formats a numeric pixel coordinate to one decimal place with a px suffix. */
  readonly px: (value: number) => string;
  /** Captures a container's viewport rect and horizontal/vertical CSS scale ratios. */
  readonly stageScale: (container: HTMLElement) => LessonAnimScale;
  /** Measures an element inside a scaled container, or returns null when el is null. */
  readonly measureIn: {
    (el: Element, scale: LessonAnimScale): LessonAnimBox;
    (el: Element | null, scale: LessonAnimScale): LessonAnimBox | null;
  };
  /** Builds an SVG <marker> arrowhead with a 10x10 viewBox and auto orientation. */
  readonly arrowMarker: (
    id: string,
    fill: string,
    options?: LessonAnimArrowOptions,
  ) => SVGMarkerElement;
  /** Builds an SVG <defs> container holding one arrow marker per [id, fill] entry. */
  readonly arrowDefs: (
    entries: readonly LessonAnimArrowEntry[],
    options?: LessonAnimArrowOptions,
  ) => SVGDefsElement;
}

/** The anim-kit component, once its script has run. */
declare var AnimKit: LessonAnimKit;
