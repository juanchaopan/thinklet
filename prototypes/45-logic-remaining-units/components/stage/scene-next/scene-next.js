"use strict";
// Next scene: a round glass button with a chevron pointing on
// (stage-glass). It glows violet with a breathing ring when a scene is over
// and waits for the child (ready), and it is not there when nothing comes
// after (shown).
// Interface: forward. Commands: forward.set {enabled, ready, shown}.
// Events: forward.press.
StageGlass.button('scene-next', { face: 'forward', icon: 'next', label: '下一幕' });
