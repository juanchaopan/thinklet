import { Injectable, inject, signal } from '@angular/core';
import {
  NAME_MAX_LENGTH,
  characterCount,
  familyDetailSchema,
  familyNameSchema,
  type FamilyDetail,
} from '@thinklet/contracts';
import { fieldHint, type FieldHints } from '../shared/ui/field-hint';
import { BrowserTimeZone } from '../shared/ui/time-zones';
import { Toaster } from '../shared/ui/toast';
import { Api } from './api';
import { CurrentFamily } from './current-family';
import { isSignedOut, rejectedFields, showSomethingWentWrong } from './failures';
import { Session } from './session';

/**
 * The hints for a family name that cannot be saved (rules.md, 家庭). A name
 * is too short only when it is empty, so both say to fill it in.
 */
export const FAMILY_NAME_HINTS: FieldHints = {
  required: '请填家庭名称',
  too_short: '请填家庭名称',
  too_long: '家庭名称最多 20 个字',
  invalid: '请填家庭名称',
};

/** The hint for a family without a time zone (rules.md, 家庭). */
export const TIME_ZONE_HINT = '请选择时区';

/** The hint for a family name that fails the shared name rule, or null when it may be saved. */
export function familyNameHint(value: string): string | null {
  return fieldHint(familyNameSchema, FAMILY_NAME_HINTS, value);
}

/** The name a new family starts with: "<the parent's name>的家", unless that is too long. */
export function suggestedFamilyName(parentName: string): string {
  const name = `${parentName}的家`;
  return characterCount(name) <= NAME_MAX_LENGTH ? name : '';
}

/**
 * Shared state and submission logic for creating a family (used by both the
 * global `CreateFamilyDialog` and the inline no-family unlock card).
 * Validates inputs, posts `POST /api/families`, adds the new family to
 * `Session`, selects it in `CurrentFamily`, and reports field or server errors.
 */
@Injectable()
export class CreateFamilyForm {
  private readonly session = inject(Session);
  private readonly currentFamily = inject(CurrentFamily);
  private readonly browserTimeZone = inject(BrowserTimeZone);
  private readonly api = inject(Api);
  private readonly toaster = inject(Toaster);

  readonly name = signal('');
  readonly timeZone = signal<string | null>(null);
  readonly nameError = signal<string | null>(null);
  readonly timeZoneError = signal<string | null>(null);
  readonly attempt = signal(0);
  readonly saving = signal(false);

  /** Initializes or resets the form to the suggested family name and browser time zone. */
  reset(): void {
    this.name.set(suggestedFamilyName(this.session.me()?.name ?? ''));
    this.timeZone.set(this.browserTimeZone.current());
    this.nameError.set(null);
    this.timeZoneError.set(null);
    this.attempt.set(0);
    this.saving.set(false);
  }

  editName(value: string): void {
    this.name.set(value);
    this.nameError.set(null);
  }

  chooseTimeZone(value: string | null): void {
    this.timeZone.set(value);
    this.timeZoneError.set(null);
  }

  /** Validates and creates the family; returns the created detail on success, or null otherwise. */
  async submit(): Promise<FamilyDetail | null> {
    if (this.saving()) {
      return null;
    }
    const timezone = this.timeZone();
    this.nameError.set(familyNameHint(this.name()));
    this.timeZoneError.set(timezone ? null : TIME_ZONE_HINT);
    if (this.nameError() || !timezone) {
      this.attempt.update((count) => count + 1);
      return null;
    }
    this.saving.set(true);
    try {
      const family = await this.api.send(
        'POST',
        '/api/families',
        { name: this.name().trim(), timezone },
        familyDetailSchema,
      );
      this.recordCreatedFamily(family);
      return family;
    } catch (error) {
      this.showFailure(error);
      return null;
    } finally {
      this.saving.set(false);
    }
  }

  private recordCreatedFamily(family: FamilyDetail): void {
    const me = this.session.me();
    if (me) {
      this.session.replace({
        ...me,
        families: [
          ...me.families,
          { id: family.id, name: family.name, role: 'admin', pendingRequests: 0 },
        ],
      });
    }
    this.currentFamily.select(family.id);
  }

  private showFailure(error: unknown): void {
    if (isSignedOut(error)) {
      return;
    }
    const fields = rejectedFields(error);
    const name = fields.find((field) => field.path === 'name');
    const timeZone = fields.find((field) => field.path === 'timezone');
    if (!name && !timeZone) {
      showSomethingWentWrong(this.toaster);
      return;
    }
    this.nameError.set(name ? FAMILY_NAME_HINTS[name.code] : null);
    this.timeZoneError.set(timeZone ? TIME_ZONE_HINT : null);
    this.attempt.update((count) => count + 1);
  }
}
