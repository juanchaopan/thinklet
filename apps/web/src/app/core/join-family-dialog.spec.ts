import { screen, within } from '@testing-library/angular';
import { http, HttpResponse } from 'msw';
import { userEvent } from 'vitest/browser';
import { renderApp } from '../../testing/app';
import { GRANDMA_CODE, noDialog, stubFamilyCodes } from '../../testing/families';
import { holdNextGet } from '../../testing/held-answers';
import { worker } from '../../testing/network';
import { errorBody, stubSignedIn } from '../../testing/sample-data';

describe('JoinFamilyDialog', () => {
  it('says nothing about a lookup that fails once the dialog has closed', async () => {
    stubSignedIn();
    const { router } = await renderApp('/join');
    const lookup = holdNextGet(`/api/family-codes/${GRANDMA_CODE}`, () =>
      HttpResponse.json(errorBody('internal'), { status: 500 }),
    );

    await router.navigateByUrl(`/join/${GRANDMA_CODE}`);
    await lookup.reached;
    const dialog = await screen.findByRole('dialog', { name: '申请加入家庭' });
    await userEvent.click(within(dialog).getByRole('button', { name: '取消' }));
    await noDialog();
    await lookup.release();

    expect(router.url).toBe('/join');
    expect(screen.queryByText('出了点问题，请稍后再试')).toBeNull();
  });

  it('returns focus to the code boxes and keeps Escape working after send fails with a code hint', async () => {
    stubSignedIn();
    stubFamilyCodes();
    worker.use(
      http.post('/api/join-requests', () =>
        HttpResponse.json(errorBody('already_member'), { status: 409 }),
      ),
    );
    await renderApp(`/join/${GRANDMA_CODE}`);

    const dialog = await screen.findByRole('dialog', { name: '申请加入这个家庭？' });
    await userEvent.click(within(dialog).getByRole('button', { name: '发送申请' }));

    expect(await within(dialog).findByText('你已经是这个家庭的成员')).toBeTruthy();
    const firstBox = within(dialog).getByRole('textbox', { name: '第 1 位' });
    expect(document.activeElement).toBe(firstBox);

    await userEvent.keyboard('{Escape}');
    await noDialog();
  });
});
