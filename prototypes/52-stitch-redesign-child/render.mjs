import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname, extname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  bookGoneOverlay,
  childBookPage,
  childHomePage,
  childLoginFormPage,
  childLoginRememberedPage,
  childProfilePage,
  forgotPasswordOverlay,
  greetingCardPage,
  partCardOverlay,
  qrInvalidPage,
} from './child-pages.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve('C:/Users/juanc/AI Projects/thinklet');
const stitchAssetsDir = resolve(__dirname, '../../assets');
const publicArtDir = resolve(repoRoot, 'apps/web/public/art');
const contentBooksDir = resolve(repoRoot, 'content/books');
const sampleCoversDir = resolve(repoRoot, 'apps/api/test/fixtures/sample-covers');
const outDir = resolve(__dirname, 'out');
const contactDir = resolve(__dirname, 'contacts');
mkdirSync(outDir, { recursive: true });
mkdirSync(contactDir, { recursive: true });

const reqRoot = createRequire(resolve(repoRoot, 'package.json'));
const reqTw = createRequire(
  resolve(repoRoot, 'node_modules/.pnpm/@tailwindcss+postcss@4.3.5/node_modules/@tailwindcss/postcss/package.json'),
);
const { compile } = reqTw('@tailwindcss/node');
const { Scanner } = reqTw('@tailwindcss/oxide');
const { chromium } = reqRoot('@playwright/test');

const MIME = {
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.html': 'text/html; charset=utf-8',
};
let currentHtml = '<!doctype html><html><body></body></html>';

const server = createServer((req, res) => {
  const url = (req.url || '/').split('?')[0];
  if (url === '/' || url === '/page.html') {
    res.writeHead(200, { 'Content-Type': MIME['.html'] });
    res.end(currentHtml);
    return;
  }
  const routes = [
    ['/art/', stitchAssetsDir],
    ['/art/', publicArtDir],
    ['/books/', contentBooksDir],
    ['/sample-covers/', sampleCoversDir],
    ['/out/', outDir],
  ];
  for (const [prefix, dir] of routes) {
    if (url.startsWith(prefix)) {
      const filePath = resolve(dir, url.slice(prefix.length));
      if (existsSync(filePath)) {
        res.writeHead(200, { 'Content-Type': MIME[extname(filePath)] || 'application/octet-stream' });
        res.end(readFileSync(filePath));
        return;
      }
    }
  }
  res.writeHead(404);
  res.end('Not found');
});

await new Promise((r) => server.listen(0, '127.0.0.1', r));
const baseUrl = `http://127.0.0.1:${server.address().port}`;
const artBase = `${baseUrl}/art`;
const abrsmCover = `${baseUrl}/books/abrsm-theory-grade-5/cover.webp`;
const logicCover = `${baseUrl}/books/thinking-adventure-grade-6/cover.webp`;
const sampleCover = (slug) => `${baseUrl}/sample-covers/${slug}/cover.png`;

const themeCss = readFileSync(resolve(__dirname, 'theme.css'), 'utf8');

const SIZES = {
  phone: { viewport: { width: 390, height: 844 }, touch: true },
  tablet: { viewport: { width: 820, height: 1180 }, touch: true },
  desktop: { viewport: { width: 1440, height: 900 }, touch: false },
};

const CHILD_BOOKS = [
  {
    title: '英皇乐理五级精讲',
    meta: '四年级～初二 · 音乐',
    intro: '把英皇五级乐理考试的节拍、音程与和弦拆成一步步听得懂、弹得出的小短片。',
    cover: abrsmCover,
    isNew: true,
  },
  {
    title: '森林推理大冒险',
    meta: '一年级 · 逻辑思维',
    intro: '森林里谁拿走了小兔的篮子？顺着脚印和线索把小故事一步步想明白。',
    cover: sampleCover('shape-hide-and-seek'),
    isNew: true,
  },
  {
    title: '思维探险六级',
    meta: '五年级～初一 · 逻辑思维',
    intro: '用可视化推演模型带孩子拆解比例、数轴、行程与几何变化，把解题思路理透。',
    cover: logicCover,
    isNew: true,
  },
  {
    title: '小小声音实验室',
    meta: '四年级 · 音乐',
    intro: '听听高低音、拍子和乐器的声音，在动耳朵的小实验里认识身边的音乐。',
    cover: sampleCover('abc-songs'),
  },
  {
    title: '规律捉迷藏',
    meta: '一年级 · 逻辑思维',
    intro: '藏在图形和数字里的规律，一起找出来猜猜下一个会出现什么。',
    cover: sampleCover('robot-maze'),
  },
  {
    title: '小兔排排队',
    meta: '学前 · 逻辑思维',
    intro: '给森林里的小动物按高矮和颜色排排队，在游戏中建立最早的顺序感。',
    cover: sampleCover('bunny-counts'),
    retired: true,
  },
];

const UNITS_DEFAULT = [
  {
    number: 1,
    title: '基础节拍',
    locked: false,
    tiles: [
      { label: '讲题', pct: 100, full: true },
      { label: '练习 1', count: '3/3', pct: 100, full: true },
      { label: '练习 2', count: '1/3', pct: 33.3, full: false },
      { label: '练习 3', count: '0/3', pct: 0, full: false },
    ],
  },
  {
    number: 2,
    title: '节奏组合',
    locked: false,
    tiles: [
      { label: '讲题', pct: 0, full: false },
      { label: '练习 1', count: '0/3', pct: 0, full: false },
      { label: '练习 2', count: '0/3', pct: 0, full: false },
      { label: '练习 3', count: '0/3', pct: 0, full: false },
    ],
  },
  {
    number: 3,
    title: '数拍子和时值',
    locked: false,
    tiles: [
      { label: '讲题', pct: 0, full: false },
      { label: '练习 1', count: '0/3', pct: 0, full: false },
      { label: '练习 2', count: '0/3', pct: 0, full: false },
      { label: '练习 3', count: '0/3', pct: 0, full: false },
    ],
  },
];

const UNITS_LOCKED = UNITS_DEFAULT.map((u) => (u.number === 3 ? { ...u, locked: true } : u));

const UNITS_WRAP = UNITS_DEFAULT.map((u) =>
  u.number === 1
    ? {
        ...u,
        tiles: [
          ...u.tiles,
          { label: '练习 4', count: '2/3', pct: 66.7, full: false },
          { label: '练习 5', count: '0/3', pct: 0, full: false },
          { label: '练习 6', count: '0/3', pct: 0, full: false },
        ],
      }
    : u,
);

const CODE_FILLED = ['7', 'K', 'Q', '4', 'M', 'Z'];

const SCREENS = [
  // Batch 1: Child Login (8 states)
  { name: 'child-login', fullPage: true, html: () => childLoginFormPage(artBase) },
  {
    name: 'child-login-error',
    fullPage: true,
    html: () =>
      childLoginFormPage(artBase, {
        chars: CODE_FILLED,
        account: 'xiaomi',
        refusal: '家庭码、账号或密码不对',
      }),
  },
  { name: 'child-login-remembered', fullPage: true, html: () => childLoginRememberedPage(artBase) },
  {
    name: 'child-login-remembered-form',
    fullPage: true,
    html: () => childLoginFormPage(artBase, { canGoBack: true }),
  },
  {
    name: 'child-login-relogin',
    fullPage: true,
    html: () =>
      childLoginFormPage(artBase, {
        chars: CODE_FILLED,
        account: 'xiaomi',
        canGoBack: true,
        relogin: true,
      }),
  },
  {
    name: 'dialog-forgot-password',
    fullPage: false,
    html: (t) => childLoginFormPage(artBase, { overlay: forgotPasswordOverlay(t) }),
  },
  {
    name: 'child-login-set-password',
    fullPage: true,
    html: () =>
      greetingCardPage(artBase, {
        name: '豆豆',
        key: 'doudou',
        canGoBack: true,
        rabbit: true,
        showFooterHint: true,
        mode: 'set-password',
      }),
  },
  {
    name: 'child-login-rate-limited',
    fullPage: true,
    html: () =>
      childLoginFormPage(artBase, {
        chars: CODE_FILLED,
        account: 'xiaomi',
        refusal: '试得太多了，请 8 分钟后再试',
      }),
  },
  // Batch 2: Child QR Login (5 states)
  {
    name: 'child-qr-set-password',
    fullPage: true,
    html: () => greetingCardPage(artBase, { name: '小米', key: 'xiaomi', mode: 'set-password' }),
  },
  {
    name: 'child-qr-set-password-error',
    fullPage: true,
    html: () =>
      greetingCardPage(artBase, {
        name: '小米',
        key: 'xiaomi',
        mode: 'set-password',
        error: '两次输的密码不一样',
      }),
  },
  {
    name: 'child-qr-password',
    fullPage: true,
    html: () =>
      greetingCardPage(artBase, {
        name: '小米',
        key: 'xiaomi',
        line: '输入你的密码。',
        action: '登录',
        mode: 'password',
      }),
  },
  {
    name: 'child-qr-password-error',
    fullPage: true,
    html: () =>
      greetingCardPage(artBase, {
        name: '小米',
        key: 'xiaomi',
        line: '输入你的密码。',
        action: '登录',
        mode: 'password',
        error: '密码不对',
      }),
  },
  { name: 'child-qr-invalid', fullPage: true, html: () => qrInvalidPage(artBase) },
  // Batch 3: Child Home, Book & Profile (10 states)
  { name: 'child-home-books', fullPage: true, html: () => childHomePage(artBase, CHILD_BOOKS, { newCount: 3 }) },
  { name: 'child-home', fullPage: true, html: () => childHomePage(artBase, [], { newCount: 0 }) },
  { name: 'child-book', fullPage: true, html: () => childBookPage(artBase, abrsmCover, UNITS_DEFAULT) },
  { name: 'child-book-locked', fullPage: true, html: () => childBookPage(artBase, abrsmCover, UNITS_LOCKED) },
  { name: 'child-book-wrap', fullPage: true, html: () => childBookPage(artBase, abrsmCover, UNITS_WRAP) },
  {
    name: 'child-book-parts',
    fullPage: false,
    html: (t) => childBookPage(artBase, abrsmCover, UNITS_DEFAULT, { overlay: partCardOverlay(t) }),
  },
  {
    name: 'child-book-gone',
    fullPage: false,
    html: (t) => childBookPage(artBase, abrsmCover, UNITS_DEFAULT, { overlay: bookGoneOverlay(t) }),
  },
  { name: 'child-profile', fullPage: true, html: (t) => childProfilePage(artBase, { touch: t }) },
  {
    name: 'child-profile-edit-nickname',
    fullPage: false,
    html: (t) => childProfilePage(artBase, { editing: true, touch: t }),
  },
  {
    name: 'child-profile-edit-nickname-error',
    fullPage: false,
    html: (t) => childProfilePage(artBase, { editing: true, error: '请填昵称', touch: t }),
  },
];

const allHtml = [];
for (const s of SCREENS) allHtml.push(s.html(false), s.html(true));

const compiled = await compile(themeCss, {
  base: resolve(repoRoot, 'apps/web'),
  onDependency: () => {},
});
const scanner = new Scanner({ sources: [] });
const candidates = scanner.scanFiles(allHtml.map((content) => ({ content, extension: 'html' })));
const css = compiled.build(candidates);

const wrapDoc = (bodyHtml) => `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<style>${css}</style>
</head>
<body class="min-h-screen bg-app font-sans text-ink antialiased">${bodyHtml}</body>
</html>`;

const browser = await chromium.launch();
let total = 0;

for (const [sizeName, cfg] of Object.entries(SIZES)) {
  const context = await browser.newContext({
    viewport: cfg.viewport,
    hasTouch: cfg.touch,
    deviceScaleFactor: 1,
  });
  const page = await context.newPage();
  for (const s of SCREENS) {
    await page.setViewportSize(cfg.viewport);
    currentHtml = wrapDoc(s.html(cfg.touch));
    await page.goto(`${baseUrl}/page.html`, { waitUntil: 'networkidle' });
    await page.evaluate(() => document.fonts.ready);
    if (s.fullPage) {
      const fullH = await page.evaluate(() => document.documentElement.scrollHeight);
      if (fullH > cfg.viewport.height) {
        await page.setViewportSize({ width: cfg.viewport.width, height: fullH });
      }
    }
    await page.screenshot({
      path: resolve(outDir, `${s.name}--${sizeName}.png`),
      fullPage: false,
      animations: 'disabled',
    });
    total++;
  }
  await context.close();
}

const CONTACTS = [
  [
    'batch1-child-login',
    [
      'child-login',
      'child-login-error',
      'child-login-remembered',
      'child-login-remembered-form',
      'child-login-relogin',
      'dialog-forgot-password',
      'child-login-set-password',
      'child-login-rate-limited',
    ],
  ],
  [
    'batch2-child-qr-login',
    [
      'child-qr-set-password',
      'child-qr-set-password-error',
      'child-qr-password',
      'child-qr-password-error',
      'child-qr-invalid',
    ],
  ],
  [
    'batch3-child-home-book-profile',
    [
      'child-home-books',
      'child-home',
      'child-book',
      'child-book-locked',
      'child-book-wrap',
      'child-book-parts',
      'child-book-gone',
      'child-profile',
      'child-profile-edit-nickname',
      'child-profile-edit-nickname-error',
    ],
  ],
];

const cPage = await browser.newPage({ viewport: { width: 1520, height: 1000 } });
for (const [group, names] of CONTACTS) {
  const rows = names
    .map(
      (n) => `<div style="background:#fff;border:1px solid #e7e0d4;border-radius:16px;padding:16px;margin-bottom:20px;">
        <div style="font:600 15px/1.4 sans-serif;color:#172136;margin-bottom:12px;">${n}</div>
        <div style="display:grid;grid-template-columns:1.6fr 0.95fr 0.55fr;gap:14px;align-items:start;">
          <img src="${baseUrl}/out/${n}--desktop.png" style="width:100%;border:1px solid #e7e0d4;border-radius:10px;" />
          <img src="${baseUrl}/out/${n}--tablet.png" style="width:100%;border:1px solid #e7e0d4;border-radius:10px;" />
          <img src="${baseUrl}/out/${n}--phone.png" style="width:100%;border:1px solid #e7e0d4;border-radius:10px;" />
        </div>
      </div>`,
    )
    .join('');
  currentHtml = `<!doctype html><html><body style="margin:0;padding:24px;background:#f6f3ec;">${rows}</body></html>`;
  await cPage.goto(`${baseUrl}/page.html`, { waitUntil: 'networkidle' });
  await cPage.screenshot({ path: resolve(contactDir, `${group}.png`), fullPage: true });
}

await browser.close();
server.close();
console.log(`Rendered ${total} child prototype screenshots + ${CONTACTS.length} contact sheets.`);
