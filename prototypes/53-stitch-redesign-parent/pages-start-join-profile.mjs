import { iconBadge, icons } from './icons.mjs';
import { appShell, avatar, confirmOverlay, dialogOverlay, noFamilyShell } from './shell.mjs';

const requestRow = ({ name, status, admin, date, extra = '', action }) => {
  const badges = {
    waiting: `<span class="inline-flex items-center gap-1 rounded-full bg-sun px-2.5 py-0.5 text-xs font-medium text-sun-ink">${icons.hourglass('size-3')}等待中</span>`,
    approved: `<span class="inline-flex items-center rounded-full bg-mint px-2.5 py-0.5 text-xs font-medium text-mint-ink">已同意</span>`,
    rejected: `<span class="inline-flex items-center rounded-full bg-rose px-2.5 py-0.5 text-xs font-medium text-rose-ink">被拒绝</span>`,
    expired: `<span class="inline-flex items-center rounded-full bg-surface-container px-2.5 py-0.5 text-xs font-medium text-ink-muted">已失效</span>`,
  };
  return `
  <li class="flex flex-wrap items-center justify-between gap-3 px-5 py-4 sm:px-6">
    <div class="min-w-0 flex-1">
      <div class="flex flex-wrap items-center gap-2">
        <span class="text-base font-semibold text-ink">${name}</span>
        ${badges[status]}
      </div>
      <p class="mt-1 text-xs text-ink-soft sm:text-sm">管理员 ${admin} · ${date}申请${extra ? ` · ${extra}` : ''}</p>
    </div>
    <button type="button" class="inline-flex min-h-11 shrink-0 items-center justify-center rounded-full border border-line-strong bg-surface px-4 text-sm font-medium text-ink">
      ${action}
    </button>
  </li>`;
};

const createFamilyOverlay = (viewport, { nameError = '' } = {}) =>
  dialogOverlay({
    viewport,
    icon: 'seedling',
    title: '创建家庭',
    size: 'large',
    closable: true,
    bodyHtml: `
      <div class="mt-5 flex flex-col gap-5">
        <div>
          <label class="block text-sm font-semibold text-ink">家庭名称</label>
          <input
            type="text"
            readonly
            value="${nameError ? '' : '林悦的家'}"
            placeholder="例如：林悦的家"
            class="mt-2 h-12 w-full rounded-xl border ${
              nameError ? 'border-rose-ink bg-rose/20' : 'border-line-strong bg-surface'
            } px-4 text-base text-ink"
          />
          ${nameError ? `<p class="mt-1.5 text-sm font-medium text-rose-ink">${nameError}</p>` : ''}
        </div>
        <div>
          <label class="block text-sm font-semibold text-ink">时区</label>
          <div class="mt-2 flex h-12 items-center justify-between rounded-xl border border-line-strong bg-surface px-4 text-sm text-ink">
            <span>Asia/Shanghai（UTC+08:00）</span>
            ${icons.chevron('size-4 text-ink-muted')}
          </div>
        </div>
      </div>`,
    actionsHtml: `
      <button type="button" class="inline-flex min-h-11 items-center justify-center rounded-full border border-line-strong bg-surface px-5 text-sm font-semibold text-ink">取消</button>
      <button type="button" class="inline-flex min-h-11 items-center justify-center rounded-full bg-primary px-6 text-sm font-semibold text-white">创建</button>`,
  });

const joinFamilyOverlay = (viewport, { chars = ['', '', '', '', '', ''], error = '', confirmFamily = null } = {}) => {
  const boxes = chars
    .map((ch, idx) => {
      const active = !error && !confirmFamily && idx === chars.findIndex((c) => !c);
      const isLastConfirm = confirmFamily && idx === 5;
      const border = error
        ? 'border-rose-ink bg-rose/15'
        : active || isLastConfirm
          ? 'border-2 border-accent bg-surface'
          : 'border border-line-strong bg-surface';
      return `<span class="flex aspect-square w-full max-w-12 items-center justify-center rounded-xl ${border} font-mono text-lg font-bold text-ink">${ch}</span>`;
    })
    .join('');
  return dialogOverlay({
    viewport,
    icon: 'userPlus',
    title: '申请加入家庭',
    size: 'large',
    closable: true,
    bodyHtml: `
      <div class="mt-5">
        <p class="text-sm font-semibold text-ink">家庭码</p>
        <div class="mt-2.5 grid grid-cols-6 gap-2 sm:gap-3">${boxes}</div>
        ${error ? `<p class="mt-2.5 text-sm font-medium text-rose-ink">${error}</p>` : ''}
        ${
          confirmFamily
            ? `<div class="mt-4 rounded-2xl border border-line bg-surface-bright p-4">
                <span class="inline-flex items-center gap-1.5 rounded-full bg-mint px-2.5 py-0.5 text-xs font-medium text-mint-ink">
                  <span class="size-1.5 rounded-full bg-mint-ink"></span>找到家庭
                </span>
                <p class="mt-2 text-base font-semibold text-ink">${confirmFamily.name}</p>
                <p class="mt-0.5 text-sm text-ink-soft">管理员：${confirmFamily.admin}</p>
              </div>`
            : `<p class="mt-2.5 text-xs text-ink-muted">输入 6 位家庭码后将自动核对家庭信息</p>`
        }
      </div>`,
    actionsHtml: confirmFamily
      ? `
        <button type="button" class="inline-flex min-h-11 items-center justify-center rounded-full border border-line-strong bg-surface px-5 text-sm font-semibold text-ink">取消</button>
        <button type="button" class="inline-flex min-h-11 items-center justify-center rounded-full bg-primary px-6 text-sm font-semibold text-white">发送申请</button>`
      : `
        <button type="button" class="inline-flex min-h-11 items-center justify-center rounded-full border border-line-strong bg-surface px-5 text-sm font-semibold text-ink">取消</button>`,
  });
};

export function startPage(artBase, viewport, { mode = 'clean', overlayMode = null } = {}) {
  const requestsHtml =
    mode === 'waiting'
      ? `<section class="mt-2 flex flex-col gap-3">
          <h2 class="text-base font-semibold text-ink">我的申请</h2>
          <ul class="divide-y divide-line overflow-hidden rounded-card border border-line bg-surface shadow-card">
            ${requestRow({ name: '陈明的家', status: 'waiting', admin: '陈明', date: '12月28日', action: '撤回' })}
          </ul>
        </section>`
      : mode === 'expired'
        ? `<section class="mt-2 flex flex-col gap-3">
            <h2 class="text-base font-semibold text-ink">我的申请</h2>
            <ul class="divide-y divide-line overflow-hidden rounded-card border border-line bg-surface shadow-card">
              ${requestRow({ name: '陈明的家', status: 'waiting', admin: '陈明', date: '12月28日', action: '撤回' })}
              ${requestRow({
                name: '外婆的家',
                status: 'expired',
                admin: '王芳',
                date: '12月20日',
                extra: '家庭码已更换',
                action: '知道了',
              })}
            </ul>
          </section>`
        : '';

  const main = `
  <div class="mx-auto flex w-full max-w-3xl flex-1 flex-col justify-center gap-6">
    <header>
      <h1 class="text-3xl font-bold tracking-[-0.025em] text-ink">你好，林悦！先建立或加入一个家庭吧</h1>
      <p class="mt-2 text-sm leading-relaxed text-ink-soft sm:text-base">
        在家庭里为孩子建立账号、分派书本并查看学习进度。
      </p>
    </header>

    <div class="grid grid-cols-1 gap-4 sm:grid-cols-2 sm:gap-5">
      <section class="flex flex-col rounded-card border border-line bg-surface p-6 shadow-card">
        ${iconBadge('seedling', 'tint', 'lg')}
        <h2 class="mt-4 text-lg font-semibold text-ink">创建家庭</h2>
        <p class="mt-1.5 flex-1 text-sm leading-relaxed text-ink-soft">
          如果你是家里第一位使用好奇星球的家长，创建自己的家庭并成为管理员。
        </p>
        <button type="button" class="mt-6 inline-flex min-h-12 w-full items-center justify-center rounded-full bg-primary px-6 text-sm font-semibold text-white">
          创建家庭
        </button>
      </section>

      <section class="flex flex-col rounded-card border border-line bg-surface p-6 shadow-card">
        ${iconBadge('userPlus', 'tint', 'lg')}
        <h2 class="mt-4 text-lg font-semibold text-ink">申请加入家庭</h2>
        <p class="mt-1.5 flex-1 text-sm leading-relaxed text-ink-soft">
          家里已经有其他人创建了家庭？输入 6 位家庭码申请加入。
        </p>
        <button type="button" class="mt-6 inline-flex min-h-12 w-full items-center justify-center rounded-full border border-line-strong bg-surface px-6 text-sm font-semibold text-ink">
          申请加入家庭
        </button>
      </section>
    </div>

    ${requestsHtml}
  </div>`;

  let overlay = '';
  if (overlayMode === 'create') overlay = createFamilyOverlay(viewport);
  else if (overlayMode === 'create-error') overlay = createFamilyOverlay(viewport, { nameError: '请填家庭名称' });
  else if (overlayMode === 'join') overlay = joinFamilyOverlay(viewport);
  else if (overlayMode === 'join-error')
    overlay = joinFamilyOverlay(viewport, { chars: ['H', '7', 'K', '3', 'M', '9'], error: '没有这个家庭码' });
  else if (overlayMode === 'join-rate-limited')
    overlay = joinFamilyOverlay(viewport, {
      chars: ['H', '7', 'K', '3', 'M', '9'],
      error: '试得太多了，请 12 分钟后再试',
    });
  else if (overlayMode === 'join-confirm')
    overlay = joinFamilyOverlay(viewport, {
      chars: ['H', '7', 'K', '3', 'M', '9'],
      confirmFamily: { name: '爷爷奶奶的家', admin: '陈明' },
    });

  return noFamilyShell(artBase, main, { hasDot: mode === 'expired', overlay });
}

export function joinPage(artBase, { empty = false } = {}) {
  const body = empty
    ? `
    <section class="mx-auto mt-2 w-full max-w-[540px] rounded-card border border-line bg-surface px-6 py-12 text-center shadow-card">
      <div class="flex justify-center">${iconBadge('userPlus', 'tint', 'empty')}</div>
      <h2 class="mt-5 text-lg font-semibold text-ink">还没有发出过申请</h2>
      <p class="mt-2 text-sm text-ink-soft">拿到家人的 6 位家庭码后，点击上方按钮即可申请加入。</p>
    </section>`
    : `
    <section class="flex flex-col gap-3">
      <h2 class="text-base font-semibold text-ink">我的申请</h2>
      <ul class="divide-y divide-line overflow-hidden rounded-card border border-line bg-surface shadow-card">
        ${requestRow({ name: '爷爷奶奶的家', status: 'waiting', admin: '陈明', date: '12月28日', action: '撤回' })}
        ${requestRow({ name: '外公外婆的家', status: 'approved', admin: '周红', date: '12月26日', action: '知道了' })}
        ${requestRow({ name: '舅舅的家', status: 'rejected', admin: '林强', date: '12月24日', action: '知道了' })}
        ${requestRow({
          name: '姑姑的家',
          status: 'expired',
          admin: '林梅',
          date: '12月20日',
          extra: '家庭码已更换',
          action: '知道了',
        })}
      </ul>
    </section>`;

  const main = `
  <div class="mx-auto flex w-full max-w-3xl flex-col gap-6">
    <header class="flex flex-wrap items-center justify-between gap-4">
      <h1 class="text-3xl font-bold tracking-[-0.025em] text-ink">加入家庭</h1>
      <button type="button" class="inline-flex min-h-11 items-center justify-center rounded-full bg-primary px-5 text-sm font-semibold text-white">
        申请加入家庭
      </button>
    </header>
    ${body}
  </div>`;
  return appShell(artBase, main, {
    activeNav: 'join',
    pendingAll: 0,
    pendingCurrent: 0,
    unreadMessages: 0,
    hasRequestResult: !empty,
  });
}

export function profilePage(
  artBase,
  viewport,
  { editMode = false, editError = '', noFamily = false, isAdmin = false, deleteDialog = false } = {},
) {
  const isTouch = viewport !== 'desktop';
  const nameValueHtml =
    editMode && !isTouch
      ? `<div class="flex flex-col items-end gap-2">
          <div class="flex items-center gap-2">
            <input
              type="text"
              readonly
              value="${editError ? '' : '林悦'}"
              class="h-10 w-56 rounded-xl border ${
                editError ? 'border-rose-ink bg-rose/20' : 'border-accent bg-surface'
              } px-3.5 text-sm text-ink"
            />
            <button type="button" class="inline-flex h-10 items-center justify-center rounded-full border border-line-strong bg-surface px-4 text-xs font-semibold text-ink">取消</button>
            <button type="button" class="inline-flex h-10 items-center justify-center rounded-full bg-primary px-4 text-xs font-semibold text-white">保存</button>
          </div>
          ${editError ? `<p class="text-xs font-medium text-rose-ink">${editError}</p>` : ''}
        </div>`
      : `<div class="flex items-center gap-2.5">
          <span class="text-sm font-medium text-ink">林悦</span>
          <button type="button" class="inline-flex size-10 items-center justify-center rounded-full border border-line bg-surface text-ink-soft">
            ${icons.pencil('size-4')}
          </button>
        </div>`;

  const dangerSection = isAdmin
    ? `<div class="flex flex-col items-stretch gap-3 sm:flex-row sm:items-center sm:justify-end">
        <p class="text-xs leading-relaxed text-ink-muted sm:text-right">
          你还是「林悦的家」的管理员，先把管理员设给别人或者删除家庭，才能删除账号
        </p>
        <button type="button" disabled class="inline-flex min-h-11 shrink-0 items-center justify-center rounded-full border border-line bg-surface-container/60 px-5 text-sm font-semibold text-rose-ink opacity-40 sm:border-0 sm:bg-transparent">
          删除账号
        </button>
      </div>`
    : `<div class="flex justify-end">
        <button type="button" class="inline-flex min-h-11 items-center justify-center rounded-full px-4 text-sm font-semibold text-rose-ink">
          删除账号
        </button>
      </div>`;

  const main = `
  <div class="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6">
    <div>
      ${
        noFamily
          ? `<a class="inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-ink-soft">${icons.back('size-4')}返回</a>`
          : ''
      }
      <h1 class="text-3xl font-bold tracking-[-0.025em] text-ink ${noFamily ? 'mt-1' : ''}">个人设置</h1>
    </div>

    <section class="overflow-hidden rounded-card border border-line bg-surface shadow-card">
      <div class="flex items-center gap-4 px-6 py-6">
        ${avatar('林', 'lin', 'xl')}
        <div class="min-w-0">
          <p class="text-xl font-bold text-ink">林悦</p>
          <p class="mt-0.5 hidden text-sm text-ink-muted sm:block">linyue@example.com</p>
          <span class="mt-1.5 inline-flex items-center rounded-full bg-tint px-2.5 py-0.5 text-xs font-medium text-accent sm:hidden">家长账号</span>
        </div>
      </div>

      <dl class="divide-y divide-line border-t border-line px-6">
        <div class="flex flex-wrap items-center justify-between gap-3 py-4">
          <dt class="text-sm text-ink-muted">名字</dt>
          <dd>${nameValueHtml}</dd>
        </div>
        <div class="flex items-center justify-between gap-3 py-4">
          <dt class="text-sm text-ink-muted">邮箱</dt>
          <dd class="text-sm font-medium text-ink">linyue@example.com</dd>
        </div>
      </dl>
    </section>

    <div class="flex justify-end">
      <button type="button" class="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-full border border-line bg-surface px-6 text-sm font-semibold text-ink shadow-card sm:w-auto">
        ${icons.door('size-4 text-ink-soft')}退出登录
      </button>
    </div>

    <div class="border-t border-line pt-5">
      ${dangerSection}
    </div>

    <nav aria-label="法律协议" class="mt-auto flex flex-wrap items-center justify-center gap-x-4 gap-y-1 pt-4 text-xs text-ink-muted">
      <a>用户协议</a>
      <span aria-hidden="true">·</span>
      <a>隐私政策</a>
      <span aria-hidden="true">·</span>
      <a>儿童个人信息保护规则</a>
    </nav>
  </div>`;

  let overlay = '';
  if (editMode && isTouch) {
    overlay = dialogOverlay({
      viewport,
      title: '改名字',
      size: 'small',
      closable: true,
      bodyHtml: `
        <div class="mt-4">
          <input
            type="text"
            readonly
            value="${editError ? '' : '林悦'}"
            class="h-12 w-full rounded-xl border ${
              editError ? 'border-rose-ink bg-rose/20' : 'border-accent bg-surface'
            } px-4 text-base text-ink"
          />
          ${editError ? `<p class="mt-2 text-sm font-medium text-rose-ink">${editError}</p>` : ''}
        </div>`,
      actionsHtml: `
        <button type="button" class="inline-flex min-h-11 items-center justify-center rounded-full border border-line-strong bg-surface px-5 text-sm font-semibold text-ink">取消</button>
        <button type="button" class="inline-flex min-h-11 items-center justify-center rounded-full bg-primary px-6 text-sm font-semibold text-white">保存</button>`,
    });
  } else if (deleteDialog) {
    overlay = confirmOverlay({
      viewport,
      icon: 'door',
      title: '删除你的账号？',
      text: '你会离开「爷爷奶奶的家」。你在好奇星球上的登录账号和全部数据都会删掉，不能恢复。',
      action: '删除账号',
      danger: true,
    });
  }

  if (noFamily) {
    return noFamilyShell(artBase, main, { overlay });
  }
  return appShell(artBase, main, {
    activeNav: 'profile',
    pendingAll: 0,
    pendingCurrent: 0,
    unreadMessages: 0,
    overlay,
  });
}
