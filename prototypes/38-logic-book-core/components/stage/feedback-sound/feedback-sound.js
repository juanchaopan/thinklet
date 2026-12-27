/* ============================================================
   Feedback sound. Universal stage control built on stage-glass and
   base/sound (zero dependency on music/piano). Toggles practice
   feedback audio and plays crisp Web Audio synthesized chimes via
   Sound.chime().
   ============================================================ */
(function () {
  var ICON = {
    on: '<path d="M4.5 9.5h3l4.5-4v13l-4.5-4h-3z"/><path d="M15.5 9a4 4 0 0 1 0 6"/><path d="M18 6.5a7.5 7.5 0 0 1 0 11"/>',
    off: '<path d="M4.5 9.5h3l4.5-4v13l-4.5-4h-3z"/><path d="M16 9.5l5 5M21 9.5l-5 5"/>'
  };
  var muted = false;

  function Feedback(host) {
    LessonComponents.Base.call(this);
    StageGlass.ui(host);
    var self = this;
    this.voices = [];
    var b = document.createElement('button');
    b.type = 'button'; b.className = 'st-btn st-glass';
    host.appendChild(b);
    this.el = b;
    b.addEventListener('click', function () { self.mute(!muted); });
    this.draw();
  }
  Feedback.prototype = Object.create(LessonComponents.Base.prototype);
  Feedback.prototype.draw = function () {
    this.el.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true">' + ICON[muted ? 'off' : 'on'] + '</svg>';
    this.el.setAttribute('aria-pressed', String(muted));
    this.el.setAttribute('aria-label', muted ? '打开提示音' : '关掉提示音');
  };
  Feedback.prototype.mute = function (on) {
    muted = !!on;
    if (muted) this.stop();
    this.draw();
  };
  Feedback.prototype.call = function (name, v) {
    if (name === 'feedback.set') { if (v && 'muted' in v) this.mute(v.muted); return; }
    if (name === 'feedback.play') {
      if (muted || !v || !v.kind) return;
      this.stop();
      if (window.Sound && Sound.chime) this.voices = Sound.chime(v.kind);
      return;
    }
    throw new Error('feedback-sound: ' + name);
  };
  Feedback.prototype.stop = function () {
    this.voices.forEach(function (x) { if (x && x.stop) x.stop(); });
    this.voices = [];
  };
  Feedback.prototype.getState = function () { return { muted: muted }; };
  Feedback.prototype.setState = function (s) { if (s && 'muted' in s) this.mute(s.muted); };

  LessonComponents.register('feedback-sound', {
    interfaces: ['feedback'],
    create: function (host) { return new Feedback(host); }
  });
})();
