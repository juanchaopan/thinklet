import { Injectable } from '@nestjs/common';
import {
  bookFileSchema,
  itemFileSchema,
  themeFileSchema,
  workflowFileSchema,
  type ItemFile,
  type ThemeFile,
  type WorkflowFile,
} from '@thinklet/contracts';
import { plainPath, withShared } from '@thinklet/engine';
import { StorageService } from '../../infrastructure/storage/storage.service.js';
import { parseContentDocument, referencedSharedNames } from './content-reader.js';

/** A parsed lesson item together with its workflow and theme, with `{ shared: ... }` resolved. */
export interface LoadedLessonItem {
  readonly item: ItemFile;
  readonly workflow: WorkflowFile;
  readonly theme: ThemeFile;
}

/** Reads and parses one structured YAML/JSON object from storage; undefined when missing or invalid. */
async function readDocument(storage: StorageService, key: string): Promise<unknown> {
  const object = await storage.getObject(key);
  if (object === undefined) {
    return undefined;
  }
  const parsed = parseContentDocument(key, Buffer.from(object.body).toString('utf8'));
  return 'error' in parsed ? undefined : parsed.value;
}

/**
 * Loads an item's `item.yaml`, its workflow and theme YAML files, and any
 * referenced shared data files from object storage, returning the resolved
 * JSON payload ready for delivery or scoring.
 */
@Injectable()
export class LessonContentLoader {
  constructor(private readonly storage: StorageService) {}

  /** Loads and resolves the item, workflow and theme; undefined if any required object is unavailable. */
  async load(bookId: string, name: string): Promise<LoadedLessonItem | undefined> {
    const rawItem = await readDocument(this.storage, `books/${bookId}/items/${name}/item.yaml`);
    const parsedItem = itemFileSchema.safeParse(rawItem);
    if (!parsedItem.success) {
      return undefined;
    }
    const item = parsedItem.data;
    const sharedNames = referencedSharedNames(item.params);

    const [rawWorkflow, rawTheme, sharedValues] = await Promise.all([
      readDocument(this.storage, `workflows/${item.workflow}.yaml`),
      readDocument(this.storage, `themes/${item.theme}.yaml`),
      sharedNames.length > 0 ? this.loadShared(bookId, sharedNames) : Promise.resolve({}),
    ]);

    const parsedWorkflow = workflowFileSchema.safeParse(rawWorkflow);
    const parsedTheme = themeFileSchema.safeParse(rawTheme);
    if (!parsedWorkflow.success || !parsedTheme.success || sharedValues === undefined) {
      return undefined;
    }

    if (item.params === undefined || sharedNames.length === 0) {
      return { item, workflow: parsedWorkflow.data, theme: parsedTheme.data };
    }

    const resolved = withShared(item.params, sharedValues);
    if (resolved.problems.length > 0) {
      return undefined;
    }

    return {
      item: { ...item, params: resolved.value as Record<string, unknown> },
      workflow: parsedWorkflow.data,
      theme: parsedTheme.data,
    };
  }

  private async loadShared(
    bookId: string,
    sharedNames: readonly string[],
  ): Promise<Record<string, unknown> | undefined> {
    const rawBook = await readDocument(this.storage, `books/${bookId}/book.yaml`);
    const parsedBook = bookFileSchema.safeParse(rawBook);
    if (!parsedBook.success) {
      return undefined;
    }
    const sharedMap = parsedBook.data.shared ?? {};
    const entries = await Promise.all(
      sharedNames.map(async (sharedName) => {
        const relative = Object.hasOwn(sharedMap, sharedName) ? sharedMap[sharedName] : undefined;
        if (relative === undefined) {
          return undefined;
        }
        const value = await readDocument(this.storage, `books/${bookId}/${plainPath(relative)}`);
        return value === undefined ? undefined : ([sharedName, value] as const);
      }),
    );
    if (entries.some((entry) => entry === undefined)) {
      return undefined;
    }
    return Object.fromEntries(entries as Array<readonly [string, unknown]>);
  }
}
