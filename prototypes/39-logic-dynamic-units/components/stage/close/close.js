"use strict";
// Close: a round glass button with a cross (stage-glass). Pressing it
// leaves the item for the book's page; the player does the leaving.
// Interface: leave. Commands: leave.set {enabled, shown}. Events: leave.press.
StageGlass.button('close', { face: 'leave', icon: 'close', label: '回到书本' });
