import {
  applyDecorators,
  Injectable,
  UseGuards,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { ChildRoute } from '../../infrastructure/authentication/child-route.decorator.js';
import { currentChildIdOf } from '../../infrastructure/authentication/current-child.js';
import { currentParentIdOf } from '../../infrastructure/authentication/current-parent.js';
import { ParentOrChildRoute } from '../../infrastructure/authentication/parent-or-child-route.decorator.js';
import { requestSlot } from '../../infrastructure/authentication/request-slot.js';
import { ChildSessionService } from '../auth/child-session.service.js';
import { ParentSessionService } from '../auth/parent-session.service.js';
import { ChildService } from '../child/child.service.js';

/** Signed-in identities verified on a lesson route open to both parents and children. */
export interface LessonReaderActor {
  readonly parentId?: string;
  readonly childId?: string;
}

const actorSlot = requestSlot<LessonReaderActor>('The request has no verified lesson reader');

/** Parameter decorator exposing the verified parent and/or child ids on shared lesson file routes. */
export const CurrentLessonActor = actorSlot.param;

/** Authentication guard for child-only lesson routes (`/api/child/*`). */
@Injectable()
export class LessonChildGuard implements CanActivate {
  constructor(
    private readonly childService: ChildService,
    private readonly childSessions: ChildSessionService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const http = context.switchToHttp();
    await this.childSessions.authenticate(
      http.getRequest<Request>(),
      http.getResponse<Response>(),
      (session) => this.childService.currentAt(session),
    );
    return true;
  }
}

/**
 * Authentication guard for shared lesson asset routes (`/api/books/.../files/*path`).
 * Both cookies are checked when present so a browser signed in as both a parent
 * and a child can authorize via either identity; failing both returns 401.
 */
@Injectable()
export class LessonReaderGuard implements CanActivate {
  constructor(
    private readonly childService: ChildService,
    private readonly childSessions: ChildSessionService,
    private readonly parentSessions: ParentSessionService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<Request>();
    const response = context.switchToHttp().getResponse<Response>();

    if (await this.parentSessions.authenticate(request, response)) {
      const parentId = currentParentIdOf(request);
      const childId = await this.optionalChildId(request);
      actorSlot.set(request, childId === undefined ? { parentId } : { parentId, childId });
      return true;
    }

    await this.childSessions.authenticate(request, response, (session) =>
      this.childService.currentAt(session),
    );
    actorSlot.set(request, { childId: currentChildIdOf(request) });
    return true;
  }

  private async optionalChildId(request: Request): Promise<string | undefined> {
    const session = await this.childSessions.verify(request);
    if (session === undefined) {
      return undefined;
    }
    const checkedAt = await this.childService.currentAt(session);
    return checkedAt === undefined ? undefined : session.childId;
  }
}

/** Marks a controller or route as accessible only to a signed-in child (`/api/child/*`). */
export const ForLessonChild = (): ClassDecorator & MethodDecorator =>
  applyDecorators(ChildRoute(), UseGuards(LessonChildGuard));

/** Marks a controller or route as accessible to a signed-in parent or child. */
export const ForLessonReader = (): ClassDecorator & MethodDecorator =>
  applyDecorators(ParentOrChildRoute(), UseGuards(LessonReaderGuard));
