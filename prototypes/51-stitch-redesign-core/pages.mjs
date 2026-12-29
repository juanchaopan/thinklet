import { icons, iconBadge } from './icons.mjs';
import { avatar, publicLayout, appShell } from './shell.mjs';

export const platformStrip = (align = 'responsive') => `
<ul class="flex flex-wrap items-center justify-center gap-2.5 ${align === 'responsive' ? 'lg:justify-start' : ''}">
  <li class="inline-flex items-center gap-2 rounded-full border border-line bg-surface/90 px-3.5 py-1.5 text-xs font-medium text-ink">
    <span class="size-2 shrink-0 rounded-full bg-mint-ink"></span>
    <span class="text-mint-ink">${icons.globe('size-4')}</span>
    <span>网页版 · 当前</span>
  </li>
  <li class="inline-flex items-center gap-1.5 rounded-full border border-line bg-canvas/80 px-3.5 py-1.5 text-xs font-medium text-ink-muted">
    <span>${icons.apple('size-4')}</span>
    <span>iOS · 即将推出</span>
  </li>
  <li class="inline-flex items-center gap-1.5 rounded-full border border-line bg-canvas/80 px-3.5 py-1.5 text-xs font-medium text-ink-muted">
    <span>${icons.android('size-4')}</span>
    <span>Android · 即将推出</span>
  </li>
</ul>`;

export const homeVisitorPage = (artBase, { withFiling = false, animate = false, overlay = '' } = {}) =>
  publicLayout(
    artBase,
    `<section class="mx-auto my-auto w-full max-w-[1120px] px-6 py-10 md:px-10 md:py-16">
      <div class="grid grid-cols-1 items-center gap-12 lg:grid-cols-12 lg:gap-14">
        <div class="flex ${animate ? 'stagger' : ''} flex-col items-center text-center lg:col-span-6 lg:items-start lg:text-left">
          <h1 class="text-[36px] leading-[1.2] font-bold tracking-[-0.025em] text-ink md:text-[48px]">
            把难懂的课，<br />变成好玩的题
          </h1>
          <p class="mt-6 max-w-lg text-base leading-[1.65] font-normal text-ink-soft">
            用有趣的方式带孩子学习难懂、复杂的课程，教他们解题，帮他们整理思路。
          </p>
          <div class="mt-8 flex w-full flex-col items-center gap-3.5 sm:w-auto sm:flex-row">
            <a class="inline-flex min-h-11 w-full items-center justify-center rounded-full bg-primary px-7 text-sm font-semibold text-white shadow-card sm:w-auto sm:min-w-40">家长登录 / 注册</a>
            <a class="inline-flex min-h-11 w-full items-center justify-center rounded-full border border-line-strong bg-surface px-7 text-sm font-semibold text-ink sm:w-auto sm:min-w-32">孩子登录</a>
          </div>
          <div class="mt-10 ${animate ? 'animate-rise' : ''}">
            ${platformStrip('responsive')}
          </div>
        </div>
        <div class="flex flex-col items-center lg:col-span-6 lg:items-end">
          <div class="flex w-full max-w-[480px] flex-col items-center gap-5">
            <div class="flex items-center gap-2.5 self-start rounded-full border border-line bg-surface px-5 py-2.5 shadow-card lg:ml-6 ${animate ? 'animate-bubble' : ''}">
              <span class="size-2 shrink-0 rounded-full bg-accent/80"></span>
              <p class="text-sm font-medium text-ink">一起把难题想明白吧！</p>
            </div>
            <div class="w-full rounded-[24px] border border-line bg-linear-to-br from-tint/75 via-surface-bright to-surface p-5 shadow-card md:p-7 ${animate ? 'animate-rabbit' : ''}">
              <div class="aspect-4/3 w-full overflow-hidden rounded-[18px] border border-line/70 bg-surface-bright">
                <img alt="" src="${artBase}/rabbit.webp" class="block size-full object-cover select-none" />
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>${overlay}`,
    { withFiling, animateLogo: animate },
  );

export const dialogModal = ({
  title,
  iconName,
  iconTone = 'tint',
  bodyHtml,
  actionsHtml,
  size = 'small',
  touch = false,
  animate = false,
  closable = false,
}) => {
  const widths = { small: 'w-full max-w-sm', medium: 'w-full max-w-md', large: 'w-full max-w-lg' };
  const frameCls = touch
    ? 'fixed inset-0 z-30 flex items-end justify-center px-3 pb-4'
    : 'fixed inset-0 z-30 flex items-center justify-center p-6';
  const panelCls = touch
    ? `relative w-full max-w-sheet rounded-sheet border border-line bg-surface p-6 shadow-pop ${animate ? 'animate-float' : ''}`
    : `relative ${widths[size]} rounded-sheet border border-line bg-surface p-6 shadow-pop ${animate ? 'animate-pop' : ''}`;
  return `
  <div class="${frameCls}">
    <div class="absolute inset-0 bg-ink/40 backdrop-blur-[3px] ${animate ? 'animate-fade' : ''}"></div>
    <div class="${panelCls}">
      <div class="flex items-center gap-3 ${closable ? 'pr-10' : ''}">
        ${iconName ? iconBadge(iconName, iconTone, 'md') : ''}
        <h2 class="text-lg font-semibold tracking-[-0.015em] text-ink">${title}</h2>
      </div>
      ${closable ? `<span class="absolute top-3.5 right-3.5 inline-flex size-11 items-center justify-center rounded-full text-ink-soft">${icons.close()}</span>` : ''}
      ${bodyHtml}
      ${actionsHtml ? `<div class="mt-6 flex flex-col-reverse gap-2.5 sm:flex-row sm:justify-end">${actionsHtml}</div>` : ''}
    </div>
  </div>`;
};

export const legalPage = (artBase, kind) => {
  const docs = {
    terms: {
      title: '好奇星球用户协议',
      summary: '欢迎使用好奇星球（thinklet）。在注册、登录或使用本服务前，请监护人仔细阅读并充分理解本协议的全部内容。',
      sections: [
        {
          h: '一、服务说明与主体',
          p: ['「好奇星球」是由上海市浦东新区微思星核电子商务工作室运营的面向 3–18 岁孩子及家长的交互式学习平台，提供互动讲题、练习、学习进度追踪与书本管理功能。'],
        },
        {
          h: '二、家长账号与家庭管理',
          p: [
            '家长通过第三方身份认证服务完成注册和登录后，可创建家庭或申请加入已有家庭，并作为监护人在家庭中为孩子创建专属学习账号。',
            '孩子账号不支持自行注册，其登录凭证、密码重置与设备管理均由所属家庭的家长统筹负责。',
          ],
        },
        {
          h: '三、免费试学与解锁钥匙',
          p: ['平台书本支持按单元配置免费试学与永久解锁。解锁钥匙一经核对并确认领取，将永久绑定至目标家庭，仅供家庭内部非商业学习使用。'],
        },
      ],
    },
    privacy: {
      title: '好奇星球隐私政策',
      summary: '我们深知个人信息对每个家庭的重要性，将遵循合法、正当、必要和诚信原则保护您与孩子的隐私安全。',
      sections: [
        {
          h: '一、我们收集的信息',
          p: ['当家长注册或登录时，我们仅收集身份标识、昵称与邮箱；孩子账号仅收集监护人填写的昵称、账号名与学习记录，不收集实名证件号或精准定位。'],
        },
        {
          h: '二、数据加密与存储安全',
          p: ['全站采用 HTTPS 加密传输，孩子的个人信息采用独立密钥加密存储，家长密码由身份认证服务托管，本站不接触明文密码。'],
        },
      ],
    },
    children: {
      title: '好奇星球儿童个人信息保护规则',
      summary: '本规则专为保护未满十四周岁儿童的个人信息而制定，作为《好奇星球隐私政策》的特别补充条款。',
      sections: [
        {
          h: '一、监护人知情与明示同意',
          p: ['在家庭内添加孩子账号前，监护人须阅读并明确勾选同意条款；我们会在审计记录中留存同意版本与时间。'],
        },
        {
          h: '二、最小必要与删除权',
          p: ['家长可随时在家庭内修改孩子昵称、撤销孩子已登录设备、撤回书本学习记录或删除孩子账号，相关数据将立即彻底清除。'],
        },
      ],
    },
  };
  const d = docs[kind];
  const tabs = [
    { k: 'terms', label: '用户协议' },
    { k: 'privacy', label: '隐私政策' },
    { k: 'children', label: '儿童个人信息保护规则' },
  ];
  return publicLayout(
    artBase,
    `<article class="mx-auto flex w-full max-w-[768px] flex-col gap-6 px-6 pt-2 pb-14 md:px-10">
      <div>
        <a class="-ml-3 inline-flex min-h-11 items-center gap-1.5 rounded-full px-3 text-sm font-medium text-ink-soft">${icons.back()}返回首页</a>
      </div>
      <nav class="flex flex-wrap gap-2.5">
        ${tabs
          .map((t) =>
            t.k === kind
              ? `<span class="inline-flex min-h-11 items-center rounded-full bg-primary px-5 text-sm font-medium text-white shadow-card">${t.label}</span>`
              : `<span class="inline-flex min-h-11 items-center rounded-full border border-line bg-surface px-5 text-sm font-normal text-ink-soft">${t.label}</span>`,
          )
          .join('')}
      </nav>
      <header class="flex flex-col gap-2">
        <h1 class="text-[30px] leading-[1.3] font-bold tracking-[-0.025em] text-ink md:text-[36px]">${d.title}</h1>
        <div class="flex flex-wrap gap-x-5 gap-y-1 text-xs font-medium text-ink-muted">
          <span>版本 2026-12-26</span>
          <span>生效日期 2026 年 12 月 26 日</span>
        </div>
        <p class="mt-1 max-w-[65ch] text-sm leading-relaxed text-ink-soft">${d.summary}</p>
      </header>
      <div class="rounded-card border border-line bg-surface p-6 shadow-card sm:p-9">
        <div class="flex flex-col gap-7">
          ${d.sections
            .map(
              (s) => `<section class="flex flex-col gap-2.5">
              <h2 class="text-base font-semibold text-ink sm:text-lg">${s.h}</h2>
              ${s.p.map((txt) => `<p class="max-w-[65ch] text-sm leading-[1.8] font-normal text-ink-soft">${txt}</p>`).join('')}
            </section>`,
            )
            .join('')}
          <div class="border-t border-line pt-5 text-sm leading-7 text-ink-muted">
            <p class="text-xs text-ink-muted">运营主体</p>
            <p class="mt-0.5 font-semibold text-ink">上海市浦东新区微思星核电子商务工作室（简称「好奇星球」）</p>
            <p class="mt-1 text-xs text-ink-muted">联系邮箱：<span class="font-medium text-accent">support&#64;thinklet.cn</span></p>
          </div>
        </div>
      </div>
    </article>`,
    { withFiling: false },
  );
};

export const problemCard = (iconName, iconTone, title, text, action, errorNum = '') => `
<div class="relative flex flex-1 items-center justify-center py-10">
  <div class="pointer-events-none absolute inset-0" style="background:radial-gradient(circle at 50% 42%, rgba(255,255,255,0.6), transparent 62%)"></div>
  <section class="relative z-10 w-full max-w-[448px] rounded-card border border-line bg-surface p-8 shadow-card sm:p-10">
    <div class="flex flex-col items-center text-center">
      ${iconBadge(iconName, iconTone, 'lg')}
      <h1 class="mt-5 text-[24px] leading-snug font-semibold tracking-[-0.02em] text-ink">${title}</h1>
      ${text ? `<p class="mt-2.5 text-base leading-relaxed text-ink-soft">${text}</p>` : ''}
      ${errorNum ? `<p class="mt-4 rounded-full border border-line bg-canvas px-3.5 py-1.5 font-mono text-xs text-ink-muted">错误编号 ${errorNum}</p>` : ''}
      <div class="mt-7 w-full">
        <button type="button" class="inline-flex min-h-11 w-full items-center justify-center rounded-full bg-primary px-6 text-sm font-semibold text-white shadow-card">${action}</button>
      </div>
    </div>
  </section>
</div>`;

/** Elegant cloth-textured sample book cover when a book doesn't have custom cover artwork */
const sampleClothCover = (book) => `
<div class="relative flex size-full flex-col justify-between p-4 text-center" style="background:${book.clothBg};">
  <div class="pointer-events-none absolute inset-2.5 rounded border border-white/22"></div>
  <span class="relative text-[10px] font-medium tracking-[0.2em] uppercase" style="color:${book.clothSub}">${book.subjectLabel}</span>
  <div class="relative my-auto px-1">
    <div class="mx-auto mb-2.5 flex size-9 items-center justify-center rounded-full border border-white/25 bg-white/10" style="color:${book.clothInk}">${icons.library('size-4')}</div>
    <p class="text-sm leading-snug font-semibold tracking-wide" style="color:${book.clothInk}">${book.title}</p>
  </div>
  <span class="relative mx-auto block h-px w-8 opacity-45" style="background:${book.clothSub}"></span>
</div>`;

const bookCardHtml = (book, { animateDelay = null } = {}) => `
<article class="relative flex h-full flex-col justify-between gap-3.5 rounded-card border border-line bg-surface p-4 shadow-card ${animateDelay !== null ? 'animate-rise' : ''}" ${animateDelay !== null ? `style="animation-delay:${animateDelay}ms"` : ''}>
  <div class="flex flex-col gap-3">
    <div class="relative aspect-3/4 w-full overflow-hidden rounded-lg shadow-book-sm">
      ${
        book.cover
          ? `<img src="${book.cover}" alt="" class="block size-full object-cover" />`
          : book.clothBg
            ? sampleClothCover(book)
            : `<div class="flex size-full items-center justify-center bg-tint text-accent">${icons.library('aspect-square w-1/3')}</div>`
      }
      ${book.cover || book.clothBg ? `<span class="book-spine-crease pointer-events-none absolute inset-y-0 left-0 w-3"></span>` : ''}
      ${book.retired ? `<span class="absolute top-2 left-2 rounded-full border border-line bg-surface/95 px-2.5 py-0.5 text-xs font-medium text-ink-soft shadow-card">已下架</span>` : ''}
      ${book.removable ? `<span class="absolute top-2 right-2 inline-flex size-8 items-center justify-center rounded-full border border-line bg-surface/95 text-ink-soft shadow-card">${icons.more('size-4')}</span>` : ''}
    </div>
    <div class="flex flex-col gap-1">
      <h3 class="line-clamp-2 text-base leading-[1.4] font-semibold tracking-[-0.01em] text-ink">${book.title}</h3>
      <p class="text-xs leading-[1.5] font-normal text-ink-muted">${book.meta}</p>
      <p class="mt-0.5 line-clamp-2 text-sm leading-[1.55] font-normal text-ink-soft">${book.intro}</p>
    </div>
  </div>
  <div class="flex min-h-11 items-center justify-between border-t border-line pt-2.5">
    ${
      book.acquired
        ? `<span class="inline-flex items-center gap-1 rounded-full bg-mint px-2.5 py-1 text-xs font-medium whitespace-nowrap text-mint-ink">${icons.tick()}已获取</span>
           <span class="-mr-1 inline-flex min-h-11 min-w-11 items-center justify-end">
             <span class="flex items-center -space-x-1.5">
               ${book.readers.map((r) => avatar(r.n, r.c, 'stack')).join('')}
               ${
                 book.readers.length === 0
                   ? `<span class="flex size-7 items-center justify-center rounded-full border border-dashed border-line-strong bg-surface text-ink-muted">${icons.plus('size-3.5')}</span>`
                   : ''
               }
             </span>
           </span>`
        : !book.retired
          ? `<button type="button" class="ml-auto inline-flex min-h-11 items-center justify-center">
               <span class="inline-flex h-9 items-center justify-center rounded-full bg-primary px-4 text-xs font-semibold text-white">获取</span>
             </button>`
          : ''
    }
  </div>
</article>`;

export const libraryPage = (
  artBase,
  books,
  {
    touch = false,
    gradeText = '全部',
    subjectText = '全部',
    scopeText = '书库',
    gradeOpen = false,
    subjectOpen = false,
    scopeOpen = false,
    scopeNarrowed = false,
    end = false,
    empty = false,
    animate = false,
    overlay = '',
  } = {},
) => {
  const pill = (iconKey, label, active, open) => {
    const cls = open
      ? 'border-accent bg-surface text-ink ring-2 ring-accent/20'
      : active
        ? 'border-accent/40 bg-tint text-ink'
        : 'border-line-strong bg-surface text-ink shadow-card';
    return `<button type="button" class="inline-flex min-h-11 items-center gap-2 rounded-full border px-4 text-sm font-medium whitespace-nowrap ${cls}">
      <span class="text-accent">${icons[iconKey]('size-[18px]')}</span>
      <span>${label}</span>
      ${icons.chevron('size-4 text-ink-muted')}
    </button>`;
  };
  const main = `
  <div class="mx-auto flex w-full max-w-[1024px] ${animate ? 'stagger' : ''} flex-col gap-6">
    <section class="flex items-center gap-5 rounded-card border border-line bg-surface px-5 py-4 shadow-card sm:px-6">
      <div class="size-16 shrink-0 overflow-hidden rounded-2xl border border-line bg-tint ${animate ? 'animate-rabbit [animation-delay:120ms]' : ''}">
        <img alt="" src="${artBase}/rabbit-wave.webp" class="block size-full object-cover" />
      </div>
      <div class="flex min-w-0 flex-col gap-0.5">
        <h1 class="text-xl leading-[1.4] font-semibold tracking-[-0.02em] text-ink">欢迎回来，林妈妈</h1>
        <p class="text-sm leading-[1.5] font-normal text-ink-soft">挑几本书，分派给孩子吧。</p>
      </div>
    </section>
    <div class="flex flex-wrap items-center gap-3">
      ${pill('grade', `年级：${gradeText}`, gradeText !== '全部', gradeOpen)}
      ${pill('subject', `学科：${subjectText}`, subjectText !== '全部', subjectOpen)}
      ${pill('scope', `范围：${scopeText}`, scopeNarrowed, scopeOpen)}
    </div>
    ${
      empty
        ? `<div class="flex justify-center pt-4 pb-8">
             <section class="w-full max-w-[540px] rounded-card border border-line bg-surface px-8 py-14 shadow-card">
               <div class="flex flex-col items-center text-center">
                 <span class="mb-5 inline-flex size-16 items-center justify-center rounded-2xl bg-tint text-accent">${icons.seedling('size-8')}</span>
                 <h2 class="text-lg font-semibold tracking-[-0.015em] text-ink">没有符合条件的书</h2>
                 <p class="mt-2 text-sm text-ink-soft">试试调整年级、学科或书架范围</p>
                 <button type="button" class="mt-7 inline-flex min-h-11 items-center justify-center rounded-full bg-primary px-7 text-sm font-semibold text-white shadow-card">清除筛选</button>
               </div>
             </section>
           </div>`
        : `<div class="grid grid-cols-2 gap-4 sm:grid-cols-3 sm:gap-5 lg:grid-cols-4 lg:gap-6">
             ${books.map((b, i) => bookCardHtml(b, { animateDelay: animate ? i * 40 : null })).join('')}
           </div>
           ${
             end
               ? `<p class="py-2 text-center text-sm text-ink-muted">全部的书都在这里了</p>`
               : !touch
                 ? `<div class="flex justify-center pt-1"><button type="button" class="inline-flex min-h-11 min-w-36 items-center justify-center rounded-full border border-line-strong bg-surface px-7 text-sm font-medium text-ink shadow-card">加载更多</button></div>`
                 : ''
           }`
    }
  </div>`;
  return appShell(artBase, main, { activeNav: 'library', animateLogo: animate, overlay });
};

/** Exact Stitch airy bottom-bar progress tile */
const stitchTileFace = (label, count, share, lockedUnit, unacquired) => {
  if (lockedUnit) {
    return `<span class="flex min-h-15 w-full flex-col justify-between gap-2.5 rounded-xl border border-line/70 bg-canvas/50 p-3 text-ink-muted">
      <span class="flex items-center justify-between gap-2 text-xs font-medium">
        <span class="truncate">${label}</span>
        ${icons.lock('size-3.5 shrink-0 text-ink-muted/75')}
      </span>
      <span class="block h-1.5 w-full rounded-full bg-line/65"></span>
    </span>`;
  }
  if (unacquired) {
    return `<span class="flex min-h-15 w-full flex-col justify-between gap-2.5 rounded-xl border border-line/75 bg-canvas/55 p-3 text-ink-muted">
      <span class="truncate text-xs font-medium">${label}</span>
      <span class="block h-1.5 w-full rounded-full bg-line/65"></span>
    </span>`;
  }
  const pct = Math.round(share * 100);
  return `<span class="flex min-h-15 w-full flex-col justify-between gap-2.5 rounded-xl border border-line bg-canvas/70 p-3">
    <span class="truncate text-xs font-medium text-ink">${label}${count ? ` · ${count}` : ''}</span>
    <span class="block h-1.5 w-full overflow-hidden rounded-full ${pct > 0 ? 'bg-mint' : 'bg-line/85'}">
      ${pct > 0 ? `<span class="block h-full rounded-full bg-mint-ink" style="width:${pct}%"></span>` : ''}
    </span>
  </span>`;
};

export const bookDetailPage = (
  artBase,
  coverUrl,
  {
    acquired = true,
    unlocked = false,
    retired = false,
    noChildren = false,
    selectedChild = 'xiaomi',
    readers = [
      { id: 'xiaomi', n: '小', name: '小米', c: 'xiaomi' },
      { id: 'doudou', n: '豆', name: '豆豆', c: 'doudou' },
    ],
    canAdd = true,
    title = '英皇乐理五级精讲',
    grades = '五年级～高三',
    subject = '音乐',
    intro = '《英皇乐理五级精讲》紧扣 ABRSM 五级乐理考纲，将复杂的调号、复合拍号、音程与三和弦拆解为循序渐进的互动讲题与听辨练习。全书共 24 个单元，帮助孩子在理解音乐逻辑的同时，建立扎实的视奏与读谱直觉。',
    progressMode = 'xiaomi',
    overlay = '',
  } = {},
) => {
  const showProgress = acquired && readers.length > 0;
  const units = [
    {
      num: 1,
      title: '节拍与拍号',
      free: true,
      locked: false,
      tiles:
        progressMode === 'xiaomi'
          ? [
              { l: '讲题', c: '', s: 1 },
              { l: '练习 1', c: '4/4', s: 1 },
              { l: '练习 2', c: '2/4', s: 0.5 },
              { l: '练习 3', c: '0/4', s: 0 },
            ]
          : progressMode === 'doudou'
            ? [
                { l: '讲题', c: '', s: 1 },
                { l: '练习 1', c: '3/4', s: 0.75 },
                { l: '练习 2', c: '0/4', s: 0 },
                { l: '练习 3', c: '0/4', s: 0 },
              ]
            : [
                { l: '讲题', c: '', s: 0 },
                { l: '练习 1', c: '0/4', s: 0 },
                { l: '练习 2', c: '0/4', s: 0 },
                { l: '练习 3', c: '0/4', s: 0 },
              ],
    },
    {
      num: 2,
      title: '音阶与调号',
      free: true,
      locked: false,
      tiles: [
        { l: '讲题', c: '', s: progressMode === 'xiaomi' ? 1 : 0 },
        { l: '练习 1', c: '0/4', s: 0 },
        { l: '练习 2', c: '0/4', s: 0 },
        { l: '练习 3', c: '0/4', s: 0 },
      ],
    },
    {
      num: 3,
      title: '音程与三和弦',
      free: false,
      locked: !unlocked,
      tiles: [
        { l: '讲题', c: '', s: 0 },
        { l: '练习 1', c: '0/4', s: 0 },
        { l: '练习 2', c: '0/4', s: 0 },
        { l: '练习 3', c: '0/4', s: 0 },
      ],
    },
    {
      num: 4,
      title: '装饰音与演奏记号',
      free: false,
      locked: !unlocked,
      tiles: [
        { l: '讲题', c: '', s: 0 },
        { l: '练习 1', c: '0/4', s: 0 },
        { l: '练习 2', c: '0/4', s: 0 },
        { l: '练习 3', c: '0/4', s: 0 },
      ],
    },
  ];
  const selectedName = readers.find((r) => r.id === selectedChild)?.name || '';
  const main = `
  <div class="flex flex-col">
    <!-- Exact Stitch luminous warm atmospheric hero band -->
    <section class="relative -mx-4 -mt-5 overflow-hidden bg-linear-to-b from-tint via-surface-bright to-canvas px-4 pt-5 pb-10 sm:-mx-8 sm:px-8 lg:-mx-10 lg:-mt-8 lg:px-10 lg:pt-8 lg:pb-11">
      <div class="pointer-events-none absolute inset-0" style="background:radial-gradient(ellipse at top left, rgba(168,82,22,0.08), transparent 55%)"></div>
      <div class="relative mx-auto max-w-[1024px]">
        <div class="mb-6">
          <a class="-ml-3 inline-flex min-h-11 items-center gap-1.5 rounded-full px-3 text-sm font-medium text-ink-soft">${icons.back()}返回</a>
        </div>
        <div class="flex flex-col items-center gap-7 md:flex-row md:items-end md:gap-10">
          <div class="w-[180px] shrink-0 sm:w-[210px] md:w-[236px]">
            <div class="relative aspect-3/4 overflow-hidden rounded-l-sm rounded-r-xl border border-line/40 shadow-book">
              <img src="${coverUrl}" alt="" class="block size-full object-cover" />
              ${retired ? `<span class="absolute top-2.5 left-2.5 rounded-full border border-line bg-surface/95 px-2.5 py-0.5 text-xs font-medium text-ink-soft shadow-card">已下架</span>` : ''}
              <span class="book-spine-crease pointer-events-none absolute inset-y-0 left-0 w-3.5"></span>
            </div>
          </div>
          <div class="flex min-w-0 flex-1 flex-col items-center text-center md:items-start md:pb-1 md:text-left">
            ${
              retired
                ? `<p class="mb-4 rounded-2xl border border-sun-ink/15 bg-sun px-4 py-2.5 text-sm text-sun-ink">这本书已下架。可以换成 <span class="font-semibold underline underline-offset-2">《思维探险六级》</span></p>`
                : ''
            }
            <div class="mb-3 flex flex-wrap justify-center gap-2 md:justify-start">
              <span class="inline-flex items-center rounded-full border border-line bg-surface px-3 py-1 text-xs font-medium text-ink-soft">${grades}</span>
              <span class="inline-flex items-center rounded-full border border-line bg-surface px-3 py-1 text-xs font-medium text-ink-soft">${subject}</span>
            </div>
            <h1 class="mb-5 text-[30px] leading-[1.2] font-bold tracking-[-0.025em] text-ink md:text-[44px]">${title}</h1>
            ${
              acquired
                ? `<div class="flex flex-wrap items-center justify-center gap-2.5 md:justify-start">
                    <span class="inline-flex min-h-11 items-center gap-1 rounded-full bg-mint px-4 text-xs font-semibold text-mint-ink">${icons.tick()}已获取</span>
                    ${unlocked ? `<span class="inline-flex min-h-11 items-center gap-1 rounded-full bg-mint px-4 text-xs font-semibold text-mint-ink">${icons.tick()}已永久解锁全部单元</span>` : ''}
                    ${
                      noChildren
                        ? `<span class="inline-flex items-center gap-1.5 pl-1"><span class="text-sm text-ink-muted">还没有孩子</span><span class="text-sm font-semibold text-ink underline underline-offset-4">去添加孩子</span></span>`
                        : `${readers
                            .map((r) => {
                              const on = r.id === selectedChild;
                              return `<button type="button" class="inline-flex min-h-11 items-center gap-2 rounded-full py-1.5 pr-4 pl-2 text-sm font-medium ${on ? 'border-2 border-accent bg-tint/80 text-ink' : 'border border-line bg-surface text-ink-soft'}">${avatar(r.n, r.c, 'chip')}<span>${r.name}</span></button>`;
                            })
                            .join('')}
                           ${
                             canAdd && !retired
                               ? readers.length > 0
                                 ? `<button type="button" class="inline-flex size-11 items-center justify-center rounded-full border border-dashed border-line-strong bg-surface/70 text-ink-soft">${icons.plus()}</button>`
                                 : `<button type="button" class="inline-flex min-h-11 items-center gap-2 rounded-full border border-line-strong bg-surface py-1.5 pr-4 pl-2 text-sm font-medium text-ink shadow-card"><span class="flex size-7 items-center justify-center rounded-full border border-dashed border-line-strong text-ink-muted">${icons.plus('size-3.5')}</span><span>选择谁能读</span></button>`
                               : ''
                           }`
                    }
                  </div>`
                : `<div class="w-full sm:w-auto"><button type="button" class="inline-flex min-h-11 w-full items-center justify-center rounded-full bg-primary px-8 text-sm font-semibold text-white shadow-card sm:w-auto sm:min-w-40">获取</button></div>`
            }
          </div>
        </div>
      </div>
    </section>

    <div class="mx-auto w-full max-w-[1024px] space-y-6 md:space-y-8">
      <p class="max-w-[768px] text-base leading-[1.7] font-normal text-ink-soft">${intro}</p>
      ${
        acquired && !unlocked
          ? `<div class="flex flex-col justify-between gap-4 rounded-card border border-line bg-tint p-4 sm:flex-row sm:items-center md:px-6 md:py-4">
               <div class="flex items-start gap-3 sm:items-center">
                 <span class="mt-0.5 text-accent sm:mt-0">${icons.key('size-5')}</span>
                 <p class="text-sm font-medium text-ink">前 2 个单元免费试学，第 3–24 单元需输入解锁码永久解锁全书</p>
               </div>
               <a class="inline-flex min-h-11 shrink-0 items-center justify-center rounded-full bg-primary px-6 text-sm font-semibold text-white">输入解锁码</a>
             </div>`
          : ''
      }
      <section class="space-y-4">
        ${!acquired ? `<p class="text-sm text-ink-muted">获取以后可以预览免费单元的每一道题。</p>` : ''}
        <ol class="space-y-4">
          ${units
            .map(
              (u) => `<li class="flex flex-col justify-between gap-5 rounded-card border border-line bg-surface p-5 shadow-card md:p-6 lg:flex-row lg:items-center ${u.locked ? 'opacity-85' : ''}">
                <div class="shrink-0 lg:w-[252px]">
                  <h3 class="text-base font-semibold tracking-[-0.01em] ${u.locked ? 'text-ink-soft' : 'text-ink'}">第 ${u.num} 单元 · ${u.title}</h3>
                  <div class="mt-1.5">
                    ${
                      u.locked
                        ? `<span class="inline-flex items-center gap-1 rounded-full bg-canvas px-2.5 py-0.5 text-xs font-medium text-ink-muted">${icons.lock('size-3')}需解锁</span>`
                        : `<span class="text-xs font-medium text-mint-ink">${u.free ? '免费试学' : '已解锁'}</span>`
                    }
                  </div>
                </div>
                <ul class="grid flex-1 grid-cols-2 gap-3 sm:grid-cols-4">
                  ${u.tiles.map((t) => `<li>${stitchTileFace(t.l, showProgress ? t.c : '', showProgress ? t.s : 0, u.locked, !acquired)}</li>`).join('')}
                </ul>
              </li>`,
            )
            .join('')}
        </ol>
      </section>
      ${
        acquired
          ? `<div class="flex justify-end border-t border-line pt-4">
               <button type="button" class="inline-flex min-h-11 items-center rounded-full px-4 text-sm font-medium text-rose-ink">${readers.length > 0 ? `不让${selectedName}读这本书` : '从我家的书里移除'}</button>
             </div>`
          : ''
      }
      <footer>
        <p class="text-xs text-ink-muted sm:text-right">音频采样：Salamander Grand Piano（CC BY 3.0）</p>
      </footer>
    </div>
  </div>`;
  return appShell(artBase, main, { activeNav: 'library', overlay });
};
