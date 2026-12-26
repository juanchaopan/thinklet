import type { RevokeReason } from '@thinklet/contracts';
import {
  accountSharingWarningMessage,
  resolveNoticeTemplate,
  revocationMessageForReason,
  slotRentalWarningMessage,
  type InboxMessageContent,
} from './inbox-templates.js';

function expectWithinLimits(content: InboxMessageContent): void {
  expect(content.title.length).toBeGreaterThanOrEqual(1);
  expect(content.title.length).toBeLessThanOrEqual(60);
  expect(content.body.length).toBeGreaterThanOrEqual(1);
  expect(content.body.length).toBeLessThanOrEqual(500);
}

describe('inbox templates', () => {
  it('builds slot_rental_warning and account_sharing_warning within database length limits', () => {
    for (const content of [
      slotRentalWarningMessage(),
      slotRentalWarningMessage('英皇乐理五级精讲'),
      accountSharingWarningMessage(),
      accountSharingWarningMessage('英皇乐理五级精讲'),
    ]) {
      expect(content.title).toBe('书本授权使用提醒');
      expectWithinLimits(content);
      expect(content.body).toContain('仅供自己家庭使用，不可用于商业用途');
    }
  });

  it('resolves preset templates and custom notices', () => {
    expect(resolveNoticeTemplate('slot_rental_warning', { bookTitle: '乐理五级' })).toEqual(
      slotRentalWarningMessage('乐理五级'),
    );
    expect(resolveNoticeTemplate('account_sharing_warning', { title: '自定义标题' })).toMatchObject(
      { title: '自定义标题' },
    );
    expect(resolveNoticeTemplate('custom', { title: '通知标题', body: '通知正文' })).toEqual({
      title: '通知标题',
      body: '通知正文',
    });
    expect(() => resolveNoticeTemplate('custom', { title: '只有标题' })).toThrow();
  });

  it.each<RevokeReason>(['refund', 'slot_rental', 'account_sharing', 'reissue', 'other'])(
    'builds revocation message for reason %s within database length limits',
    (reason) => {
      const content = revocationMessageForReason(reason, '英皇乐理五级精讲');

      expectWithinLimits(content);
      expect(content.body).toContain('《英皇乐理五级精讲》');
    },
  );

  it('lets custom title and body override revocation defaults', () => {
    expect(
      revocationMessageForReason('other', '英皇乐理五级精讲', '特别说明', '请联系客服处理'),
    ).toEqual({ title: '特别说明', body: '请联系客服处理' });
  });
});
