// The stage's own stylesheet: the room around the stage, the lit frame the
// regions stand in, how a region holds what it holds, the offstage wings
// and the flight layer. Colours come from the theme's constants. It is put
// on the page once, as a style element, by the first stage.

/** The gap between controls in a row or a column of a region that is not scaled. */
export const REGION_GAP = 10;
/** The gap between controls in a scaled container, before scaling. */
export const FIT_GAP = 16;
/** How wide the wings are, where controls placed nowhere wait, still laid out. */
export const WINGS_WIDTH = 760;

const STYLE_ID = 'lx-stage-style';

const CSS = [
  '.lx-stage{position:fixed;inset:0;overflow:clip;isolation:isolate;overscroll-behavior:none;font-family:"PingFang SC","Microsoft YaHei","Noto Sans CJK SC",system-ui,sans-serif;',
  'background:radial-gradient(80% 70% at 50% 40%,var(--th-backdrop-a),var(--th-backdrop-b) 70%,var(--th-backdrop-c))}',
  '.lx-frame{position:absolute;inset:max(10px,env(safe-area-inset-top,0px)) max(10px,env(safe-area-inset-right,0px)) max(10px,env(safe-area-inset-bottom,0px)) max(10px,env(safe-area-inset-left,0px));display:grid;gap:8px 12px;padding:10px 12px 12px;box-sizing:border-box;border-radius:26px;overflow:clip;isolation:isolate;',
  'background:radial-gradient(70% 60% at 18% 8%,color-mix(in srgb,var(--th-frame-glow-a) 55%,transparent),transparent 70%),radial-gradient(60% 55% at 88% 12%,color-mix(in srgb,var(--th-frame-glow-b) 45%,transparent),transparent 70%),radial-gradient(90% 70% at 50% 110%,color-mix(in srgb,var(--th-frame-glow-c) 70%,transparent),transparent 70%),var(--th-frame);',
  'box-shadow:0 30px 80px -20px color-mix(in srgb,var(--th-dark) 70%,transparent),0 0 0 1px color-mix(in srgb,var(--th-frame-glow-c) 12%,transparent)}',
  // The vignette lies over every region, the flight layer over it.
  '.lx-frame::after{content:"";position:absolute;inset:0;pointer-events:none;box-shadow:inset 0 0 140px 20px color-mix(in srgb,var(--th-frame-shade) 14%,transparent);border-radius:inherit;z-index:1000}',
  '@media (max-width:600px){.lx-frame{inset:max(6px,env(safe-area-inset-top,0px)) max(6px,env(safe-area-inset-right,0px)) max(6px,env(safe-area-inset-bottom,0px)) max(6px,env(safe-area-inset-left,0px));gap:6px 8px;padding:8px;border-radius:20px}}',
  // A region is only a frame for what it holds: it never takes a touch
  // itself, so a region laid over another lets touches through where it
  // holds nothing. Each is its own layer, painted in the written order.
  `.lx-region{position:relative;min-width:0;min-height:0;display:flex;gap:${REGION_GAP}px;align-items:center;pointer-events:none}`,
  '.lx-region[data-flow="column"]{flex-direction:column}',
  '.lx-region[data-fit="fill"]{display:grid;grid-template:minmax(0,1fr)/minmax(0,1fr);align-items:stretch;justify-items:stretch}',
  '.lx-region[data-fit="fill"] > .lx-slot,.lx-region[data-fit="fill"] .lx-mover,.lx-region[data-fit="fill"] .lx-host{height:100%;min-height:0}',
  '.lx-region[data-scaled]{display:block}',
  '.lx-region[hidden]{display:none}',
  // Elevate regions hosting an open title dropdown or modal layer above the
  // mid-scene wait pill (z-index: 40) while preserving normal region isolation.
  '.lx-region:has(.st-qt-more:not([hidden])){z-index:45!important}',
  '.lx-region:has(.st-layer:not([hidden])){z-index:50!important}',
  // A region inside a container: as long as its control, gone when empty;
  // scaled together, each keeps its whole length. In a container that is
  // not scaled and too short for all of them, the one that shrinks gives
  // up nearly all the length missing.
  '.lx-region.lx-part{flex:0 1 auto;flex-direction:column;justify-content:center;align-items:stretch;gap:0}',
  '.lx-region.lx-part.lx-grow{flex:1 1 auto}',
  '.lx-region.lx-part.lx-shrink{flex-shrink:1000}',
  '.lx-fit > .lx-region.lx-part{flex-shrink:0;min-height:auto}',
  '.lx-region.lx-part:empty,.lx-region.lx-part:has(> .lx-slot > .lx-mover > .lx-host > :only-child[hidden]){display:none}',
  `.lx-fit{position:absolute;left:0;top:0;display:flex;flex-direction:column;gap:${FIT_GAP}px;transform-origin:0 0}`,
  '.lx-fit[data-flow="row"]{flex-direction:row;align-items:center}',
  '.lx-fit[hidden]{display:none}',
  '.lx-fit.wheel-on{overflow:clip;pointer-events:auto;touch-action:none}',
  '.lx-slot{position:relative;min-width:0;max-width:100%;flex:0 1 auto;display:flex;flex-direction:column;pointer-events:auto}',
  '.lx-region:not([data-scaled]) > .lx-slot{max-height:100%}',
  '.lx-part > .lx-slot{flex:1 1 auto}',
  '.lx-slot:has(> .lx-mover > .lx-host > :only-child[hidden]){display:none}',
  '.lx-mover{position:relative;min-width:0;display:flex;flex-direction:column}',
  '.lx-host{position:relative;min-width:0}',
  // The stage moves its boxes only by the animations it starts, so a
  // change it makes to them is never eased by a transition.
  '.lx-region,.lx-fit,.lx-slot,.lx-mover,.lx-host{transition:none}',
  `.lx-wings{position:absolute;left:0;top:0;width:${WINGS_WIDTH}px;visibility:hidden;pointer-events:none}`,
  '.lx-wings .lx-slot{pointer-events:none}',
  // The flight layer: copies of controls that leave, and what a control
  // lifts there, each lifted thing in a box standing where its control
  // stands.
  '.lx-fx{position:absolute;inset:0;pointer-events:none;z-index:1001}',
  '.lx-ghost{position:absolute;margin:0;transform-origin:0 0;pointer-events:none}',
  '.lx-lift{position:absolute;left:0;top:0;transform-origin:0 0;pointer-events:none}',
].join('');

/** Puts the stage's stylesheet on the page, once. */
export function addStageStyles(): void {
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = CSS;
  document.head.append(style);
}
