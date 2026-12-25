import type { IconArt } from '../../shared/ui/art';

/** A page of the parent's own, outside any family. */
export interface ParentPage {
  readonly label: string;
  readonly icon: IconArt;
  readonly link: string;
  /** Whether the page's entry carries the red count badge for unread messages. */
  readonly showsUnreadMessages?: boolean;
  /** Whether the page's entry carries the red dot for request results not yet seen. */
  readonly showsRequestResults?: boolean;
}

/**
 * The parent's own pages (rules.md, 导航): inbox messages (with unread count),
 * unlock code entry, joining another family (with the red dot for request
 * results not yet seen), and the parent's settings. The sidebar lists them
 * under the parent's name; the avatar's menu holds them below 1024 px and on
 * the pages without a family.
 */
export const PARENT_PAGES: readonly ParentPage[] = [
  { label: '消息', icon: 'letter', link: '/messages', showsUnreadMessages: true },
  { label: '输入解锁码', icon: 'key', link: '/unlock' },
  { label: '加入家庭', icon: 'family', link: '/join', showsRequestResults: true },
  { label: '个人设置', icon: 'consent', link: '/profile' },
];
