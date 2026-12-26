import { Injectable, inject } from '@angular/core';
import { inboxMessagesResponseSchema, type InboxMessagesResponse } from '@thinklet/contracts';
import { Api } from '../../core/api';

/** Typed HTTP client for the signed-in parent's inbox (`/api/inbox/messages`). */
@Injectable({ providedIn: 'root' })
export class MessagesApi {
  private readonly api = inject(Api);

  listMessages(cursor?: string): Promise<InboxMessagesResponse> {
    const path = cursor
      ? `/api/inbox/messages?cursor=${encodeURIComponent(cursor)}`
      : '/api/inbox/messages';
    return this.api.get(path, inboxMessagesResponseSchema);
  }

  markRead(id: string): Promise<void> {
    return this.api.sendWithoutContent(
      'POST',
      `/api/inbox/messages/${encodeURIComponent(id)}/read`,
    );
  }

  markAllRead(): Promise<void> {
    return this.api.sendWithoutContent('POST', '/api/inbox/messages/read-all');
  }
}
