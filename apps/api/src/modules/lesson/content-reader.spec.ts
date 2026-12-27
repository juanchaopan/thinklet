import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { BookFile, ItemFile } from '@thinklet/contracts';
import type { StorageService } from '../../infrastructure/storage/storage.service.js';
import {
  CONTENT_PARSERS,
  hashContentFiles,
  hashItemContent,
  isDocumentPath,
  itemContentPaths,
  parseAbc,
  parseContentDocument,
  parseTex,
  readBucketContent,
  readLocalContent,
  referencedSharedNames,
  stripHtml,
} from './content-reader.js';

describe('content-reader', () => {
  describe('stripHtml', () => {
    it('removes emphasis tags and nested or malformed angle-bracket markup', () => {
      expect(stripHtml('  Line 1: <span class="warn">bad token</span>  ')).toBe(
        'Line 1: bad token',
      );
      const stripped = stripHtml('<scr<script>ipt>alert(1)</script> <<script>tail');
      expect(stripped).not.toContain('<');
      expect(stripped).not.toContain('>');
      expect(stripped).not.toContain('<script');
    });
  });

  describe('parseAbc', () => {
    it('accepts valid ABC notation', () => {
      expect(parseAbc('X:1\nM:4/4\nL:1/4\nK:C\nC D E F |')).toEqual([]);
    });

    it('rejects non-strings, empty strings, and malformed ABC notation', () => {
      expect(parseAbc(123)).toEqual(['应该是文字']);
      expect(parseAbc('   ')).toEqual(['ABC 谱不能是空的']);
      const bad = parseAbc('X:1\nK:BogusKey\n[invalid');
      expect(bad.length).toBeGreaterThan(0);
      expect(bad.every((warning) => !warning.includes('<span'))).toBe(true);
    });

    it('rejects ABC text that parses with no music lines', () => {
      expect(parseAbc('% comment only')).toEqual(['没有解析出乐谱']);
    });
  });

  describe('parseTex', () => {
    it('accepts valid LaTeX formulas including fractions, powers, overlines and cases', () => {
      expect(CONTENT_PARSERS['tex']).toBe(parseTex);
      expect(parseTex('\\frac{1}{3} - \\frac{1}{4}')).toEqual([]);
      expect(parseTex('(-2)^4 + (-2^4)')).toEqual([]);
      expect(parseTex('\\overline{abc} + \\overline{ab} + a = 327')).toEqual([]);
      expect(parseTex('\\lvert a - 3 \\rvert + (b + 2)^2 = 0')).toEqual([]);
      expect(parseTex('\\begin{cases} 2x + 3y = 13 \\\\ 3x + 2y = 12 \\end{cases}')).toEqual([]);
    });

    it('rejects non-strings, empty strings, unbalanced braces and unknown LaTeX commands', () => {
      expect(parseTex(42)).toEqual(['应该是文字']);
      expect(parseTex('   ')).toEqual(['公式不能是空的']);
      expect(parseTex('\\frac{1}{2').length).toBeGreaterThan(0);
      expect(parseTex('\\unknowncommand{x}').length).toBeGreaterThan(0);
      expect(parseTex('\\def\\a{\\a\\a}\\a').length).toBeGreaterThan(0);
    });
  });

  describe('parseContentDocument', () => {
    it('parses YAML and JSON documents and reports syntax errors cleanly', () => {
      expect(isDocumentPath('a.yaml')).toBe(true);
      expect(isDocumentPath('a.yml')).toBe(true);
      expect(isDocumentPath('a.json')).toBe(true);
      expect(isDocumentPath('a.mp3')).toBe(false);

      expect(parseContentDocument('book.yaml', 'units:\n  - lecture: a\n')).toEqual({
        value: { units: [{ lecture: 'a' }] },
      });
      expect(parseContentDocument('manifest.json', '{"a": 1}')).toEqual({ value: { a: 1 } });
      expect(parseContentDocument('broken.yaml', 'a: [unclosed')).toEqual({
        error: expect.any(String),
      });
      expect(parseContentDocument('broken.json', '{bad')).toEqual({
        error: expect.any(String),
      });
    });
  });

  describe('readLocalContent', () => {
    let directory: string;

    beforeEach(() => {
      directory = mkdtempSync(join(tmpdir(), 'thinklet-content-reader-'));
    });

    afterEach(() => {
      rmSync(directory, { recursive: true, force: true });
    });

    it('walks nested folders with forward slashes, skips .git, and parses only YAML/JSON', async () => {
      mkdirSync(join(directory, '.git'), { recursive: true });
      mkdirSync(join(directory, 'books', 'b1', 'items', 'i1', 'narration'), { recursive: true });
      writeFileSync(join(directory, '.git', 'HEAD'), 'ref: refs/heads/content\n');
      writeFileSync(join(directory, 'books', 'b1', 'book.yaml'), 'units: []\n');
      writeFileSync(
        join(directory, 'books', 'b1', 'items', 'i1', 'narration', 'manifest.json'),
        '{}',
      );
      writeFileSync(
        join(directory, 'books', 'b1', 'items', 'i1', 'narration', 'line.mp3'),
        Buffer.from([0xff, 0xfb]),
      );

      const content = await readLocalContent(directory);

      expect(content.paths).toEqual([
        'books/b1/book.yaml',
        'books/b1/items/i1/narration/line.mp3',
        'books/b1/items/i1/narration/manifest.json',
      ]);
      expect(content.documents).toEqual({
        'books/b1/book.yaml': { value: { units: [] } },
        'books/b1/items/i1/narration/manifest.json': { value: {} },
      });
    });
  });

  describe('readBucketContent', () => {
    it('filters to workflows, themes and known books, and caches only downloaded documents', async () => {
      const objects = new Map<string, Uint8Array>([
        ['workflows/w.yaml', Buffer.from('summary: test\n')],
        ['themes/t.yaml', Buffer.from('constants: {}\n')],
        ['books/known/book.yaml', Buffer.from('units: []\n')],
        ['books/known/items/a/narration/line.mp3', Buffer.from([1, 2, 3])],
        ['books/unknown/book.yaml', Buffer.from('invalid: [')],
      ]);
      const storage = {
        listKeys: vi.fn().mockResolvedValue([...objects.keys()]),
        getObject: vi.fn((key: string) => {
          const body = objects.get(key);
          return Promise.resolve(body ? { body, contentType: undefined, metadata: {} } : undefined);
        }),
      } as unknown as StorageService;

      const bucket = await readBucketContent(storage, new Set(['known']));

      expect(bucket.content.paths).toEqual([
        'books/known/book.yaml',
        'books/known/items/a/narration/line.mp3',
        'themes/t.yaml',
        'workflows/w.yaml',
      ]);
      expect(Object.keys(bucket.content.documents).sort()).toEqual([
        'books/known/book.yaml',
        'themes/t.yaml',
        'workflows/w.yaml',
      ]);
      expect(bucket.cachedBytes.has('books/known/items/a/narration/line.mp3')).toBe(false);
    });
  });

  describe('referencedSharedNames and hashing', () => {
    it('extracts unique referenced shared file names from nested item params', () => {
      expect(
        referencedSharedNames({
          title: { shared: 'glossary.unit1' },
          parts: [
            { note: { shared: 'orchestra.rows.0' } },
            { again: { shared: 'glossary' } },
            { plain: 'text', nested: { a: 1, shared: 42 } },
          ],
        }),
      ).toEqual(['glossary', 'orchestra']);
    });

    it('hashes item folder files, workflow, theme and referenced shared files without caching binary assets', async () => {
      const book: BookFile = {
        units: [{ lecture: 'l1', practices: [] }],
        shared: {
          used: 'shared/used.yaml',
          unused: 'shared/unused.yaml',
        },
      };
      const item: ItemFile = {
        workflow: 'w1',
        theme: 't1',
        params: { title: { shared: 'used.title' } },
      };
      const allPaths = [
        'books/b1/book.yaml',
        'books/b1/shared/used.yaml',
        'books/b1/shared/unused.yaml',
        'books/b1/items/l1/item.yaml',
        'books/b1/items/l1/narration/a.mp3',
        'books/b1/items/l2/item.yaml',
        'workflows/w1.yaml',
        'themes/t1.yaml',
      ];

      expect(itemContentPaths({ bookId: 'b1', itemName: 'l1', item, book, allPaths })).toEqual([
        'books/b1/items/l1/item.yaml',
        'books/b1/items/l1/narration/a.mp3',
        'books/b1/shared/used.yaml',
        'themes/t1.yaml',
        'workflows/w1.yaml',
      ]);

      const cachedBytes = new Map<string, Uint8Array>([
        ['books/b1/items/l1/item.yaml', Buffer.from('item')],
        ['books/b1/shared/used.yaml', Buffer.from('shared')],
        ['themes/t1.yaml', Buffer.from('theme')],
        ['workflows/w1.yaml', Buffer.from('workflow')],
      ]);
      const storage = {
        getObject: vi.fn((key: string) =>
          Promise.resolve(
            key === 'books/b1/items/l1/narration/a.mp3'
              ? { body: Buffer.from([9, 8, 7]), contentType: 'audio/mpeg', metadata: {} }
              : undefined,
          ),
        ),
      } as unknown as StorageService;

      const first = await hashItemContent({
        bookId: 'b1',
        itemName: 'l1',
        item,
        book,
        bucket: { content: { paths: allPaths, documents: {} }, cachedBytes },
        storage,
      });

      expect(first).toMatch(/^[0-9a-f]{64}$/);
      expect(cachedBytes.has('books/b1/items/l1/narration/a.mp3')).toBe(false);
      // Changing an unrelated file does not affect the item's hash; changing its order does not either.
      const reordered = hashContentFiles([
        { path: 'workflows/w1.yaml', bytes: Buffer.from('workflow') },
        { path: 'books/b1/items/l1/item.yaml', bytes: Buffer.from('item') },
        { path: 'books/b1/shared/used.yaml', bytes: Buffer.from('shared') },
        { path: 'themes/t1.yaml', bytes: Buffer.from('theme') },
        { path: 'books/b1/items/l1/narration/a.mp3', bytes: Buffer.from([9, 8, 7]) },
      ]);
      expect(first).toBe(reordered);
    });
  });
});
