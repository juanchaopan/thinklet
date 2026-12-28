"use strict";
// abcjs, the score library, as a component that draws nothing. The build
// copies the library's own basic build, abcjs-basic-min.js, unchanged and
// with its MIT license, from the npm package into this folder (vendor.json);
// the manifest loads it before this script, and it defines the global
// ABCJS. A component that draws music names "abcjs" in its needs and calls
// ABCJS directly, so the library is loaded once however many components
// use it, and only from this site.
LessonComponents.register('abcjs', {});
