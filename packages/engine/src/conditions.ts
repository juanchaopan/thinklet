import type { Condition, Scalar } from '@thinklet/contracts';
import { resolve, type Scope } from './references.js';

/** The key of a condition that asks whether a value is given. */
const HAS = 'has';

/** Whether one field of a condition holds. */
function fieldHolds(key: string, wanted: Scalar | Scalar[], scope: Scope): boolean {
  if (key === HAS) return resolve(String(wanted), scope).value !== undefined;
  const value = resolve(key, scope).value;
  return Array.isArray(wanted) ? wanted.some((one) => one === value) : value === wanted;
}

/**
 * Whether a `when` condition holds in a scope: every `$reference: value`
 * names that value, every `$reference: [values]` one of them, and
 * `has: $reference` names a value that is given. No condition always holds.
 */
export function holds(when: Condition | undefined, scope: Scope): boolean {
  return Object.entries(when ?? {}).every(([key, wanted]) => fieldHolds(key, wanted, scope));
}
