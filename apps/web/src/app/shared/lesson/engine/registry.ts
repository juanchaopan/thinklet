import {
  componentCatalogSchema,
  componentManifestSchema,
  isFolderPath,
  type ComponentManifest,
} from '@thinklet/contracts';
import { withNeeds } from '@thinklet/engine';

// The component registry and loader. A component is one folder that holds
// everything it needs and its manifest, component.json: the components it
// needs, the interfaces it implements, and its scripts and stylesheets in
// loading order. The folders stand by category, <category>/<name>/, and the
// catalog, catalog.json, lists each category's components; a name stands
// in one category only. Workflows, items and manifests name a component by
// its name alone, so moving it to another category changes nothing but the
// catalog and where its folder stands.
//
// Scripts and stylesheets are paths inside the component's own folder. An
// outside library or font is a component of its own whose folder holds the
// library's files, and the components that use it name it in `needs`, so
// nothing is loaded from another site. A manifest that names a full
// address, a path from the site's root or a path out of its folder fails
// the load, and so does a name the catalog does not list.
//
// load(names) reads the catalog, the manifests of those components and of
// every component they need, and puts the needed ones' styles and scripts
// on the page before their own, each file once. So a component folder
// copied into another system works there as it is, given the components it
// names in `needs` and a line in that system's catalog. A catalog,
// manifest, script or stylesheet that fails to load fails the load and is
// forgotten, so loading again (the loading screen's 再试一次) tries it
// afresh. Each component's script registers it here under its name, with
// the interfaces its manifest says it implements. The engine finds
// components only through here, so it holds no code for any particular one.

/** Where the build publishes the components, from the site's root. */
export const COMPONENTS_FOLDER = 'lesson/components/';

/** A manifest the registry has read, with the category and folder it was read from. */
interface ReadManifest extends ComponentManifest {
  category: string;
  folder: string;
}

/** A value as a list: nothing as an empty one, one value as a list of it. */
function list<T>(value: T | readonly T[] | null | undefined): T[] {
  if (value === null || value === undefined) return [];
  return Array.isArray(value) ? [...(value as readonly T[])] : [value as T];
}

/** Keeps a promise under a key while it can still succeed. */
function remember<T>(
  cache: Map<string, Promise<T>>,
  key: string,
  start: () => Promise<T>,
): Promise<T> {
  const known = cache.get(key);
  if (known !== undefined) return known;
  const promise = start();
  cache.set(key, promise);
  void promise.catch(() => {
    if (cache.get(key) === promise) cache.delete(key);
  });
  return promise;
}

/** The JSON a request answers with; a failed request throws the message made from its status. */
async function fetchJson(url: string, failed: (status: number) => string): Promise<unknown> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(failed(response.status));
  return (await response.json()) as unknown;
}

/** Puts an element on the page that loads a file, resolving once it has. */
function attach(element: HTMLLinkElement | HTMLScriptElement, url: string): Promise<void> {
  return new Promise((resolve, reject) => {
    element.onload = () => {
      resolve();
    };
    element.onerror = () => {
      element.remove();
      reject(new Error(`没有加载出来：${url}`));
    };
    document.head.append(element);
  });
}

/** The script and stylesheet paths a manifest names that are not inside its folder. */
function outsidePaths(raw: unknown): string[] {
  if (typeof raw !== 'object' || raw === null) return [];
  const { scripts, styles } = raw as { scripts?: unknown; styles?: unknown };
  return [...list(scripts), ...list(styles)].filter((path) => !isFolderPath(path)).map(String);
}

/** A component's manifest; throws when it does not hold. */
function parseManifest(name: string, raw: unknown): ComponentManifest {
  const parsed = componentManifestSchema.safeParse(raw);
  if (parsed.success) return parsed.data;
  const outside = outsidePaths(raw);
  if (outside.length > 0) {
    throw new Error(
      `组件 ${name} 的 component.json 写了文件夹以外的地址：${outside.join('、')}。要用的文件都放进组件自己的文件夹；外面的库和字体做成组件，写在 needs 里`,
    );
  }
  throw new Error(`组件 ${name} 的 component.json 不符合清单的格式`);
}

/** Every face of a font family the page declares, loaded; faces that fail are left to the fallback. */
async function loadFontFamily(family: string, progress: LessonProgress): Promise<void> {
  const faces = [...document.fonts].filter((face) => face.family.replace(/["']/g, '') === family);
  if (faces.length === 0) return;
  let done = 0;
  progress(0, '字体');
  await Promise.all(
    faces.map(async (face) => {
      try {
        await face.load();
      } catch {
        // The text stays in the fallback face.
      }
      done += 1;
      progress(done / faces.length, '字体');
    }),
  );
}

const utilities: LessonComponentUtilities = {
  sleep: (milliseconds) =>
    new Promise((resolve) => {
      setTimeout(resolve, milliseconds);
    }),
  clone: (value) => structuredClone(value),
  list,
  loadFontFamily,
};

/** The ground a drawn component's class stands on. */
class ComponentBase implements LessonComponentBase {
  private readonly listeners: Array<(event: LessonComponentEvent) => void> = [];

  on(listener: (event: LessonComponentEvent) => void): void {
    this.listeners.push(listener);
  }

  emit(event: LessonComponentEvent): void {
    for (const listener of this.listeners) listener(event);
  }

  stop(): void {
    // Nothing sounds or moves until a component says so.
  }

  getState(): unknown {
    return {};
  }

  setState(): void {
    // A component without a state has nothing to set.
  }

  fit(): LessonSize | null {
    return null;
  }
}

/** A component registry; the page has one, `lessonComponents`. */
export class ComponentRegistry implements LessonComponentRegistry {
  readonly Base: new () => LessonComponentBase = ComponentBase;
  readonly util = utilities;
  private readonly definitions = new Map<string, LessonComponentDefinition>();
  private readonly manifests = new Map<string, ReadManifest>();
  private readonly catalogs = new Map<string, Promise<Map<string, string>>>();
  private readonly reading = new Map<string, Promise<ReadManifest>>();
  private readonly files = new Map<string, Promise<void>>();

  register(name: string, definition: LessonComponentDefinition): void {
    this.definitions.set(name, definition);
  }

  get(name: string): LessonComponentDefinition | null {
    return this.definitions.get(name) ?? null;
  }

  names(): string[] {
    return [...this.definitions.keys()];
  }

  needsOf(name: string): readonly string[] {
    return this.manifests.get(name)?.needs ?? [];
  }

  categoryOf(name: string): string | null {
    return this.manifests.get(name)?.category ?? null;
  }

  /** Styles go on together; scripts run one after another in the order the components and their manifests give. */
  async load(names: readonly string[], base: string = COMPONENTS_FOLDER): Promise<string[]> {
    await this.readWithNeeds(names, new URL(base, document.baseURI).href);
    const loading = this.order(names);
    const styles: Array<Promise<void>> = [];
    const scripts: string[] = [];
    for (const name of loading) {
      const manifest = this.manifest(name);
      const at = (path: string) => new URL(path, manifest.folder).href;
      styles.push(...manifest.styles.map((path) => this.style(at(path))));
      scripts.push(...manifest.scripts.map(at));
    }
    await Promise.all([...styles, this.runInOrder(scripts)]);
    for (const name of loading) this.checkRegistered(name);
    return loading;
  }

  async preload(
    names: readonly string[],
    progress: LessonProgress = () => undefined,
  ): Promise<void> {
    const preloads = this.order(names).flatMap((name) => {
      const preload = this.definitions.get(name)?.preload;
      return preload === undefined ? [] : [preload];
    });
    const parts = preloads.map(() => 0);
    await Promise.all(
      preloads.map((preload, index) =>
        preload((fraction, text) => {
          if (fraction === null) {
            progress(null, text);
            return;
          }
          parts[index] = fraction / preloads.length;
          progress(
            parts.reduce((sum, part) => sum + part, 0),
            text,
          );
        }),
      ),
    );
  }

  /** Each component of the catalog under a base, with its category. */
  private catalog(base: string): Promise<Map<string, string>> {
    return remember(this.catalogs, base, async () => {
      const raw = await fetchJson(
        new URL('catalog.json', base).href,
        (status) => `组件目录 catalog.json 没有加载出来（${status}）`,
      );
      const catalog = componentCatalogSchema.safeParse(raw);
      if (!catalog.success) {
        throw new Error('组件目录 catalog.json 不对：每一类是组件名的列表，一个组件只属于一类');
      }
      return new Map(
        Object.entries(catalog.data).flatMap(([category, members]) =>
          members.map((member): [string, string] => [member, category]),
        ),
      );
    });
  }

  /** Reads one component's manifest from its folder under a base. */
  private read(name: string, base: string): Promise<ReadManifest> {
    return remember(this.reading, name, async () => {
      const category = (await this.catalog(base)).get(name);
      if (category === undefined) {
        throw new Error(`组件 ${name} 不在组件目录 catalog.json 的任何一类里`);
      }
      const folder = new URL(`${category}/${name}/`, base).href;
      const raw = await fetchJson(
        new URL('component.json', folder).href,
        (status) => `组件 ${name} 没有 component.json（${status}）`,
      );
      const manifest = { ...parseManifest(name, raw), category, folder };
      this.manifests.set(name, manifest);
      return manifest;
    });
  }

  /** Reads the manifests of components and, wave by wave, of every component they need. */
  private async readWithNeeds(names: readonly string[], base: string): Promise<void> {
    const seen = new Set<string>();
    let wave = [...names];
    while (wave.length > 0) {
      const fresh = wave.filter((name) => !seen.has(name));
      for (const name of fresh) seen.add(name);
      const read = await Promise.all(fresh.map((name) => this.read(name, base)));
      wave = read.flatMap((manifest) => manifest.needs);
    }
  }

  /** The components named and all they need, each after what it needs, by the manifests read so far. */
  private order(names: readonly string[]): string[] {
    return withNeeds(Object.fromEntries(this.manifests), names);
  }

  private manifest(name: string): ReadManifest {
    const manifest = this.manifests.get(name);
    if (manifest === undefined) throw new Error(`组件 ${name} 的 component.json 还没有读`);
    return manifest;
  }

  private style(url: string): Promise<void> {
    return remember(this.files, url, () => {
      const link = document.createElement('link');
      link.rel = 'stylesheet';
      link.href = url;
      return attach(link, url);
    });
  }

  private script(url: string): Promise<void> {
    return remember(this.files, url, () => {
      const script = document.createElement('script');
      script.src = url;
      script.async = false;
      return attach(script, url);
    });
  }

  private async runInOrder(urls: readonly string[]): Promise<void> {
    for (const url of urls) await this.script(url);
  }

  /** A loaded component registered itself, with the interfaces its manifest names. */
  private checkRegistered(name: string): void {
    const definition = this.definitions.get(name);
    if (definition === undefined) throw new Error(`组件 ${name} 的脚本没有向注册表登记`);
    const registered = [...(definition.interfaces ?? [])].sort();
    const declared = [...this.manifest(name).implements].sort();
    if (registered.join() !== declared.join()) {
      throw new Error(
        `组件 ${name} 在代码里登记的接口（${registered.join('、')}）和 component.json 的 implements（${declared.join('、')}）不一样`,
      );
    }
  }
}

/** The page's registry: the engine loads components through it and their scripts register with it. */
export const lessonComponents = new ComponentRegistry();
globalThis.LessonComponents = lessonComponents;
