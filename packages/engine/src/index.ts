// The lesson engine's rules, shared by the web app, the api and tools/
// (decision 0048). They draw nothing, read no files and use no network.
export { checkReferences } from './check/references.js';
export { holds } from './conditions.js';
export {
  checkParams,
  declaredAt,
  declaredTypes,
  elementOf,
  isRequired,
  locateParams,
  typeOf,
  valuesOfType,
  type AddressOf,
  type Declared,
} from './params.js';
export {
  isRecord,
  isReference,
  namesOf,
  resolve,
  resolveInputs,
  valueAt,
  valueOf,
  walk,
  type Binding,
  type Scope,
} from './references.js';
export {
  CONTEXT_NAMES,
  expandSequence,
  itemScope,
  type BookItemContext,
  type BookUnitContext,
  type ExpandedScene,
  type Expansion,
  type ItemContext,
  type Segment,
} from './sequence.js';
export { isSharedReference, withShared, type SharedResult } from './shared.js';
