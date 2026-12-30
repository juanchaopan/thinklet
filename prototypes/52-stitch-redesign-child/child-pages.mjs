import { icons, iconBadge } from './icons.mjs';

const AVATAR_TONES = {
  xiaomi: 'bg-av-plum-bg text-av-plum-ink border-av-plum-ink/20',
  doudou: 'bg-av-amber-bg text-av-amber-ink border-av-amber-ink/20',
};

const avatar = (initial, key, size = 'regular') => {
  const sizes = {
    bar: 'size-8 text-xs border',
    large: 'size-10 text-sm border',
    profile: 'size-16 text-2xl border',
    greeting: 'size-20 text-3xl border',
    pick: 'size-20 text-3xl border',
  };
  return `<span class="${sizes[size]} ${AVATAR_TONES[key] || AVATAR_TONES.xiaomi} inline-flex shrink-0 items-center justify-center rounded-full font-semibold">${initial}</span>`;
};

const publicHeader = (artBase) => `
<header class="w-full">
  <div class="mx-auto flex max-w-public items-center justify-between px-6 pt-7 pb-4 md:px-10">
    <span class="inline-flex min-h-11 items-center gap-2.5">
      <img src="${artBase}/logo-mark.webp" alt="好奇星球" class="size-10 shrink-0 object-contain" />
      <span class="text-xl font-semibold tracking-heading text-ink">好奇星球</span>
    </span>
  </div>
</header>`;

const siteFooter = () => `
<footer class="mt-auto border-t border-line bg-surface-bright/70 backdrop-blur-md">
  <div class="mx-auto flex w-full max-w-public flex-col items-center justify-between gap-x-6 gap-y-0 px-6 py-2.5 text-center text-xs font-medium text-ink-muted md:flex-row md:px-10 md:text-left">
    <nav class="flex flex-wrap items-center justify-center gap-x-6 gap-y-0">
      <a class="inline-flex min-h-11 items-center text-ink-muted">用户协议</a>
      <a class="inline-flex min-h-11 items-center text-ink-muted">隐私政策</a>
      <a class="inline-flex min-h-11 items-center text-ink-muted">儿童个人信息保护规则</a>
    </nav>
    <div class="flex flex-wrap items-center justify-center gap-x-5 gap-y-0 pb-2 md:justify-end md:pb-0">
      <span class="inline-flex min-h-7 items-center text-ink-soft md:min-h-11">© 2026 好奇星球</span>
    </div>
  </div>
</footer>`;

export const childColumnLayout = (artBase, body, { rabbit = false, overlay = '', wide = false } = {}) => `
<div class="flex min-h-screen flex-col">
  ${publicHeader(artBase)}
  <main class="flex flex-1 flex-col">
    <div class="mx-auto flex w-full ${wide ? 'max-w-[460px]' : 'max-w-[440px]'} flex-1 flex-col items-center justify-center gap-6 px-5 py-8">
      ${
        rabbit
          ? `<div class="size-28 rounded-card border border-line bg-surface p-1.5 shadow-card sm:size-32">
               <img src="${artBase}/rabbit-wave.webp" alt="" class="size-full rounded-[14px] object-cover" />
             </div>`
          : ''
      }
      ${body}
    </div>
  </main>
  ${siteFooter()}
</div>
${overlay}`;

export const childTopBar = (artBase, { name = '小米', key = 'xiaomi', current = false } = {}) => `
<header class="sticky top-0 z-10 border-b border-line bg-canvas/90 backdrop-blur-md">
  <div class="mx-auto flex h-14 max-w-5xl items-center gap-3 px-4 sm:h-16 sm:px-8">
    <span class="inline-flex items-center gap-2.5">
      <img src="${artBase}/logo-mark.webp" alt="好奇星球" class="size-9 shrink-0 object-contain" />
      <span class="text-lg font-semibold tracking-heading text-ink sm:text-xl">好奇星球</span>
    </span>
    <a class="ml-auto inline-flex min-h-11 min-w-11 items-center justify-center gap-2.5 rounded-full p-1 shadow-pill lg:py-1 lg:pr-3.5 lg:pl-1.5 ${
      current
        ? 'border-2 border-accent bg-tint text-ink lg:border'
        : 'border border-line bg-surface text-ink'
    }">
      ${avatar(name[0], key, 'bar')}
      <span class="hidden text-sm font-medium lg:inline">${name}</span>
    </a>
  </div>
</header>`;

const codeBoxes = (chars = ['', '', '', '', '', ''], { focused = 0 } = {}) => `
<div class="grid grid-cols-6 gap-2">
  ${chars
    .map((ch, i) => {
      const cls =
        i === focused && !ch
          ? 'border-accent bg-surface ring-1 ring-accent'
          : ch
            ? 'border-line-strong bg-surface'
            : 'border-line-strong bg-surface';
      return `<span class="flex h-12 w-full items-center justify-center rounded-xl border font-mono text-base font-semibold text-ink ${cls}">${ch}</span>`;
    })
    .join('')}
</div>`;

const textInput = (value = '', { password = false, error = '', hint = '', placeholder = '' } = {}) => `
<div>
  <div class="relative">
    <div class="flex h-12 w-full items-center rounded-xl border bg-surface px-4 text-base ${
      value ? 'text-ink' : 'text-ink-muted/60'
    } ${
      password ? 'pr-12' : ''
    } ${error ? 'border-rose-ink ring-1 ring-rose-ink' : 'border-line-strong'}">${value ? (password ? '••••••••' : value) : placeholder}</div>
    ${
      password
        ? `<span class="absolute inset-y-0 right-1 flex items-center text-ink-muted">
             <span class="inline-flex size-10 items-center justify-center rounded-full">${icons.eye('size-5')}</span>
           </span>`
        : ''
    }
  </div>
  ${
    error
      ? `<p class="mt-2 text-xs font-semibold text-rose-ink">${error}</p>`
      : hint
        ? `<p class="mt-1.5 text-xs text-ink-muted">${hint}</p>`
        : ''
  }
</div>`;

const checkbox = (label, checked = false) => `
<div class="flex min-h-11 items-center gap-2.5 py-1">
  <span class="flex size-5 shrink-0 items-center justify-center rounded border ${
    checked ? 'border-accent bg-accent text-white' : 'border-line-strong bg-surface'
  }">${checked ? icons.check('size-3.5') : ''}</span>
  <span class="text-sm text-ink-soft">${label}</span>
</div>`;

const cardBackBtn = () => `
<span class="absolute top-4 left-4">
  <span class="inline-flex min-h-11 items-center gap-1 rounded-full pr-3 pl-2 text-sm font-medium text-ink-soft">${icons.back('size-4')}返回</span>
</span>`;

const modalOverlay = (touch, content) =>
  touch
    ? `<div class="fixed inset-0 z-30 flex items-end justify-center bg-ink/40 px-3 pb-3 backdrop-blur-scrim">
         <div class="w-full max-w-sheet rounded-sheet border border-line bg-surface p-6 shadow-pop">${content}</div>
       </div>`
    : `<div class="fixed inset-0 z-30 flex items-center justify-center bg-ink/40 p-6 backdrop-blur-scrim">
         <div class="w-full max-w-md rounded-sheet border border-line bg-surface p-7 shadow-pop">${content}</div>
       </div>`;

export const childLoginFormPage = (
  artBase,
  {
    chars = ['', '', '', '', '', ''],
    account = '',
    canGoBack = false,
    relogin = false,
    refusal = '',
    remember = false,
    overlay = '',
  } = {},
) => {
  const card = `
  <section class="relative w-full rounded-card border border-line bg-surface p-6 shadow-card sm:p-10">
    ${canGoBack ? cardBackBtn() : ''}
    <h1 class="text-center text-xl font-semibold tracking-heading text-ink">孩子登录</h1>
    ${
      relogin
        ? `<div class="mt-5 flex items-center gap-3 rounded-xl border border-line bg-tint px-4 py-3">
             ${avatar('小', 'xiaomi', 'large')}
             <p class="text-sm font-medium text-ink">这台设备需要重新输入密码</p>
           </div>`
        : ''
    }
    <div class="mt-6 flex flex-col gap-5">
      <div>
        <p class="mb-2 text-sm font-medium text-ink-soft">家庭码</p>
        ${codeBoxes(chars, { focused: relogin ? -1 : 0 })}
      </div>
      <div>
        <p class="mb-2 text-sm font-medium text-ink-soft">账号</p>
        ${textInput(account, { placeholder: '请输入孩子账号' })}
      </div>
      <div>
        <p class="mb-2 text-sm font-medium text-ink-soft">密码</p>
        ${textInput('', { password: true, placeholder: '请输入密码' })}
        <div class="mt-1.5 flex justify-end">
          <span class="inline-flex min-h-9 items-center px-1 text-sm font-medium text-accent md:text-xs md:text-ink-muted">忘记密码</span>
        </div>
      </div>
    </div>
    <div class="mt-1">${checkbox('在这台设备上记住我', remember)}</div>
    ${refusal ? `<p class="mt-2 text-sm font-semibold text-rose-ink">${refusal}</p>` : ''}
    <div class="mt-5 flex min-h-12 w-full items-center justify-center rounded-full bg-primary text-base font-semibold text-white">登录</div>
  </section>
  <div class="flex flex-col items-center gap-1 text-center">
    <p class="text-sm text-ink-muted">还没有账号？请家长在「孩子」里添加。</p>
    <span class="inline-flex min-h-11 items-center px-3 text-sm font-medium text-ink">回到首页</span>
  </div>`;
  return childColumnLayout(artBase, card, { rabbit: true, overlay });
};

export const childLoginRememberedPage = (artBase) => {
  const card = `
  <section class="relative w-full rounded-card border border-line bg-surface p-6 shadow-card sm:p-8">
    <h1 class="text-center text-xl font-semibold tracking-heading text-ink">点你的头像登录</h1>
    <ul class="mt-6 grid grid-cols-2 gap-4">
      <li class="flex flex-col items-center justify-center gap-2.5 rounded-xl border border-line bg-surface p-6 shadow-card">
        ${avatar('小', 'xiaomi', 'pick')}
        <span class="text-base font-semibold text-ink">小米</span>
      </li>
      <li class="flex flex-col items-center justify-center gap-2.5 rounded-xl border border-line bg-surface p-6 shadow-card">
        ${avatar('豆', 'doudou', 'pick')}
        <span class="text-base font-semibold text-ink">豆豆</span>
      </li>
    </ul>
    <div class="mt-6 flex min-h-11 w-full items-center justify-center rounded-full border border-line-strong bg-surface text-sm font-medium text-ink">用账号登录</div>
  </section>
  <div><span class="inline-flex min-h-11 items-center px-3 text-sm font-medium text-ink-soft">回到首页</span></div>`;
  return childColumnLayout(artBase, card, { rabbit: true });
};

export const forgotPasswordOverlay = (touch) =>
  modalOverlay(
    touch,
    `<div class="flex items-center gap-3">
       ${iconBadge('key', 'tint', 'md')}
       <h2 class="text-xl font-bold tracking-subhead text-ink">忘记密码了？</h2>
     </div>
     <p class="mt-3 text-sm leading-editorial text-ink-soft">请家长在「孩子」里点「重设密码」。之后 48 小时内用账号登录，或者扫家长给的二维码，就能设一个新密码。</p>
     <div class="mt-6 flex flex-col gap-2.5 sm:flex-row sm:justify-end">
       <span class="inline-flex min-h-11 w-full items-center justify-center rounded-full bg-primary px-6 text-sm font-semibold text-white sm:w-auto">知道了</span>
     </div>`,
  );

export const greetingCardPage = (
  artBase,
  {
    name = '小米',
    key = 'xiaomi',
    line = '先设一个密码，以后登录要用。',
    action = '设好了，进入',
    canGoBack = false,
    rabbit = false,
    showFooterHint = false,
    mode = 'set-password',
    error = '',
    remember = true,
  } = {},
) => {
  const fields =
    mode === 'set-password'
      ? `<div class="mt-7 flex flex-col gap-5">
           <div>
             <p class="mb-2 text-sm font-medium text-ink">密码</p>
             ${textInput(error ? 'xm2019abc' : '', { password: true, hint: '6–32 个字符', placeholder: '请输入密码' })}
           </div>
           <div>
             <p class="mb-2 text-sm font-medium text-ink">再输一遍</p>
             ${textInput('', { password: true, error, placeholder: '请再次输入密码' })}
           </div>
         </div>`
      : `<div class="mt-7">
           <p class="mb-2 text-sm font-medium text-ink">密码</p>
           ${textInput('', { password: true, error, placeholder: '请输入密码' })}
         </div>`;

  const card = `
  <section class="relative w-full rounded-3xl border border-line bg-surface p-6 shadow-card sm:p-10">
    ${canGoBack ? cardBackBtn() : ''}
    <div class="flex flex-col items-center text-center">
      ${avatar(name[0], key, 'greeting')}
      <h1 class="mt-4 text-2xl font-semibold tracking-heading text-ink sm:text-3xl">你好，${name}！</h1>
      <p class="mt-1.5 text-sm text-ink-soft sm:text-base">${line}</p>
    </div>
    ${fields}
    <div class="mt-4">${checkbox('在这台设备上记住我', remember)}</div>
    <div class="mt-5 flex min-h-12 w-full items-center justify-center rounded-full bg-primary text-base font-semibold text-white">${action}</div>
  </section>
  ${
    showFooterHint
      ? `<div class="flex flex-col items-center gap-1 text-center">
           <p class="text-sm text-ink-muted">还没有账号？请家长在「孩子」里添加。</p>
           <span class="inline-flex min-h-11 items-center px-3 text-sm font-medium text-ink">回到首页</span>
         </div>`
      : ''
  }`;
  return childColumnLayout(artBase, card, { rabbit, wide: true });
};

export const qrInvalidPage = (artBase) => {
  const card = `
  <section class="relative w-full rounded-card border border-line bg-surface p-7 shadow-card sm:p-10">
    <div class="flex flex-col items-center text-center">
      <h1 class="text-xl font-semibold tracking-heading text-ink sm:text-2xl">这个二维码已经失效了</h1>
      <p class="mt-2.5 text-sm leading-editorial text-ink-soft sm:text-base">请家长重新给你一个二维码。</p>
      <span class="mt-6 flex min-h-12 w-full items-center justify-center rounded-full bg-primary text-base font-semibold text-white">去登录页</span>
    </div>
  </section>`;
  return childColumnLayout(artBase, card, { rabbit: true });
};

const bookCard = (book) => `
<article class="flex flex-col md:overflow-hidden md:rounded-card md:border md:border-line md:bg-surface md:p-4 md:shadow-card">
  <div class="relative aspect-3/4 w-full overflow-hidden rounded-2xl border border-line/70 shadow-card md:rounded-xl md:border-line md:shadow-book-sm">
    ${
      book.cover
        ? `<img src="${book.cover}" alt="" class="size-full object-cover" />`
        : `<div class="flex size-full items-center justify-center bg-tint text-accent">${icons.library('size-10')}</div>`
    }
    <span class="pointer-events-none absolute inset-y-0 left-0 w-2.5 book-spine-crease"></span>
    ${
      book.retired
        ? `<span class="absolute top-2.5 left-2.5 rounded-full border border-line bg-sun px-2.5 py-0.5 text-xs font-medium text-sun-ink shadow-sm">已下架</span>`
        : ''
    }
    ${
      book.isNew
        ? `<span class="absolute top-2.5 right-2.5 rounded-full bg-badge px-2.5 py-0.5 text-xs font-semibold text-white shadow-sm">新</span>`
        : ''
    }
  </div>
  <div class="flex flex-1 flex-col pt-2.5 md:pt-3.5">
    <h3 class="line-clamp-2 text-base leading-card-title font-semibold text-ink">${book.title}</h3>
    <p class="mt-0.5 text-xs font-medium text-ink-muted md:mt-1">${book.meta}</p>
    <p class="mt-2 hidden line-clamp-2 text-sm leading-card-body text-ink-soft md:block">${book.intro}</p>
  </div>
</article>`;

export const childHomePage = (artBase, books = [], { newCount = 3 } = {}) => `
<div class="flex min-h-screen flex-col">
  ${childTopBar(artBase)}
  <main class="flex-1 px-4 py-5 sm:px-8 sm:py-10">
    <div class="mx-auto flex max-w-5xl flex-col gap-6 md:gap-10">
      <section class="flex items-center justify-between gap-4 rounded-card border border-line bg-surface p-4 shadow-card sm:gap-8 sm:p-7 md:p-10">
        <div class="min-w-0 flex-1">
          <p class="text-sm font-medium text-ink-muted md:text-base md:text-ink-soft">你好，小米！</p>
          <h1 class="mt-1.5 text-xl leading-snug font-bold tracking-heading text-ink sm:text-3xl md:mt-2 md:text-4xl md:leading-tight">
            <span class="whitespace-nowrap">我是小兔老师，</span><br /><span class="whitespace-nowrap">今天也一起学习吧！</span>
          </h1>
        </div>
        <div class="size-[88px] shrink-0 overflow-hidden rounded-xl border border-line bg-tint sm:size-36 md:size-44 md:rounded-card">
          <img src="${artBase}/rabbit-wave.webp" alt="" class="size-full object-cover" />
        </div>
      </section>
      ${
        books.length > 0
          ? `<section class="flex flex-col gap-4 md:gap-6">
               <h2 class="flex items-center gap-2.5 text-xl font-bold tracking-heading text-ink md:text-3xl md:font-semibold">
                 我的书
                 ${newCount > 0 ? `<span class="inline-flex h-6 min-w-6 items-center justify-center rounded-full bg-badge px-2 text-xs font-semibold text-white">${newCount}</span>` : ''}
               </h2>
               <div class="grid grid-cols-2 gap-4 md:grid-cols-3 md:gap-6 lg:grid-cols-4">
                 ${books.map(bookCard).join('')}
               </div>
             </section>`
          : `<section class="mx-auto mt-4 flex w-full max-w-[560px] flex-col items-center rounded-card border border-line bg-surface px-6 py-12 text-center shadow-card md:mt-6 md:py-14">
               <span class="mb-6 flex size-16 items-center justify-center rounded-2xl border border-line bg-tint text-accent">${icons.seedling('size-7')}</span>
               <h2 class="text-xl font-semibold tracking-subhead text-ink">还没有书</h2>
               <p class="mt-2 max-w-sm text-base leading-editorial text-ink-muted">家长给你分派书以后，会出现在这里。</p>
             </section>`
      }
    </div>
  </main>
</div>`;

const unitRow = (unit) => `
<li class="flex flex-col justify-between gap-5 rounded-card border border-line bg-surface p-5 shadow-card md:p-8 lg:flex-row lg:items-center">
  <div class="shrink-0 lg:w-64">
    <h3 class="text-xl leading-snug font-semibold tracking-heading text-ink">第 ${unit.number} 单元 · ${unit.title}</h3>
    ${
      unit.locked
        ? `<div class="mt-2"><span class="inline-flex items-center gap-1 rounded-full border border-line bg-surface-container px-2.5 py-0.5 text-xs font-medium text-ink-muted">${icons.lock('size-3.5')}需家长解锁</span></div>`
        : ''
    }
  </div>
  <ul class="grid flex-1 grid-cols-2 gap-3 sm:grid-cols-4">
    ${unit.tiles
      .map((tile) =>
        unit.locked
          ? `<li>
               <span class="flex min-h-[76px] w-full items-center justify-between gap-2 rounded-xl border border-line/80 bg-canvas/70 p-3.5 text-ink-muted">
                 <span class="truncate text-base font-semibold">${tile.label}</span>
                 ${icons.lock('size-4 text-ink-muted/80')}
               </span>
             </li>`
          : `<li>
               <span class="flex min-h-[76px] w-full flex-col justify-between gap-3 rounded-xl border border-line bg-canvas p-3.5">
                 <span class="truncate text-base font-semibold text-ink">${tile.label}${
                   tile.count ? ` <span class="tabular-nums">· ${tile.count}</span>` : ''
                 }</span>
                 <span class="block h-1 w-full overflow-hidden rounded-full bg-line">
                   ${tile.pct > 0 ? `<span class="block h-full rounded-full bg-mint-ink" style="width:${tile.pct}%"></span>` : ''}
                 </span>
               </span>
             </li>`,
      )
      .join('')}
  </ul>
</li>`;

export const partCardOverlay = (touch) => {
  const chips = [
    { tag: '(a)', cls: 'bg-mint border border-mint-ink text-mint-ink', icon: icons.check('size-5') },
    { tag: '(b)', cls: 'bg-rose border border-rose-ink text-rose-ink', icon: icons.cross('size-5') },
    { tag: '(c)', cls: 'bg-surface border border-line-strong text-ink', icon: '' },
  ];
  const inner = `
    <div class="flex items-center justify-between gap-3">
      <h2 class="text-xl font-semibold tracking-heading text-ink">练习 2 · 基础节拍</h2>
      <span class="inline-flex size-9 shrink-0 items-center justify-center rounded-full bg-canvas text-ink-soft">${icons.close('size-4')}</span>
    </div>
    <div class="mt-4 grid grid-cols-3 gap-3">
      ${chips
        .map(
          (c) => `<div class="flex aspect-square flex-col items-center justify-center gap-1.5 rounded-xl p-2 ${c.cls}">
                    ${c.icon ? `<span class="inline-flex size-5 items-center justify-center">${c.icon}</span>` : ''}
                    <span class="text-base font-bold">${c.tag}</span>
                  </div>`,
        )
        .join('')}
    </div>`;
  return touch
    ? `<div class="fixed inset-0 z-30 flex items-end justify-center bg-ink/35 px-3.5 pb-3.5 backdrop-blur-sm">
         <div class="w-full max-w-md rounded-sheet border border-line bg-surface p-6 shadow-pop">${inner}</div>
       </div>`
    : `<div class="fixed inset-0 z-30 flex items-center justify-center bg-ink/35 p-6 backdrop-blur-sm">
         <div class="w-full max-w-[384px] rounded-sheet border border-line bg-surface p-6 shadow-pop">${inner}</div>
       </div>`;
};

export const bookGoneOverlay = (touch) =>
  modalOverlay(
    touch,
    `<div class="flex items-center gap-3">
       ${iconBadge('search', 'tint', 'md')}
       <h2 class="text-xl font-bold tracking-subhead text-ink">这本书不在你的书里了</h2>
     </div>
     <div class="mt-6 flex flex-col gap-2.5 sm:flex-row sm:justify-end">
       <span class="inline-flex min-h-11 w-full items-center justify-center rounded-full bg-primary px-6 text-sm font-semibold text-white sm:w-auto">知道了</span>
     </div>`,
  );

export const childBookPage = (artBase, coverUrl, units, { overlay = '' } = {}) => `
<div class="flex min-h-screen flex-col">
  ${childTopBar(artBase)}
  <main class="flex-1 px-4 pt-5 pb-12 sm:px-8 lg:px-10 lg:pt-8 lg:pb-14">
    <div class="flex flex-col">
      <section class="relative -mx-4 -mt-5 overflow-hidden px-4 pt-5 pb-10 sm:-mx-8 sm:px-8 lg:-mx-10 lg:-mt-8 lg:px-10 lg:pt-6 lg:pb-10">
        <div class="pointer-events-none absolute inset-0 bg-linear-to-b from-tint via-surface-bright to-canvas">
          <div class="size-full bg-book-glow"></div>
        </div>
        <div class="relative mx-auto max-w-5xl">
          <div class="mb-6">
            <span class="-ml-3 inline-flex min-h-11 items-center gap-1.5 rounded-full px-3 text-sm font-medium text-ink-soft">${icons.back('size-4')}返回</span>
          </div>
          <div class="flex flex-col items-center gap-6 sm:flex-row sm:items-end md:gap-10">
            <div class="relative w-40 shrink-0 overflow-hidden rounded-l-sm rounded-r-xl border border-line-strong/60 shadow-book sm:w-48 md:w-52">
              <img src="${coverUrl}" alt="" class="aspect-3/4 w-full object-cover" />
              <span class="pointer-events-none absolute inset-y-0 left-0 w-3.5 book-spine-crease"></span>
            </div>
            <div class="flex min-w-0 flex-1 flex-col items-center text-center sm:items-start sm:pb-1 sm:text-left">
              <div class="mb-2.5 flex flex-wrap justify-center gap-2 sm:justify-start">
                <span class="inline-flex items-center rounded-full border border-line bg-surface px-3 py-1 text-xs font-medium text-ink-soft">四年级～初二</span>
                <span class="inline-flex items-center rounded-full bg-sun px-3 py-1 text-xs font-medium text-sun-ink">音乐</span>
              </div>
              <h1 class="text-3xl leading-display font-bold tracking-tight text-ink md:text-5xl md:leading-display">英皇乐理五级精讲</h1>
            </div>
          </div>
        </div>
      </section>
      <section class="mx-auto w-full max-w-5xl">
        <ol class="flex flex-col gap-5">
          ${units.map(unitRow).join('')}
        </ol>
      </section>
    </div>
  </main>
</div>
${overlay}`;

export const editNicknameSheet = (value, { error = '' } = {}) =>
  modalOverlay(
    true,
    `<h2 class="text-xl font-semibold tracking-heading text-ink">改昵称</h2>
     <div class="mt-5">
       ${textInput(value, { error })}
     </div>
     <div class="mt-6 flex flex-col gap-2.5 sm:flex-row sm:justify-end">
       <span class="inline-flex min-h-11 w-full items-center justify-center rounded-full bg-primary px-6 text-sm font-semibold text-white sm:order-2 sm:w-auto">保存</span>
       <span class="inline-flex min-h-11 w-full items-center justify-center rounded-full border border-line-strong bg-surface px-6 text-sm font-semibold text-ink sm:order-1 sm:w-auto">取消</span>
     </div>`,
  );

export const childProfilePage = (artBase, { editing = false, error = '', touch = false } = {}) => {
  const inlineEdit = editing && !touch;
  const overlay = editing && touch ? editNicknameSheet(error ? '' : '小米', { error }) : '';
  return `
<div class="flex min-h-screen flex-col">
  ${childTopBar(artBase, { current: true })}
  <main class="flex-1 px-6 py-8 md:py-14">
    <div class="mx-auto flex w-full max-w-3xl flex-col">
      <div class="mb-5">
        <span class="-ml-3 inline-flex min-h-11 items-center gap-1.5 rounded-full px-3 text-sm font-medium text-ink-soft">${icons.back('size-4')}返回</span>
      </div>
      <h1 class="mb-7 text-3xl font-bold tracking-heading text-ink md:mb-10 md:text-4xl">个人设置</h1>
      <section class="overflow-hidden rounded-card border border-line bg-surface shadow-card">
        <div class="flex items-center gap-4 p-6 md:gap-5 md:p-8">
          ${avatar('小', 'xiaomi', 'profile')}
          <div class="min-w-0 flex-1">
            <div class="flex flex-wrap items-center gap-x-2.5 gap-y-1.5 md:flex-col md:items-start">
              <p class="truncate text-xl font-semibold tracking-heading text-ink">小米</p>
              <span class="inline-flex items-center rounded-full border border-line bg-tint px-3 py-0.5 text-xs font-medium text-accent">林悦的家</span>
            </div>
            <p class="mt-0.5 text-sm text-ink-muted md:hidden">孩子端账号</p>
          </div>
        </div>
        <div class="h-px w-full bg-line"></div>
        <dl class="divide-y divide-line">
          <div class="flex min-h-[60px] items-center justify-between gap-4 px-6 py-3.5 md:px-8 md:py-5">
            <dt class="shrink-0 text-sm text-ink-muted md:w-24">昵称</dt>
            <dd class="min-w-0 md:flex-1">
              ${
                inlineEdit
                  ? `<div class="flex flex-col gap-3 sm:flex-row ${error ? 'sm:items-start' : 'sm:items-center'}">
                       <div class="flex-1 sm:max-w-[260px]">${textInput(error ? '' : '小米', { error })}</div>
                       <div class="flex gap-2 ${error ? 'sm:mt-0.5' : ''}">
                         <span class="inline-flex min-h-11 flex-1 items-center justify-center rounded-full border border-line-strong bg-surface px-4 text-sm font-medium text-ink-soft sm:flex-none">取消</span>
                         <span class="inline-flex min-h-11 flex-1 items-center justify-center rounded-full bg-primary px-5 text-sm font-semibold text-white sm:flex-none">保存</span>
                       </div>
                     </div>`
                  : `<div class="flex items-center justify-between gap-2 md:w-full">
                       <p class="text-base font-medium text-ink">小米</p>
                       <span class="-mr-2 inline-flex size-11 items-center justify-center rounded-full text-ink-soft md:mr-0">${icons.pencil('size-4')}</span>
                     </div>`
              }
            </dd>
          </div>
          <div class="flex min-h-[60px] items-center justify-between gap-4 px-6 py-3.5 md:px-8 md:py-5">
            <dt class="shrink-0 text-sm text-ink-muted md:w-24">账号</dt>
            <dd class="md:flex-1">
              <span class="inline-flex items-center rounded-lg border border-line bg-canvas px-2.5 py-1 font-mono text-sm text-ink-soft md:border-0 md:bg-transparent md:p-0">xiaomi</span>
            </dd>
          </div>
          <div class="flex min-h-[60px] items-center justify-between gap-4 px-6 py-3.5 md:px-8 md:py-5">
            <dt class="shrink-0 text-sm text-ink-muted md:w-24">家庭</dt>
            <dd class="md:flex-1">
              <p class="text-base font-medium text-ink">林悦的家</p>
            </dd>
          </div>
        </dl>
      </section>
      <div class="mt-6 flex justify-end">
        <span class="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-full border border-line-strong bg-surface px-6 text-sm font-medium text-ink shadow-card sm:w-auto">
          ${icons.logout('size-4 text-ink-soft')}退出登录
        </span>
      </div>
    </div>
  </main>
</div>
${overlay}`;
};
