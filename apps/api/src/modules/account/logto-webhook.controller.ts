import { Body, Controller, HttpCode, HttpStatus, Post, UseGuards } from '@nestjs/common';
import { Public } from '../../infrastructure/authentication/public.decorator.js';
import { SkipOriginCheck } from '../../infrastructure/csrf/skip-origin-check.decorator.js';
import { ApiError } from '../../infrastructure/errors/api-error.js';
import { LogtoWebhookGuard } from '../../infrastructure/identity-provider/logto-webhook.guard.js';
import { ZodValidationPipe } from '../../infrastructure/validation/zod-validation.pipe.js';
import { AccountService } from './account.service.js';
import {
  logtoNotificationSchema,
  parseLogtoNotification,
  type LogtoNotification,
} from './logto-notification.js';

/**
 * `POST /api/webhooks/logto` (`.docs/design/interfaces.md`, "Logto 的通知"):
 * Logto's webhook notifications. Logto's servers send them, so the route needs
 * no login and skips the Origin check; the HMAC-SHA256 signature in
 * `logto-signature-sha-256`, checked by LogtoWebhookGuard, proves the sender.
 * `User.Deleted` deletes the reported parent here; any other event is answered
 * 200 and changes nothing. A parent not found here is passed over, so a
 * notification sent twice changes nothing the second time.
 */
@Public()
@SkipOriginCheck()
@UseGuards(LogtoWebhookGuard)
@Controller('webhooks/logto')
export class LogtoWebhookController {
  constructor(private readonly accounts: AccountService) {}

  @Post()
  @HttpCode(200)
  async notify(
    @Body(new ZodValidationPipe(logtoNotificationSchema)) notification: LogtoNotification,
  ): Promise<void> {
    const action = parseLogtoNotification(notification);
    if (action.kind === 'ignore') {
      return;
    }
    if (action.kind === 'invalid') {
      throw new ApiError('invalid_request', HttpStatus.BAD_REQUEST, [
        { path: 'data.id', code: 'invalid' },
      ]);
    }
    await this.accounts.deleteReportedUser(action.userId);
  }
}
