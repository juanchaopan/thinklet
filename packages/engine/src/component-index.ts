import type { ComponentCatalog, ComponentManifest } from '@thinklet/contracts';

// The component index. The web app's build makes it from the component
// catalog and each component's manifest, and puts it in this package, so
// the content checks know every component, the interfaces it implements
// and the components it needs without reading the web app.

/** A component as the index knows it. */
export interface ComponentIndexEntry {
  /** The category the catalog puts it in. */
  category: string;
  /** The interfaces it implements. */
  implements: readonly string[];
  /** The components it needs, loaded before it. */
  needs: readonly string[];
}

/** Every component, by its name. */
export type ComponentIndex = Readonly<Record<string, ComponentIndexEntry>>;

/** An index and the problems found making it. */
export interface BuiltIndex {
  index: Record<string, ComponentIndexEntry>;
  problems: string[];
}

/**
 * The index of a catalog's components, each with its manifest's interfaces
 * and needs. A component with no manifest, and a need the catalog does
 * not list, are problems.
 */
export function buildComponentIndex(
  catalog: ComponentCatalog,
  manifests: Readonly<Record<string, ComponentManifest>>,
): BuiltIndex {
  const index: Record<string, ComponentIndexEntry> = {};
  const problems: string[] = [];
  for (const [category, names] of Object.entries(catalog)) {
    for (const name of names) {
      const manifest = Object.hasOwn(manifests, name) ? manifests[name] : undefined;
      if (manifest === undefined) {
        problems.push(`组件 ${name} 没有清单 component.json`);
        continue;
      }
      index[name] = { category, implements: manifest.implements, needs: manifest.needs };
    }
  }
  for (const [name, entry] of Object.entries(index)) {
    for (const need of entry.needs) {
      if (!Object.hasOwn(index, need)) problems.push(`组件 ${name} 要的组件 ${need} 不在目录里`);
    }
  }
  return { index, problems };
}

/** A component of the index, if it is one. */
export function componentEntry(
  index: ComponentIndex,
  name: string,
): ComponentIndexEntry | undefined {
  return Object.hasOwn(index, name) ? index[name] : undefined;
}

/** Whether a component implements an interface. */
export function implementsInterface(index: ComponentIndex, name: string, face: string): boolean {
  return componentEntry(index, name)?.implements.includes(face) ?? false;
}

/**
 * Components with every component they need, and those need, in the
 * order they load: each one after the ones it needs. Names the index does
 * not know are kept, with nothing they need.
 */
export function withNeeds(index: ComponentIndex, names: Iterable<string>): string[] {
  const loaded: string[] = [];
  const seen = new Set<string>();
  const visit = (name: string): void => {
    if (seen.has(name)) return;
    seen.add(name);
    for (const need of componentEntry(index, name)?.needs ?? []) visit(need);
    loaded.push(name);
  };
  for (const name of names) visit(name);
  return loaded;
}
