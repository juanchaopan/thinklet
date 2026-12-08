/* ============================================================
   Feedback sound. A round glass button with a speaker (stage-glass)
   that turns the practice's feedback sounds off and on, and the sounds
   themselves, a few notes on the piano: right, two notes going up;
   wrong, two notes going down, softly; all right, a rising arpeggio;
   not all right, a calm chord. Off, nothing sounds. Whether it is off
   holds for the whole page, so the next practice starts the same way.

   Interface: feedback. Commands: feedback.play {kind: right | wrong |
   all | some}, feedback.set {muted}.
   ============================================================ */
(function () {
  // Each sound as notes: [midi, start in seconds, length, loudness].
  var SOUNDS = {
    right: [[72, 0, .35, .55], [79, .13, .7, .6]],
    wrong: [[67, 0, .35, .4], [63, .16, .8, .38]],
    all: [[60, 0, 1.6, .5], [64, .09, 1.5, .5], [67, .18, 1.4, .52], [72, .27, 1.3, .55], [76, .36, 1.4, .58]],
    some: [[53, 0, 1.6, .36], [60, .03, 1.6, .34], [65, .06, 1.6, .34], [69, .09, 1.6, .36]]
  };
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
    var self = this;
    if (name === 'feedback.set') { if (v && 'muted' in v) this.mute(v.muted); return; }
    if (name === 'feedback.play') {
      var notes = SOUNDS[v && v.kind];
      if (!notes || muted) return;
      this.stop();
      notes.forEach(function (n) { self.voices.push(Piano.play(n[0], n[1], n[2], n[3])); });
      return;
    }
    throw new Error('feedback-sound: ' + name);
  };
  Feedback.prototype.stop = function () { this.voices.forEach(function (x) { x.stop(); }); this.voices = []; };
  Feedback.prototype.getState = function () { return { muted: muted }; };
  Feedback.prototype.setState = function (s) { if (s && 'muted' in s) this.mute(s.muted); };

  LessonComponents.register('feedback-sound', {
    interfaces: ['feedback'],
    create: function (host) { return new Feedback(host); }
  });
})();
