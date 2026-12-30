import { iconBadge, icons } from './icons.mjs';
import { appShell, avatar, bookCover, noFamilyShell, publicLayout } from './shell.mjs';

const bookSummaryCard = (abrsmCover, { showHint = true } = {}) => `
<section class="rounded-card border border-line bg-surface p-5 shadow-card sm:p-6">
  <div class="flex items-start gap-4 sm:items-center sm:gap-5">
    ${bookCover(abrsmCover, 'w-16 sm:w-20')}
    <div class="min-w-0 flex-1">
      <div class="flex flex-wrap items-start justify-between gap-2">
        <h2 class="text-lg font-bold tracking-[-0.015em] text-ink sm:text-xl">英皇乐理五级精讲</h2>
        ${
          showHint
            ? `<span class="hidden rounded-full border border-line bg-surface-container px-3 py-1 font-mono text-xs font-medium tracking-wider text-ink-soft sm:inline-flex">••••-9K4M</span>`
            : ''
        }
      </div>
      <div class="mt-2 flex flex-wrap items-center gap-2">
        <span class="inline-flex items-center rounded-full bg-surface-container px-2.5 py-1 text-xs font-medium text-ink-soft">五年级～初一 · 音乐</span>
        <span class="inline-flex items-center rounded-full bg-surface-container px-2.5 py-1 text-xs font-medium text-ink-soft">共 24 个单元</span>
        <span class="inline-flex items-center gap-1 rounded-full bg-mint px-2.5 py-1 text-xs font-medium text-mint-ink">
          <span class="size-1.5 rounded-full bg-mint-ink"></span>永久有效
        </span>
      </div>
    </div>
  </div>
</section>`;

export function unlockEnterPage(artBase, { error = '' } = {}) {
  const main = `
  <div class="mx-auto flex w-full max-w-3xl flex-col gap-6">
    <div>
      <a class="inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-ink-soft">
        ${icons.back('size-4')}返回
      </a>
      <h1 class="mt-1 text-3xl font-bold tracking-[-0.025em] text-ink">输入解锁码</h1>
      <p class="mt-1.5 text-sm leading-relaxed text-ink-soft sm:text-base">
        输入 16 位一次性解锁码，为家庭永久解锁整本书的全部单元。
      </p>
    </div>

    <section class="rounded-card border border-line bg-surface p-6 shadow-card sm:p-7">
      <label class="block text-sm font-semibold text-ink">解锁码</label>
      <div class="mt-2.5 flex flex-col gap-3 sm:flex-row sm:items-start">
        <div class="min-w-0 flex-1">
          <input
            type="text"
            readonly
            value="${error ? '7KQ4-M2NP-9X8R-0000' : ''}"
            placeholder="XXXX-XXXX-XXXX-XXXX"
            class="h-12 w-full rounded-xl border ${
              error ? 'border-rose-ink bg-rose/20' : 'border-line-strong bg-surface'
            } px-4 font-mono text-base tracking-widest text-ink placeholder:text-ink-muted/70"
          />
          ${
            error
              ? `<p class="mt-2 text-sm font-medium text-rose-ink">${error}</p>`
              : `<p class="mt-2 text-xs text-ink-muted">不区分大小写，输入时自动按 4 位分隔</p>`
          }
        </div>
        <button type="button" class="inline-flex h-12 shrink-0 items-center justify-center rounded-full bg-primary px-6 text-sm font-semibold text-white">
          查询解锁码
        </button>
      </div>
    </section>

    <section class="rounded-card border border-line bg-tint/75 p-5 sm:p-6">
      <ul class="flex flex-col gap-3.5 text-sm text-ink-soft">
        <li class="flex items-center gap-3">
          <span class="text-accent">${icons.checkCircle('size-5')}</span>
          <span>永久解锁目标家庭全部单元</span>
        </li>
        <li class="flex items-center gap-3">
          <span class="text-accent">${icons.users('size-5')}</span>
          <span>不限家庭家长与孩子人数</span>
        </li>
        <li class="flex items-center gap-3">
          <span class="text-accent">${icons.lock('size-5')}</span>
          <span>确认绑定后不可收回或转移</span>
        </li>
      </ul>
    </section>
  </div>`;
  return appShell(artBase, main, { activeNav: 'unlock', pendingAll: 1, pendingCurrent: 1, unreadMessages: 2 });
}

export function unlockVisitorPage(artBase, abrsmCover) {
  const body = `
  <div class="mx-auto flex w-full max-w-[840px] flex-1 flex-col items-center px-4 pt-2 pb-12 sm:px-8">
    <span class="inline-flex items-center gap-2 rounded-full border border-line bg-tint px-4 py-1.5 text-xs font-semibold text-accent">
      ${icons.key('size-4')}一次性解锁钥匙 · 待领取
    </span>

    <section class="mt-6 w-full rounded-card border border-line bg-surface p-6 shadow-card sm:p-8">
      <div class="flex flex-col items-center gap-6 sm:flex-row sm:items-center sm:gap-8">
        ${bookCover(abrsmCover, 'w-36 sm:w-44', 'shadow-book')}
        <div class="flex min-w-0 flex-1 flex-col items-center text-center sm:items-start sm:text-left">
          <div class="flex flex-wrap items-center justify-center gap-2 sm:justify-start">
            <span class="inline-flex items-center rounded-full bg-surface-container px-3 py-1 text-xs font-medium text-ink-soft">五年级～初一</span>
            <span class="inline-flex items-center rounded-full bg-sun px-3 py-1 text-xs font-medium text-sun-ink">音乐</span>
          </div>
          <h1 class="mt-3 text-2xl font-bold tracking-[-0.025em] text-ink sm:text-3xl">英皇乐理五级精讲</h1>
          <p class="mt-2.5 text-sm leading-relaxed text-ink-soft sm:text-base">
            紧扣 ABRSM 五级乐理考纲，将复杂的调号、复合拍号与和弦拆解为循序渐进的互动讲题与听辨练习。
          </p>
          <div class="mt-5 flex w-full flex-wrap items-center justify-center gap-2.5 border-t border-line pt-4 sm:justify-start">
            <span class="inline-flex items-center gap-1.5 rounded-full bg-surface-container px-3 py-1 text-xs font-medium text-ink-soft">
              ${icons.library('size-3.5 text-accent')}共 24 个单元
            </span>
            <span class="inline-flex items-center gap-1.5 rounded-full bg-mint px-3 py-1 text-xs font-medium text-mint-ink">
              ${icons.checkCircle('size-3.5')}永久有效 · 不限孩子数
            </span>
          </div>
        </div>
      </div>
    </section>

    <section class="mt-5 w-full rounded-card border border-line bg-surface px-6 py-4 shadow-card">
      <ol class="flex flex-col items-start justify-between gap-3 text-sm font-medium text-ink sm:flex-row sm:items-center">
        <li class="flex items-center gap-2">
          <span class="inline-flex size-5 items-center justify-center rounded-full border border-ink/40 text-xs font-semibold">1</span>
          <span>登录或注册家长账号</span>
        </li>
        <li class="hidden text-ink-muted sm:inline">${icons.arrowRight('size-4')}</li>
        <li class="flex items-center gap-2">
          <span class="inline-flex size-5 items-center justify-center rounded-full border border-ink/40 text-xs font-semibold">2</span>
          <span>选择或创建你的家庭</span>
        </li>
        <li class="hidden text-ink-muted sm:inline">${icons.arrowRight('size-4')}</li>
        <li class="flex items-center gap-2">
          <span class="inline-flex size-5 items-center justify-center rounded-full border border-ink/40 text-xs font-semibold">3</span>
          <span>核对信息并永久解锁</span>
        </li>
      </ol>
    </section>

    <div class="mt-7 flex w-full flex-col items-center gap-3">
      <button type="button" class="inline-flex min-h-12 w-full max-w-xs items-center justify-center rounded-full bg-primary px-8 text-sm font-semibold text-white shadow-card">
        登录 / 注册并领取
      </button>
      <a class="inline-flex min-h-11 items-center px-4 text-sm font-medium text-ink-muted">回到首页</a>
    </div>

    <div class="mt-4 flex flex-wrap items-center justify-center gap-3">
      <span class="inline-flex items-center gap-2 rounded-full border border-line bg-surface px-3.5 py-1.5 text-xs font-medium text-ink shadow-pill">
        <span class="size-2 rounded-full bg-mint-ink"></span>
        ${icons.globe('size-3.5 text-ink-soft')}网页版 · 当前
      </span>
      <span class="inline-flex items-center gap-1.5 rounded-full border border-line/70 bg-surface-container/60 px-3.5 py-1.5 text-xs font-medium text-ink-muted opacity-75">
        ${icons.apple('size-3.5')}iOS · 即将推出
      </span>
      <span class="inline-flex items-center gap-1.5 rounded-full border border-line/70 bg-surface-container/60 px-3.5 py-1.5 text-xs font-medium text-ink-muted opacity-75">
        ${icons.android('size-3.5')}Android · 即将推出
      </span>
    </div>
  </div>`;
  return publicLayout(artBase, body);
}

export function unlockNoFamilyPage(artBase, abrsmCover) {
  const main = `
  <div class="mx-auto flex w-full max-w-3xl flex-col gap-6">
    <div>
      <a class="inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-ink-soft">
        ${icons.back('size-4')}返回
      </a>
      <h1 class="mt-1 text-3xl font-bold tracking-[-0.025em] text-ink">确认解锁书本</h1>
    </div>

    ${bookSummaryCard(abrsmCover)}

    <section class="rounded-card border border-line bg-surface p-6 shadow-card sm:p-7">
      <div class="flex items-start gap-3.5">
        ${iconBadge('seedling', 'tint', 'md')}
        <div class="min-w-0">
          <h2 class="text-lg font-semibold text-ink">先创建你的家庭</h2>
          <p class="mt-1 text-sm leading-relaxed text-ink-soft">
            书本解锁授权永久绑定到家庭，建好家庭后立即完成领取。
          </p>
        </div>
      </div>

      <div class="mt-6 flex flex-col gap-5">
        <div>
          <label class="block text-sm font-semibold text-ink">家庭名称</label>
          <input
            type="text"
            readonly
            value="林悦的家"
            class="mt-2 h-12 w-full rounded-xl border border-line-strong bg-surface px-4 text-base text-ink"
          />
        </div>
        <div>
          <label class="block text-sm font-semibold text-ink">时区</label>
          <div class="mt-2 flex h-12 items-center justify-between rounded-xl border border-line-strong bg-surface px-4 text-sm text-ink">
            <span>Asia/Shanghai（UTC+08:00）</span>
            ${icons.chevron('size-4 text-ink-muted')}
          </div>
        </div>
        <button type="button" class="mt-1 inline-flex h-12 w-full items-center justify-center rounded-full bg-primary px-6 text-sm font-semibold text-white">
          创建家庭并继续领取
        </button>
      </div>
    </section>
  </div>`;
  return noFamilyShell(artBase, main);
}

export function unlockConfirmPage(artBase, abrsmCover, { selected = true, confirmed = true } = {}) {
  const main = `
  <div class="mx-auto flex w-full max-w-3xl flex-col gap-6">
    <div>
      <a class="inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-ink-soft">
        ${icons.back('size-4')}返回
      </a>
      <h1 class="mt-1 text-3xl font-bold tracking-[-0.025em] text-ink">确认解锁书本</h1>
    </div>

    ${bookSummaryCard(abrsmCover)}

    <section class="rounded-card border border-line bg-surface p-5 shadow-card sm:p-7">
      <h2 class="text-lg font-semibold text-ink">选择要解锁的家庭</h2>
      <p class="mt-1 text-sm text-ink-soft">解锁后永久绑定到所选家庭，家庭内所有家长与孩子均可使用。</p>

      <div class="mt-4 flex flex-col gap-3">
        <div class="flex items-start justify-between gap-3 rounded-2xl p-4 ${
          selected ? 'border-2 border-accent bg-tint' : 'border border-line bg-surface'
        }">
          <div class="min-w-0 flex-1">
            <div class="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
              <span class="text-base font-semibold text-ink">林悦的家</span>
              <span class="text-xs text-ink-muted">管理员：林悦</span>
            </div>
            <div class="mt-2.5 flex flex-wrap gap-2">
              <span class="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface py-1 pr-2.5 pl-1 text-xs font-medium text-ink">
                ${avatar('米', 'xiaomi', 'tiny')}小米
              </span>
              <span class="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface py-1 pr-2.5 pl-1 text-xs font-medium text-ink">
                ${avatar('豆', 'doudou', 'tiny')}豆豆
              </span>
            </div>
          </div>
          ${
            selected
              ? `<span class="mt-0.5 text-accent">${icons.checkFilled('size-6')}</span>`
              : `<span class="mt-0.5 size-6 shrink-0 rounded-full border border-line-strong bg-surface"></span>`
          }
        </div>

        <div class="flex items-start justify-between gap-3 rounded-2xl border border-line bg-surface p-4">
          <div class="min-w-0 flex-1">
            <div class="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
              <span class="text-base font-semibold text-ink">爷爷奶奶的家</span>
              <span class="text-xs text-ink-muted">管理员：陈明</span>
            </div>
            <div class="mt-2.5 flex flex-wrap gap-2">
              <span class="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface-bright py-1 pr-2.5 pl-1 text-xs font-medium text-ink">
                ${avatar('朵', 'duoduo', 'tiny')}朵朵
              </span>
            </div>
          </div>
          <span class="mt-0.5 size-6 shrink-0 rounded-full border border-line-strong bg-surface"></span>
        </div>
      </div>

      ${
        selected
          ? `<label class="mt-5 flex items-start gap-3 rounded-2xl border border-line bg-surface-bright p-4">
              <span class="mt-0.5 inline-flex size-5 shrink-0 items-center justify-center rounded-md ${
                confirmed ? 'bg-accent text-white' : 'border border-line-strong bg-surface'
              }">
                ${confirmed ? icons.tick('size-3.5') : ''}
              </span>
              <span class="text-sm leading-relaxed text-ink">
                我已核对目标家庭为「林悦的家」（管理员：林悦），确认永久绑定且不可收回或转移（仅供你自己的家庭使用，不可用于商业用途）
              </span>
            </label>`
          : ''
      }

      <div class="mt-6 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
        <button type="button" class="inline-flex min-h-12 items-center justify-center rounded-full border border-line-strong bg-surface px-6 text-sm font-semibold text-ink">
          取消
        </button>
        <button type="button" class="inline-flex min-h-12 items-center justify-center rounded-full bg-primary px-6 text-sm font-semibold text-white ${
          selected && confirmed ? '' : 'opacity-45'
        }">
          确认永久解锁
        </button>
      </div>
    </section>
  </div>`;
  return appShell(artBase, main, { activeNav: 'unlock', pendingAll: 0, pendingCurrent: 0, unreadMessages: 2 });
}

export function unlockSuccessPage(artBase, abrsmCover) {
  const main = `
  <div class="mx-auto my-auto flex w-full max-w-2xl flex-col py-6">
    <section class="rounded-card border border-line bg-surface p-7 text-center shadow-card sm:p-10">
      <div class="flex flex-col items-center">
        ${iconBadge('checkCircle', 'mint', 'hero')}
        <span class="mt-4 inline-flex items-center rounded-full bg-mint px-3 py-1 text-xs font-semibold text-mint-ink">已永久解锁</span>
        <h1 class="mt-4 text-2xl font-bold tracking-[-0.025em] text-ink sm:text-3xl">《英皇乐理五级精讲》已永久解锁！</h1>
        <p class="mt-2.5 max-w-md text-sm leading-relaxed text-ink-soft sm:text-base">
          已为「林悦的家」永久开放全部 24 个单元，并自动加入家庭书架。解锁回执已存入你的站内消息。
        </p>
      </div>

      <div class="mt-6 flex items-center gap-4 rounded-2xl border border-line bg-surface-bright p-4 text-left">
        ${bookCover(abrsmCover, 'w-14 sm:w-16')}
        <div class="min-w-0 flex-1">
          <p class="text-base font-semibold text-ink">英皇乐理五级精讲</p>
          <p class="mt-0.5 text-sm text-ink-soft">林悦的家</p>
          <p class="mt-1 text-xs font-medium text-mint-ink">全部 24 个单元已开放</p>
        </div>
      </div>

      <div class="mt-7 flex flex-col gap-3 sm:flex-row sm:justify-center">
        <button type="button" class="inline-flex min-h-12 items-center justify-center rounded-full bg-primary px-7 text-sm font-semibold text-white">
          打开《英皇乐理五级精讲》
        </button>
        <button type="button" class="inline-flex min-h-12 items-center justify-center rounded-full border border-line-strong bg-surface px-6 text-sm font-semibold text-ink">
          查看站内消息
        </button>
      </div>
    </section>
  </div>`;
  return appShell(artBase, main, { activeNav: 'unlock', pendingAll: 0, pendingCurrent: 0, unreadMessages: 1 });
}

export function unlockUsedPage(artBase) {
  const main = `
  <div class="mx-auto my-auto flex w-full max-w-[540px] flex-col py-6">
    <section class="rounded-card border border-line bg-surface px-6 py-12 text-center shadow-card sm:px-10">
      <div class="flex justify-center">${iconBadge('key', 'muted', 'empty')}</div>
      <h1 class="mt-5 text-2xl font-bold tracking-[-0.02em] text-ink">这个解锁码已被使用</h1>
      <p class="mt-2.5 text-sm leading-relaxed text-ink-soft sm:text-base">
        每把解锁钥匙仅可使用一次。如果你需要核实订单或补发，请联系购买渠道客服。
      </p>
      <div class="mt-7 flex flex-col gap-3 sm:flex-row sm:justify-center">
        <button type="button" class="inline-flex min-h-12 items-center justify-center rounded-full bg-primary px-7 text-sm font-semibold text-white">
          换一个解锁码
        </button>
        <button type="button" class="inline-flex min-h-12 items-center justify-center rounded-full border border-line-strong bg-surface px-6 text-sm font-semibold text-ink">
          回到书库
        </button>
      </div>
    </section>
  </div>`;
  return appShell(artBase, main, { activeNav: 'unlock', pendingAll: 0, pendingCurrent: 0, unreadMessages: 0 });
}

export function messagesPage(artBase, { empty = false } = {}) {
  const content = empty
    ? `
    <div class="mx-auto my-auto flex w-full max-w-[540px] flex-col py-8">
      <section class="rounded-card border border-line bg-surface px-6 py-14 text-center shadow-card sm:px-10">
        <div class="flex justify-center">${iconBadge('mail', 'tint', 'empty')}</div>
        <h2 class="mt-5 text-xl font-semibold text-ink">还没有消息</h2>
        <p class="mt-2 text-sm leading-relaxed text-ink-soft">
          解锁回执、钥匙投递和重要通知会出现在这里。
        </p>
      </section>
    </div>`
    : `
    <div class="flex flex-col gap-4">
      <article class="relative overflow-hidden rounded-card border border-line border-l-4 border-l-accent bg-surface p-5 shadow-card sm:p-6">
        <span aria-hidden="true" class="absolute top-4 right-4 size-2 rounded-full bg-badge"></span>
        <div class="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div class="flex items-start gap-4">
            ${iconBadge('key', 'tint', 'sq')}
            <div class="min-w-0 flex-1 pr-4">
              <div class="flex flex-wrap items-center gap-2">
                <span class="inline-flex items-center rounded-full bg-tint px-2.5 py-0.5 text-xs font-semibold text-accent">待领取</span>
                <span class="text-xs text-ink-muted sm:hidden">12月28日 10:15</span>
              </div>
              <h2 class="mt-1.5 text-base font-semibold text-ink">平台为你补发了一把解锁钥匙</h2>
              <p class="mt-0.5 text-sm text-ink-soft">《英皇乐理五级精讲》</p>
              <p class="mt-2 hidden text-xs text-ink-muted sm:block">12月28日 10:15</p>
            </div>
          </div>
          <button type="button" class="inline-flex min-h-11 w-full shrink-0 items-center justify-center rounded-full bg-primary px-6 text-sm font-semibold text-white sm:w-auto">
            去领取
          </button>
        </div>
      </article>

      <article class="relative rounded-card border border-sun-ink/15 bg-sun p-5 shadow-card sm:p-6">
        <span aria-hidden="true" class="absolute top-4 right-4 size-2 rounded-full bg-badge"></span>
        <div class="flex items-start gap-4">
          ${iconBadge('warning', 'surface', 'sq')}
          <div class="min-w-0 flex-1 pr-4">
            <div class="flex flex-wrap items-center gap-2">
              <span class="inline-flex items-center rounded-full bg-surface/80 px-2.5 py-0.5 text-xs font-semibold text-sun-ink">使用警告</span>
              <span class="text-xs text-sun-ink/80 sm:hidden">12月26日 14:20</span>
            </div>
            <h2 class="mt-1.5 text-base font-semibold text-ink">家庭账号使用提醒</h2>
            <p class="mt-1 text-sm leading-relaxed text-ink-soft">
              检测到近期存在多设备高频切换登录情况，为保障家庭学习进度同步与账号安全，请勿将账号共享给非家庭成员使用。
            </p>
            <p class="mt-2 hidden text-xs text-ink-muted sm:block">12月26日 14:20</p>
          </div>
        </div>
      </article>

      <article class="rounded-card border border-line bg-surface p-5 shadow-card sm:p-6">
        <div class="flex items-start gap-4">
          ${iconBadge('checkCircle', 'mint', 'sq')}
          <div class="min-w-0 flex-1">
            <p class="text-xs text-ink-muted sm:hidden">12月20日 09:30</p>
            <h2 class="mt-0.5 text-base font-semibold text-ink sm:mt-0">已永久解锁《思维探险六级》</h2>
            <p class="mt-1 text-sm text-ink-soft">已绑定至「林悦的家」，全部 24 个单元已开放</p>
            <p class="mt-2 hidden text-xs text-ink-muted sm:block">12月20日 09:30</p>
          </div>
        </div>
      </article>

      <article class="rounded-card border border-line bg-surface/90 p-5 shadow-card sm:p-6">
        <div class="flex items-start gap-4">
          ${iconBadge('key', 'muted', 'sq')}
          <div class="min-w-0 flex-1">
            <div class="flex flex-wrap items-center gap-2">
              <span class="inline-flex items-center rounded-full bg-mint px-2.5 py-0.5 text-xs font-semibold text-mint-ink">已领取</span>
              <span class="text-xs text-ink-muted sm:hidden">12月15日 18:05</span>
            </div>
            <h2 class="mt-1.5 text-base font-semibold text-ink">《英皇乐理五级精讲》</h2>
            <p class="mt-0.5 text-sm text-ink-soft">已用于「林悦的家」</p>
            <p class="mt-2 hidden text-xs text-ink-muted sm:block">12月15日 18:05</p>
          </div>
        </div>
      </article>
    </div>`;

  const main = `
  <div class="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6">
    <header class="flex items-center justify-between gap-4">
      <h1 class="text-3xl font-bold tracking-[-0.025em] text-ink">消息</h1>
      ${
        empty
          ? ''
          : `<button type="button" class="inline-flex min-h-11 items-center justify-center rounded-full border border-line bg-surface px-4 text-sm font-medium text-ink shadow-pill">
              全部标为已读
            </button>`
      }
    </header>
    ${content}
  </div>`;
  return appShell(artBase, main, {
    activeNav: 'messages',
    pendingAll: 0,
    pendingCurrent: 0,
    unreadMessages: empty ? 0 : 2,
  });
}
