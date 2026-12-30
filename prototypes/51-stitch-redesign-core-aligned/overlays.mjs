import { icons } from './icons.mjs';
import { avatar } from './shell.mjs';
import { dialogModal } from './pages.mjs';

export const popoverOverlay = ({ title, contentHtml, touch, leftPx = 288, topPx = 224, widthCls = 'w-72', actions = true }) => {
  if (touch) {
    return `<div class="fixed inset-0 z-30 flex items-end justify-center px-3 pb-4">
      <div class="absolute inset-0 bg-ink/40 backdrop-blur-[3px]"></div>
      <div class="relative w-full max-w-sheet rounded-sheet border border-line bg-surface p-5 shadow-pop">
        <div class="mb-3 flex items-center justify-between">
          <h2 class="text-base font-semibold text-ink">${title}</h2>
          <span class="inline-flex size-10 items-center justify-center rounded-full text-ink-soft">${icons.close()}</span>
        </div>
        ${contentHtml}
        ${
          actions
            ? `<div class="mt-4 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                 <button type="button" class="inline-flex min-h-11 items-center justify-center rounded-full border border-line-strong bg-surface px-5 text-sm font-medium text-ink">清除</button>
                 <button type="button" class="inline-flex min-h-11 items-center justify-center rounded-full bg-primary px-6 text-sm font-semibold text-white">完成</button>
               </div>`
            : ''
        }
      </div>
    </div>`;
  }
  return `<div class="fixed inset-0 z-30">
    <div class="absolute rounded-3xl border border-line bg-surface p-4 shadow-pop ${widthCls}" style="left:${leftPx}px;top:${topPx}px">
      ${contentHtml}
      ${
        actions
          ? `<div class="mt-3 flex justify-end gap-2 border-t border-line pt-3">
               <button type="button" class="inline-flex min-h-10 items-center justify-center rounded-full px-4 text-sm font-medium text-ink-soft">清除</button>
               <button type="button" class="inline-flex min-h-10 items-center justify-center rounded-full bg-primary px-5 text-sm font-semibold text-white">完成</button>
             </div>`
          : ''
      }
    </div>
  </div>`;
};

export const gradeFilterOverlay = (touch) => {
  const grades = ['学前', '一年级', '二年级', '三年级', '四年级', '五年级', '六年级', '初一', '初二', '初三', '高一', '高二', '高三'];
  const chosen = new Set(['五年级', '六年级']);
  const grid = `<div class="grid grid-cols-3 gap-1.5">
    ${grades
      .map((g, i) => {
        const on = chosen.has(g);
        const cls = on ? 'border-accent/40 bg-tint font-medium text-ink' : 'border-line bg-surface font-normal text-ink';
        return `<button type="button" class="flex min-h-11 items-center gap-1 rounded-xl border px-2.5 text-sm ${cls} ${i === 1 ? 'col-start-1' : ''}">
          <span class="flex-1 text-left">${g}</span>
          ${on ? `<span class="text-accent">${icons.check()}</span>` : ''}
        </button>`;
      })
      .join('')}
  </div>`;
  return popoverOverlay({ title: '年级', contentHtml: grid, touch, leftPx: 300, topPx: 214, widthCls: 'w-80' });
};

export const subjectFilterOverlay = (touch) => {
  const subjects = ['逻辑思维', '音乐', '科学', '编程'];
  const chosen = new Set(['音乐']);
  const grid = `<div class="grid grid-cols-2 gap-1.5">
    ${subjects
      .map((s) => {
        const on = chosen.has(s);
        return `<button type="button" class="flex min-h-11 items-center gap-1 rounded-xl border px-3 text-sm ${on ? 'border-accent/40 bg-tint font-medium text-ink' : 'border-line bg-surface font-normal text-ink'}">
          <span class="flex-1 text-left">${s}</span>
          ${on ? `<span class="text-accent">${icons.check()}</span>` : ''}
        </button>`;
      })
      .join('')}
  </div>`;
  return popoverOverlay({ title: '学科', contentHtml: grid, touch, leftPx: 446, topPx: 214, widthCls: 'w-64' });
};

export const scopeFilterOverlay = (touch) => {
  const items = `
  <div class="flex flex-col gap-0.5">
    <button type="button" class="flex min-h-11 w-full items-center gap-3 rounded-xl bg-tint px-3 text-left text-sm font-medium text-ink">
      <span class="text-accent">${icons.library('size-5')}</span><span class="flex-1">书库</span><span class="text-accent">${icons.check()}</span>
    </button>
    <button type="button" class="flex min-h-11 w-full items-center gap-3 rounded-xl px-3 text-left text-sm font-normal text-ink-soft">
      <span class="text-ink-muted">${icons.family('size-5')}</span><span class="flex-1">我家的书</span>
    </button>
    <div class="my-1 border-t border-line"></div>
    <button type="button" class="flex min-h-11 w-full items-center gap-3 rounded-xl px-3 text-left text-sm font-normal text-ink-soft">
      ${avatar('小', 'xiaomi', 'mark')}<span class="flex-1">小米</span>
    </button>
    <button type="button" class="flex min-h-11 w-full items-center gap-3 rounded-xl px-3 text-left text-sm font-normal text-ink-soft">
      ${avatar('豆', 'doudou', 'mark')}<span class="flex-1">豆豆</span>
    </button>
  </div>`;
  return popoverOverlay({ title: '范围', contentHtml: items, touch, leftPx: 590, topPx: 214, widthCls: 'w-60', actions: false });
};

export const cardMenuOverlay = (touch, coverUrl) => {
  const body = `
    ${
      touch
        ? `<div class="flex items-center gap-3 px-2 pb-3">
             <img src="${coverUrl}" alt="" class="aspect-3/4 w-10 shrink-0 rounded-md object-cover ring-1 ring-line" />
             <p class="min-w-0 flex-1 truncate text-base font-semibold text-ink">思维探险六级</p>
           </div>
           <div class="my-1 border-t border-line"></div>`
        : ''
    }
    <button type="button" class="flex min-h-12 w-full items-center gap-3 rounded-xl px-3 text-left text-sm font-medium text-rose-ink">
      ${icons.door('size-5')}<span>从我家的书里移除</span>
    </button>`;
  if (touch) {
    return `<div class="fixed inset-0 z-30 flex items-end justify-center px-3 pb-4">
      <div class="absolute inset-0 bg-ink/40 backdrop-blur-[3px]"></div>
      <div class="relative w-full max-w-sheet rounded-sheet border border-line bg-surface p-3 shadow-pop">${body}</div>
    </div>`;
  }
  return `<div class="fixed inset-0 z-30">
    <div class="absolute w-56 rounded-3xl border border-line bg-surface p-2 shadow-pop" style="left:608px;top:292px">${body}</div>
  </div>`;
};

export const readersDialogOverlay = ({
  touch,
  title = '谁能读《英皇乐理五级精讲》',
  changed = false,
  retired = false,
  addMode = false,
}) => {
  const rows = addMode
    ? [{ n: '乐', c: 'lele', name: '乐乐', on: true, disabled: false }]
    : [
        { n: '小', c: 'xiaomi', name: '小米', on: true, disabled: false },
        { n: '豆', c: 'doudou', name: '豆豆', on: changed, disabled: retired },
      ];
  const bodyHtml = `
    <p class="mt-1 text-sm text-ink-muted">${addMode ? '选择要新分派这本书的孩子' : '选择可以在自己设备上阅读这本书的孩子'}</p>
    <div class="mt-4 flex flex-col gap-2.5">
      ${rows
        .map(
          (r) => `<button type="button" class="flex min-h-14 w-full items-center gap-3 rounded-xl border px-3.5 text-left ${
            r.on ? 'border-accent bg-tint text-ink' : 'border-line bg-surface text-ink'
          } ${r.disabled ? 'opacity-45' : ''}">
            ${avatar(r.n, r.c, 'large')}
            <span class="flex-1 text-sm font-medium">${r.name}</span>
            ${r.on ? `<span class="text-accent">${icons.checkCircle()}</span>` : ''}
          </button>`,
        )
        .join('')}
      ${retired ? `<p class="pt-1 text-xs text-ink-muted">下架的书不能再分派</p>` : ''}
    </div>`;
  const actionsHtml = `
    <button type="button" class="inline-flex min-h-11 items-center justify-center rounded-full border border-line-strong bg-surface px-6 text-sm font-medium text-ink">取消</button>
    ${changed || addMode ? `<button type="button" class="inline-flex min-h-11 items-center justify-center rounded-full bg-primary px-6 text-sm font-semibold text-white">确定</button>` : ''}`;
  return dialogModal({ title, bodyHtml, actionsHtml, size: 'medium', touch });
};

export const familyMenuOverlay = (touch, { animate = false } = {}) => {
  const entries = `
    <button type="button" class="flex min-h-11 w-full items-center gap-3 rounded-xl bg-tint px-3 text-left text-sm font-medium text-ink">
      <span class="text-accent">${icons.family()}</span>
      <span class="flex-1">乐乐一家</span>
      <span class="rounded-full bg-sun px-2 py-0.5 text-xs font-medium text-sun-ink">管理员</span>
      <span class="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-badge px-1.5 text-xs font-medium text-white">1</span>
      <span class="text-accent">${icons.check()}</span>
    </button>
    <button type="button" class="flex min-h-11 w-full items-center gap-3 rounded-xl px-3 text-left text-sm font-normal text-ink-soft">
      <span class="text-ink-muted">${icons.family()}</span>
      <span class="flex-1">外婆家</span>
      <span class="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-badge px-1.5 text-xs font-medium text-white">1</span>
    </button>
    <div class="my-2 border-t border-line"></div>
    <button type="button" class="flex min-h-11 w-full items-center gap-3 rounded-xl px-3 text-left text-sm font-medium text-ink">
      <span class="text-accent">${icons.seedling()}</span>
      <span>创建家庭</span>
    </button>`;
  if (touch) {
    return `<div class="fixed inset-0 z-30 flex items-end justify-center px-3 pb-4">
      <div class="absolute inset-0 bg-ink/40 backdrop-blur-[3px] ${animate ? 'animate-fade' : ''}"></div>
      <div class="relative w-full max-w-sheet rounded-sheet border border-line bg-surface p-3 shadow-pop ${animate ? 'animate-float' : ''}">${entries}</div>
    </div>`;
  }
  return `<div class="fixed inset-0 z-30">
    <div class="absolute w-72 origin-top-left rounded-3xl border border-line bg-surface p-2 shadow-pop ${animate ? 'animate-drop' : ''}" style="left:16px;top:128px">${entries}</div>
  </div>`;
};

export const userMenuOverlay = (touch) => {
  const entries = `
    <div class="flex items-center gap-3 px-3 py-3">
      ${avatar('林', 'lin', 'large')}
      <p class="text-sm font-semibold text-ink">林妈妈</p>
    </div>
    <div class="my-1 border-t border-line"></div>
    <a class="flex min-h-11 w-full items-center gap-3 rounded-xl px-3 text-sm font-normal text-ink-soft">
      <span class="text-ink-soft">${icons.mail()}</span><span class="flex-1">消息</span>
      <span class="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-rose px-1.5 text-xs font-medium text-rose-ink">3</span>
    </a>
    <a class="flex min-h-11 w-full items-center gap-3 rounded-xl px-3 text-sm font-normal text-ink-soft">
      <span class="text-ink-soft">${icons.key()}</span><span class="flex-1">输入解锁码</span>
    </a>
    <a class="flex min-h-11 w-full items-center gap-3 rounded-xl px-3 text-sm font-normal text-ink-soft">
      <span class="text-ink-soft">${icons.userPlus()}</span><span class="flex-1">加入家庭</span>
      <span class="block size-1.5 shrink-0 rounded-full bg-accent"></span>
    </a>
    <a class="flex min-h-11 w-full items-center gap-3 rounded-xl px-3 text-sm font-normal text-ink-soft">
      <span class="text-ink-soft">${icons.settings()}</span><span class="flex-1">个人设置</span>
    </a>`;
  if (touch) {
    return `<div class="fixed inset-0 z-30 flex items-end justify-center px-3 pb-4">
      <div class="absolute inset-0 bg-ink/40 backdrop-blur-[3px]"></div>
      <div class="relative w-full max-w-sheet rounded-sheet border border-line bg-surface p-3 shadow-pop">${entries}</div>
    </div>`;
  }
  return `<div class="fixed inset-0 z-30">
    <div class="absolute right-6 top-16 w-72 rounded-3xl border border-line bg-surface p-2 shadow-pop">${entries}</div>
  </div>`;
};

export const createFamilyDialogOverlay = (touch) =>
  dialogModal({
    title: '创建家庭',
    iconName: 'seedling',
    iconTone: 'tint',
    size: 'large',
    touch,
    bodyHtml: `
      <div class="mt-5 flex flex-col gap-4">
        <label class="block">
          <span class="block text-sm font-medium text-ink">家庭名称</span>
          <input type="text" value="林妈妈的家" class="mt-1.5 min-h-11 w-full rounded-xl border border-accent bg-surface px-4 text-sm text-ink ring-2 ring-accent/15 outline-none" />
        </label>
        <div>
          <span class="block text-sm font-medium text-ink">时区</span>
          <div class="mt-1.5 flex min-h-11 items-center justify-between rounded-xl border border-line-strong bg-surface px-4 text-sm text-ink">
            <span>Asia/Shanghai（UTC+08:00）</span>
            ${icons.chevron('size-4 text-ink-muted')}
          </div>
        </div>
      </div>`,
    actionsHtml: `
      <button type="button" class="inline-flex min-h-11 items-center justify-center rounded-full border border-line-strong bg-surface px-6 text-sm font-medium text-ink">取消</button>
      <button type="button" class="inline-flex min-h-11 items-center justify-center rounded-full bg-primary px-6 text-sm font-semibold text-white">创建</button>`,
  });

export const loginFailedOverlay = (touch) =>
  dialogModal({
    title: '登录没有成功',
    iconName: 'wrench',
    iconTone: 'rose',
    touch,
    bodyHtml: `<p class="mt-3 text-sm leading-relaxed text-ink-soft">可能是取消了登录，或者连接出了问题。可以再试一次。</p>`,
    actionsHtml: `
      <button type="button" class="inline-flex min-h-11 items-center justify-center rounded-full border border-line-strong bg-surface px-6 text-sm font-medium text-ink">关闭</button>
      <button type="button" class="inline-flex min-h-11 items-center justify-center rounded-full bg-primary px-6 text-sm font-semibold text-white">再试一次</button>`,
  });

export const accountDeletedOverlay = (touch) =>
  dialogModal({
    title: '你的账号已删除',
    iconName: 'door',
    iconTone: 'tint',
    touch,
    bodyHtml: `<p class="mt-3 text-sm leading-relaxed text-ink-soft">你在好奇星球上的账号和数据都已删掉。</p>`,
    actionsHtml: `<button type="button" class="inline-flex min-h-11 items-center justify-center rounded-full bg-primary px-6 text-sm font-semibold text-white">关闭</button>`,
  });

export const withdrawConfirmOverlay = (touch) =>
  dialogModal({
    title: '不让小米读《英皇乐理五级精讲》？',
    iconName: 'door',
    iconTone: 'rose',
    touch,
    bodyHtml: `<p class="mt-3 text-sm leading-relaxed text-ink-soft">小米在这本书上的学习记录会一起删掉，不能恢复。</p>`,
    actionsHtml: `
      <button type="button" class="inline-flex min-h-11 items-center justify-center rounded-full border border-line-strong bg-surface px-6 text-sm font-medium text-ink">取消</button>
      <button type="button" class="inline-flex min-h-11 items-center justify-center rounded-full bg-rose-ink px-6 text-sm font-semibold text-white">不让读</button>`,
  });

export const removeBookOverlay = (touch) =>
  dialogModal({
    title: '从我家的书里移除《思维探险六级》？',
    iconName: 'door',
    iconTone: 'rose',
    touch,
    bodyHtml: `<p class="mt-3 text-sm leading-relaxed text-ink-soft">这本书还在书库里时，可以再获取。</p>`,
    actionsHtml: `
      <button type="button" class="inline-flex min-h-11 items-center justify-center rounded-full border border-line-strong bg-surface px-6 text-sm font-medium text-ink">取消</button>
      <button type="button" class="inline-flex min-h-11 items-center justify-center rounded-full bg-rose-ink px-6 text-sm font-semibold text-white">移除</button>`,
  });

export const offlineToastOverlay = () => `
<div class="pointer-events-none fixed inset-x-4 top-20 z-30 mx-auto flex max-w-md flex-col gap-2">
  <div class="flex items-center gap-3 rounded-2xl bg-rose-ink px-4 py-3 text-white shadow-pop">
    <span class="flex size-8 shrink-0 items-center justify-center rounded-xl bg-white/15">${icons.wifiOff('size-5')}</span>
    <span class="flex-1 text-sm font-medium">网络断开了，连上以后再试</span>
    <span class="-my-1.5 -mr-2 inline-flex size-11 items-center justify-center rounded-full text-white/80">${icons.close()}</span>
  </div>
</div>`;
