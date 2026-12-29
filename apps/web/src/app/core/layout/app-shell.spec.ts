import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, type Routes } from '@angular/router';
import { screen, within } from '@testing-library/angular';
import { http, HttpResponse } from 'msw';
import { page, userEvent } from 'vitest/browser';
import { expectNoAxeViolations } from '../../../testing/accessibility';
import { settleAnimations } from '../../../testing/animations';
import { renderApp } from '../../../testing/app';
import { worker } from '../../../testing/network';
import { emulateTouch } from '../../../testing/pointer';
import {
  ERROR_NUMBER,
  GRANDMA_FAMILY_ID,
  LINYUE_FAMILY_ID,
  LINYUE_WITH_REQUESTS,
  LINYUE_WITH_RESULTS,
  LINYUE_WITHOUT_FAMILY,
  REQUEST_ID,
  linyueWaitingFor,
  stubSignedIn,
} from '../../../testing/sample-data';
import { expectScreenshotsAtEverySize } from '../../../testing/screenshots';
import { VIEWPORTS } from '../../../testing/viewports';
import { PageProblem } from '../../shared/ui/page-problem';
import { FamilyCreation } from '../family-creation';
import { makeFamilyCurrent, requireParent } from '../guards';
import { AppShell } from './app-shell';

/** A family page that could not be shown, as the family pages show it. */
@Component({
  imports: [PageProblem],
  host: { class: 'flex flex-1 flex-col' },
  template: `<app-page-problem [kind]="kind" [requestId]="requestId" />`,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class ProblemPage {
  private readonly query = inject(ActivatedRoute).snapshot.queryParamMap;
  protected readonly kind = this.query.get('problem') === 'server' ? 'server' : 'not-found';
  protected readonly requestId = REQUEST_ID;
}

@Component({ template: '', changeDetection: ChangeDetectionStrategy.OnPush })
class Blank {}

/**
 * The signed-in frame around blank pages and the family pages, which use the
 * guard the family routes use: opening a family makes it current.
 */
const FRAME_ROUTES: Routes = [
  {
    path: '',
    component: AppShell,
    canActivate: [requireParent],
    children: [
      { path: '', component: Blank },
      { path: 'families/:familyId', canActivate: [makeFamilyCurrent], component: ProblemPage },
      {
        path: 'families/:familyId/children',
        canActivate: [makeFamilyCurrent],
        component: Blank,
      },
      { path: 'messages', component: Blank },
      { path: 'unlock', component: Blank },
      { path: 'join', component: Blank },
      { path: 'profile', component: Blank },
    ],
  },
];

/** A family that is not one of the parent's. */
const STRANGE_FAMILY_ID = 'f0f0f0f0-0000-4000-8000-000000000000';

/** 加入家庭 as screen readers hear it while request results wait to be seen. */
const JOIN_WITH_NEWS = /^加入家庭\s*，有新的申请结果$/;

/**
 * The avatar's button as screen readers hear it: "林悦的菜单", the name
 * standing apart from the rest, and the request results not yet seen.
 */
const AVATAR = /^林悦\s*的菜单$/;
const AVATAR_WITH_NEWS = /^林悦\s*的菜单\s*，有新的申请结果$/;
const AVATAR_WITH_UNREAD = /^林悦\s*的菜单\s*，2 条未读消息$/;

const isShown = (element: HTMLElement) => element.getClientRects().length > 0;

/** The one family menu on screen: the sidebar from 1024 px, the tab bar below. */
const visibleMenu = () => {
  const visible = screen
    .getAllByRole('navigation', { name: '主菜单', hidden: true })
    .filter(isShown);
  expect(visible).toHaveLength(1);
  return visible[0];
};

/** The parent's own group in the sidebar. */
const parentGroup = () => screen.getByRole('navigation', { name: '林悦' });

const avatarButton = () => screen.getByRole('button', { name: /^林悦\s*的菜单/ });

const linkTexts = (container: HTMLElement) =>
  within(container)
    .getAllByRole('link')
    .map((link) => link.textContent?.replace(/\s+/g, ''));

/** The red counts in both family menus, the sidebar's and the tab bar's, as they read. */
const menuCounts = () =>
  Array.from(document.querySelectorAll('nav[aria-label="主菜单"]'), (menu) =>
    Array.from(menu.querySelectorAll('[appBadge]'), (badge) => badge.textContent?.trim()),
  );

/** Opens the family menu and chooses 外婆家. */
async function switchToGrandma(): Promise<void> {
  await userEvent.click(screen.getByRole('button', { name: /^林悦的家 切换家庭/ }));
  await userEvent.click(await screen.findByRole('menuitem', { name: /外婆家/ }));
}

describe('AppShell', () => {
  beforeEach(() => {
    stubSignedIn();
  });

  describe('from 1024 px', () => {
    it("puts the family's pages and the parent's own group in the sidebar", async () => {
      await renderApp('/', { routes: FRAME_ROUTES });

      const menu = visibleMenu();
      expect(menu.closest('aside')).not.toBeNull();
      const links = within(menu).getAllByRole('link');
      expect(linkTexts(menu)).toEqual(['书库', '孩子', '家庭管理']);
      expect(links[0]?.getAttribute('href')).toBe('/');
      expect(links[1]?.getAttribute('href')).toBe(`/families/${LINYUE_FAMILY_ID}/children`);
      expect(links[2]?.getAttribute('href')).toBe(`/families/${LINYUE_FAMILY_ID}`);
      expect(links[0]?.getAttribute('aria-current')).toBe('page');

      const group = parentGroup();
      expect(group.closest('aside')).not.toBeNull();
      expect(group.textContent).toContain('林悦');
      expect(linkTexts(group)).toEqual(['消息', '输入解锁码', '加入家庭', '个人设置']);
      expect(within(group).getByRole('link', { name: '消息' }).getAttribute('href')).toBe(
        '/messages',
      );
      expect(within(group).getByRole('link', { name: '输入解锁码' }).getAttribute('href')).toBe(
        '/unlock',
      );
      expect(within(group).getByRole('link', { name: '加入家庭' }).getAttribute('href')).toBe(
        '/join',
      );
      expect(within(group).getByRole('link', { name: '个人设置' }).getAttribute('href')).toBe(
        '/profile',
      );
      await expectNoAxeViolations();
    });

    it('heads the group with the name, which is not a link', async () => {
      await renderApp('/', { routes: FRAME_ROUTES });

      expect(within(parentGroup()).queryByRole('link', { name: /林悦/ })).toBeNull();
    });

    it('shows no avatar above the content', async () => {
      await renderApp('/', { routes: FRAME_ROUTES });

      expect(screen.queryByRole('button', { name: /的菜单/ })).toBeNull();
    });

    it('marks 个人设置 and 加入家庭 as current on their pages', async () => {
      const { router, fixture } = await renderApp('/profile', { routes: FRAME_ROUTES });

      expect(
        within(parentGroup()).getByRole('link', { name: '个人设置' }).getAttribute('aria-current'),
      ).toBe('page');

      await router.navigateByUrl('/join');
      await fixture.whenStable();

      expect(
        within(parentGroup()).getByRole('link', { name: '加入家庭' }).getAttribute('aria-current'),
      ).toBe('page');
    });

    it('marks 孩子 alone as current on the children page', async () => {
      await renderApp(`/families/${LINYUE_FAMILY_ID}/children`, { routes: FRAME_ROUTES });

      const current = within(visibleMenu())
        .getAllByRole('link')
        .filter((link) => link.getAttribute('aria-current') === 'page');
      expect(current.map((link) => link.textContent?.trim())).toEqual(['孩子']);
    });

    it('puts a red dot on 加入家庭 while request results wait to be seen', async () => {
      stubSignedIn(LINYUE_WITH_RESULTS);
      await renderApp('/', { routes: FRAME_ROUTES });

      const join = within(parentGroup()).getByRole('link', { name: JOIN_WITH_NEWS });
      expect(join.querySelector('[appDot]')).not.toBeNull();
      await expectNoAxeViolations();
    });

    it('shows the unread count pill on 消息, capped at 99+', async () => {
      stubSignedIn({ ...LINYUE_WITH_RESULTS, unreadMessages: 120 });
      await renderApp('/', { routes: FRAME_ROUTES });

      const messages = within(parentGroup()).getByRole('link', {
        name: /^消息\s*，99\+ 条未读消息$/,
      });
      expect(messages.querySelector('[appBadge]')?.textContent?.trim()).toBe('99+');
      await expectNoAxeViolations();
    });

    it('shows no red dot without request results', async () => {
      await renderApp('/', { routes: FRAME_ROUTES });

      expect(parentGroup().querySelector('[appDot]')).toBeNull();
    });
  });

  describe('below 1024 px', () => {
    beforeEach(async () => {
      await page.viewport(VIEWPORTS.phone.width, VIEWPORTS.phone.height);
    });

    it("puts the family's pages in a tab bar and the avatar in the top bar", async () => {
      await renderApp('/', { routes: FRAME_ROUTES });

      const menu = visibleMenu();
      expect(menu.closest('aside')).toBeNull();
      expect(menu.getBoundingClientRect().bottom).toBe(VIEWPORTS.phone.height);
      expect(linkTexts(menu)).toEqual(['书库', '孩子', '家庭管理']);
      expect(screen.getByRole('button', { name: AVATAR }).closest('header')).not.toBeNull();
      expect(screen.queryByRole('navigation', { name: '林悦' })).toBeNull();
      await expectNoAxeViolations();
    });

    it('puts a red dot on the avatar while request results or unread messages wait', async () => {
      stubSignedIn(LINYUE_WITH_RESULTS);
      await renderApp('/', { routes: FRAME_ROUTES });

      expect(screen.getByRole('button', { name: AVATAR_WITH_NEWS })).toBeTruthy();
      await expectNoAxeViolations();
    });

    it('puts a red dot on the avatar when unread messages exist without request results', async () => {
      stubSignedIn({ ...LINYUE_WITH_RESULTS, requestResults: 0, unreadMessages: 2 });
      await renderApp('/', { routes: FRAME_ROUTES });

      expect(screen.getByRole('button', { name: AVATAR_WITH_UNREAD })).toBeTruthy();
      await expectNoAxeViolations();
    });

    it('opens the parent menu from the avatar as a floating sheet on a touch screen', async () => {
      stubSignedIn({ ...LINYUE_WITH_RESULTS, unreadMessages: 2 });
      await emulateTouch(true);
      const { router, fixture } = await renderApp('/', { routes: FRAME_ROUTES });

      await userEvent.click(avatarButton());
      const menu = await screen.findByRole('menu', { name: '林悦' });
      settleAnimations();

      const sheet = menu.parentElement ?? menu;
      expect(VIEWPORTS.phone.height - sheet.getBoundingClientRect().bottom).toBe(12);
      const items = within(menu).getAllByRole('menuitem');
      expect(items.map((item) => item.textContent?.replace(/\s+/g, ''))).toEqual([
        '消息2，2条未读消息',
        '输入解锁码',
        '加入家庭，有新的申请结果',
        '个人设置',
      ]);
      expect(items[0]?.querySelector('[appBadge]')?.textContent?.trim()).toBe('2');
      expect(items[2]?.querySelector('[appDot]')).not.toBeNull();
      await expectNoAxeViolations();

      await userEvent.click(within(menu).getByRole('menuitem', { name: '个人设置' }));
      await fixture.whenStable();

      expect(router.url).toBe('/profile');
      await vi.waitFor(() => {
        expect(screen.queryByRole('menu')).toBeNull();
      });
      expect(avatarButton().classList).toContain('bg-tint');
    });

    it('drops the parent menu down from the avatar with a mouse', async () => {
      await page.viewport(VIEWPORTS.tablet.width, VIEWPORTS.tablet.height);
      const { router, fixture } = await renderApp('/', { routes: FRAME_ROUTES });
      const avatar = avatarButton();

      await userEvent.click(avatar);
      const menu = await screen.findByRole('menu', { name: '林悦' });
      settleAnimations();

      const button = avatar.getBoundingClientRect();
      const dropDown = menu.getBoundingClientRect();
      expect(dropDown.top - button.bottom).toBeCloseTo(4, 0);
      expect(dropDown.right).toBeCloseTo(button.right, 0);
      await vi.waitFor(() => {
        expect(document.activeElement).toBe(within(menu).getAllByRole('menuitem')[0]);
      });

      await userEvent.click(within(menu).getByRole('menuitem', { name: '加入家庭' }));
      await fixture.whenStable();

      expect(router.url).toBe('/join');
    });

    it('closes the parent menu with Escape and gives the focus back to the avatar', async () => {
      await renderApp('/', { routes: FRAME_ROUTES });

      await userEvent.click(avatarButton());
      await screen.findByRole('menu', { name: '林悦' });
      await userEvent.keyboard('{Escape}');

      await vi.waitFor(() => {
        expect(screen.queryByRole('menu')).toBeNull();
      });
      expect(document.activeElement).toBe(avatarButton());
    });
  });

  describe('the count of join requests waiting', () => {
    it('is not shown while none wait', async () => {
      await renderApp('/', { routes: FRAME_ROUTES });

      expect(menuCounts()).toEqual([[], []]);
      expect(within(visibleMenu()).getByRole('link', { name: '家庭管理' })).toBeTruthy();
    });

    it('stands on 家庭管理 in the sidebar and the tab bar for the admin', async () => {
      stubSignedIn(LINYUE_WITH_REQUESTS);
      await renderApp('/', { routes: FRAME_ROUTES });

      expect(menuCounts()).toEqual([['2'], ['2']]);
      expect(
        within(visibleMenu()).getByRole('link', { name: /^家庭管理\s*，2 个申请等你处理$/ }),
      ).toBeTruthy();
      await expectNoAxeViolations();

      await page.viewport(VIEWPORTS.phone.width, VIEWPORTS.phone.height);

      expect(
        within(visibleMenu()).getByRole('link', { name: /^家庭管理\s*，2 个申请等你处理$/ }),
      ).toBeTruthy();
    });

    it('reads 99+ past 99', async () => {
      stubSignedIn(linyueWaitingFor(120));
      await renderApp('/', { routes: FRAME_ROUTES });

      expect(menuCounts()).toEqual([['99+'], ['99+']]);
      expect(
        within(visibleMenu()).getByRole('link', { name: /^家庭管理\s*，99\+ 个申请等你处理$/ }),
      ).toBeTruthy();
    });

    it('is not on 家庭管理 in a family the parent does not run', async () => {
      stubSignedIn(LINYUE_WITH_REQUESTS);
      localStorage.setItem('thinklet.currentFamilyId', GRANDMA_FAMILY_ID);
      await renderApp('/', { routes: FRAME_ROUTES });

      expect(linkTexts(visibleMenu())).toEqual(['书库', '孩子', '家庭管理']);
      expect(menuCounts()).toEqual([[], []]);
    });
  });

  it('shows the same three pages to a parent who is not the admin', async () => {
    localStorage.setItem('thinklet.currentFamilyId', GRANDMA_FAMILY_ID);
    await renderApp('/', { routes: FRAME_ROUTES });

    expect(linkTexts(visibleMenu())).toEqual(['书库', '孩子', '家庭管理']);
  });

  it('opens the family used last on this browser, else the one joined first', async () => {
    localStorage.setItem('thinklet.currentFamilyId', STRANGE_FAMILY_ID);
    await renderApp('/', { routes: FRAME_ROUTES });

    expect(screen.getAllByRole('button', { name: /林悦的家/ }).length).toBeGreaterThan(0);
  });

  describe('the family menu', () => {
    it('lists the families in joining order, the current one ticked, then 创建家庭', async () => {
      await renderApp('/', { routes: FRAME_ROUTES });

      await userEvent.click(screen.getByRole('button', { name: '林悦的家 切换家庭' }));
      const menu = await screen.findByRole('menu', { name: '切换家庭' });
      const items = within(menu).getAllByRole('menuitem');
      expect(items.map((item) => item.textContent?.replace(/\s+/g, ''))).toEqual([
        '林悦的家管理员',
        '外婆家',
        '创建家庭',
      ]);
      expect(items[0]?.getAttribute('aria-current')).toBe('true');
      expect(within(menu).getByRole('separator')).toBeTruthy();
      await expectNoAxeViolations();
    });

    it('asks for the create dialog with 创建家庭', async () => {
      await renderApp('/', { routes: FRAME_ROUTES });
      const creation = TestBed.inject(FamilyCreation);

      await userEvent.click(screen.getByRole('button', { name: '林悦的家 切换家庭' }));
      await userEvent.click(await screen.findByRole('menuitem', { name: '创建家庭' }));

      expect(creation.requested()).toBe(true);
      await vi.waitFor(() => {
        expect(screen.queryByRole('menu')).toBeNull();
      });
    });

    it('switches families on the library, stays there and remembers the choice', async () => {
      const { router, fixture } = await renderApp('/', { routes: FRAME_ROUTES });

      await switchToGrandma();
      await fixture.whenStable();

      expect(router.url).toBe('/');
      expect(localStorage.getItem('thinklet.currentFamilyId')).toBe(GRANDMA_FAMILY_ID);
      expect(screen.getAllByRole('button', { name: /外婆家/ }).length).toBeGreaterThan(0);
      expect(
        within(visibleMenu()).getByRole('link', { name: '家庭管理' }).getAttribute('href'),
      ).toBe(`/families/${GRANDMA_FAMILY_ID}`);
      await vi.waitFor(() => {
        expect(screen.queryByRole('menu')).toBeNull();
      });
    });

    it.each([
      [
        'the children page',
        `/families/${LINYUE_FAMILY_ID}/children`,
        `/families/${GRANDMA_FAMILY_ID}/children`,
      ],
      ['the family page', `/families/${LINYUE_FAMILY_ID}`, `/families/${GRANDMA_FAMILY_ID}`],
      ['the profile', '/profile', '/profile'],
      ['the join page', '/join', '/join'],
    ])('goes from %s to the page the rules give', async (_page, from, to) => {
      const { fixture, router } = await renderApp(from, { routes: FRAME_ROUTES });

      await switchToGrandma();
      await fixture.whenStable();

      expect(router.url).toBe(to);
    });

    it('opens with the keyboard and gives the focus back when it closes', async () => {
      await renderApp('/', { routes: FRAME_ROUTES });
      const trigger = screen.getByRole('button', { name: '林悦的家 切换家庭' });

      trigger.focus();
      await userEvent.keyboard('{Enter}');
      const menu = await screen.findByRole('menu');
      await vi.waitFor(() => {
        expect(document.activeElement).toBe(within(menu).getAllByRole('menuitem')[0]);
      });
      await userEvent.keyboard('{Escape}');

      await vi.waitFor(() => {
        expect(screen.queryByRole('menu')).toBeNull();
      });
      expect(document.activeElement).toBe(trigger);
    });

    it('opens as a sheet on a touch screen', async () => {
      await emulateTouch(true);
      await renderApp('/', { routes: FRAME_ROUTES });

      await userEvent.click(screen.getByRole('button', { name: '林悦的家 切换家庭' }));
      const menu = await screen.findByRole('menu', { name: '切换家庭' });
      const sheet = menu.parentElement ?? menu;
      settleAnimations();

      expect(VIEWPORTS.desktop.height - sheet.getBoundingClientRect().bottom).toBe(16);
      expect(sheet.getBoundingClientRect().width).toBe(560);
      await expectNoAxeViolations();
    });
  });

  describe('opening a family from its address', () => {
    it('makes that family the current one', async () => {
      await renderApp(`/families/${GRANDMA_FAMILY_ID}`, { routes: FRAME_ROUTES });

      expect(localStorage.getItem('thinklet.currentFamilyId')).toBe(GRANDMA_FAMILY_ID);
      expect(screen.getAllByRole('button', { name: /外婆家/ }).length).toBeGreaterThan(0);
    });

    it('leaves the current family alone for a family the parent is not in', async () => {
      await renderApp(`/families/${STRANGE_FAMILY_ID}`, { routes: FRAME_ROUTES });

      expect(localStorage.getItem('thinklet.currentFamilyId')).toBeNull();
      expect(screen.getAllByRole('button', { name: /林悦的家/ }).length).toBeGreaterThan(0);
    });
  });

  describe('for a parent without a family', () => {
    beforeEach(() => {
      stubSignedIn(LINYUE_WITHOUT_FAMILY, []);
    });

    it('shows the bare frame: the full logo and the avatar with the name, no menus', async () => {
      await renderApp('/profile', { routes: FRAME_ROUTES });

      expect(screen.queryAllByRole('navigation')).toHaveLength(0);
      expect(screen.getByRole('img', { name: '好奇星球' })).toBeTruthy();
      expect(screen.getByRole('button', { name: AVATAR }).textContent).toContain('林悦');
      await expectNoAxeViolations();
    });

    it('opens the same parent menu from the avatar', async () => {
      const { router, fixture } = await renderApp('/profile', { routes: FRAME_ROUTES });

      await userEvent.click(avatarButton());
      const menu = await screen.findByRole('menu', { name: '林悦' });
      expect(
        within(menu)
          .getAllByRole('menuitem')
          .map((item) => item.textContent?.trim()),
      ).toEqual(['消息', '输入解锁码', '加入家庭', '个人设置']);

      await userEvent.click(within(menu).getByRole('menuitem', { name: '加入家庭' }));
      await fixture.whenStable();

      expect(router.url).toBe('/join');
    });
  });

  it('shows 找不到这个家庭 in the frame, with the way back', async () => {
    await renderApp(`/families/${LINYUE_FAMILY_ID}`, { routes: FRAME_ROUTES });

    expect(screen.getByRole('heading', { name: '找不到这个家庭' })).toBeTruthy();
    expect(screen.getByRole('button', { name: '回到我的家庭' })).toBeTruthy();
    await expectNoAxeViolations();
    await expectScreenshotsAtEverySize('error-not-found');
  });

  it('shows 页面没能打开 in the frame, with the error number and 重试', async () => {
    await renderApp(`/families/${LINYUE_FAMILY_ID}?problem=server`, { routes: FRAME_ROUTES });

    expect(screen.getByRole('heading', { name: '页面没能打开' })).toBeTruthy();
    expect(screen.getByText(`错误编号 ${ERROR_NUMBER}`)).toBeTruthy();
    expect(screen.getByRole('button', { name: '重试' })).toBeTruthy();
    expect(
      within(visibleMenu()).getByRole('link', { name: '家庭管理' }).getAttribute('aria-current'),
    ).toBe('page');
    await expectNoAxeViolations();
    await expectScreenshotsAtEverySize('error-server');
  });

  it('refreshes the waiting count and the red dot when another page opens', async () => {
    const { router, fixture } = await renderApp('/', { routes: FRAME_ROUTES });
    worker.use(
      http.get('/api/me', () => HttpResponse.json({ ...linyueWaitingFor(3), requestResults: 2 })),
    );

    await router.navigateByUrl('/profile');
    await fixture.whenStable();

    await vi.waitFor(() => {
      expect(within(visibleMenu()).getByRole('link', { name: /^家庭管理.*3/ })).toBeTruthy();
    });
    expect(within(parentGroup()).getByRole('link', { name: JOIN_WITH_NEWS })).toBeTruthy();
  });

  it('refreshes the counts when switching families on the same page', async () => {
    const { fixture } = await renderApp('/', { routes: FRAME_ROUTES });
    worker.use(http.get('/api/me', () => HttpResponse.json(LINYUE_WITH_RESULTS)));

    await switchToGrandma();
    await fixture.whenStable();

    await vi.waitFor(() => {
      expect(within(parentGroup()).getByRole('link', { name: JOIN_WITH_NEWS })).toBeTruthy();
    });
  });
});
