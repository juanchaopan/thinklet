"use strict";
// Replay: a round glass button with a circling arrow (stage-glass). It is
// not there until the lecture has been heard to its end (shown), and
// pressing it plays the whole lecture again from its start.
// Interface: restart. Commands: restart.set {shown}. Events: restart.press.
StageGlass.button('replay', {
    face: 'restart',
    icon: 'replay',
    label: '从头再讲一遍',
    shown: false,
});
