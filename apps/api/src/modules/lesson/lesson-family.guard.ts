import { Injectable, type CanActivate, type ExecutionContext } from '@nestjs/common';
import type { Request } from 'express';
import { currentParentIdOf } from '../../infrastructure/authentication/current-parent.js';
import { FamiliesService } from '../family/families.service.js';
import { lessonFamilyIdPipe } from './lesson-params.js';

/**
 * Membership check for parent lesson routes under `/api/families/{familyId}`:
 * every member of the family may view book contents and preview items of
 * acquired books; non-members and unknown families receive 404 `family_not_found`.
 */
@Injectable()
export class LessonFamilyGuard implements CanActivate {
  constructor(private readonly familiesService: FamiliesService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<Request>();
    const familyId = lessonFamilyIdPipe.transform(request.params['familyId']);
    await this.familiesService.checkAccess(currentParentIdOf(request), familyId, 'member');
    return true;
  }
}
