import {
  NARRATION_MANIFEST,
  readNarrationManifest,
  type NarrationManifest,
  type SpokenLine,
} from '../narration.js';
import type { Folder } from './files.js';
import type { ContentProblem } from './problems.js';

// Narration checked against its recordings: every spoken line of an item
// has a recording in each narration folder, and the folder's manifest
// records the line's path, its text and the hash of what is said and the
// voice settings as they are now.

const RECORD = '运行 task narrate 重新录';

/** The problems of one line against a manifest and the folder's files. */
function lineProblems(line: SpokenLine, manifest: NarrationManifest, folder: Folder): string[] {
  const entry = Object.hasOwn(manifest, line.file) ? manifest[line.file] : undefined;
  if (entry === undefined) return [`台词 ${line.path} 没有录音，${RECORD}`];
  const problems: string[] = [];
  if (entry.path !== line.path) {
    problems.push(`录音 ${line.file} 记的是 ${entry.path} 的台词，不是 ${line.path}，${RECORD}`);
  } else if (entry.hash !== line.hash) {
    problems.push(`台词 ${line.path} 的录音和现在的台词或声音设置不一致，${RECORD}`);
  } else if (entry.text !== line.text) {
    problems.push(`台词 ${line.path} 的字幕和清单里记的不一样，${RECORD}`);
  }
  if (!folder.has(line.file))
    problems.push(`台词 ${line.path} 的录音文件 ${line.file} 不存在，${RECORD}`);
  return problems;
}

/** Lines whose recordings would have the same file name. */
function clashes(lines: readonly SpokenLine[]): string[] {
  const byFile = new Map<string, string[]>();
  for (const line of lines) byFile.set(line.file, [...(byFile.get(line.file) ?? []), line.path]);
  return [...byFile.entries()]
    .filter(([, paths]) => paths.length > 1)
    .map(
      ([file, paths]) => `台词 ${paths.join('、')} 的录音会是同一个文件 ${file}，改一个键的名字`,
    );
}

/**
 * The problems of an item's narration: `lines` are its spoken lines,
 * `folders` its narration folders, each a folder of the content. Problems
 * of a folder are in its manifest; a line with no folder to be recorded
 * into is a problem of the item, in `itemFile`.
 */
export function checkNarration(
  lines: readonly SpokenLine[],
  folders: readonly Folder[],
  itemFile: string,
): ContentProblem[] {
  if (lines.length === 0) return [];
  const own = clashes(lines).map((message) => ({ file: itemFile, message }));
  if (folders.length === 0) {
    const message =
      '有台词，但没有录音文件夹：要有一个实现 narrate 的占位，它的输入 folder 写录音文件夹';
    return [...own, { file: itemFile, message }];
  }
  return [...own, ...folders.flatMap((folder) => folderProblems(lines, folder))];
}

function folderProblems(lines: readonly SpokenLine[], folder: Folder): ContentProblem[] {
  const file = folder.at(NARRATION_MANIFEST);
  const document = folder.read(NARRATION_MANIFEST);
  if (document === undefined) {
    return [{ file, message: `录音清单不存在，${RECORD}` }];
  }
  if ('error' in document) return [{ file, message: `读不出来：${document.error}` }];
  const manifest = readNarrationManifest(document.value);
  if (manifest === null) {
    const message = '不是录音清单：每个录音文件名对应 { path, text, hash }';
    return [{ file, message }];
  }
  return lines.flatMap((line) =>
    lineProblems(line, manifest, folder).map((message) => ({ file, message })),
  );
}
