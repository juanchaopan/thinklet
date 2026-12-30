import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname, extname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { appShell } from './shell.mjs';
import { homeVisitorPage, legalPage, problemCard, libraryPage, bookDetailPage } from './pages.mjs';
import {
  gradeFilterOverlay,
  subjectFilterOverlay,
  scopeFilterOverlay,
  cardMenuOverlay,
  readersDialogOverlay,
  familyMenuOverlay,
  userMenuOverlay,
  createFamilyDialogOverlay,
  loginFailedOverlay,
  accountDeletedOverlay,
  withdrawConfirmOverlay,
  removeBookOverlay,
  offlineToastOverlay,
} from './overlays.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve('C:/Users/juanc/AI Projects/thinklet');
const stitchAssetsDir = resolve(__dirname, '../../../proto52/assets');
const publicArtDir = resolve(repoRoot, 'apps/web/public/art');
const contentBooksDir = resolve(repoRoot, 'content/books');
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

const MIME = { '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.html': 'text/html; charset=utf-8' };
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

const themeCss = readFileSync(resolve(__dirname, 'theme.css'), 'utf8');

const SIZES = {
  phone: { viewport: { width: 390, height: 844 }, touch: true },
  tablet: { viewport: { width: 820, height: 1180 }, touch: true },
  desktop: { viewport: { width: 1440, height: 900 }, touch: false },
};

const BOOKS = [
  {
    title: '英皇乐理五级精讲',
    meta: '五年级～高三 · 音乐',
    intro: '紧扣 ABRSM 五级乐理考纲，把调号、拍号与和弦拆解为互动讲题与听辨练习。',
    cover: abrsmCover,
    acquired: true,
    readers: [
      { n: '小', c: 'xiaomi' },
      { n: '豆', c: 'doudou' },
    ],
  },
  {
    title: '思维探险六级',
    meta: '五年级～初一 · 逻辑思维',
    intro: '用可视化推演模型带孩子拆解比例、数轴、行程与几何变化，把解题思路理透。',
    cover: logicCover,
    acquired: true,
    removable: true,
    readers: [],
  },
  {
    title: '小小电路实验馆',
    meta: '三年级～五年级 · 科学',
    intro: '从手电筒到串联并联，通过亲手连线与观察规律理解身边奇妙的电学现象。',
    cover: null,
    clothBg: 'linear-gradient(160deg,#3B5249 0%,#263730 100%)',
    clothInk: '#F6F1E6',
    clothSub: '#D6C29A',
    subjectLabel: 'SCIENCE · 科学',
    acquired: false,
    readers: [],
  },
  {
    title: '机器人迷宫探秘',
    meta: '四年级～初二 · 编程',
    intro: '用循环、条件与状态拆解一步步带小机器人走出复杂迷宫，培养算法直觉。',
    cover: null,
    clothBg: 'linear-gradient(160deg,#7B4A2D 0%,#56311C 100%)',
    clothInk: '#FAF4EA',
    clothSub: '#E8CCA0',
    subjectLabel: 'CODING · 编程',
    acquired: false,
    readers: [],
  },
  {
    title: '月相变化观察记',
    meta: '二年级～四年级 · 科学',
    intro: '连续记录一个月的月亮阴晴圆缺，揭开地月公转背后的几何秘密。',
    cover: null,
    clothBg: 'linear-gradient(160deg,#2D4059 0%,#1C2A3E 100%)',
    clothInk: '#F4F6FA',
    clothSub: '#D5C39C',
    subjectLabel: 'ASTRONOMY · 科学',
    acquired: true,
    readers: [{ n: '小', c: 'xiaomi' }],
  },
  {
    title: '披萨里的分数课',
    meta: '三年级～四年级 · 逻辑思维',
    intro: '把分数加减、通分与约分放进切披萨的直观画面里，一听就懂不再混淆。',
    cover: null,
    clothBg: 'linear-gradient(160deg,#A16C3A 0%,#794E27 100%)',
    clothInk: '#FDF8EE',
    clothSub: '#F1DCBA',
    subjectLabel: 'LOGIC · 逻辑思维',
    acquired: false,
    readers: [],
  },
  {
    title: '负数温度计大冒险',
    meta: '五年级～六年级 · 逻辑思维',
    intro: '从零下气温与海拔高度出发，在数轴上直观建立正负数运算模型。',
    cover: null,
    clothBg: 'linear-gradient(160deg,#4A465C 0%,#302D3E 100%)',
    clothInk: '#F7F4EE',
    clothSub: '#D9C9A5',
    subjectLabel: 'LOGIC · 逻辑思维',
    acquired: false,
    readers: [],
  },
  {
    title: '声音与旋律启蒙',
    meta: '学前～二年级 · 音乐',
    intro: '还没有封面的新书占位展示，帮助低龄孩子用耳朵辨认高低音与稳定拍子。',
    cover: null,
    acquired: false,
    readers: [],
  },
];

const MY_FAMILY_BOOKS = [
  BOOKS[0],
  BOOKS[1],
  {
    title: '旧版数独入门（已下架）',
    meta: '二年级～三年级 · 逻辑思维',
    intro: '已由新系列替代，家庭此前已获取，仍可继续查看进度或撤回分派。',
    cover: null,
    clothBg: 'linear-gradient(160deg,#68635A 0%,#49453F 100%)',
    clothInk: '#F4F1EA',
    clothSub: '#D4CBC0',
    subjectLabel: 'ARCHIVED',
    acquired: true,
    retired: true,
    readers: [{ n: '豆', c: 'doudou' }],
  },
];

const SCREENS = [
  { name: 'home-visitor', fullPage: true, html: () => homeVisitorPage(artBase) },
  { name: 'home-visitor-filing', fullPage: true, html: () => homeVisitorPage(artBase, { withFiling: true }) },
  { name: 'error-login', fullPage: false, html: (t) => homeVisitorPage(artBase, { overlay: loginFailedOverlay(t) }) },
  { name: 'home-account-deleted', fullPage: false, html: (t) => homeVisitorPage(artBase, { overlay: accountDeletedOverlay(t) }) },
  { name: 'legal-terms', fullPage: true, html: () => legalPage(artBase, 'terms') },
  { name: 'legal-privacy', fullPage: true, html: () => legalPage(artBase, 'privacy') },
  { name: 'legal-children-privacy', fullPage: true, html: () => legalPage(artBase, 'children') },
  {
    name: 'error-not-found',
    fullPage: true,
    html: () =>
      appShell(artBase, problemCard('search', 'tint', '找不到这个家庭', '它不存在，或者你已经不是成员。', '回到我的家庭'), {
        activeNav: 'family',
      }),
  },
  {
    name: 'error-server',
    fullPage: true,
    html: () =>
      appShell(artBase, problemCard('wrench', 'rose', '页面没能打开', '出了点问题，请稍后再试。', '重试', 'a1f3-92c0'), {
        activeNav: 'library',
      }),
  },
  { name: 'library', fullPage: true, html: (t) => libraryPage(artBase, BOOKS, { touch: t }) },
  { name: 'library-end', fullPage: true, html: (t) => libraryPage(artBase, BOOKS.slice(0, 4), { touch: t, end: true }) },
  { name: 'library-filter-grade', fullPage: false, html: (t) => libraryPage(artBase, BOOKS.slice(0, 4), { touch: t, gradeText: '五年级、六年级', gradeOpen: true, overlay: gradeFilterOverlay(t) }) },
  { name: 'library-filter-subject', fullPage: false, html: (t) => libraryPage(artBase, BOOKS.slice(0, 4), { touch: t, subjectText: '音乐', subjectOpen: true, overlay: subjectFilterOverlay(t) }) },
  { name: 'library-scope', fullPage: false, html: (t) => libraryPage(artBase, BOOKS.slice(0, 4), { touch: t, scopeOpen: true, overlay: scopeFilterOverlay(t) }) },
  { name: 'library-my-family', fullPage: true, html: (t) => libraryPage(artBase, MY_FAMILY_BOOKS, { touch: t, scopeText: '我家的书', scopeNarrowed: true, end: true }) },
  { name: 'library-empty', fullPage: true, html: (t) => libraryPage(artBase, [], { touch: t, gradeText: '高三', subjectText: '编程', empty: true }) },
  { name: 'library-card-menu', fullPage: false, html: (t) => libraryPage(artBase, BOOKS.slice(0, 4), { touch: t, overlay: cardMenuOverlay(t, logicCover) }) },
  { name: 'dialog-assign', fullPage: false, html: (t) => libraryPage(artBase, BOOKS.slice(0, 4), { touch: t, overlay: readersDialogOverlay({ touch: t }) }) },
  { name: 'dialog-assign-changed', fullPage: false, html: (t) => libraryPage(artBase, BOOKS.slice(0, 4), { touch: t, overlay: readersDialogOverlay({ touch: t, changed: true }) }) },
  { name: 'dialog-assign-retired', fullPage: false, html: (t) => libraryPage(artBase, MY_FAMILY_BOOKS, { touch: t, scopeText: '我家的书', scopeNarrowed: true, overlay: readersDialogOverlay({ touch: t, title: '谁能读《旧版数独入门（已下架）》', retired: true }) }) },
  { name: 'menu-family', fullPage: false, html: (t) => libraryPage(artBase, BOOKS.slice(0, 4), { touch: t, overlay: familyMenuOverlay(t) }) },
  { name: 'menu-user', fullPage: false, html: (t) => libraryPage(artBase, BOOKS.slice(0, 4), { touch: t, overlay: userMenuOverlay(t) }) },
  { name: 'family-create-from-menu', fullPage: false, html: (t) => libraryPage(artBase, BOOKS.slice(0, 4), { touch: t, overlay: createFamilyDialogOverlay(t) }) },
  { name: 'library-error-login', fullPage: false, html: (t) => libraryPage(artBase, BOOKS.slice(0, 4), { touch: t, overlay: loginFailedOverlay(t) }) },
  { name: 'toast-offline', fullPage: false, keyframe: '2500ms', html: (t) => libraryPage(artBase, BOOKS.slice(0, 4), { touch: t, overlay: offlineToastOverlay() }) },
  { name: 'book', fullPage: true, html: () => bookDetailPage(artBase, abrsmCover, { acquired: false }) },
  { name: 'book-acquired', fullPage: true, html: () => bookDetailPage(artBase, abrsmCover, { acquired: true, unlocked: false }) },
  { name: 'book-acquired-unlocked', fullPage: true, html: () => bookDetailPage(artBase, abrsmCover, { acquired: true, unlocked: true }) },
  { name: 'book-acquired-child2', fullPage: true, html: () => bookDetailPage(artBase, abrsmCover, { acquired: true, selectedChild: 'doudou', progressMode: 'doudou' }) },
  { name: 'book-acquired-unassigned', fullPage: true, html: () => bookDetailPage(artBase, abrsmCover, { acquired: true, readers: [], progressMode: 'none' }) },
  { name: 'book-retired', fullPage: true, html: () => bookDetailPage(artBase, abrsmCover, { acquired: true, retired: true, canAdd: false }) },
  { name: 'book-no-children', fullPage: true, html: () => bookDetailPage(artBase, abrsmCover, { acquired: true, noChildren: true, readers: [], progressMode: 'none' }) },
  {
    name: 'book-not-found',
    fullPage: true,
    html: () =>
      appShell(artBase, problemCard('search', 'tint', '找不到这本书', '', '回到书库'), { activeNav: 'library' }),
  },
  { name: 'dialog-book-add-child', fullPage: false, html: (t) => bookDetailPage(artBase, abrsmCover, { acquired: true, overlay: readersDialogOverlay({ touch: t, title: '让谁读《英皇乐理五级精讲》', addMode: true }) }) },
  { name: 'dialog-assign-records', fullPage: false, html: (t) => bookDetailPage(artBase, abrsmCover, { acquired: true, overlay: withdrawConfirmOverlay(t) }) },
  { name: 'dialog-remove-book', fullPage: false, html: (t) => bookDetailPage(artBase, logicCover, { title: '思维探险六级', grades: '五年级～初一', subject: '逻辑思维', acquired: true, readers: [], progressMode: 'none', overlay: removeBookOverlay(t) }) },
];

const ANIMATIONS = [
  { name: 'home-visitor-entering', moments: [0, 150, 350, 600], html: () => homeVisitorPage(artBase, { animate: true }) },
  { name: 'library-entering', moments: [0, 120, 300, 620], html: (t) => libraryPage(artBase, BOOKS.slice(0, 4), { touch: t, animate: true }) },
  { name: 'menu-family-opening', moments: [0, 100, 300], html: (t) => libraryPage(artBase, BOOKS.slice(0, 4), { touch: t, overlay: familyMenuOverlay(t, { animate: true }) }) },
];

const allHtml = [];
for (const s of SCREENS) allHtml.push(s.html(false), s.html(true));
for (const a of ANIMATIONS) allHtml.push(a.html(false), a.html(true));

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
    const suffix = s.keyframe ? `--${sizeName}--${s.keyframe}` : `--${sizeName}`;
    await page.screenshot({
      path: resolve(outDir, `${s.name}${suffix}.png`),
      fullPage: false,
      animations: 'disabled',
    });
    total++;
  }
  await page.setViewportSize(cfg.viewport);
  for (const a of ANIMATIONS) {
    for (const ms of a.moments) {
      currentHtml = wrapDoc(a.html(cfg.touch));
      await page.goto(`${baseUrl}/page.html`, { waitUntil: 'networkidle' });
      await page.evaluate((t) => {
        for (const anim of document.getAnimations()) {
          anim.pause();
          anim.currentTime = t;
        }
      }, ms);
      const pad = String(ms).padStart(4, '0');
      await page.screenshot({
        path: resolve(outDir, `${a.name}--${sizeName}--${pad}ms.png`),
        fullPage: false,
      });
      total++;
    }
  }
  await context.close();
}

const KEY_CONTACTS = [
  ['batch1-home-legal-error', ['home-visitor', 'home-visitor-filing', 'error-login', 'home-account-deleted', 'legal-terms', 'error-not-found', 'error-server']],
  ['batch2-library-nav', ['library', 'library-filter-grade', 'library-scope', 'library-my-family', 'library-empty', 'library-card-menu', 'dialog-assign-changed', 'menu-family', 'menu-user', 'toast-offline']],
  ['batch3-book-detail', ['book', 'book-acquired', 'book-acquired-unlocked', 'book-acquired-child2', 'book-acquired-unassigned', 'book-retired', 'book-no-children', 'book-not-found', 'dialog-book-add-child', 'dialog-assign-records', 'dialog-remove-book']],
];

const cPage = await browser.newPage({ viewport: { width: 1520, height: 1000 } });
for (const [group, names] of KEY_CONTACTS) {
  const rows = names
    .map((n) => {
      const k = n === 'toast-offline' ? '--2500ms' : '';
      return `<div style="background:#fff;border:1px solid #e7e0d4;border-radius:16px;padding:16px;margin-bottom:20px;">
        <div style="font:600 15px/1.4 sans-serif;color:#172136;margin-bottom:12px;">${n}</div>
        <div style="display:grid;grid-template-columns:1.6fr 0.95fr 0.55fr;gap:14px;align-items:start;">
          <img src="${baseUrl}/out/${n}--desktop${k}.png" style="width:100%;border:1px solid #e7e0d4;border-radius:10px;" />
          <img src="${baseUrl}/out/${n}--tablet${k}.png" style="width:100%;border:1px solid #e7e0d4;border-radius:10px;" />
          <img src="${baseUrl}/out/${n}--phone${k}.png" style="width:100%;border:1px solid #e7e0d4;border-radius:10px;" />
        </div>
      </div>`;
    })
    .join('');
  currentHtml = `<!doctype html><html><body style="margin:0;padding:24px;background:#f6f3ec;">${rows}</body></html>`;
  await cPage.goto(`${baseUrl}/page.html`, { waitUntil: 'networkidle' });
  await cPage.screenshot({ path: resolve(contactDir, `${group}.png`), fullPage: true });
}

await browser.close();
server.close();
console.log(`Rendered ${total} V4 Stitch-exact prototype screenshots + ${KEY_CONTACTS.length} contact sheets.`);
