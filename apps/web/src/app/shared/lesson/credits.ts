import type { ComponentManifest } from '@thinklet/contracts';
import { COMPONENTS_FOLDER, type ComponentRegistry, lessonComponents } from './engine/registry';

/**
 * Extracts non-empty credit lines from component manifests in order, keeping
 * only the first occurrence of each identical credit line (rules.md, 署名).
 */
export function creditsFromManifests(
  manifests: ReadonlyArray<Pick<ComponentManifest, 'credit'>>,
): string[] {
  const seen = new Set<string>();
  const credits: string[] = [];
  for (const manifest of manifests) {
    const credit = manifest.credit?.trim();
    if (credit && !seen.has(credit)) {
      seen.add(credit);
      credits.push(credit);
    }
  }
  return credits;
}

/**
 * Reads the unique credit lines of the named components and every component
 * they need from their published manifests (rules.md, 署名). Unknown names or
 * unreadable manifests are skipped so footer credits never block a book page.
 */
export async function readComponentCredits(
  names: readonly string[],
  base = `/${COMPONENTS_FOLDER}`,
  registry: Pick<ComponentRegistry, 'manifestsFor'> = lessonComponents,
): Promise<string[]> {
  if (names.length === 0) {
    return [];
  }
  const settled = await Promise.allSettled(
    names.map((name) => registry.manifestsFor([name], base)),
  );
  const manifests = settled.flatMap((result) =>
    result.status === 'fulfilled' ? result.value : [],
  );
  return creditsFromManifests(manifests);
}
