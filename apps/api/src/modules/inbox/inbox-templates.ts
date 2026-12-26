import type { OpsNoticeTemplate, RevokeReason } from '@thinklet/contracts';

/** Title and body of a Simplified Chinese message delivered to a parent's inbox. */
export interface InboxMessageContent {
  title: string;
  body: string;
}

const WARNING_TITLE = '书本授权使用提醒';

function bookLabel(bookTitle?: string): string {
  return bookTitle === undefined ? '本书' : `《${bookTitle}》`;
}

/** Preset warning copy for suspected child-slot rotation or commercial rental. */
export function slotRentalWarningMessage(bookTitle?: string): InboxMessageContent {
  return {
    title: WARNING_TITLE,
    body: `系统检测到你的家庭近期频繁更换阅读${bookLabel(bookTitle)}的孩子名额。好奇星球的书本解锁授权仅供自己家庭使用，不可用于商业用途或对外出租名额。如系正常家庭使用可忽略本提醒；若存在违规共享，请及时停止，以免影响书本授权的正常使用。`,
  };
}

/** Preset warning copy for suspected multi-household child account sharing. */
export function accountSharingWarningMessage(bookTitle?: string): InboxMessageContent {
  return {
    title: WARNING_TITLE,
    body: `系统检测到你的家庭孩子账号近期在学习${bookLabel(bookTitle)}期间频繁重设密码、撤销设备或存在多人轮流登录情况。好奇星球的书本解锁授权仅供自己家庭使用，不可用于商业用途或跨家庭共享账号。如系正常家庭使用可忽略本提醒；若存在违规共享，请及时停止，以免影响书本授权的正常使用。`,
  };
}

/** Resolves a preset ops notice template or custom title/body into final message text. */
export function resolveNoticeTemplate(
  template: OpsNoticeTemplate,
  input: { bookTitle?: string; title?: string; body?: string },
): InboxMessageContent {
  if (template === 'slot_rental_warning') {
    const preset = slotRentalWarningMessage(input.bookTitle);
    return { title: input.title ?? preset.title, body: input.body ?? preset.body };
  }
  if (template === 'account_sharing_warning') {
    const preset = accountSharingWarningMessage(input.bookTitle);
    return { title: input.title ?? preset.title, body: input.body ?? preset.body };
  }
  if (input.title === undefined || input.body === undefined) {
    throw new Error('Custom notice requires both title and body');
  }
  return { title: input.title, body: input.body };
}

function defaultRevocationMessage(reason: RevokeReason, bookTitle: string): InboxMessageContent {
  switch (reason) {
    case 'refund':
      return {
        title: '书本解锁授权已撤销',
        body: `由于对应订单已办理退款，《${bookTitle}》的永久解锁授权已撤销。免费单元仍可继续学习，如需恢复全部单元，可重新获取解锁码解锁。`,
      };
    case 'slot_rental':
      return {
        title: '书本解锁授权已撤销',
        body: `由于检测到违规出租或高频轮换孩子名额，违反了书本授权「仅供自己家庭使用，不可用于商业用途」的约定，《${bookTitle}》的解锁授权已撤销。如有疑问请联系客服核实。`,
      };
    case 'account_sharing':
      return {
        title: '书本解锁授权已撤销',
        body: `由于检测到账号跨家庭共享或异常设备轮换，违反了书本授权「仅供自己家庭使用，不可用于商业用途」的约定，《${bookTitle}》的解锁授权已撤销。如有疑问请联系客服核实。`,
      };
    case 'reissue':
      return {
        title: '书本解锁授权已调整',
        body: `应售后核实与重新发放请求，《${bookTitle}》的解锁授权已从当前家庭撤销。免费单元仍可继续学习，如有疑问请联系客服。`,
      };
    case 'other':
      return {
        title: '书本解锁授权已撤销',
        body: `《${bookTitle}》的解锁授权已被平台撤销。免费单元仍可继续学习，如有疑问请联系客服了解详情。`,
      };
  }
}

/** Builds the warning message sent to a family admin when a book unlock is revoked or reissued. */
export function revocationMessageForReason(
  reason: RevokeReason,
  bookTitle: string,
  customTitle?: string,
  customBody?: string,
): InboxMessageContent {
  const base = defaultRevocationMessage(reason, bookTitle);
  return { title: customTitle ?? base.title, body: customBody ?? base.body };
}
