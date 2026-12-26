import { createRequire } from 'node:module';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve('C:/Users/juanc/AI Projects/thinklet');
const reqRoot = createRequire(resolve(repoRoot, 'package.json'));
const reqTw = createRequire(
  resolve(repoRoot, 'node_modules/.pnpm/@tailwindcss+postcss@4.3.5/node_modules/@tailwindcss/postcss/package.json'),
);
const { compile } = reqTw('@tailwindcss/node');
const { Scanner } = reqTw('@tailwindcss/oxide');
const { chromium } = reqRoot('@playwright/test');
const artBase = pathToFileURL(resolve(repoRoot, 'apps/web/public/art')).href;
const stylesCss = readFileSync(resolve(repoRoot, 'apps/web/src/styles.css'), 'utf8');

const SIZES = {
  phone: { viewport: { width: 390, height: 844 }, touch: true },
  tablet: { viewport: { width: 820, height: 1180 }, touch: true },
  desktop: { viewport: { width: 1440, height: 900 }, touch: false },
};

const art = (name, cls) => `<img alt="" src="${artBase}/${name}.webp" class="${cls}" />`;

const globeSvg = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" class="size-4 shrink-0" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M3 12h18"/><path d="M12 3a14 14 0 0 1 0 18 14 14 0 0 1 0-18"/></svg>`;
const appleSvg = `<svg viewBox="0 0 24 24" fill="currentColor" class="size-4 shrink-0" aria-hidden="true"><path d="M16.365 1.43c0 1.14-.493 2.27-1.177 3.08-.744.9-1.99 1.57-2.987 1.57-.12 0-.23-.02-.3-.03-.01-.06-.04-.22-.04-.39 0-1.15.572-2.27 1.206-2.98.804-.94 2.142-1.64 3.248-1.68.03.13.05.28.05.43zm4.565 15.71c-.03.07-.463 1.58-1.518 3.12-.945 1.34-1.94 2.71-3.43 2.71-1.517 0-1.9-.88-3.63-.88-1.698 0-2.302.91-3.67.91-1.377 0-2.332-1.26-3.428-2.8-1.287-1.82-2.323-4.63-2.323-7.28 0-4.28 2.797-6.55 5.552-6.55 1.448 0 2.675.95 3.6.95.865 0 2.222-1.01 3.902-1.01.613 0 2.886.06 4.374 2.19-.13.09-2.383 1.37-2.383 4.19 0 3.26 2.854 4.42 2.955 4.45z"/></svg>`;
const androidSvg = `<svg viewBox="0 0 24 24" fill="currentColor" class="size-4 shrink-0" aria-hidden="true"><path d="M17.523 15.341a.75.75 0 1 1 0-1.5.75.75 0 0 1 0 1.5zm-11.046 0a.75.75 0 1 1 0-1.5.75.75 0 0 1 0 1.5zm11.405-6.02 1.997-3.459a.416.416 0 0 0-.152-.567.416.416 0 0 0-.568.152L17.137 8.95C15.61 8.255 13.863 7.87 12 7.87c-1.863 0-3.61.385-5.137 1.08L4.841 5.447a.416.416 0 0 0-.568-.152.416.416 0 0 0-.152.567l1.997 3.459C2.688 11.186.343 14.658 0 18.76h24c-.343-4.102-2.688-7.574-6.118-9.439z"/></svg>`;
const backSvg = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" class="size-5 shrink-0" aria-hidden="true"><path d="M15 18l-6-6 6-6"/></svg>`;
const pencilSvg = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="size-5 shrink-0" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 1 1 3 3L7 19l-4 1 1-4Z"/></svg>`;
const shieldSvg = `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" class="size-3.5 shrink-0" aria-hidden="true"><path d="M10 2.5 4 5v4.5c0 4 2.6 6.8 6 8 3.4-1.2 6-4 6-8V5l-6-2.5Z"/><path d="M7.5 10.2 9.2 12l3.3-3.5"/></svg>`;

const siteFooter = ({ withFiling = false } = {}) => `
<footer class="mt-auto border-t border-line/80 bg-surface/50 px-5 py-6 backdrop-blur-sm sm:px-8">
  <div class="mx-auto flex w-full max-w-6xl flex-col items-center justify-between gap-3 text-center text-xs text-ink-muted sm:flex-row sm:text-left">
    <nav aria-label="法律协议" class="flex flex-wrap items-center justify-center gap-x-5 gap-y-2">
      <a href="/legal/terms" class="font-medium text-ink-soft underline-offset-4 hover:text-ink hover:underline">用户协议</a>
      <a href="/legal/privacy" class="font-medium text-ink-soft underline-offset-4 hover:text-ink hover:underline">隐私政策</a>
      <a href="/legal/children-privacy" class="font-medium text-ink-soft underline-offset-4 hover:text-ink hover:underline">儿童个人信息保护规则</a>
    </nav>
    <div class="flex flex-wrap items-center justify-center gap-x-4 gap-y-1.5 sm:justify-end">
      ${
        withFiling
          ? `<a href="https://beian.miit.gov.cn/" target="_blank" rel="noopener noreferrer" class="underline-offset-4 hover:text-ink hover:underline">沪ICP备2026000001号-1</a>
             <a href="https://beian.mps.gov.cn/#/query/webSearch?code=31011502000001" target="_blank" rel="noopener noreferrer" class="inline-flex items-center gap-1 underline-offset-4 hover:text-ink hover:underline">${shieldSvg}<span>沪公网安备31011502000001号</span></a>`
          : ''
      }
      <span>© 2026 好奇星球</span>
    </div>
  </div>
</footer>`;

const publicLayout = (body, footerOpts = {}) => `
<div class="flex min-h-screen flex-col">
  <header class="flex h-24 items-center px-5 sm:px-8">
    <a href="/" class="inline-flex items-center">${art('logo', 'h-[72px] w-auto')}</a>
  </header>
  <main class="flex flex-1 flex-col">${body}</main>
  ${siteFooter(footerOpts)}
</div>`;

const platformStrip = `
<div aria-label="支持平台" class="flex flex-wrap items-center justify-center gap-2 lg:justify-start">
  <span class="inline-flex items-center gap-1.5 rounded-full bg-tint px-3.5 py-1.5 text-xs font-bold text-ink ring-1 ring-line">
    ${globeSvg}<span>网页版 · 当前</span>
  </span>
  <span class="inline-flex items-center gap-1.5 rounded-full bg-surface/70 px-3.5 py-1.5 text-xs font-semibold text-ink-muted ring-1 ring-line">
    ${appleSvg}<span>iOS · 即将推出</span>
  </span>
  <span class="inline-flex items-center gap-1.5 rounded-full bg-surface/70 px-3.5 py-1.5 text-xs font-semibold text-ink-muted ring-1 ring-line">
    ${androidSvg}<span>Android · 即将推出</span>
  </span>
</div>`;

const homeBody = `
<section class="mx-auto my-auto grid w-full max-w-6xl items-center gap-x-10 gap-y-10 px-5 py-8 sm:px-8 lg:grid-cols-[1.1fr_1fr] lg:gap-y-0 lg:py-0">
  <div class="flex flex-col items-center text-center lg:col-start-1 lg:row-start-1 lg:items-start lg:text-left">
    <div><span class="inline-flex items-center rounded-full bg-tint px-3.5 py-1 text-sm font-bold text-violet">给 3–18 岁的孩子</span></div>
    <h1 class="mt-5 text-4xl leading-tight font-black tracking-tight sm:text-5xl lg:text-6xl">把难懂的课，<br />变成好玩的题</h1>
    <p class="mt-5 max-w-lg text-lg leading-relaxed text-ink-soft">用有趣的方式带孩子学习难懂、复杂的课程，教他们解题，帮他们整理思路。</p>
    <div class="mt-9 flex w-full flex-col gap-3 sm:w-auto sm:flex-row">
      <a href="#" class="inline-flex min-h-12 items-center justify-center rounded-full bg-primary px-6 text-base font-bold text-white shadow-card sm:min-w-48">家长登录 / 注册</a>
      <a href="#" class="inline-flex min-h-12 items-center justify-center rounded-full bg-surface px-6 text-base font-bold text-ink ring-1 ring-line-strong sm:min-w-48">孩子登录</a>
    </div>
  </div>
  <div aria-hidden="true" class="relative mx-auto flex w-full max-w-md items-end justify-center lg:col-start-2 lg:row-span-2 lg:row-start-1">
    <div class="absolute inset-x-6 top-16 bottom-0 rounded-[3rem] bg-linear-to-br from-peach via-surface to-tint ring-1 ring-line"></div>
    <div class="relative z-1 w-52 sm:w-64 lg:w-72">${art('rabbit', 'w-full')}</div>
    <div class="absolute top-6 right-0 z-2 max-w-44 rounded-3xl rounded-bl-md bg-surface px-4 py-3 text-base font-bold text-ink shadow-pop sm:top-10 sm:right-2">
      一起把难题<br />想明白吧！
    </div>
  </div>
  <div class="lg:col-start-1 lg:row-start-2 lg:mt-10">${platformStrip}</div>
</section>`;

const legalNav = (active) => {
  const tabs = [
    { key: 'terms', label: '用户协议', href: '/legal/terms' },
    { key: 'privacy', label: '隐私政策', href: '/legal/privacy' },
    { key: 'children', label: '儿童个人信息保护规则', href: '/legal/children-privacy' },
  ];
  return `
  <nav aria-label="协议文档切换" class="flex flex-wrap gap-2">
    ${tabs
      .map(
        (t) =>
          `<a href="${t.href}" ${t.key === active ? 'aria-current="page"' : ''} class="inline-flex min-h-10 items-center rounded-full px-4 text-sm font-bold transition-colors ${
            t.key === active
              ? 'bg-primary text-white'
              : 'bg-surface text-ink-soft ring-1 ring-line hover:bg-tint hover:text-ink'
          }">${t.label}</a>`,
      )
      .join('')}
  </nav>`;
};

const legalDocPage = ({ active, title, summary, sections }) =>
  publicLayout(
    `<article class="mx-auto flex w-full max-w-3xl flex-col gap-6 px-5 pt-2 pb-12 sm:px-8">
      <div>
        <a href="/" class="-ml-3 inline-flex min-h-11 items-center gap-1 rounded-full px-3 text-sm font-bold text-ink-soft hover:bg-surface/80 hover:text-ink">${backSvg}<span>返回首页</span></a>
      </div>
      ${legalNav(active)}
      <header class="flex flex-col gap-3">
        <h1 class="text-3xl font-black tracking-tight sm:text-4xl">${title}</h1>
        <div class="flex flex-wrap gap-x-5 gap-y-1 text-sm text-ink-muted">
          <span>版本：2026-12-26</span>
          <span>生效日期：2026 年 12 月 26 日</span>
        </div>
        <p class="text-sm leading-relaxed text-ink-soft">${summary}</p>
      </header>
      <div class="flex flex-col gap-7 rounded-card bg-surface p-6 shadow-card ring-1 ring-line sm:p-8">
        ${sections
          .map(
            (s) => `
          <section class="flex flex-col gap-2.5">
            <h2 class="text-lg font-black text-ink">${s.heading}</h2>
            ${s.paragraphs.map((p) => `<p class="text-sm leading-7 text-ink-soft">${p}</p>`).join('')}
          </section>`,
          )
          .join('')}
        <section class="border-t border-line pt-5 text-sm leading-7 text-ink-muted">
          <p><strong class="font-bold text-ink">运营主体：</strong>上海市浦东新区微思星核电子商务工作室（个体工商户）（简称「好奇星球」）</p>
          <p><strong class="font-bold text-ink">联系邮箱：</strong>support@thinklet.cn</p>
        </section>
      </div>
    </article>`,
    { withFiling: active === 'terms' },
  );

const profileShell = (dialogHtml = '') => `
<div class="min-h-screen lg:flex">
  <aside class="hidden w-64 shrink-0 flex-col gap-6 border-r border-line bg-surface/80 px-4 py-5 backdrop-blur lg:flex">
    <div class="px-2">${art('logo-mark', 'h-12 w-auto')}</div>
    <div class="flex min-h-12 items-center justify-between rounded-2xl bg-surface px-3 font-bold ring-1 ring-line">林悦的家</div>
    <nav class="flex flex-col gap-1">
      <a class="flex min-h-12 items-center gap-3 rounded-2xl px-3 text-base font-bold text-ink-soft">${art('icon-home', 'size-8')}<span>书库</span></a>
      <a class="flex min-h-12 items-center gap-3 rounded-2xl px-3 text-base font-bold text-ink-soft">${art('icon-child', 'size-8')}<span>孩子</span></a>
      <a class="flex min-h-12 items-center gap-3 rounded-2xl px-3 text-base font-bold text-ink-soft">${art('icon-settings', 'size-8')}<span>家庭管理</span></a>
    </nav>
    <nav class="flex flex-col gap-1 border-t border-line pt-5">
      <div class="flex min-h-12 items-center gap-3 px-3">
        <span class="flex size-8 items-center justify-center rounded-full bg-violet/15 text-sm font-black text-violet">周</span>
        <span class="font-bold">周子航</span>
      </div>
      <a class="flex min-h-12 items-center gap-3 rounded-2xl px-3 text-base font-bold text-ink-soft">${art('icon-letter', 'size-8')}<span>消息</span></a>
      <a class="flex min-h-12 items-center gap-3 rounded-2xl px-3 text-base font-bold text-ink-soft">${art('icon-key', 'size-8')}<span>输入解锁码</span></a>
      <a class="flex min-h-12 items-center gap-3 rounded-2xl px-3 text-base font-bold text-ink-soft">${art('icon-family', 'size-8')}<span>加入家庭</span></a>
      <a class="flex min-h-12 items-center gap-3 rounded-2xl bg-tint px-3 text-base font-bold text-ink">${art('icon-settings', 'size-8')}<span>个人设置</span></a>
    </nav>
  </aside>
  <div class="flex min-w-0 flex-1 flex-col">
    <header class="sticky top-0 z-10 flex h-16 items-center gap-3 border-b border-line bg-surface/85 px-4 backdrop-blur sm:px-6 lg:hidden">
      ${art('logo-mark', 'h-[38px] w-auto')}
      <span class="ml-auto rounded-full bg-surface px-3 py-1.5 text-sm font-bold ring-1 ring-line">林悦的家</span>
      <span class="flex size-9 items-center justify-center rounded-full bg-violet/15 text-sm font-black text-violet">周</span>
    </header>
    <main class="flex-1 px-4 pt-4 pb-28 sm:px-6 lg:px-10 lg:pt-20 lg:pb-12">
      <div class="mx-auto flex w-full max-w-3xl flex-col gap-5">
        <header class="flex flex-col gap-1"><h1 class="text-3xl font-black">个人设置</h1></header>
        <section class="rounded-card bg-surface p-6 shadow-card ring-1 ring-line">
          <dl class="divide-y divide-line">
            <div class="py-5 first:pt-0 last:pb-0">
              <dt class="text-sm font-bold text-ink-muted">名字</dt>
              <dd class="mt-1 flex min-h-11 items-center gap-2"><span class="text-base font-bold">周子航</span><span class="inline-flex size-9 items-center justify-center rounded-full text-ink-muted">${pencilSvg}</span></dd>
            </div>
            <div class="py-5 first:pt-0 last:pb-0">
              <dt class="text-sm font-bold text-ink-muted">邮箱</dt>
              <dd class="mt-1"><p class="flex min-h-11 items-center text-base font-bold">zhouzihang@example.com</p></dd>
            </div>
          </dl>
        </section>
        <div class="flex justify-end">
          <button type="button" class="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-surface px-6 text-base font-bold text-ink ring-1 ring-line-strong sm:w-auto">
            ${art('icon-door', 'size-6')}退出登录
          </button>
        </div>
        <div class="border-t border-line pt-4">
          <div class="flex justify-end">
            <button type="button" class="inline-flex min-h-11 items-center justify-center rounded-full px-4 text-sm font-bold text-rose-ink">删除账号</button>
          </div>
        </div>
        <nav aria-label="法律协议" class="flex flex-wrap items-center justify-center gap-x-5 gap-y-2 pt-2 text-xs text-ink-muted sm:justify-end">
          <a href="/legal/terms" class="underline-offset-4 hover:text-ink hover:underline">用户协议</a>
          <a href="/legal/privacy" class="underline-offset-4 hover:text-ink hover:underline">隐私政策</a>
          <a href="/legal/children-privacy" class="underline-offset-4 hover:text-ink hover:underline">儿童个人信息保护规则</a>
        </nav>
      </div>
    </main>
    <nav class="fixed inset-x-0 bottom-0 z-10 grid grid-cols-3 border-t border-line bg-surface lg:hidden">
      <a class="flex min-h-16 flex-col items-center justify-center gap-0.5 text-xs font-bold text-ink-muted">${art('icon-home', 'size-7')}书库</a>
      <a class="flex min-h-16 flex-col items-center justify-center gap-0.5 text-xs font-bold text-ink-muted">${art('icon-child', 'size-7')}孩子</a>
      <a class="flex min-h-16 flex-col items-center justify-center gap-0.5 text-xs font-bold text-ink-muted">${art('icon-settings', 'size-7')}家庭管理</a>
    </nav>
  </div>
  ${dialogHtml}
</div>`;

const deleteDialog = `
<div class="fixed inset-0 z-30 flex items-end justify-center bg-ink/40 p-3 backdrop-blur-xs mouse:items-center">
  <div role="alertdialog" class="w-full max-w-md rounded-sheet bg-surface p-6 shadow-pop ring-1 ring-line">
    <div class="flex flex-col items-center text-center">
      ${art('icon-door', 'size-12')}
      <h2 class="mt-3 text-xl font-black text-ink">删除你的账号？</h2>
      <p class="mt-2 text-sm leading-relaxed text-ink-soft">你会离开「林悦的家」。你在好奇星球上的登录账号和全部数据都会删掉，不能恢复。</p>
    </div>
    <div class="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
      <button type="button" class="inline-flex min-h-11 items-center justify-center rounded-full bg-surface px-5 text-sm font-bold text-ink ring-1 ring-line-strong">取消</button>
      <button type="button" class="inline-flex min-h-11 items-center justify-center rounded-full bg-rose-ink px-5 text-sm font-bold text-white">删除账号</button>
    </div>
  </div>
</div>`;

const pages = [
  { name: 'home-visitor', title: '好奇星球', body: publicLayout(homeBody, { withFiling: false }) },
  { name: 'home-visitor-filing', title: '好奇星球', body: publicLayout(homeBody, { withFiling: true }) },
  {
    name: 'legal-terms',
    title: '用户协议 - 好奇星球',
    body: legalDocPage({
      active: 'terms',
      title: '好奇星球用户协议',
      summary: '欢迎使用「好奇星球」（thinklet）交互式学习平台。注册、登录或使用本服务前，请仔细阅读本协议。',
      sections: [
        {
          heading: '1. 服务内容与适用主体',
          paragraphs: [
            '「好奇星球」是由上海市浦东新区微思星核电子商务工作室（个体工商户）运营的面向 3–18 岁孩子及家长的交互式学习平台，提供互动讲题、练习、学习进度追踪与书本管理功能。',
            '家长账号面向年满 18 周岁、具备完全民事行为能力的监护人开放注册；孩子账号仅由家长在家庭内创建与管理，孩子无法自行注册。',
          ],
        },
        {
          heading: '2. 账号管理与家庭使用规范',
          paragraphs: [
            '您应妥善保管家长登录凭据、家庭码及孩子账号信息。同一家庭内可添加家庭成员与孩子账号，并管理孩子记住的设备。',
            '平台提供的书本免费单元可供家庭免费试学；通过正规站外渠道获得的一次性书本解锁钥匙，一经领取即永久绑定到所选家庭，仅限您自己的家庭内部使用，不得用于商业租借、倒卖、拼团出租号位或向家庭以外人员大规模共享。',
          ],
        },
        {
          heading: '3. 知识产权与违规处理',
          paragraphs: [
            '好奇星球平台上的课程内容、题目、插画、音频、交互组件与软件代码均受著作权法等相关法律保护。未经书面许可，不得复制、抓取、反编译或用于商业用途。',
            '若发现恶意倒卖、出租儿童位、高频异常轮换等违反家庭自用原则的行为，平台有权发出站内使用警告，并在核实后撤销相关书本解锁授权或限制账号使用。',
          ],
        },
        {
          heading: '4. 账号注销与协议变更',
          paragraphs: [
            '您可随时在「个人设置」中删除自己的账号（若仍为家庭管理员，需先交接管理员或删除家庭）。账号删除后，您在身份服务与好奇星球上的账号及个人数据将不可恢复地清除。',
            '我们可能根据法律法规与业务调整更新本协议，并在页面注明最新版本号与生效日期。',
          ],
        },
      ],
    }),
  },
  {
    name: 'legal-privacy',
    title: '隐私政策 - 好奇星球',
    body: legalDocPage({
      active: 'privacy',
      title: '好奇星球隐私政策',
      summary: '我们严格遵守《中华人民共和国个人信息保护法》等法律法规，按「最小必要」原则收集和保护您与家人的信息。',
      sections: [
        {
          heading: '1. 我们收集的信息及用途',
          paragraphs: [
            '家长账号信息：通过身份服务（Logto）注册登录时，我们保存身份标识（issuer 与 sub）、显示名字、邮箱（如有）及协议同意版本与时间；您的登录密码由身份服务安全托管，本站不接触、不保存家长密码。',
            '家庭与学习数据：包括家庭名称、时区、书本获取与解锁授权、孩子的练习对错结果、已观看讲题与学习时长。我们不保存孩子在练习中填写的原始文本或音频，也不在日志中记录姓名、邮箱、家庭码或解锁码明文。',
          ],
        },
        {
          heading: '2. 信息安全与存储保护',
          paragraphs: [
            '全站采用 HTTPS 加密传输；登录会话采用无状态 HttpOnly / Secure / SameSite=Lax Cookie；孩子的昵称、登录账号与设备名称在数据库中以 AES-256-GCM 独立字段加密存储，孩子的密码使用 argon2id 加盐散列保存。',
            '短时限流计数与一次性扫码登录链接存储在缓存中并自动过期，来源 IP 经不可逆 HMAC-SHA256 散列后用于防暴力试探，不保存明文 IP。',
          ],
        },
        {
          heading: '3. 您的权利与数据删除',
          paragraphs: [
            '您可随时在「个人设置」「家庭管理」「孩子」页面查阅、修改或删除相关资料，撤销孩子的记住设备，或彻底删除孩子账号、整个家庭及您本人的家长账号。',
            '账号、家庭或孩子删除时，对应业务数据将立即真删且不可恢复；系统审计表仅保留不含任何姓名、邮箱或昵称的匿名编号记录以满足安全溯源要求。',
          ],
        },
      ],
    }),
  },
  {
    name: 'legal-children-privacy',
    title: '儿童个人信息保护规则 - 好奇星球',
    body: legalDocPage({
      active: 'children',
      title: '好奇星球儿童个人信息保护规则',
      summary: '本规则依据《儿童个人信息网络保护规定》制定，专门说明我们如何保护未满 14 周岁儿童的个人信息。',
      sections: [
        {
          heading: '1. 监护人统一创建与明示同意',
          paragraphs: [
            '好奇星球不开放儿童自行注册。儿童账号必须由其父母或其他监护人在登录家长账号后于家庭内创建，并在添加儿童时显式勾选监护人同意声明。',
            '我们仅为提供个性化学习记录之必需，收集监护人填写的儿童昵称（无需使用真实姓名）和家庭内登录账号，绝不要求收集儿童的身份证号、手机号、学校、家庭住址或人脸照片。',
          ],
        },
        {
          heading: '2. 加密隔离与零第三方广告追踪',
          paragraphs: [
            '儿童的昵称、账号和记住设备名称全部采用高强度字段级加密存储，且儿童登录会话与家长会话严格隔离，儿童端无法访问任何家长管理接口或付费/解锁信息。',
            '好奇星球页面不嵌入任何第三方广告 SDK、第三方统计跟踪脚本或站外社交分享插件，所有字体、音频与课程素材均由本站直接提供。',
          ],
        },
        {
          heading: '3. 监护人的查阅、更正与一键删除权',
          paragraphs: [
            '监护人可随时在家庭的「孩子」页面修改儿童昵称与账号、重设儿童密码、撤销任意已记住设备、撤回书本及学习记录，或一键删除整个儿童账号。',
            '删除儿童账号后，其加密资料、记住设备、已分派书本及全部学习记录将立即永久删除，无法恢复。',
          ],
        },
      ],
    }),
  },
  { name: 'profile', title: '个人设置 - 好奇星球', body: profileShell() },
  { name: 'dialog-delete-account', title: '个人设置 - 好奇星球', viewportOnly: true, body: profileShell(deleteDialog) },
];

const wrapHtml = (title, body, css) => `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${title}</title>
<style>${css}</style>
</head>
<body class="min-h-screen bg-app font-sans text-ink antialiased">${body}</body>
</html>`;

const htmlDir = resolve(__dirname, 'html');
const outDir = resolve(__dirname, 'shots');
mkdirSync(htmlDir, { recursive: true });
mkdirSync(outDir, { recursive: true });

for (const p of pages) {
  writeFileSync(resolve(htmlDir, `${p.name}.html`), wrapHtml(p.title, p.body, ''), 'utf8');
}

const scanner = new Scanner({ sources: [{ base: htmlDir, pattern: '**/*.html', negated: false }] });
const candidates = scanner.scan();
const compiler = await compile(stylesCss, {
  base: resolve(repoRoot, 'apps/web/src'),
  onDependency: () => {},
});
const compiledCss = compiler.build(candidates);

for (const p of pages) {
  writeFileSync(resolve(htmlDir, `${p.name}.html`), wrapHtml(p.title, p.body, compiledCss), 'utf8');
}

const browser = await chromium.launch();
const rendered = [];
for (const p of pages) {
  for (const [size, { viewport, touch }] of Object.entries(SIZES)) {
    const context = await browser.newContext({
      viewport,
      hasTouch: touch,
      deviceScaleFactor: 1,
      locale: 'zh-CN',
    });
    const tab = await context.newPage();
    await tab.goto(pathToFileURL(resolve(htmlDir, `${p.name}.html`)).href);
    await tab.waitForLoadState('networkidle');
    const fullPage = !p.viewportOnly;
    if (fullPage) {
      const height = await tab.evaluate(() => document.documentElement.scrollHeight);
      if (height > viewport.height) await tab.setViewportSize({ width: viewport.width, height });
    }
    const outPath = resolve(outDir, `${p.name}--${size}.png`);
    await tab.screenshot({ path: outPath, fullPage });
    rendered.push(outPath);
    await context.close();
  }
}
await browser.close();
console.log(rendered.join('\n'));
