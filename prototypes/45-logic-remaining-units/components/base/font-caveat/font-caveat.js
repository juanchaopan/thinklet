"use strict";
// Caveat, the handwriting face of what a child writes in, as a component
// that draws nothing. Its stylesheet declares the faces, whose files the
// build copies with the font's license (SIL Open Font License 1.1) from the
// npm package into this folder (vendor.json); a component that writes in it
// names "font-caveat" in its needs and uses the family by name. Its preload
// loads every face behind the loading screen, so components measure their
// text in it from the first frame.
LessonComponents.register('font-caveat', {
    preload: (progress) => LessonComponents.util.loadFontFamily('Caveat', progress),
});
