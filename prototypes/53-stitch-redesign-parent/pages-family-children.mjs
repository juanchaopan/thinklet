import { iconBadge, icons, sampleQrSvg } from './icons.mjs';
import { appShell, avatar, confirmOverlay, dialogOverlay } from './shell.mjs';

export function familyPage(
  artBase,
  viewport,
  {
    admin = true,
    withRequests = false,
    editName = false,
    editTimezone = false,
    tzPicker = false,
    tzHint = false,
    memberMenu = false,
    overlayKind = null,
  } = {},
) {
  const isTouch = viewport !== 'desktop';
  const familyName = admin ? '林悦的家' : '爷爷奶奶的家';

  const nameRow =
    editName && !isTouch
      ? `<div class="flex flex-wrap items-center gap-2.5">
          <input type="text" readonly value="${familyName}" class="h-11 w-64 rounded-xl border border-accent bg-surface px-3.5 text-sm font-medium text-ink" />
          <button type="button" class="inline-flex h-11 items-center justify-center rounded-full border border-line-strong bg-surface px-4 text-sm font-semibold text-ink">取消</button>
          <button type="button" class="inline-flex h-11 items-center justify-center rounded-full bg-primary px-5 text-sm font-semibold text-white">保存</button>
        </div>`
      : `<div class="flex items-center justify-between gap-3">
          <span class="text-base font-semibold text-ink">${familyName}</span>
          ${
            admin
              ? `<button type="button" class="inline-flex size-11 items-center justify-center rounded-full text-ink-soft">${icons.pencil('size-4')}</button>`
              : ''
          }
        </div>`;

  const tzRow = editTimezone
    ? `<div class="flex flex-wrap items-center gap-2.5">
        <button type="button" class="flex h-11 min-w-60 items-center justify-between gap-3 rounded-xl border border-accent bg-surface px-3.5 text-sm font-medium text-ink">
          <span>Asia/Shanghai（UTC+08:00）</span>
          ${icons.chevron('size-4 text-ink-muted')}
        </button>
        <button type="button" class="inline-flex h-11 items-center justify-center rounded-full border border-line-strong bg-surface px-4 text-sm font-semibold text-ink">取消</button>
        <button type="button" class="inline-flex h-11 items-center justify-center rounded-full bg-primary px-5 text-sm font-semibold text-white">保存</button>
      </div>`
    : `<div class="flex items-center justify-between gap-3">
        <span class="text-sm font-medium text-ink sm:text-base">Asia/Shanghai（UTC+08:00）</span>
        ${
          admin
            ? `<button type="button" class="inline-flex size-11 items-center justify-center rounded-full text-ink-soft">${icons.pencil('size-4')}</button>`
            : ''
        }
      </div>`;

  const tzHintBar = tzHint
    ? `<div class="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-sun px-4 py-2.5 text-xs sm:text-sm">
        <span class="flex items-center gap-2 font-medium text-sun-ink">
          ${icons.pin('size-4')}当前位置：Asia/Tokyo（UTC+09:00）
        </span>
        <button type="button" class="font-semibold text-accent">改成这个</button>
      </div>`
    : '';

  const requestsCard = withRequests
    ? `<section class="rounded-card border border-line bg-surface p-5 shadow-card sm:p-6">
        <div class="flex items-center gap-2">
          <h2 class="text-base font-semibold text-ink">等你处理</h2>
          <span class="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-badge px-1.5 text-xs font-medium text-white">1</span>
        </div>
        <ul class="mt-4 divide-y divide-line">
          <li class="flex flex-col gap-3 rounded-2xl border border-line bg-surface-bright p-4 sm:flex-row sm:items-center sm:justify-between sm:rounded-none sm:border-0 sm:bg-transparent sm:p-0 sm:pt-3">
            <div class="flex items-center gap-3.5">
              ${avatar('王', 'wang', 'medium')}
              <div class="min-w-0">
                <p class="text-sm font-semibold text-ink sm:text-base">王芳</p>
                <p class="mt-0.5 text-xs text-ink-muted">wangfang@example.com · 12月28日申请</p>
              </div>
            </div>
            <div class="grid grid-cols-2 gap-2.5 sm:flex sm:items-center">
              <button type="button" class="inline-flex min-h-11 items-center justify-center rounded-full border border-line-strong bg-surface px-5 text-sm font-semibold text-ink">拒绝</button>
              <button type="button" class="inline-flex min-h-11 items-center justify-center rounded-full bg-primary px-5 text-sm font-semibold text-white">同意</button>
            </div>
          </li>
        </ul>
      </section>`
    : '';

  const memberDropdown =
    memberMenu && !isTouch
      ? `<div class="absolute top-12 right-0 z-20 w-44 rounded-2xl border border-line bg-surface p-1.5 shadow-pop">
          <button type="button" class="flex min-h-11 w-full items-center gap-2.5 rounded-xl px-3 text-left text-sm font-medium text-ink">
            ${icons.crown('size-4 text-accent')}设为管理员
          </button>
          <button type="button" class="flex min-h-11 w-full items-center gap-2.5 rounded-xl px-3 text-left text-sm font-medium text-rose-ink">
            ${icons.door('size-4')}移出家庭
          </button>
        </div>`
      : '';

  const membersFooter = admin
    ? `<div class="flex flex-col items-end gap-2.5 border-t border-line px-5 py-4 sm:flex-row sm:items-center sm:justify-end sm:gap-3 sm:px-6">
        <p class="text-right text-xs text-ink-muted">你还是这个家庭的管理员，先把管理员设给别人才能离开</p>
        <div class="flex items-center gap-3">
          <button type="button" disabled class="inline-flex min-h-10 items-center justify-center rounded-full bg-surface-container px-4 text-xs font-semibold text-ink-soft opacity-45">离开家庭</button>
          <button type="button" class="inline-flex min-h-11 items-center justify-center rounded-full px-3 text-sm font-semibold text-rose-ink">删除家庭</button>
        </div>
      </div>`
    : `<div class="flex justify-end border-t border-line px-5 py-3.5 sm:px-6">
        <button type="button" class="inline-flex min-h-11 items-center justify-center rounded-full px-3 text-sm font-semibold text-rose-ink">离开家庭</button>
      </div>`;

  const main = `
  <div class="mx-auto flex w-full max-w-3xl flex-col gap-5">
    <h1 class="text-3xl font-bold tracking-[-0.025em] text-ink">家庭管理</h1>

    <section class="divide-y divide-line rounded-card border border-line bg-surface shadow-card">
      <div class="px-5 py-4 sm:px-6 sm:py-5">
        <p class="text-xs font-medium text-ink-muted">家庭名称</p>
        <div class="mt-1">${nameRow}</div>
      </div>
      <div class="px-5 py-4 sm:px-6 sm:py-5">
        <p class="text-xs font-medium text-ink-muted">时区</p>
        <div class="mt-1">${tzRow}</div>
        ${tzHintBar}
      </div>
      <div class="px-5 py-4 sm:px-6 sm:py-5">
        <p class="text-xs font-medium text-ink-muted">家庭码</p>
        <div class="mt-2 flex flex-wrap items-center justify-between gap-3">
          <span class="inline-flex items-center rounded-xl border border-line bg-surface-container/80 px-4 py-2 font-mono text-base font-bold tracking-[0.22em] text-ink">H7K3M9</span>
          <div class="flex items-center gap-2">
            <button type="button" class="inline-flex size-11 items-center justify-center rounded-full border border-line bg-surface text-ink-soft shadow-pill">${icons.copy('size-4')}</button>
            <button type="button" class="inline-flex size-11 items-center justify-center rounded-full border border-line bg-surface text-ink-soft shadow-pill">${icons.share('size-4')}</button>
            <button type="button" class="inline-flex size-11 items-center justify-center rounded-full border border-line bg-surface text-ink-soft shadow-pill">${icons.qr('size-4')}</button>
            ${admin ? `<button type="button" class="ml-1 inline-flex min-h-11 items-center justify-center rounded-full px-3 text-sm font-semibold text-accent">更换</button>` : ''}
          </div>
        </div>
      </div>
    </section>

    ${requestsCard}

    <section class="overflow-visible rounded-card border border-line bg-surface shadow-card">
      <div class="px-5 pt-5 pb-2 sm:px-6">
        <h2 class="text-base font-semibold text-ink">成员</h2>
      </div>
      <ul class="divide-y divide-line px-5 sm:px-6">
        <li class="flex items-center justify-between gap-3 py-4">
          <div class="flex items-center gap-3.5">
            ${avatar(admin ? '林' : '陈', admin ? 'lin' : 'chen', 'medium')}
            <div class="min-w-0">
              <div class="flex flex-wrap items-center gap-2">
                <span class="text-sm font-semibold text-ink sm:text-base">${admin ? '林悦' : '陈明'}</span>
                <span class="inline-flex items-center gap-1 rounded-full bg-sun px-2.5 py-0.5 text-xs font-medium text-sun-ink">
                  ${icons.crown('size-3.5')}管理员
                </span>
              </div>
              <p class="mt-0.5 text-xs text-ink-muted">${admin ? 'linyue@example.com' : 'chenming@example.com'}</p>
            </div>
          </div>
        </li>
        <li class="relative flex items-center justify-between gap-3 py-4">
          <div class="flex items-center gap-3.5">
            ${avatar(admin ? '陈' : '林', admin ? 'chen' : 'lin', 'medium')}
            <div class="min-w-0">
              <div class="flex flex-wrap items-center gap-2">
                <span class="text-sm font-semibold text-ink sm:text-base">${admin ? '陈明' : '林悦'}</span>
                ${!admin ? `<span class="inline-flex items-center rounded-full bg-surface-container px-2 py-0.5 text-xs font-medium text-ink-muted">我</span>` : ''}
              </div>
              <p class="mt-0.5 text-xs text-ink-muted">${admin ? 'chenming@example.com' : 'linyue@example.com'}</p>
            </div>
          </div>
          ${
            admin
              ? `<button type="button" class="inline-flex size-11 items-center justify-center rounded-full ${
                  memberMenu ? 'bg-tint text-accent' : 'text-ink-soft'
                }">${icons.more('size-4')}</button>${memberDropdown}`
              : ''
          }
        </li>
      </ul>
      ${membersFooter}
    </section>
  </div>`;

  let overlay = '';
  if (editName && isTouch) {
    overlay = dialogOverlay({
      viewport,
      title: '改家庭名称',
      size: 'small',
      closable: true,
      bodyHtml: `<div class="mt-4"><input type="text" readonly value="${familyName}" class="h-12 w-full rounded-xl border border-accent bg-surface px-4 text-base text-ink" /></div>`,
      actionsHtml: `
        <button type="button" class="inline-flex min-h-11 items-center justify-center rounded-full border border-line-strong bg-surface px-5 text-sm font-semibold text-ink">取消</button>
        <button type="button" class="inline-flex min-h-11 items-center justify-center rounded-full bg-primary px-6 text-sm font-semibold text-white">保存</button>`,
    });
  } else if (tzPicker) {
    const tzOptions = [
      ['Asia/Shanghai', 'UTC+08:00', true],
      ['Asia/Hong_Kong', 'UTC+08:00', false],
      ['Asia/Tokyo', 'UTC+09:00', false],
      ['Australia/Sydney', 'UTC+10:00', false],
      ['Europe/London', 'UTC+00:00', false],
      ['America/New_York', 'UTC-05:00', false],
    ];
    overlay = dialogOverlay({
      viewport,
      icon: 'globe',
      title: '选择时区',
      size: 'medium',
      closable: true,
      bodyHtml: `
        <div class="mt-4">
          <div class="relative">
            <span class="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-ink-muted">${icons.search('size-4')}</span>
            <input type="text" readonly placeholder="搜索城市或偏移，如 Shanghai、+08" class="h-11 w-full rounded-xl border border-line-strong bg-surface pr-4 pl-10 text-sm text-ink placeholder:text-ink-muted" />
          </div>
          <ul class="mt-3 max-h-64 divide-y divide-line overflow-hidden rounded-2xl border border-line">
            ${tzOptions
              .map(
                ([zone, off, on]) => `
              <li class="flex min-h-12 items-center justify-between px-4 text-sm ${on ? 'bg-tint font-semibold text-ink' : 'bg-surface text-ink-soft'}">
                <span>${zone}（${off}）</span>
                ${on ? `<span class="text-accent">${icons.check('size-4')}</span>` : ''}
              </li>`,
              )
              .join('')}
          </ul>
        </div>`,
    });
  } else if (memberMenu && isTouch) {
    overlay = dialogOverlay({
      viewport,
      closable: true,
      customHeader: `
        <div class="flex items-center gap-3 pr-10">
          ${avatar('陈', 'chen', 'medium')}
          <div class="min-w-0">
            <p class="text-base font-semibold text-ink">陈明</p>
            <p class="text-xs text-ink-muted">chenming@example.com</p>
          </div>
        </div>`,
      bodyHtml: `
        <div class="mt-4 divide-y divide-line border-t border-line">
          <button type="button" class="flex min-h-13 w-full items-center gap-3.5 text-left text-base font-medium text-ink">
            ${icons.crown('size-5 text-ink-soft')}设为管理员
          </button>
          <button type="button" class="flex min-h-13 w-full items-center gap-3.5 text-left text-base font-medium text-rose-ink">
            ${icons.door('size-5')}移出家庭
          </button>
        </div>`,
    });
  } else if (overlayKind === 'qr') {
    overlay = dialogOverlay({
      viewport,
      icon: 'qr',
      title: '扫码加入「林悦的家」',
      size: 'small',
      closable: true,
      bodyHtml: `
        <div class="mt-5 flex flex-col items-center gap-4 text-center">
          <div class="rounded-2xl border border-line bg-surface-bright p-5">
            ${sampleQrSvg('size-44')}
          </div>
          <p class="text-sm text-ink-soft">
            也可以输入家庭码
            <span class="ml-1 inline-flex rounded-lg bg-surface-container px-2.5 py-1 font-mono text-base font-bold tracking-[0.2em] text-ink">H7K3M9</span>
          </p>
        </div>`,
    });
  } else if (overlayKind === 'new-code') {
    overlay = confirmOverlay({
      viewport,
      icon: 'key',
      title: '更换家庭码？',
      text: '旧的家庭码、邀请链接和二维码会马上失效，用旧码发出、还在等待的加入申请也会一起失效。',
      action: '更换',
    });
  } else if (overlayKind === 'make-admin') {
    overlay = confirmOverlay({
      viewport,
      icon: 'crown',
      iconTone: 'sun',
      title: '把管理员设给陈明？',
      text: '陈明将成为「林悦的家」的管理员，你会变成普通家长。',
      action: '设为管理员',
    });
  } else if (overlayKind === 'remove-parent') {
    overlay = confirmOverlay({
      viewport,
      icon: 'door',
      title: '移出陈明？',
      text: '陈明将离开「林悦的家」，不再能查看这个家庭的孩子和书本。',
      action: '移出',
      danger: true,
    });
  } else if (overlayKind === 'leave') {
    overlay = confirmOverlay({
      viewport,
      icon: 'door',
      title: '离开「爷爷奶奶的家」？',
      text: '离开后你将不再能查看这个家庭的孩子和书本，重新加入需要再次申请。',
      action: '离开',
      danger: true,
    });
  } else if (overlayKind === 'delete-family') {
    overlay = confirmOverlay({
      viewport,
      icon: 'trash',
      title: '删除「林悦的家」？',
      text: '2 个孩子和他们的书、学习记录都会删掉，另外 1 位家长会离开这个家庭。不能恢复。',
      action: '删除家庭',
      danger: true,
    });
  }

  return appShell(artBase, main, {
    activeNav: 'family',
    familyName,
    pendingAll: withRequests ? 1 : 0,
    pendingCurrent: withRequests ? 1 : 0,
    unreadMessages: 0,
    overlay,
  });
}

export function childrenPage(
  artBase,
  viewport,
  { empty = false, menuOpen = false, overlayKind = null } = {},
) {
  const isTouch = viewport !== 'desktop';

  const childDropdown =
    menuOpen && !isTouch
      ? `<div class="absolute top-14 right-5 z-20 w-48 rounded-2xl border border-line bg-surface p-1.5 shadow-pop">
          <button type="button" class="flex min-h-11 w-full items-center gap-2.5 rounded-xl px-3 text-left text-sm font-medium text-ink">${icons.pencil('size-4 text-ink-soft')}改昵称和账号</button>
          <button type="button" class="flex min-h-11 w-full items-center gap-2.5 rounded-xl px-3 text-left text-sm font-medium text-ink">${icons.device('size-4 text-ink-soft')}记住的设备</button>
          <button type="button" class="flex min-h-11 w-full items-center gap-2.5 rounded-xl px-3 text-left text-sm font-medium text-ink">${icons.key('size-4 text-ink-soft')}重设密码</button>
          <div class="my-1 border-t border-line"></div>
          <button type="button" class="flex min-h-11 w-full items-center gap-2.5 rounded-xl px-3 text-left text-sm font-medium text-rose-ink">${icons.trash('size-4')}删除</button>
        </div>`
      : '';

  const listBody = empty
    ? `<section class="mx-auto mt-2 w-full max-w-[540px] rounded-card border border-line bg-surface px-6 py-14 text-center shadow-card">
        <div class="flex justify-center">${iconBadge('seedling', 'tint', 'empty')}</div>
        <h2 class="mt-5 text-xl font-semibold text-ink">还没有孩子</h2>
        <p class="mt-2 text-sm text-ink-soft">添加孩子后，孩子就能用自己的账号登录。</p>
        <div class="mt-6">
          <button type="button" class="inline-flex min-h-12 items-center justify-center gap-1.5 rounded-full bg-primary px-6 text-sm font-semibold text-white">
            ${icons.plus('size-4')}添加孩子
          </button>
        </div>
      </section>`
    : `<section class="overflow-visible rounded-card border border-line bg-surface shadow-card">
        <ul class="divide-y divide-line">
          <li class="relative flex items-center justify-between gap-3 px-5 py-4 sm:px-6">
            <div class="flex min-w-0 items-center gap-3.5">
              ${avatar('米', 'xiaomi', 'medium')}
              <div class="min-w-0">
                <p class="text-base font-semibold text-ink">小米</p>
                <p class="mt-0.5 text-xs text-ink-muted">账号 <span class="font-mono tracking-wide text-ink-soft">xiaomi</span></p>
              </div>
            </div>
            <div class="flex shrink-0 items-center gap-1">
              <button type="button" class="inline-flex size-11 items-center justify-center rounded-full text-ink-soft">${icons.qr('size-5')}</button>
              <button type="button" class="inline-flex size-11 items-center justify-center rounded-full ${
                menuOpen ? 'bg-tint text-accent' : 'text-ink-soft'
              }">${icons.more('size-4')}</button>
            </div>
            ${childDropdown}
          </li>
          <li class="flex items-start justify-between gap-3 px-5 py-4 sm:items-center sm:px-6">
            <div class="flex min-w-0 items-start gap-3.5">
              ${avatar('豆', 'doudou', 'medium')}
              <div class="min-w-0">
                <p class="text-base font-semibold text-ink">豆豆</p>
                <div class="mt-0.5 flex flex-wrap items-center gap-2">
                  <span class="text-xs text-ink-muted">账号 <span class="font-mono tracking-wide text-ink-soft">doudou</span></span>
                  <span class="inline-flex items-center rounded-full bg-sun px-2 py-0.5 text-[11px] font-medium text-sun-ink">还没设密码</span>
                </div>
                <p class="mt-1 text-xs text-ink-soft">12月31日 14:20 前可以用账号登录设密码</p>
              </div>
            </div>
            <div class="flex shrink-0 items-center gap-1">
              <button type="button" class="inline-flex size-11 items-center justify-center rounded-full text-ink-soft">${icons.qr('size-5')}</button>
              <button type="button" class="inline-flex size-11 items-center justify-center rounded-full text-ink-soft">${icons.more('size-4')}</button>
            </div>
          </li>
          <li class="flex items-start justify-between gap-3 px-5 py-4 sm:items-center sm:px-6">
            <div class="flex min-w-0 items-start gap-3.5">
              ${avatar('朵', 'duoduo', 'medium')}
              <div class="min-w-0">
                <p class="text-base font-semibold text-ink">朵朵</p>
                <div class="mt-0.5 flex flex-wrap items-center gap-2">
                  <span class="text-xs text-ink-muted">账号 <span class="font-mono tracking-wide text-ink-soft">duoduo</span></span>
                  <span class="inline-flex items-center rounded-full bg-sun px-2 py-0.5 text-[11px] font-medium text-sun-ink">还没设密码</span>
                </div>
                <p class="mt-1 text-xs text-ink-soft">请让孩子扫登录二维码设密码，或者重设密码</p>
              </div>
            </div>
            <div class="flex shrink-0 items-center gap-1">
              <button type="button" class="inline-flex size-11 items-center justify-center rounded-full text-ink-soft">${icons.qr('size-5')}</button>
              <button type="button" class="inline-flex size-11 items-center justify-center rounded-full text-ink-soft">${icons.more('size-4')}</button>
            </div>
          </li>
        </ul>
      </section>`;

  const main = `
  <div class="mx-auto flex w-full max-w-3xl flex-col gap-6">
    <header class="flex flex-wrap items-center justify-between gap-4">
      <h1 class="text-3xl font-bold tracking-[-0.025em] text-ink">孩子</h1>
      ${
        empty
          ? ''
          : `<button type="button" class="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-full bg-primary px-5 text-sm font-semibold text-white">
              ${icons.plus('size-4')}添加孩子
            </button>`
      }
    </header>
    ${listBody}
  </div>`;

  let overlay = '';
  if (menuOpen && isTouch) {
    overlay = dialogOverlay({
      viewport,
      closable: true,
      customHeader: `
        <div class="flex items-center gap-3 pr-10">
          ${avatar('米', 'xiaomi', 'medium')}
          <div class="min-w-0">
            <p class="text-base font-semibold text-ink">小米</p>
            <p class="text-xs text-ink-muted">账号 <span class="font-mono">xiaomi</span></p>
          </div>
        </div>`,
      bodyHtml: `
        <div class="mt-4 divide-y divide-line border-t border-line">
          <div class="flex flex-col py-1">
            <button type="button" class="flex min-h-13 w-full items-center gap-3.5 text-left text-base font-medium text-ink">${icons.pencil('size-5 text-ink-soft')}改昵称和账号</button>
            <button type="button" class="flex min-h-13 w-full items-center gap-3.5 text-left text-base font-medium text-ink">${icons.device('size-5 text-ink-soft')}记住的设备</button>
            <button type="button" class="flex min-h-13 w-full items-center gap-3.5 text-left text-base font-medium text-ink">${icons.key('size-5 text-ink-soft')}重设密码</button>
          </div>
          <div class="pt-1">
            <button type="button" class="flex min-h-13 w-full items-center gap-3.5 text-left text-base font-medium text-rose-ink">${icons.trash('size-5')}删除</button>
          </div>
        </div>`,
    });
  } else if (overlayKind === 'add' || overlayKind === 'add-error') {
    const err = overlayKind === 'add-error';
    overlay = dialogOverlay({
      viewport,
      icon: 'children',
      title: '添加孩子',
      size: 'large',
      closable: true,
      bodyHtml: `
        <div class="mt-5 flex flex-col gap-4">
          <div>
            <label class="block text-sm font-semibold text-ink">昵称</label>
            <input type="text" readonly value="${err ? '' : '乐乐'}" placeholder="孩子的昵称" class="mt-1.5 h-12 w-full rounded-xl border ${
              err ? 'border-rose-ink bg-rose/20' : 'border-line-strong bg-surface'
            } px-4 text-base text-ink" />
            ${err ? `<p class="mt-1.5 text-xs font-medium text-rose-ink">请填昵称</p>` : ''}
          </div>
          <div>
            <label class="block text-sm font-semibold text-ink">账号</label>
            <input type="text" readonly value="${err ? 'xiaomi' : 'lele'}" placeholder="小写字母和数字" class="mt-1.5 h-12 w-full rounded-xl border ${
              err ? 'border-rose-ink bg-rose/20' : 'border-line-strong bg-surface'
            } px-4 font-mono text-base text-ink" />
            ${
              err
                ? `<p class="mt-1.5 text-xs font-medium text-rose-ink">家里已经有孩子用这个账号了</p>`
                : `<p class="mt-1.5 text-xs text-ink-muted">孩子登录时输入，只能用小写字母和数字</p>`
            }
          </div>
          <label class="flex items-start gap-3 rounded-2xl border ${
            err ? 'border-rose-ink/40 bg-rose/15' : 'border-line bg-surface-bright'
          } p-3.5">
            <span class="mt-0.5 inline-flex size-5 shrink-0 items-center justify-center rounded-md ${
              err ? 'border border-rose-ink bg-surface' : 'bg-accent text-white'
            }">${err ? '' : icons.tick('size-3.5')}</span>
            <span class="text-xs leading-relaxed text-ink sm:text-sm">我是这个孩子的监护人，同意好奇星球处理孩子的昵称、账号和登录记录</span>
          </label>
          ${err ? `<p class="-mt-2 text-xs font-medium text-rose-ink">请先同意</p>` : ''}
        </div>`,
      actionsHtml: `
        <button type="button" class="inline-flex min-h-11 items-center justify-center rounded-full border border-line-strong bg-surface px-5 text-sm font-semibold text-ink">取消</button>
        <button type="button" class="inline-flex min-h-11 items-center justify-center rounded-full bg-primary px-6 text-sm font-semibold text-white">添加</button>`,
    });
  } else if (overlayKind === 'edit') {
    overlay = dialogOverlay({
      viewport,
      icon: 'pencil',
      title: '修改小米',
      size: 'large',
      closable: true,
      bodyHtml: `
        <div class="mt-5 flex flex-col gap-4">
          <div>
            <label class="block text-sm font-semibold text-ink">昵称</label>
            <input type="text" readonly value="小米" class="mt-1.5 h-12 w-full rounded-xl border border-line-strong bg-surface px-4 text-base text-ink" />
          </div>
          <div>
            <label class="block text-sm font-semibold text-ink">账号</label>
            <input type="text" readonly value="xiaomi" class="mt-1.5 h-12 w-full rounded-xl border border-line-strong bg-surface px-4 font-mono text-base text-ink" />
            <p class="mt-1.5 text-xs text-ink-muted">孩子登录时输入，只能用小写字母和数字</p>
          </div>
        </div>`,
      actionsHtml: `
        <button type="button" class="inline-flex min-h-11 items-center justify-center rounded-full border border-line-strong bg-surface px-5 text-sm font-semibold text-ink">取消</button>
        <button type="button" class="inline-flex min-h-11 items-center justify-center rounded-full bg-primary px-6 text-sm font-semibold text-white">保存</button>`,
    });
  } else if (overlayKind === 'qr' || overlayKind === 'qr-expired' || overlayKind === 'qr-done') {
    const expired = overlayKind === 'qr-expired';
    const done = overlayKind === 'qr-done';
    overlay = dialogOverlay({
      viewport,
      closable: !done,
      size: 'small',
      customHeader: `
        <div class="flex flex-col items-center pt-1 text-center">
          ${avatar('米', 'xiaomi', 'large')}
          <h2 class="mt-3 text-lg font-semibold text-ink">让小米扫码登录</h2>
        </div>`,
      bodyHtml: done
        ? `<div class="mt-6 flex flex-col items-center gap-4 text-center">
            ${iconBadge('checkCircle', 'mint', 'hero')}
            <p class="text-lg font-semibold text-ink">小米已登录</p>
            <button type="button" class="mt-2 inline-flex min-h-11 w-full items-center justify-center rounded-full bg-primary px-6 text-sm font-semibold text-white">完成</button>
          </div>`
        : `<div class="mt-5 flex flex-col items-center gap-4 text-center">
            <div class="relative rounded-2xl border border-line bg-surface-bright p-5">
              ${sampleQrSvg('size-44', expired)}
              ${
                expired
                  ? `<div class="absolute inset-0 flex items-center justify-center">
                      <span class="rounded-full border border-line bg-surface px-4 py-1.5 text-sm font-semibold text-ink shadow-card">已失效</span>
                    </div>`
                  : ''
              }
            </div>
            ${
              expired
                ? `<button type="button" class="inline-flex min-h-11 w-full items-center justify-center rounded-full bg-primary px-6 text-sm font-semibold text-white">重新生成</button>`
                : `<span class="inline-flex items-center rounded-full bg-sun px-3.5 py-1 font-mono text-xs font-semibold text-sun-ink">10 分钟内有效，还剩 9:41</span>
                   <p class="text-xs text-ink-soft">用手机或平板的相机扫一扫</p>
                   <button type="button" class="mt-1 inline-flex min-h-10 items-center justify-center rounded-full border border-line-strong bg-surface px-6 text-xs font-semibold text-ink">关闭</button>`
            }
          </div>`,
    });
  } else if (overlayKind === 'devices' || overlayKind === 'devices-empty' || overlayKind === 'revoke-all') {
    const emptyDev = overlayKind === 'devices-empty';
    const baseDevices = dialogOverlay({
      viewport,
      icon: 'device',
      title: '小米记住的设备',
      size: 'large',
      closable: true,
      bodyHtml: emptyDev
        ? `<div class="mt-6 rounded-2xl border border-line bg-surface-bright px-5 py-8 text-center">
            <p class="text-base font-semibold text-ink">还没有记住的设备</p>
            <p class="mt-1.5 text-sm text-ink-soft">孩子登录时勾选「在这台设备上记住我」，这台设备就会出现在这里。</p>
          </div>`
        : `<ul class="mt-4 divide-y divide-line border-y border-line">
            <li class="flex items-center justify-between gap-3 py-3.5">
              <div class="min-w-0">
                <p class="text-sm font-semibold text-ink">iPad · Safari</p>
                <p class="mt-0.5 text-xs text-ink-muted">记住于 11月18日 · 最近登录 12月28日 09:12</p>
              </div>
              <button type="button" class="inline-flex min-h-10 shrink-0 items-center justify-center rounded-full border border-line-strong bg-surface px-4 text-xs font-semibold text-ink">撤销</button>
            </li>
            <li class="flex items-center justify-between gap-3 py-3.5">
              <div class="min-w-0">
                <p class="text-sm font-semibold text-ink">Windows 电脑 · Edge</p>
                <p class="mt-0.5 text-xs text-ink-muted">记住于 12月10日 · 最近登录 12月26日 19:40</p>
              </div>
              <button type="button" class="inline-flex min-h-10 shrink-0 items-center justify-center rounded-full border border-line-strong bg-surface px-4 text-xs font-semibold text-ink">撤销</button>
            </li>
          </ul>
          <div class="mt-5 flex items-center justify-between gap-3">
            <button type="button" class="inline-flex min-h-11 items-center rounded-full px-3 text-sm font-semibold text-rose-ink">全部撤销</button>
            <button type="button" class="inline-flex min-h-11 items-center justify-center rounded-full border border-line-strong bg-surface px-5 text-sm font-semibold text-ink">关闭</button>
          </div>`,
    });
    overlay =
      overlayKind === 'revoke-all'
        ? baseDevices +
          confirmOverlay({
            viewport,
            icon: 'device',
            title: '撤销小米的全部设备？',
            text: '这些设备上点头像不能再直接登录，要重新输入密码。',
            action: '全部撤销',
          })
        : baseDevices;
  } else if (overlayKind === 'reset-password') {
    overlay = confirmOverlay({
      viewport,
      icon: 'key',
      title: '重设小米的密码？',
      text: '旧密码马上不能用，已经登录的设备会退出，记住的设备也会一起撤销。之后 48 小时内，小米用账号登录就能设新密码；也可以扫登录二维码设。',
      action: '重设',
    });
  } else if (overlayKind === 'delete-child') {
    overlay = confirmOverlay({
      viewport,
      icon: 'trash',
      title: '删除小米？',
      text: '小米的账号、记住的设备、分派给他的书和学习记录都会删掉，不能恢复。',
      action: '删除',
      danger: true,
    });
  }

  return appShell(artBase, main, {
    activeNav: 'children',
    pendingAll: 0,
    pendingCurrent: 0,
    unreadMessages: 0,
    overlay,
  });
}
