/* ============================================================
   Sound (draws nothing). The sound effects every component shares, and
   the audio output under them: one audio context for the page, kept
   able to play on phones. A component that makes a sound needs this one
   (component.json) and calls Sound directly; an instrument such as the
   piano plays through Sound.context().

   Effects:
     tap()            the touch sound: a short, dry click like a real
                      button's, made on the spot from noise (no sample,
                      no pitch), so it never sounds like a note of the
                      music
     pressable(el)    from now on a press on anything inside el that
                      shows the pointing hand, and is not disabled, plays
                      tap()

   The audio output: context() is the page's one audio context. It can be
   created and can decode before any gesture; it only stays suspended
   until unlock() resumes it. On iPhones Web Audio stays muted by the
   ring/silent switch until a media element is playing, and phones only
   start audio inside a gesture, so unlock() resumes the context and
   keeps a silent clip looping through an <audio> element; it runs on
   every touch, click and key press, so a start the browser refused is
   retried on the next one.

   watch(fn) is told whenever the output changes; status() says how it
   stands (engine: the context's state, media: the silent clip's).
   ============================================================ */
var Sound = (function () {
  var ctx = null, media = null, mediaStarting = false, watchers = [], noise = null;
  // The click: two bursts of noise heard as one, a bright tick (band
  // around hz, gone in len s) over a short, lower body; quiet, so it never
  // covers the narration.
  var CLICK_GAIN = .3, CLICK_ATTACK = .0008;
  var CLICK_LAYERS = [{ hz: 3800, q: .8, len: .009, gain: 1 }, { hz: 1200, q: 1.4, len: .024, gain: .5 }];
  var NOISE_S = .06;

  function report() { watchers.forEach(function (f) { f(status()); }); }

  // One second of silence as an 8 kHz, 16-bit mono WAV.
  function silentWav() {
    var rate = 8000, n = rate, buf = new ArrayBuffer(44 + n * 2), v = new DataView(buf);
    function s(o, t) { for (var i = 0; i < t.length; i++) v.setUint8(o + i, t.charCodeAt(i)); }
    s(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); s(8, 'WAVE'); s(12, 'fmt ');
    v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, rate, true);
    v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); s(36, 'data'); v.setUint32(40, n * 2, true);
    return new Blob([buf], { type: 'audio/wav' });
  }

  function context() {
    if (!ctx) {
      var C = window.AudioContext || window.webkitAudioContext;
      if (!C) return null;
      try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch (e) { /* browsers without an audio session API */ }
      ctx = new C();
      ctx.onstatechange = report;
    }
    return ctx;
  }

  function keepMediaPlaying() {
    if (!media) {
      try {
        media = new Audio(URL.createObjectURL(silentWav()));
        media.loop = true;
        media.setAttribute('playsinline', '');
        media.addEventListener('playing', report);
        media.addEventListener('pause', report);
      } catch (e) { return; }
    }
    if (!media.paused || mediaStarting) return;
    mediaStarting = true;
    var p = media.play();
    if (p && p.then) p.then(function () { mediaStarting = false; report(); }, function () { mediaStarting = false; report(); });
    else mediaStarting = false;
  }

  function unlock() {
    var c = context(); if (!c) return;
    if (c.state !== 'running') {
      var p = c.resume(); if (p && p.catch) p.catch(function () {});
      var s = c.createBufferSource(); s.buffer = c.createBuffer(1, 1, 22050); s.connect(c.destination); s.start(0);
    }
    keepMediaPlaying();
  }

  // White noise the clicks are cut from, made once for the context.
  function noiseOf(c) {
    if (noise && noise.sampleRate === c.sampleRate) return noise;
    var n = Math.round(c.sampleRate * NOISE_S), b = c.createBuffer(1, n, c.sampleRate), d = b.getChannelData(0);
    for (var i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    noise = b;
    return b;
  }

  // The touch sound, made now: each layer a slice of the noise through a
  // band-pass, rising at once and dying away within its length.
  function tap() {
    var c = context();
    if (!c || c.state !== 'running') return;
    var t0 = c.currentTime + .003, buf = noiseOf(c);
    CLICK_LAYERS.forEach(function (l) {
      var src = c.createBufferSource(), band = c.createBiquadFilter(), g = c.createGain();
      src.buffer = buf;
      band.type = 'bandpass'; band.frequency.value = l.hz; band.Q.value = l.q;
      g.gain.setValueAtTime(0, t0);
      g.gain.linearRampToValueAtTime(CLICK_GAIN * l.gain, t0 + CLICK_ATTACK);
      g.gain.exponentialRampToValueAtTime(.0005, t0 + l.len);
      src.connect(band); band.connect(g); g.connect(c.destination);
      src.onended = function () { src.disconnect(); band.disconnect(); g.disconnect(); };
      src.start(t0, Math.random() * (NOISE_S - l.len - .01), l.len + .01);
    });
  }

  // Universal synthesized feedback chimes (right / wrong / all / some)
  // and light motion cues (whoosh / pop / cancel / branch / drop / sparkle).
  var CHIMES = {
    right: [[587.33, 0, .14, .18], [880.0, .11, .28, .2]],
    wrong: [[329.63, 0, .15, .15], [261.63, .13, .26, .14]],
    all: [[523.25, 0, .12, .16], [659.25, .08, .12, .16], [783.99, .16, .14, .18], [1046.5, .25, .32, .2]],
    some: [[440.0, 0, .2, .12], [523.25, .04, .22, .12], [659.25, .08, .26, .13]]
  };
  var CUES = {
    whoosh: [[360, 0, .13, .08], [540, .08, .15, .08]],
    pop: [[660, 0, .1, .11]],
    cancel: [[784, 0, .08, .11], [1046.5, .06, .15, .11]],
    branch: [[440, 0, .11, .09], [554.37, .08, .13, .09]],
    drop: [[293.66, 0, .13, .09]],
    sparkle: [[880, 0, .09, .11], [1174.66, .07, .16, .12]]
  };

  function synth(seq) {
    var c = context();
    if (!c || c.state !== 'running' || !seq) return [];
    var t0 = c.currentTime + .008, voices = [];
    seq.forEach(function (n) {
      var osc = c.createOscillator(), g = c.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(n[0], t0 + n[1]);
      g.gain.setValueAtTime(0.0008, t0 + n[1]);
      g.gain.linearRampToValueAtTime(n[3], t0 + n[1] + .012);
      g.gain.exponentialRampToValueAtTime(0.0005, t0 + n[1] + n[2]);
      osc.connect(g); g.connect(c.destination);
      osc.onended = function () { osc.disconnect(); g.disconnect(); };
      osc.start(t0 + n[1]);
      osc.stop(t0 + n[1] + n[2] + .02);
      voices.push({ stop: function () { try { osc.stop(); } catch (e) {} } });
    });
    return voices;
  }

  function chime(kind) { return synth(CHIMES[kind]); }
  function cue(kind) { return synth(CUES[kind]); }

  // The press is heard when the finger goes down, before the click.
  function pressable(el) {
    el.addEventListener('pointerdown', function (ev) {
      var t = ev.target;
      if (!(t instanceof Element) || t.closest('[disabled]')) return;
      if (getComputedStyle(t).cursor === 'pointer') tap();
    }, true);
  }

  function status() {
    return {
      engine: ctx ? ctx.state : '还没创建',
      media: media ? (media.paused ? '没有播放' : '播放中') : '还没创建'
    };
  }

  // Only touchend, click and keydown count as a gesture for starting
  // media on phones, so all of them are listened to.
  ['pointerup', 'touchend', 'click', 'keydown'].forEach(function (t) {
    document.addEventListener(t, unlock, { capture: true, passive: true });
  });

  if (window.LessonComponents) LessonComponents.register('sound', {});
  return {
    context: context, unlock: unlock, tap: tap, chime: chime, cue: cue, pressable: pressable,
    watch: function (f) { watchers.push(f); f(status()); },
    status: status
  };
})();
