import { Injectable, inject } from '@angular/core';
import {
  UNLOCK_CODE_ALPHABET,
  UNLOCK_CODE_LENGTH,
  formatUnlockCode,
  unlockKeyPreviewResponseSchema,
  unlockRedeemResponseSchema,
  type UnlockKeyPreviewResponse,
  type UnlockRedeemResponse,
} from '@thinklet/contracts';
import { Api } from '../../core/api';

const UNLOCK_PATH_SEGMENT = /\/unlock\/([^/?#]+)/i;
const VALID_UNLOCK_CHAR = new RegExp(`[${UNLOCK_CODE_ALPHABET}]`, 'g');

/**
 * Extracts and formats a 16-character unlock code from typed input or a pasted
 * direct-unlock URL (`/unlock/XXXX-XXXX-XXXX-XXXX`): uppercases, drops invalid
 * characters, caps to 16 characters, and formats as `XXXX-XXXX-XXXX-XXXX`.
 */
export function filterUnlockCodeInput(raw: string): string {
  const pathMatch = UNLOCK_PATH_SEGMENT.exec(raw);
  const source = pathMatch ? pathMatch[1] : raw;
  const cleaned = (source.toUpperCase().match(VALID_UNLOCK_CHAR) ?? [])
    .join('')
    .slice(0, UNLOCK_CODE_LENGTH);
  return formatUnlockCode(cleaned);
}

/** Typed HTTP client for unlock key lookup, redemption, inbox key claim, and inline family creation. */
@Injectable({ providedIn: 'root' })
export class UnlockApi {
  private readonly api = inject(Api);

  lookupKey(code: string): Promise<UnlockKeyPreviewResponse> {
    return this.api.send(
      'POST',
      '/api/unlock-keys/lookup',
      { code },
      unlockKeyPreviewResponseSchema,
    );
  }

  redeemKey(code: string, familyId: string): Promise<UnlockRedeemResponse> {
    return this.api.send(
      'POST',
      '/api/unlock-keys/redeem',
      { code, familyId, confirmed: true },
      unlockRedeemResponseSchema,
    );
  }

  previewInboxKey(messageId: string): Promise<UnlockKeyPreviewResponse> {
    return this.api.get(
      `/api/inbox/messages/${encodeURIComponent(messageId)}/key-preview`,
      unlockKeyPreviewResponseSchema,
    );
  }

  claimInboxKey(messageId: string, familyId: string): Promise<UnlockRedeemResponse> {
    return this.api.send(
      'POST',
      `/api/inbox/messages/${encodeURIComponent(messageId)}/claim`,
      { familyId, confirmed: true },
      unlockRedeemResponseSchema,
    );
  }
}
