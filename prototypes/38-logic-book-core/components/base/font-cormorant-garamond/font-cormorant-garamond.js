/* ============================================================
   Font: Cormorant Garamond, as a component that draws nothing. Its
   stylesheet declares the faces (files in its folder); a component
   that writes in it names "font-cormorant-garamond" in its needs and
   uses the family by name. Its preload loads every face of the family
   behind the loading screen, so components measure their text in it
   from the first frame. A face that does not load leaves its text in
   the fallback serif and holds nothing up.
   ============================================================ */
(function () {
  var NAME = 'font-cormorant-garamond', FAMILY = 'Cormorant Garamond';
  function preload(progress) {
    var tell = progress || function () {}, faces = [];
    if (!document.fonts || !document.fonts.forEach) return Promise.resolve();
    document.fonts.forEach(function (f) { if (f.family.replace(/["']/g, '') === FAMILY) faces.push(f); });
    if (!faces.length) return Promise.resolve();
    var done = 0;
    tell(0, '字体');
    return Promise.all(faces.map(function (f) {
      return f.load().catch(function () { return null; }).then(function () { done++; tell(done / faces.length, '字体'); });
    }));
  }
  if (window.LessonComponents) LessonComponents.register(NAME, { preload: preload });
})();
