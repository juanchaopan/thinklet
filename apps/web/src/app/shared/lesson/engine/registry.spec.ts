import { http, HttpResponse } from 'msw';
import { worker } from '../../../../testing/network';
import { ComponentRegistry, COMPONENTS_FOLDER, lessonComponents } from './registry';

// The registry stands on the runtime component's script, which the test
// setup puts on the page as the app's first load does: each test gives the
// page a fresh runtime made by that script, so what a served script
// registers, and the Base and helpers the components get, are the runtime's
// own. One test loads the published runtime itself, as the app does.

/** A component a test serves: its category, manifest and the files in its folder. */
interface ServedComponent {
  category: string;
  manifest: unknown;
  files?: Record<string, string>;
}

/** The scripts run so far, in the order they ran, as the served scripts record them. */
interface TestWindow {
  registryTestRuns: string[];
  LessonComponents?: LessonRuntime;
}

const testWindow = globalThis as unknown as TestWindow;
/** The runtime the test setup put on the page. */
const pageRuntime = LessonComponents;

/** The page's runtime as it stands now, if it has one. */
function runtimeNow(): LessonRuntime | undefined {
  return testWindow.LessonComponents;
}

/** A served script that registers a component with interfaces and records that it ran. */
function registering(name: string, interfaces: string[] = []): string {
  const quoted = JSON.stringify(name);
  return `window.registryTestRuns.push(${quoted}); LessonComponents.register(${quoted}, { interfaces: ${JSON.stringify(interfaces)} });`;
}

function manifestOf(scripts: string[], needs: string[] = [], implemented: string[] = []) {
  return { needs, implements: implemented, scripts, styles: [] };
}

let registry: ComponentRegistry;
let base: string;
let requested: string[];
let runs = 0;

/** Serves a catalog and components under the test's own base. */
function serve(catalog: unknown, components: Record<string, ServedComponent>): void {
  worker.use(
    http.get(`${base}catalog.json`, () => HttpResponse.json(catalog as Record<string, string[]>)),
    http.get(`${base}:category/:name/:file`, ({ params, request }) => {
      requested.push(new URL(request.url).pathname.slice(base.length));
      const component = components[String(params['name'])];
      if (component?.category !== params['category']) {
        return new HttpResponse(null, { status: 404 });
      }
      const file = String(params['file']);
      if (file === 'component.json') return HttpResponse.json(component.manifest as object);
      const content = component.files?.[file];
      if (content === undefined) return new HttpResponse(null, { status: 404 });
      const type = file.endsWith('.css') ? 'text/css' : 'text/javascript';
      return new HttpResponse(content, { headers: { 'Content-Type': type } });
    }),
  );
}

/** One component in the base category with one script. */
function serveBeep(script: string | undefined, implemented: string[] = []): void {
  serve(
    { base: ['beep'] },
    {
      beep: {
        category: 'base',
        manifest: manifestOf(['beep.js'], [], implemented),
        files: script === undefined ? {} : { 'beep.js': script },
      },
    },
  );
}

/** The three components most tests load: picker needs board and beep, board needs beep. */
function serveTrio(): void {
  serve(
    { base: ['beep'], teach: ['picker', 'board'] },
    {
      beep: {
        category: 'base',
        manifest: manifestOf(['beep.js']),
        files: { 'beep.js': registering('beep') },
      },
      board: {
        category: 'teach',
        manifest: { ...manifestOf(['board.js'], ['beep'], ['show']), styles: ['board.css'] },
        files: {
          'board.js': registering('board', ['show']),
          'board.css': '.board { color: red; }',
        },
      },
      picker: {
        category: 'teach',
        manifest: manifestOf(['picker-a.js', 'picker-b.js'], ['board', 'beep'], ['answer']),
        files: {
          'picker-a.js': 'window.registryTestRuns.push("picker-a");',
          'picker-b.js': registering('picker', ['answer']),
        },
      },
    },
  );
}

beforeEach(() => {
  runs += 1;
  base = `/registry-test-${runs}/`;
  requested = [];
  testWindow.registryTestRuns = [];
  testWindow.LessonComponents = new LessonRuntime();
  registry = new ComponentRegistry();
});

afterEach(() => {
  testWindow.LessonComponents = pageRuntime;
});

describe('ComponentRegistry.load', () => {
  it('loads what a component needs before it, each file once', async () => {
    serveTrio();

    await expect(registry.load(['picker'], base)).resolves.toEqual(['beep', 'board', 'picker']);
    expect(testWindow.registryTestRuns).toEqual(['beep', 'board', 'picker-a', 'picker']);

    await expect(registry.load(['board', 'picker'], base)).resolves.toEqual([
      'beep',
      'board',
      'picker',
    ]);
    expect(testWindow.registryTestRuns).toHaveLength(4);
    for (const file of new Set(requested)) {
      expect(
        requested.filter((path) => path === file),
        file,
      ).toHaveLength(1);
    }
  });

  it('puts the stylesheets on the page and knows each component', async () => {
    serveTrio();

    await registry.load(['picker'], base);

    const sheet = document.head.querySelector<HTMLLinkElement>(
      `link[href$="${base}teach/board/board.css"]`,
    );
    expect(sheet?.rel).toBe('stylesheet');
    expect(registry.categoryOf('board')).toBe('teach');
    expect(registry.categoryOf('nothing')).toBeNull();
    expect(registry.needsOf('picker')).toEqual(['board', 'beep']);
    expect(registry.needsOf('nothing')).toEqual([]);
    expect(registry.get('picker')).toEqual({ interfaces: ['answer'] });
    expect(registry.get('nothing')).toBeNull();
    expect(registry.names().sort()).toEqual(['beep', 'board', 'picker']);
  });

  it('puts the published runtime on the page before anything else when the page has none', async () => {
    Reflect.deleteProperty(testWindow, 'LessonComponents');
    expect(registry.names()).toEqual([]);
    expect(registry.get('runtime')).toBeNull();
    expect(() => {
      registry.register('beep', {});
    }).toThrow('组件的运行环境 runtime 还没有加载');

    await expect(registry.load([])).resolves.toEqual(['runtime']);

    const script = `script[src$="${COMPONENTS_FOLDER}base/runtime/runtime.js"]`;
    expect(document.head.querySelector(script)).not.toBeNull();
    expect(runtimeNow()).toBeDefined();
    expect(runtimeNow()).not.toBe(pageRuntime);
    expect(registry.names()).toEqual(['runtime']);
    registry.register('beep', { interfaces: ['show'] });
    expect(runtimeNow()?.get('beep')).toEqual({ interfaces: ['show'] });
  });

  it('keeps the components of a registry given its own runtime apart from the page', () => {
    const apart = new ComponentRegistry(new LessonRuntime());
    apart.register('beep', {});

    expect(apart.names()).toEqual(['beep']);
    expect(registry.get('beep')).toBeNull();
  });

  it.each([
    ['a full address', 'https://cdn.example.com/lib.js'],
    ['a path from the root', '/lib.js'],
    ['a path out of its folder', '../beep/beep.js'],
  ])('refuses a manifest that names %s', async (_kind, path) => {
    serve({ base: ['beep'] }, { beep: { category: 'base', manifest: manifestOf([path]) } });

    await expect(registry.load(['beep'], base)).rejects.toThrow(
      `组件 beep 的 component.json 写了文件夹以外的地址：${path}`,
    );
    expect(requested).toEqual(['base/beep/component.json']);
  });

  it('refuses a manifest that does not hold', async () => {
    serve({ base: ['beep'] }, { beep: { category: 'base', manifest: { scripts: 'beep.js' } } });

    await expect(registry.load(['beep'], base)).rejects.toThrow('不符合清单的格式');
  });

  it('refuses a component the catalog does not list', async () => {
    serveTrio();

    await expect(registry.load(['drum'], base)).rejects.toThrow(
      '组件 drum 不在组件目录 catalog.json 的任何一类里',
    );
  });

  it('refuses a catalog that puts a component in two categories', async () => {
    serve({ base: ['beep'], teach: ['beep'] }, {});

    await expect(registry.load(['beep'], base)).rejects.toThrow('一个组件只属于一类');
  });

  it('fails without a catalog or a manifest', async () => {
    worker.use(http.get(`${base}catalog.json`, () => new HttpResponse(null, { status: 404 })));
    await expect(registry.load(['beep'], base)).rejects.toThrow(
      '组件目录 catalog.json 没有加载出来（404）',
    );

    serve({ base: ['beep'] }, {});
    await expect(registry.load(['beep'], base)).rejects.toThrow(
      '组件 beep 没有 component.json（404）',
    );
  });

  it('forgets a script that failed, so loading again tries it afresh', async () => {
    serveBeep(undefined);
    await expect(registry.load(['beep'], base)).rejects.toThrow('没有加载出来：');

    serveBeep(registering('beep'));
    await expect(registry.load(['beep'], base)).resolves.toEqual(['beep']);
    expect(testWindow.registryTestRuns).toEqual(['beep']);
  });

  it('refuses a component whose script does not register it', async () => {
    serveBeep('');

    await expect(registry.load(['beep'], base)).rejects.toThrow('组件 beep 的脚本没有向注册表登记');
  });

  it('refuses a component that registers other interfaces than its manifest names', async () => {
    serveBeep(registering('beep', ['answer']), ['show']);

    await expect(registry.load(['beep'], base)).rejects.toThrow(
      '组件 beep 在代码里登记的接口（answer）和 component.json 的 implements（show）不一样',
    );
  });

  it('reads from the published components folder by default', async () => {
    worker.use(http.get(`*/${COMPONENTS_FOLDER}catalog.json`, () => HttpResponse.json({})));

    await expect(registry.load(['drum'])).rejects.toThrow('组件 drum 不在组件目录');
  });
});

describe('ComponentRegistry.preload', () => {
  it('runs the preload of the components and all they need, adding up their progress', async () => {
    serveTrio();
    await registry.load(['picker'], base);
    registry.register('beep', {
      preload: (progress) => {
        progress(null, '下载中');
        progress(1, '好了');
        return Promise.resolve();
      },
    });
    registry.register('board', {
      interfaces: ['show'],
      preload: (progress) => {
        progress(0.5, '一半');
        return Promise.resolve();
      },
    });
    const told: Array<[number | null, string]> = [];

    await registry.preload(['picker'], (fraction, text) => told.push([fraction, text]));

    expect(told).toEqual([
      [null, '下载中'],
      [0.5, '好了'],
      [0.75, '一半'],
    ]);
  });

  it('resolves at once when nothing preloads', async () => {
    await expect(registry.preload(['nothing'])).resolves.toBeUndefined();
  });
});

describe('the component utilities', () => {
  it('sleeps, copies and makes lists', async () => {
    const value = { notes: [60, 64] };
    const copy = registry.util.clone(value);
    expect(copy).toEqual(value);
    expect(copy.notes).not.toBe(value.notes);
    expect(registry.util.list(null)).toEqual([]);
    expect(registry.util.list(undefined)).toEqual([]);
    expect(registry.util.list(3)).toEqual([3]);
    expect(registry.util.list([3, 4])).toEqual([3, 4]);
    await expect(registry.util.sleep(1)).resolves.toBeUndefined();
  });

  it('loads every face of a font family, a face that fails included', async () => {
    const face = new FontFace('Registry Test Face', `url(${base}missing.woff2)`);
    document.fonts.add(face);
    const told: Array<number | null> = [];
    try {
      await registry.util.loadFontFamily('Registry Test Face', (fraction) => told.push(fraction));
    } finally {
      document.fonts.delete(face);
    }
    expect(told).toEqual([0, 1]);
    expect(face.status).toBe('error');
  });

  it('tells nothing for a family the page does not declare', async () => {
    const told: Array<number | null> = [];
    await registry.util.loadFontFamily('No Such Family', (fraction) => told.push(fraction));
    expect(told).toEqual([]);
  });
});

describe('ComponentRegistry.Base', () => {
  it('sends events to every listener and has an empty state', () => {
    const component = new registry.Base();
    const heard: string[] = [];
    component.on((event) => heard.push(`a:${event.name}`));
    component.on((event) => heard.push(`b:${event.name}`));

    component.emit({ name: 'tap' });
    component.stop();
    component.setState({});

    expect(heard).toEqual(['a:tap', 'b:tap']);
    expect(component.getState()).toEqual({});
    expect(component.fit({ width: 10, height: 10 })).toBeNull();
  });
});

describe('lessonComponents', () => {
  it('reads what the component scripts register with the page’s runtime', () => {
    testWindow.LessonComponents = pageRuntime;
    LessonComponents.register('page-test', { interfaces: ['show'] });

    expect(lessonComponents).toBeInstanceOf(ComponentRegistry);
    expect(lessonComponents.get('page-test')).toEqual({ interfaces: ['show'] });
    expect(lessonComponents.names()).toContain('runtime');
  });
});
