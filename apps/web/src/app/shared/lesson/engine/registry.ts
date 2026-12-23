import {
  componentCatalogSchema,
  componentManifestSchema,
  componentManifestsIndexSchema,
  isFolderPath,
  type ComponentManifest,
  type ComponentManifestsIndex,
} from '@thinklet/contracts';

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
// The registry stands on the runtime, the `runtime` component's classic
// script, which sets the page's global LessonComponents: each component's
// script registers there when it runs, and the registry reads what is
// registered from there. The page has no runtime until the first load,
// which puts the runtime's script on the page before anything else; a
// registry may instead be given a runtime of its own (a test bench).
//
// load(names) reads the catalog, the manifests of those components and of
// every component they need, and puts the needed ones' styles and scripts
// on the page before their own, each file once. So a component folder
// copied into another system works there as it is, given the components it
// names in `needs` and a line in that system's catalog. A catalog,
// manifest, script or stylesheet that fails to load fails the load and is
// forgotten, so loading again (the loading screen's 再试一次) tries it
// afresh. Each component's script registers it under its name, with the
// interfaces its manifest says it implements. The engine finds components
// only through here, so it holds no code for any particular one.

/** Where the build publishes the components, from the site's root. */
export const COMPONENTS_FOLDER = 'lesson/components/';

/** The component whose script sets the page's runtime. */
export const RUNTIME_COMPONENT = 'runtime';

/** A manifest the registry has read, with the category and folder it was read from. */
interface ReadManifest extends ComponentManifest {
  category: string;
  folder: string;
}

/** The globals the runtime's script sets, absent until it has run. */
interface RuntimeGlobals {
  LessonComponents?: LessonRuntime;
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

function outsideInIndex(raw: unknown): { name: string; paths: string[] } | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const components = (raw as { components?: unknown }).components;
  if (typeof components !== 'object' || components === null) return null;
  for (const [name, entry] of Object.entries(components)) {
    const paths = outsidePaths(entry);
    if (paths.length > 0) return { name, paths };
  }
  return null;
}

/** The build-generated manifests index; throws when it does not hold. */
function parseManifestsIndex(raw: unknown): ComponentManifestsIndex {
  const parsed = componentManifestsIndexSchema.safeParse(raw);
  if (parsed.success) return parsed.data;
  const outside = outsideInIndex(raw);
  if (outside !== null) {
    throw new Error(
      `组件 ${outside.name} 的 manifests.json 清单写了文件夹以外的地址：${outside.paths.join('、')}。要用的文件都放进组件自己的文件夹；外面的库和字体做成组件，写在 needs 里`,
    );
  }
  throw new Error('组件清单索引 manifests.json 不符合清单的格式');
}

/** A tracked `<script>` element shared across overlapping `runInOrder` batches. */
interface TrackedScript {
  readonly element: HTMLScriptElement;
  readonly promise: Promise<void>;
  batches: number;
  tainted: boolean;
}

interface AttachedScript {
  readonly url: string;
  readonly entry: TrackedScript;
  readonly fresh: boolean;
}

/** A component registry; the page has one, `lessonComponents`. */
export class ComponentRegistry implements LessonComponentRegistry {
  private readonly manifests = new Map<string, ReadManifest>();
  private readonly indices = new Map<string, Promise<Map<string, ReadManifest> | null>>();
  private readonly catalogs = new Map<string, Promise<Map<string, string>>>();
  private readonly reading = new Map<string, Promise<ReadManifest>>();
  private readonly files = new Map<string, Promise<void>>();
  private readonly scripts = new Map<string, TrackedScript>();

  /** Stands on its own runtime, or on the page's once the runtime's script has run. */
  constructor(private readonly own?: LessonRuntime) {}

  get Base(): new () => LessonComponentBase {
    return this.ready().Base;
  }

  get util(): LessonComponentUtilities {
    return this.ready().util;
  }

  register(name: string, definition: LessonComponentDefinition): void {
    this.ready().register(name, definition);
  }

  get(name: string): LessonComponentDefinition | null {
    return this.runtime()?.get(name) ?? null;
  }

  names(): string[] {
    return this.runtime()?.names() ?? [];
  }

  needsOf(name: string): readonly string[] {
    return this.manifests.get(name)?.needs ?? [];
  }

  expandNames(names: readonly string[]): string[] {
    const out: string[] = [];
    const seen = new Set<string>();
    for (const name of names) this.visitName(name, seen, out);
    return out;
  }

  private visitName(name: string, seen: Set<string>, out: string[]): void {
    if (seen.has(name)) return;
    seen.add(name);
    for (const need of this.needsOf(name)) this.visitName(need, seen, out);
    out.push(name);
  }

  categoryOf(name: string): string | null {
    return this.manifests.get(name)?.category ?? null;
  }

  /**
   * Starts fetching `manifests.json` under `base` so a subsequent `load`
   * reuses the same in-flight or resolved index request.
   */
  async warmIndex(base: string = COMPONENTS_FOLDER): Promise<void> {
    await this.index(new URL(base, document.baseURI).href);
  }

  /**
   * Reads the manifests of the named components and every component they need,
   * without attaching scripts or stylesheets, and returns them in loading order.
   */
  async manifestsFor(
    names: readonly string[],
    base: string = COMPONENTS_FOLDER,
  ): Promise<readonly ComponentManifest[]> {
    if (names.length === 0) return [];
    await this.readWithNeeds(names, new URL(base, document.baseURI).href);
    return this.expandNames(names).map((name) => this.manifest(name));
  }

  /**
   * Styles go on together; scripts run one after another in the order the
   * components and their manifests give, the runtime's first when the
   * page has none yet.
   */
  async load(names: readonly string[], base: string = COMPONENTS_FOLDER): Promise<string[]> {
    const wanted = this.runtime() === null ? [RUNTIME_COMPONENT, ...names] : names;
    await this.readWithNeeds(wanted, new URL(base, document.baseURI).href);
    const loading = this.expandNames(wanted);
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
    const preloads = this.expandNames(names).flatMap((name) => {
      const preload = this.get(name)?.preload;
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

  /** The runtime the registry stands on, or null while the page has none. */
  private runtime(): LessonRuntime | null {
    return this.own ?? (globalThis as RuntimeGlobals).LessonComponents ?? null;
  }

  private ready(): LessonRuntime {
    const runtime = this.runtime();
    if (runtime === null) throw new Error('组件的运行环境 runtime 还没有加载');
    return runtime;
  }

  /**
   * Fetches and validates `manifests.json` under `base`, returning all
   * manifests with versioned folder URLs, or null on HTTP 404 so the caller
   * falls back to `catalog.json` and per-component `component.json`.
   */
  private index(base: string): Promise<Map<string, ReadManifest> | null> {
    return remember(this.indices, base, async () => {
      const response = await fetch(new URL('manifests.json', base).href);
      if (response.status === 404) return null;
      if (!response.ok) {
        throw new Error(`组件清单索引 manifests.json 没有加载出来（${response.status}）`);
      }
      const parsed = parseManifestsIndex((await response.json()) as unknown);
      return new Map(
        Object.entries(parsed.components).map(([name, entry]): [string, ReadManifest] => {
          const { category, ...manifest } = entry;
          const folder = new URL(`${parsed.version}${category}/${name}/`, base).href;
          return [name, { ...manifest, category, folder }];
        }),
      );
    });
  }

  /** Resolves `names` and all transitive `needs` from `manifests.json` into `this.manifests`. */
  private requireFromIndex(
    names: readonly string[],
    indexed: ReadonlyMap<string, ReadManifest>,
  ): void {
    const seen = new Set<string>();
    const queue = [...names];
    while (queue.length > 0) {
      const name = queue.shift();
      if (name === undefined || seen.has(name)) continue;
      seen.add(name);
      const manifest = indexed.get(name);
      if (manifest === undefined) {
        throw new Error(`组件 ${name} 不在组件清单索引 manifests.json 里`);
      }
      this.manifests.set(name, manifest);
      queue.push(...manifest.needs);
    }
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

  /**
   * Reads the manifests of components and every component they need, preferring
   * the single-request `manifests.json` index and falling back to wave-by-wave
   * `catalog.json` + `component.json` when `manifests.json` is absent (404).
   */
  private async readWithNeeds(names: readonly string[], base: string): Promise<void> {
    const indexed = await this.index(base);
    if (indexed !== null) {
      this.requireFromIndex(names, indexed);
      return;
    }
    const seen = new Set<string>();
    let wave = [...names];
    while (wave.length > 0) {
      const fresh = wave.filter((name) => !seen.has(name));
      for (const name of fresh) seen.add(name);
      const read = await Promise.all(fresh.map((name) => this.read(name, base)));
      wave = read.flatMap((manifest) => manifest.needs);
    }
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

  private script(url: string): { readonly entry: TrackedScript; readonly fresh: boolean } {
    const known = this.scripts.get(url);
    if (known !== undefined) return { entry: known, fresh: false };
    const element = document.createElement('script');
    element.src = url;
    element.async = false;
    const entry: TrackedScript = {
      element,
      promise: attach(element, url),
      batches: 0,
      tainted: false,
    };
    this.scripts.set(url, entry);
    return { entry, fresh: true };
  }

  /**
   * Attaches all scripts at once with `async = false` so the browser downloads
   * them in parallel and executes them strictly in dependency order.
   *
   * On failure, failed and freshly attached downstream scripts remain tracked
   * until all overlapping batches referencing them have settled, then are
   * evicted together so a concurrent `load()` cannot append a retried
   * dependency after a still-pending downstream script in DOM order.
   */
  private async runInOrder(urls: readonly string[]): Promise<void> {
    const attached = [...new Set(urls)].map((url) => {
      const { entry, fresh } = this.script(url);
      entry.batches += 1;
      return { url, entry, fresh };
    });
    const results = await Promise.allSettled(attached.map(({ entry }) => entry.promise));
    const failedAt = results.findIndex((result) => result.status === 'rejected');
    this.releaseScripts(attached, failedAt);
    const failed = failedAt === -1 ? undefined : results[failedAt];
    if (failed?.status === 'rejected') throw failed.reason;
  }

  private releaseScripts(attached: readonly AttachedScript[], failedAt: number): void {
    if (failedAt !== -1) {
      for (let index = failedAt; index < attached.length; index += 1) {
        const item = attached[index];
        if (index === failedAt || item.fresh) item.entry.tainted = true;
      }
    }
    for (const { url, entry } of attached) {
      entry.batches -= 1;
      if (entry.tainted && entry.batches === 0 && this.scripts.get(url) === entry) {
        this.scripts.delete(url);
        entry.element.remove();
      }
    }
  }

  /** A loaded component registered itself, with the interfaces its manifest names. */
  private checkRegistered(name: string): void {
    const definition = this.get(name);
    if (definition === null) throw new Error(`组件 ${name} 的脚本没有向注册表登记`);
    const registered = [...(definition.interfaces ?? [])].sort();
    const declared = [...this.manifest(name).implements].sort();
    if (registered.join() !== declared.join()) {
      throw new Error(
        `组件 ${name} 在代码里登记的接口（${registered.join('、')}）和 component.json 的 implements（${declared.join('、')}）不一样`,
      );
    }
  }
}

/** The page's registry: it stands on the page's runtime, which its first load puts on the page. */
export const lessonComponents = new ComponentRegistry();
