import { icons } from './icons.mjs';

/* Soft pastel paper avatars matching Stitch's quiet warmth (WCAG AA >= 5.4:1) */
export const AVATAR_TONES = {
  lin: 'bg-av-terracotta-bg text-av-terracotta-ink border-line-strong/80',
  xiaomi: 'bg-av-sapphire-bg text-av-sapphire-ink border-av-sapphire-ink/20',
  doudou: 'bg-av-emerald-bg text-av-emerald-ink border-av-emerald-ink/20',
  lele: 'bg-av-amber-bg text-av-amber-ink border-av-amber-ink/20',
  baba: 'bg-av-plum-bg text-av-plum-ink border-av-plum-ink/20',
};

export const avatar = (initial, colorKey, size = 'regular') => {
  const sizes = {
    stack: 'size-7 text-xs border-2 border-surface',
    mark: 'size-7 text-xs border',
    chip: 'size-7 text-xs border',
    small: 'size-7 text-xs border',
    regular: 'size-9 text-sm border',
    large: 'size-10 text-sm border',
  };
  const tone = AVATAR_TONES[colorKey] || AVATAR_TONES.lin;
  return `<span class="${sizes[size]} ${tone} inline-flex shrink-0 items-center justify-center rounded-full font-semibold">${initial}</span>`;
};

export const siteFooter = ({ withFiling = false } = {}) => `
<footer class="mt-auto border-t border-line bg-surface-bright/70 backdrop-blur-md">
  <div class="mx-auto flex w-full max-w-[1120px] flex-col items-center justify-between gap-x-6 gap-y-0 px-6 py-2.5 text-center text-xs font-medium text-ink-muted md:flex-row md:px-10 md:text-left">
    <nav aria-label="法律协议" class="flex flex-wrap items-center justify-center gap-x-6 gap-y-0">
      <a class="inline-flex min-h-11 items-center text-ink-muted">用户协议</a>
      <a class="inline-flex min-h-11 items-center text-ink-muted">隐私政策</a>
      <a class="inline-flex min-h-11 items-center text-ink-muted">儿童个人信息保护规则</a>
    </nav>
    <div class="flex flex-wrap items-center justify-center gap-x-5 gap-y-0 pb-2 md:justify-end md:pb-0">
      ${
        withFiling
          ? `<span class="inline-flex min-h-11 items-center">沪ICP备2026000001号-1</span>
             <span class="inline-flex min-h-11 items-center gap-1">${icons.shield()}<span>沪公网安备31011502000001号</span></span>`
          : ''
      }
      <span class="inline-flex min-h-7 items-center text-ink-soft md:min-h-11">© 2026 好奇星球</span>
    </div>
  </div>
</footer>`;

export const publicLayout = (artBase, body, { withFiling = false, animateLogo = false } = {}) => `
<div class="flex min-h-screen flex-col">
  <header class="w-full">
    <div class="mx-auto flex max-w-[1120px] items-center justify-between px-6 pt-7 pb-4 md:px-10">
      <span class="inline-flex min-h-11 items-center gap-2.5">
        <img src="${artBase}/logo-mark.webp" alt="好奇星球" class="size-11 shrink-0 object-contain select-none ${animateLogo ? 'animate-planet' : ''}" />
        <span class="text-xl font-semibold tracking-[-0.02em] text-ink">好奇星球</span>
      </span>
    </div>
  </header>
  <main class="flex flex-1 flex-col">${body}</main>
  ${siteFooter({ withFiling })}
</div>`;

export const appShell = (
  artBase,
  mainHtml,
  {
    activeNav = 'library',
    familyName = '乐乐一家',
    pendingAll = 2,
    pendingCurrent = 1,
    unreadMessages = 3,
    hasRequestResult = true,
    animateLogo = false,
    overlay = '',
  } = {},
) => {
  const familyNav = [
    { id: 'library', label: '书库', icon: 'library', count: 0 },
    { id: 'children', label: '孩子', icon: 'children', count: 0 },
    { id: 'family', label: '家庭管理', icon: 'family', count: pendingCurrent },
  ];
  const parentNav = [
    { id: 'messages', label: '消息', icon: 'mail', badge: unreadMessages },
    { id: 'unlock', label: '输入解锁码', icon: 'key' },
    { id: 'join', label: '加入家庭', icon: 'userPlus', dot: hasRequestResult },
    { id: 'profile', label: '个人设置', icon: 'settings' },
  ];
  return `
<div class="min-h-screen lg:flex">
  <aside class="hidden w-[248px] shrink-0 flex-col justify-between border-r border-line bg-canvas p-4 lg:flex">
    <div class="flex flex-col gap-6">
      <div class="flex items-center gap-2.5 px-2 pt-1">
        <img src="${artBase}/logo-mark.webp" alt="好奇星球" class="size-9 shrink-0 object-contain select-none ${animateLogo ? 'animate-planet' : ''}" />
        <span class="text-xl font-semibold tracking-[-0.02em] text-ink">好奇星球</span>
      </div>
      <button type="button" class="flex min-h-11 w-full items-center justify-between rounded-full border border-line bg-surface px-3 py-2 text-left shadow-card">
        <span class="flex min-w-0 items-center gap-2">
          <span class="text-accent">${icons.family('size-[18px]')}</span>
          <span class="truncate text-sm font-medium text-ink">${familyName}</span>
        </span>
        <span class="flex shrink-0 items-center gap-1.5">
          ${pendingAll > 0 ? `<span class="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-badge px-1.5 text-xs font-medium text-white">${pendingAll}</span>` : ''}
          ${icons.chevron('size-4 text-ink-muted')}
        </span>
      </button>
      <nav class="flex flex-col gap-1">
        ${familyNav
          .map((item) => {
            const on = item.id === activeNav;
            return `<a class="flex min-h-11 items-center gap-3 rounded-xl px-3 text-sm ${
              on ? 'bg-tint font-semibold text-ink' : 'font-normal text-ink-soft'
            }">
              <span class="${on ? 'text-accent' : 'text-ink-soft'}">${icons[item.icon]('size-5')}</span>
              <span class="flex-1">${item.label}</span>
              ${item.count > 0 ? `<span class="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-badge px-1.5 text-xs font-medium text-white">${item.count}</span>` : ''}
            </a>`;
          })
          .join('')}
      </nav>
    </div>
    <div class="flex flex-col gap-2 border-t border-line pt-4">
      <div class="flex items-center gap-2.5 px-3 py-1.5">
        ${avatar('林', 'lin', 'small')}
        <span class="text-sm font-medium text-ink">林妈妈</span>
      </div>
      <nav class="flex flex-col gap-0.5">
        ${parentNav
          .map(
            (p) => `<a class="flex min-h-11 items-center gap-3 rounded-xl px-3 text-sm font-normal text-ink-soft">
              <span class="text-ink-soft">${icons[p.icon]('size-5')}</span>
              <span class="flex-1">${p.label}</span>
              ${p.badge ? `<span class="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-rose px-1.5 text-xs font-medium text-rose-ink">${p.badge}</span>` : ''}
              ${p.dot ? `<span class="mr-1 block size-1.5 shrink-0 rounded-full bg-accent"></span>` : ''}
            </a>`,
          )
          .join('')}
      </nav>
    </div>
  </aside>
  <div class="flex min-w-0 flex-1 flex-col">
    <header class="sticky top-0 z-10 flex h-16 items-center gap-3 border-b border-line bg-canvas/90 px-4 backdrop-blur-md sm:px-6 lg:hidden">
      <span class="flex items-center gap-2">
        <img src="${artBase}/logo-mark.webp" alt="好奇星球" class="size-9 shrink-0 object-contain select-none" />
        <span class="text-base font-semibold tracking-tight text-ink">好奇星球</span>
      </span>
      <span class="ml-auto">
        <button type="button" class="flex min-h-11 max-w-44 items-center gap-1.5 rounded-full border border-line bg-surface px-3 text-left shadow-card">
          <span class="truncate text-xs font-medium text-ink">${familyName}</span>
          ${pendingAll > 0 ? `<span class="inline-flex h-4.5 min-w-4.5 items-center justify-center rounded-full bg-badge px-1 text-[11px] font-medium text-white">${pendingAll}</span>` : ''}
          ${icons.chevron('size-4 text-ink-muted')}
        </button>
      </span>
      <span class="relative inline-flex min-h-11 min-w-11 items-center justify-center rounded-full p-1">
        ${avatar('林', 'lin', 'regular')}
        ${unreadMessages > 0 || hasRequestResult ? `<span class="absolute top-1 right-1 size-2.5 rounded-full border-2 border-canvas bg-badge"></span>` : ''}
      </span>
    </header>
    <main class="flex flex-1 flex-col px-4 pt-5 pb-24 sm:px-8 lg:px-10 lg:pt-8 lg:pb-14">${mainHtml}</main>
    <nav class="fixed inset-x-0 bottom-0 z-10 grid grid-cols-3 border-t border-line/70 bg-surface/95 shadow-[0_-4px_20px_rgba(23,33,54,0.04)] backdrop-blur-md lg:hidden">
      ${familyNav
        .map((item) => {
          const on = item.id === activeNav;
          return `<a class="relative flex min-h-16 flex-col items-center justify-center gap-1 text-xs ${on ? 'font-semibold text-ink' : 'font-normal text-ink-muted'}">
            <span class="relative flex h-7 w-12 items-center justify-center rounded-full ${on ? 'bg-tint text-accent' : ''}">
              ${icons[item.icon]('size-5')}
              ${item.count > 0 ? `<span class="absolute -top-1 right-0 inline-flex h-4.5 min-w-4.5 items-center justify-center rounded-full bg-badge px-1 text-[10px] font-medium text-white">${item.count}</span>` : ''}
            </span>
            <span>${item.label}</span>
          </a>`;
        })
        .join('')}
    </nav>
  </div>
</div>
${overlay}`;
};
