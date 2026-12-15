// The content folder as the checks see it. The caller lists every file
// and reads the YAML and JSON files the checks need (book.yaml, the
// book's shared files, item.yaml, the workflows, the themes and the
// narration manifests); the rules read no files themselves.

/** A file read by the caller: the value it holds, or why it could not be read. */
export type ContentDocument = { value: unknown } | { error: string };

/**
 * The content folder: every file's path from its root, with `/` between
 * folders, and the files read, by the same paths.
 */
export interface ContentFiles {
  paths: readonly string[];
  documents: Readonly<Record<string, ContentDocument>>;
}

/** A folder inside the content folder, its paths relative to it. */
export interface Folder {
  /** The folder's path from the content root, without a trailing `/`. */
  path: string;
  /** The path from the content root of a path inside the folder. */
  at(path: string): string;
  /** Whether a file is in the folder. */
  has(path: string): boolean;
  /** Whether a folder is in the folder: some file is inside it. */
  hasFolder(path: string): boolean;
  /** A file read by the caller, if it was. */
  read(path: string): ContentDocument | undefined;
  /** A folder inside this one. */
  folder(path: string): Folder;
}

/** A relative path written plainly: no `./` steps, no trailing or doubled `/`. */
export function plainPath(path: string): string {
  return path
    .split('/')
    .filter((step) => step !== '' && step !== '.')
    .join('/');
}

function viewOf(
  documents: ContentFiles['documents'],
  paths: ReadonlySet<string>,
  path: string,
): Folder {
  const base = plainPath(path);
  const at = (inner: string) => [base, plainPath(inner)].filter(Boolean).join('/');
  return {
    path: base,
    at,
    has: (inner) => paths.has(at(inner)),
    hasFolder: (inner) => {
      const prefix = `${at(inner)}/`;
      return [...paths].some((file) => file.startsWith(prefix));
    },
    read: (inner) => {
      const file = at(inner);
      return Object.hasOwn(documents, file) ? documents[file] : undefined;
    },
    folder: (inner) => viewOf(documents, paths, at(inner)),
  };
}

/** A view of one folder of the content; the root with `''`. */
export function folderOf(content: ContentFiles, path = ''): Folder {
  return viewOf(content.documents, new Set(content.paths.map(plainPath)), path);
}
