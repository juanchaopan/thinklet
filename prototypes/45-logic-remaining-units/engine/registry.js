/* ============================================================
   Component registry and loader. A component is one folder that holds
   everything it needs and a manifest, component.json:

     { "needs":   names of the components it uses,
       "scripts": its scripts in order,
       "styles":  its stylesheets }

   Folders stand by category, components/<category>/<name>/: stage (the
   controls every lecture has and their look), teach (tools for teaching
   any subject), a subject's own (music), and base (what draws nothing:
   sound, libraries, fonts). The catalog, components/catalog.json, lists
   each category's components ({ category: [names] }); a name stands in
   one category only. Workflows, items and manifests name a component by
   its name alone, so moving it to another category changes nothing but
   the catalog and where its folder stands.

   Scripts and stylesheets are paths inside the component's own folder.
   An outside library or font is a component of its own (abcjs,
   font-cormorant-garamond) whose folder holds the library's files, and
   the components that use it name it in `needs`; so nothing is loaded
   from another site. A manifest that names a full address, a path from
   the site's root or a path out of its folder fails the load, and so
   does a name the catalog does not list.

   load(names, base) reads the catalog under base, the manifests of
   those components and of every component they need, and puts the
   needed ones' styles and scripts on the page before their own, each
   file once. So a component folder copied into another system works
   there as it is, given the components it names in `needs` and a line
   in that system's catalog. A catalog, manifest, script or stylesheet
   that fails to load fails the load and is forgotten, so loading again
   (the loading screen's 再试一次) tries it afresh.

   Each component's script registers it here under its name:

     register(name, { interfaces, fluid, create(host, input, env),
                      preload(progress), prepare(input, progress) })

   A component drawn on the stage has `create`; env is what the stage
   offers it (the lecture engine says what). It returns an instance with:
     call(name, value, ctx, extra)  an interface command, e.g. 'point.spotlight';
                                    one that takes time returns a promise
     on(fn)                         interface events, { name, ... }
     getState(), setState(state)    what it shows now, and set straight to it
     stop()                         stop sounds and anything moving
     fit(view)                      the most room it may take, {width, height}
                                    in its own pixels, or null when the room
                                    is the size it is given; it lays itself
                                    out to stay inside
   A fluid component follows its width by itself; another is drawn again
   when its width changes. A component that draws nothing (a sound, an
   instrument, a library, a font) has no `create`; the components that
   need it call it directly or use it by name. `preload(progress)`
   downloads what a component needs whatever it is given; preload(names,
   progress) runs it for those components and all they need.
   `prepare(input, progress)` downloads what one set of inputs names (an
   item's recordings); the lecture engine runs it for the inputs its
   scenes will give, before the lecture starts, and the component keeps
   what it prepared for when it is created with those inputs. The engine
   finds components only through here, so it holds no code for any
   particular one.
   ============================================================ */
var LessonComponents = (function () {
  var defs = {}, manifests = {}, reading = {}, files = {}, catalogs = {}, categories = {};

  function Base() { this.listeners = []; }
  Base.prototype.on = function (fn) { this.listeners.push(fn); };
  Base.prototype.emit = function (ev) { this.listeners.forEach(function (f) { f(ev); }); };
  Base.prototype.stop = function () {};
  Base.prototype.getState = function () { return {}; };
  Base.prototype.setState = function () {};
  Base.prototype.fit = function () {};

  function arr(x) { return x === undefined || x === null ? [] : [].concat(x); }
  // A path a manifest may name: relative, inside the component's folder.
  function inFolder(path) { return typeof path === 'string' && path !== '' && !/^[a-z][a-z0-9+.-]*:|^[\\/]|(^|[\\/])\.\.([\\/]|$)/i.test(path); }
  // Keeps a promise under a key while it can still succeed.
  function remember(cache, key, p) {
    cache[key] = p;
    p.catch(function () { if (cache[key] === p) delete cache[key]; });
    return p;
  }

  // The catalog under base, as each component's category by its name.
  function catalog(base) {
    if (catalogs[base]) return catalogs[base];
    var url = new URL(base + 'catalog.json', location.href).href;
    return remember(catalogs, base, fetch(url).then(function (r) {
      if (!r.ok) throw new Error('组件目录 catalog.json 没有加载出来（' + r.status + '）');
      return r.json();
    }).then(function (c) {
      var out = {};
      Object.keys(c || {}).forEach(function (cat) {
        arr(c[cat]).forEach(function (n) {
          if (out[n]) throw new Error('组件 ' + n + ' 在目录里同时属于 ' + out[n] + ' 和 ' + cat + '，一个组件只属于一类');
          out[n] = cat;
        });
      });
      return out;
    }));
  }

  // Reads one manifest and, before it settles, every manifest it needs.
  function read(name, base) {
    if (reading[name]) return reading[name];
    return remember(reading, name, catalog(base).then(function (cats) {
      var cat = cats[name];
      if (!cat) throw new Error('组件 ' + name + ' 不在组件目录 catalog.json 的任何一类里');
      var folder = new URL(base + cat + '/' + name + '/', location.href).href;
      categories[name] = cat;
      return fetch(folder + 'component.json').then(function (r) {
        if (!r.ok) throw new Error('组件 ' + name + ' 没有 component.json（' + r.status + '）');
        return r.json();
      }).then(function (m) {
        var scripts = arr(m.scripts), styles = arr(m.styles), bad = scripts.concat(styles).filter(function (p) { return !inFolder(p); });
        if (bad.length) throw new Error('组件 ' + name + ' 的 component.json 写了文件夹以外的地址：' + bad.join('、') + '。要用的文件都放进组件自己的文件夹；外面的库和字体做成组件，写在 needs 里');
        manifests[name] = { folder: folder, needs: arr(m.needs), scripts: scripts, styles: styles };
        return Promise.all(manifests[name].needs.map(function (n) { return read(n, base); }));
      });
    }));
  }

  // The components named and all they need, each after what it needs.
  function order(names) {
    var out = [], seen = {};
    (function visit(list) {
      list.forEach(function (n) {
        if (seen[n]) return;
        seen[n] = true;
        visit((manifests[n] || {}).needs || []);
        out.push(n);
      });
    })(arr(names));
    return out;
  }

  function style(url) {
    if (files[url]) return files[url];
    return remember(files, url, new Promise(function (res, rej) {
      var l = document.createElement('link'); l.rel = 'stylesheet'; l.href = url;
      l.onload = function () { res(); };
      l.onerror = function () { l.remove(); rej(new Error('没有加载出来：' + url)); };
      document.head.appendChild(l);
    }));
  }
  function script(url) {
    if (files[url]) return files[url];
    return remember(files, url, new Promise(function (res, rej) {
      var s = document.createElement('script'); s.src = url; s.async = false;
      s.onload = function () { res(); };
      s.onerror = function () { s.remove(); rej(new Error('没有加载出来：' + url)); };
      document.head.appendChild(s);
    }));
  }

  // Styles go on together; scripts run one after another in the order
  // the components and their manifests give.
  function load(names, base) {
    base = base || 'components/';
    return Promise.all(arr(names).map(function (n) { return read(n, base); })).then(function () {
      var list = order(names), styles = [], scripts = [];
      list.forEach(function (n) {
        var m = manifests[n];
        m.styles.forEach(function (p) { styles.push(style(new URL(p, m.folder).href)); });
        m.scripts.forEach(function (p) { scripts.push(new URL(p, m.folder).href); });
      });
      return Promise.all(styles.concat(scripts.reduce(function (p, u) { return p.then(function () { return script(u); }); }, Promise.resolve()))).then(function () { return list; });
    });
  }

  // Runs the preload of each of those components and all they need;
  // progress(fraction 0..1 or null when unknown, text) adds them up.
  function preload(names, progress) {
    var tell = progress || function () {}, list = order(names).filter(function (n) { return defs[n] && defs[n].preload; });
    if (!list.length) return Promise.resolve();
    var parts = list.map(function () { return 0; });
    return Promise.all(list.map(function (n, i) {
      return defs[n].preload(function (f, text) {
        if (f === null || f === undefined) { tell(null, text); return; }
        parts[i] = f / list.length;
        tell(parts.reduce(function (a, b) { return a + b; }, 0), text);
      });
    }));
  }

  return {
    Base: Base,
    register: function (id, def) { defs[id] = Object.assign({ id: id, interfaces: [] }, def); },
    get: function (id) { return defs[id] || null; },
    ids: function () { return Object.keys(defs); },
    needsOf: function (id) { return (manifests[id] || {}).needs || []; },
    categoryOf: function (id) { return categories[id] || null; },
    load: load,
    preload: preload,
    util: {
      sleep: function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); },
      arr: arr,
      list: arr,
      loadFontFamily: function (family, progress) {
        var tell = progress || function () {};
        var faces = Array.from(document.fonts || []).filter(function (f) {
          return String(f.family || '').replace(/["']/g, '') === family;
        });
        if (!faces.length) return Promise.resolve();
        var done = 0;
        tell(0, '字体');
        return Promise.all(faces.map(function (face) {
          return face.load().catch(function () {}).then(function () {
            done += 1;
            tell(done / faces.length, '字体');
          });
        }));
      },
      clone: function (x) { return JSON.parse(JSON.stringify(x === undefined ? null : x)); }
    }
  };
})();
