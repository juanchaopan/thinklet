import { idSchema } from '@thinklet/contracts';
import { NamingParamPipe } from '../../infrastructure/validation/naming-param.pipe.js';
import { inboxMessageNotFound } from '../inbox/inbox.service.js';

/** Validates an inbox message id path parameter for unlock key routes, answering invalid ids with 404 `not_found`. */
export class UnlockMessageIdPipe extends NamingParamPipe<typeof idSchema> {
  constructor() {
    super(idSchema, inboxMessageNotFound);
  }
}
