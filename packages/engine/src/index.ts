// The lesson engine's rules, shared by the web app, the api and tools/
// (decision 0048). They draw nothing, read no files and use no network.
export {
  checkBook,
  bookContext,
  itemFilePath,
  listedItems,
  type ListedItem,
} from './check/book.js';
export {
  checkContent,
  type CheckedBook,
  type CheckedItem,
  type CheckedUnit,
  type ContentCheck,
  type ContentReport,
} from './check/content.js';
export {
  folderOf,
  plainPath,
  type ContentDocument,
  type ContentFiles,
  type Folder,
} from './check/files.js';
export {
  formatGradeNotice,
  gradeNotices,
  type GradeCheckBook,
  type GradeCheckItem,
  type GradeNotice,
} from './check/grades.js';
export {
  ANSWER_INTERFACE,
  checkItem,
  KIND_INTERFACES,
  POSITIONS_INTERFACE,
  type ItemCheck,
  type ItemKind,
  type ItemReport,
  type ValueParser,
} from './check/item.js';
export {
  checkLayouts,
  isTrack,
  layoutRegions,
  variantSettings,
  type VariantRegions,
} from './check/layouts.js';
export { checkNarration } from './check/narration.js';
export { formatProblem, parseWith, type ContentProblem, type Parsed } from './check/problems.js';
export { checkReferences } from './check/references.js';
export { checkWorkflow, placementsOf, TITLE_PARAM } from './check/workflow.js';
export {
  buildComponentIndex,
  componentEntry,
  implementsInterface,
  withNeeds,
  type BuiltIndex,
  type ComponentIndex,
  type ComponentIndexEntry,
} from './component-index.js';
export { holds } from './conditions.js';
// Written at build time from the web app's component catalog and manifests.
export { COMPONENT_INDEX } from './generated/component-index.js';
export {
  buildNarrationInstruct,
  DEFAULT_SPEECH_TONE,
  NARRATE_INTERFACE,
  NARRATION_INLINE_LANGUAGES,
  NARRATION_MANIFEST,
  NARRATION_TONE_PROMPTS,
  NARRATION_VOICE,
  narrationFolders,
  narrationHash,
  normalizeSpokenForTts,
  parseNarrationSegments,
  readNarrationManifest,
  recordingFile,
  SPEECH_TYPE,
  spokenLines,
  type ManifestEntry,
  type NarrationInlineLanguageCode,
  type NarrationManifest,
  type NarrationSegment,
  type SpokenLine,
  type VoiceSettings,
} from './narration.js';
export { own } from './own.js';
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
export { BACKEND_ONLY_TYPE, redactItem, redactParams, relaxDeclarations } from './redaction.js';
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
  acceptedOfPoint,
  answerParts,
  firstCorrectOf,
  isAnswerGiven,
  matchesAccepted,
  pagePoints,
  parseAcceptedAnswers,
  pointsOf,
  scorePart,
  type AcceptedAnswers,
  type AnswerPart,
  type AnswerPoint,
  type PagePoint,
  type PartResult,
  type PartScore,
  type ScoredPoint,
} from './scoring.js';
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
export { sha256 } from './sha256.js';
export { isSharedReference, withShared, type SharedResult } from './shared.js';
