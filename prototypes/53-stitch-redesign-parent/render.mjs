import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname, extname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  messagesPage,
  unlockConfirmPage,
  unlockEnterPage,
  unlockNoFamilyPage,
  unlockSuccessPage,
  unlockUsedPage,
  unlockVisitorPage,
} from './pages-unlock-messages.mjs';
import { joinPage, profilePage, startPage } from './pages-start-join-profile.mjs';
import { childrenPage, familyPage } from './pages-family-children.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve('C:/Users/juanc/AI Projects/thinklet');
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

// Compile Tailwind CSS v4 from theme.css + all prototype sources
const themeCss = readFileSync(resolve(__dirname, 'theme.css'), 'utf8');
const tw = await compile(themeCss, {
  base: resolve(repoRoot, 'apps/web'),
  onDependency() {},
});
const scanner = new Scanner({
  sources: [{ base: __dirname, pattern: '**/*.{mjs,html}', negated: false }],
});
const candidates = scanner.scan();
const compiledCss = tw.build(candidates);

const wrapHtml = (bodyHtml) => `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<style>${compiledCss}</style>
</head>
<body class="min-h-screen bg-app font-sans text-ink antialiased">${bodyHtml}</body>
</html>`;

// All 55 states in #53 scope (grouped by module)
const SCREENS = [
  // 1. unlock (8)
  { name: 'unlock-enter', overlay: false, render: () => unlockEnterPage(artBase) },
  { name: 'unlock-enter-error', overlay: false, render: () => unlockEnterPage(artBase, { error: '这个解锁码不存在或已失效' }) },
  { name: 'unlock-visitor', overlay: false, render: () => unlockVisitorPage(artBase, abrsmCover) },
  { name: 'unlock-no-family', overlay: false, render: () => unlockNoFamilyPage(artBase, abrsmCover) },
  { name: 'unlock-confirm-unselected', overlay: false, render: () => unlockConfirmPage(artBase, abrsmCover, { selected: false, confirmed: false }) },
  { name: 'unlock-confirm-multi', overlay: false, render: () => unlockConfirmPage(artBase, abrsmCover, { selected: true, confirmed: true }) },
  { name: 'unlock-success', overlay: false, render: () => unlockSuccessPage(artBase, abrsmCover) },
  { name: 'unlock-used', overlay: false, render: () => unlockUsedPage(artBase) },

  // 2. messages (2)
  { name: 'messages', overlay: false, render: () => messagesPage(artBase) },
  { name: 'messages-empty', overlay: false, render: () => messagesPage(artBase, { empty: true }) },

  // 3. start & create/join dialogs (9)
  { name: 'start', overlay: false, render: (vp) => startPage(artBase, vp, { mode: 'clean' }) },
  { name: 'start-waiting', overlay: false, render: (vp) => startPage(artBase, vp, { mode: 'waiting' }) },
  { name: 'start-expired', overlay: false, render: (vp) => startPage(artBase, vp, { mode: 'expired' }) },
  { name: 'family-create', overlay: true, render: (vp) => startPage(artBase, vp, { overlayMode: 'create' }) },
  { name: 'family-create-error', overlay: true, render: (vp) => startPage(artBase, vp, { overlayMode: 'create-error' }) },
  { name: 'family-join', overlay: true, render: (vp) => startPage(artBase, vp, { overlayMode: 'join' }) },
  { name: 'family-join-error', overlay: true, render: (vp) => startPage(artBase, vp, { overlayMode: 'join-error' }) },
  { name: 'family-join-rate-limited', overlay: true, render: (vp) => startPage(artBase, vp, { overlayMode: 'join-rate-limited' }) },
  { name: 'family-join-confirm', overlay: true, render: (vp) => startPage(artBase, vp, { overlayMode: 'join-confirm' }) },

  // 4. join (2)
  { name: 'join-requests', overlay: false, render: () => joinPage(artBase) },
  { name: 'join-requests-empty', overlay: false, render: () => joinPage(artBase, { empty: true }) },

  // 5. family (14)
  { name: 'family-admin', overlay: false, render: (vp) => familyPage(artBase, vp, { admin: true }) },
  { name: 'family-admin-requests', overlay: false, render: (vp) => familyPage(artBase, vp, { admin: true, withRequests: true }) },
  { name: 'family-admin-edit-name', overlay: true, render: (vp) => familyPage(artBase, vp, { admin: true, editName: true }) },
  { name: 'family-admin-edit-timezone', overlay: false, render: (vp) => familyPage(artBase, vp, { admin: true, editTimezone: true }) },
  { name: 'family-admin-timezone-picker', overlay: true, render: (vp) => familyPage(artBase, vp, { admin: true, editTimezone: true, tzPicker: true }) },
  { name: 'family-admin-timezone-hint', overlay: false, render: (vp) => familyPage(artBase, vp, { admin: true, tzHint: true }) },
  { name: 'family-admin-member-menu', overlay: true, render: (vp) => familyPage(artBase, vp, { admin: true, memberMenu: true }) },
  { name: 'family-member', overlay: false, render: (vp) => familyPage(artBase, vp, { admin: false }) },
  { name: 'dialog-qr', overlay: true, render: (vp) => familyPage(artBase, vp, { admin: true, overlayKind: 'qr' }) },
  { name: 'dialog-new-code', overlay: true, render: (vp) => familyPage(artBase, vp, { admin: true, overlayKind: 'new-code' }) },
  { name: 'dialog-make-admin', overlay: true, render: (vp) => familyPage(artBase, vp, { admin: true, overlayKind: 'make-admin' }) },
  { name: 'dialog-remove-parent', overlay: true, render: (vp) => familyPage(artBase, vp, { admin: true, overlayKind: 'remove-parent' }) },
  { name: 'dialog-leave', overlay: true, render: (vp) => familyPage(artBase, vp, { admin: false, overlayKind: 'leave' }) },
  { name: 'dialog-delete-family', overlay: true, render: (vp) => familyPage(artBase, vp, { admin: true, overlayKind: 'delete-family' }) },

  // 6. children (14)
  { name: 'children', overlay: false, render: (vp) => childrenPage(artBase, vp) },
  { name: 'children-empty', overlay: false, render: (vp) => childrenPage(artBase, vp, { empty: true }) },
  { name: 'children-menu', overlay: true, render: (vp) => childrenPage(artBase, vp, { menuOpen: true }) },
  { name: 'child-add', overlay: true, render: (vp) => childrenPage(artBase, vp, { overlayKind: 'add' }) },
  { name: 'child-add-error', overlay: true, render: (vp) => childrenPage(artBase, vp, { overlayKind: 'add-error' }) },
  { name: 'child-edit', overlay: true, render: (vp) => childrenPage(artBase, vp, { overlayKind: 'edit' }) },
  { name: 'child-qr', overlay: true, render: (vp) => childrenPage(artBase, vp, { overlayKind: 'qr' }) },
  { name: 'child-qr-expired', overlay: true, render: (vp) => childrenPage(artBase, vp, { overlayKind: 'qr-expired' }) },
  { name: 'child-qr-done', overlay: true, render: (vp) => childrenPage(artBase, vp, { overlayKind: 'qr-done' }) },
  { name: 'child-devices', overlay: true, render: (vp) => childrenPage(artBase, vp, { overlayKind: 'devices' }) },
  { name: 'child-devices-empty', overlay: true, render: (vp) => childrenPage(artBase, vp, { overlayKind: 'devices-empty' }) },
  { name: 'dialog-reset-password', overlay: true, render: (vp) => childrenPage(artBase, vp, { overlayKind: 'reset-password' }) },
  { name: 'dialog-delete-child', overlay: true, render: (vp) => childrenPage(artBase, vp, { overlayKind: 'delete-child' }) },
  { name: 'dialog-revoke-all', overlay: true, render: (vp) => childrenPage(artBase, vp, { overlayKind: 'revoke-all' }) },

  // 7. profile (6)
  { name: 'profile', overlay: false, render: (vp) => profilePage(artBase, vp) },
  { name: 'profile-edit-name', overlay: true, render: (vp) => profilePage(artBase, vp, { editMode: true }) },
  { name: 'profile-edit-name-error', overlay: true, render: (vp) => profilePage(artBase, vp, { editMode: true, editError: '请填名字' }) },
  { name: 'profile-no-family', overlay: false, render: (vp) => profilePage(artBase, vp, { noFamily: true }) },
  { name: 'profile-admin', overlay: false, render: (vp) => profilePage(artBase, vp, { isAdmin: true }) },
  { name: 'dialog-delete-account', overlay: true, render: (vp) => profilePage(artBase, vp, { deleteDialog: true }) },
];

const VIEWPORTS = [
  { id: 'phone', width: 390, height: 844 },
  { id: 'tablet', width: 820, height: 1180 },
  { id: 'desktop', width: 1440, height: 900 },
];

const browser = await chromium.launch();
const page = await browser.newPage();

const onlyScreens = process.env.ONLY_SCREENS ? new Set(process.env.ONLY_SCREENS.split(',')) : null;
const onlySheets = process.env.ONLY_SHEETS ? new Set(process.env.ONLY_SHEETS.split(',')) : null;

let count = 0;
for (const screen of SCREENS) {
  if (onlyScreens && !onlyScreens.has(screen.name)) continue;
  for (const vp of VIEWPORTS) {
    await page.setViewportSize({ width: vp.width, height: vp.height });
    currentHtml = wrapHtml(screen.render(vp.id));
    await page.goto(`${baseUrl}/page.html`, { waitUntil: 'networkidle' });
    // On full-page shots, place mobile bottom nav at page bottom so it doesn't cover content mid-scroll
    if (!screen.overlay && vp.id !== 'desktop') {
      await page.evaluate(() => {
        document.querySelectorAll('nav.fixed.bottom-0').forEach((el) => {
          el.classList.remove('fixed');
          el.classList.add('mt-auto');
        });
      });
    }
    const fp = resolve(outDir, `${screen.name}--${vp.id}.png`);
    await page.screenshot({ path: fp, fullPage: !screen.overlay });
    count++;
  }
}
console.log(`Rendered ${count} PNGs (${SCREENS.length} states × 3 viewports)`);

// Build 7 clean contact sheets (desktop + phone side-by-side per state)
const SHEETS = [
  {
    id: 'sheet-01-unlock',
    title: '模块 1：解锁书本（unlock，8 态 × 桌面/手机）',
    items: [
      'unlock-enter',
      'unlock-enter-error',
      'unlock-visitor',
      'unlock-no-family',
      'unlock-confirm-unselected',
      'unlock-confirm-multi',
      'unlock-success',
      'unlock-used',
    ],
  },
  {
    id: 'sheet-02-messages-join',
    title: '模块 2 & 4：站内消息（messages）与加入家庭（join）',
    items: ['messages', 'messages-empty', 'join-requests', 'join-requests-empty'],
  },
  {
    id: 'sheet-03-start-dialogs',
    title: '模块 3：无家庭开始页（start）与创建/申请加入弹框（9 态）',
    items: [
      'start',
      'start-waiting',
      'start-expired',
      'family-create',
      'family-create-error',
      'family-join',
      'family-join-error',
      'family-join-rate-limited',
      'family-join-confirm',
    ],
  },
  {
    id: 'sheet-04-family-pages',
    title: '模块 5A：家庭管理主视图（family，8 态）',
    items: [
      'family-admin',
      'family-admin-requests',
      'family-admin-edit-name',
      'family-admin-edit-timezone',
      'family-admin-timezone-picker',
      'family-admin-timezone-hint',
      'family-admin-member-menu',
      'family-member',
    ],
  },
  {
    id: 'sheet-05-family-dialogs',
    title: '模块 5B：家庭管理弹框与确认框（6 态）',
    items: [
      'dialog-qr',
      'dialog-new-code',
      'dialog-make-admin',
      'dialog-remove-parent',
      'dialog-leave',
      'dialog-delete-family',
    ],
  },
  {
    id: 'sheet-06-children',
    title: '模块 6：孩子管理（children，14 态）',
    items: [
      'children',
      'children-empty',
      'children-menu',
      'child-add',
      'child-add-error',
      'child-edit',
      'child-qr',
      'child-qr-expired',
      'child-qr-done',
      'child-devices',
      'child-devices-empty',
      'dialog-reset-password',
      'dialog-delete-child',
      'dialog-revoke-all',
    ],
  },
  {
    id: 'sheet-07-profile',
    title: '模块 7：家长个人设置（profile，6 态）',
    items: [
      'profile',
      'profile-edit-name',
      'profile-edit-name-error',
      'profile-no-family',
      'profile-admin',
      'dialog-delete-account',
    ],
  },
];

await page.setViewportSize({ width: 1680, height: 1000 });
for (const sheet of SHEETS) {
  if (onlySheets && !onlySheets.has(sheet.id)) continue;
  const rowsHtml = sheet.items
    .map(
      (name) => `
    <div style="background:#fff;border:1px solid #e7e0d4;border-radius:16px;padding:14px;">
      <div style="font-weight:700;font-size:14px;color:#172136;margin-bottom:10px;font-family:monospace;">${name}</div>
      <div style="display:grid;grid-template-columns:1.6fr 0.7fr 0.45fr;gap:12px;align-items:start;">
        <div>
          <div style="font-size:11px;color:#61687a;margin-bottom:4px;">Desktop 1440×900</div>
          <img src="${baseUrl}/out/${name}--desktop.png" style="width:100%;border:1px solid #e7e0d4;border-radius:8px;display:block;" />
        </div>
        <div>
          <div style="font-size:11px;color:#61687a;margin-bottom:4px;">Tablet 820×1180</div>
          <img src="${baseUrl}/out/${name}--tablet.png" style="width:100%;border:1px solid #e7e0d4;border-radius:8px;display:block;" />
        </div>
        <div>
          <div style="font-size:11px;color:#61687a;margin-bottom:4px;">Phone 390×844</div>
          <img src="${baseUrl}/out/${name}--phone.png" style="width:100%;border:1px solid #e7e0d4;border-radius:8px;display:block;" />
        </div>
      </div>
    </div>`,
    )
    .join('');

  currentHtml = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8" /></head>
  <body style="margin:0;padding:24px;background:#f6f3ec;font-family:-apple-system,'Microsoft YaHei',sans-serif;">
    <h1 style="margin:0 0 18px;font-size:20px;color:#172136;">${sheet.title}</h1>
    <div style="display:flex;flex-direction:column;gap:18px;">${rowsHtml}</div>
  </body></html>`;
  await page.goto(`${baseUrl}/page.html`, { waitUntil: 'networkidle' });
  const fp = resolve(contactDir, `${sheet.id}.png`);
  await page.screenshot({ path: fp, fullPage: true });
  console.log('Contact sheet:', fp);
}

await browser.close();
server.close();
