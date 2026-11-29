/* ============================================================
   abcjs: the score library (abcjs 6.7.2, basic build, MIT licence in
   LICENSE.md) as a component that draws nothing. abcjs-basic-min.js is
   the library's own file, unchanged; it defines the global ABCJS. A
   component that draws music names "abcjs" in its needs and calls
   ABCJS directly, so the library is in its folder and loaded once
   however many components use it.
   ============================================================ */
(function () {
  if (window.LessonComponents) LessonComponents.register('abcjs', {});
})();
