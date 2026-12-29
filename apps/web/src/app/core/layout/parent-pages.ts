import type { LineIconName } from '../../shared/ui/line-icon';

/** A page of the parent's own, outside any family. */
export interface ParentPage {
  readonly label: string;
  readonly icon: LineIconName;
  readonly link: string;
  /** Whether the page's entry carries the unread message count pill. */
  readonly showsUnreadMessages?: boolean;
  /** Whether the page's entry carries the accent dot for request results not yet seen. */
  readonly showsRequestResults?: boolean;
}

/**
 * The parent's own pages (rules.md, 导航): inbox messages (with unread count),
 * unlock code entry, joining another family (with the accent dot for request
 * results not yet seen), and the parent's settings. The sidebar lists them
 * under the parent's name; the avatar's menu holds them below 1024 px and on
 * the pages without a family.
 */
export const PARENT_PAGES: readonly ParentPage[] = [
  { label: '消息', icon: 'mail', link: '/messages', showsUnreadMessages: true },
  { label: '输入解锁码', icon: 'key', link: '/unlock' },
  { label: '加入家庭', icon: 'user-plus', link: '/join', showsRequestResults: true },
  { label: '个人设置', icon: 'settings', link: '/profile' },
];
