/*
 * Browser-safe entry: no Node imports. The Node-only parts (reading a source
 * from disk) are in './node'.
 */

export * from './types';
export * from './game_data/schema';
export { checkShapes, checkShape, sourceShapeFiles } from './game_data/shape';
export type { ShapeFile, ShapeIssue, ShapeKind } from './game_data/shape';
export {
    VALIDATOR_VERSION,
    compareReleases,
    isRelease,
    isVersionRange,
    satisfiesRange,
    SCHEMA_VERSION,
    OLDEST_SCHEMA_VERSION,
    EXPRESSION_VERSION,
    OLDEST_EXPRESSION_VERSION,
    DEFAULT_EXPRESSION_VERSION,
    expressionVersionOf,
    checkManifestVersions,
} from './game_data/versions';
export { validateGameData } from './game_data/validate';
export type { DataIssue, DataFile, GameDataSet } from './game_data/validate';
export { buildVocabulary, scopeWords } from './game_data/vocabulary';
export {
    defaultUsedFor,
    usedFor,
    resourcesFor,
    shownResources,
} from './game_data/resources';
export { MANIFEST_FILE, assembleSource, listedFiles } from './game_data/source';
export { slotSources } from './game_data/slot_sources';
export { withAddedOptions } from './game_data/added_options';
export { changedSlotRoles } from './game_data/slot_role_changes';
export { lockedGearOptions } from './game_data/gear_locks';
export type { GearLock, LockedGearOptions } from './game_data/gear_locks';
export {
    countPicks,
    mostPicks,
    picksTowardsMin,
} from './game_data/upgrade_picks';
export type { UpgradePicks } from './game_data/upgrade_picks';
export { matchesWeaponFilter } from './game_data/weapon_filters';
export type { SourceInfo, SourceOnDisk } from './game_data/source';
export { SCHEMA_FILES, jsonSchemas } from './game_data/json_schema';

export { FIELD_SCOPES, checkExpression, tagId } from './expressions/checker';
export type {
    CheckResult,
    CompiledExpression,
    ExpressionField,
    ExpressionType,
    ExpressionVocabulary,
    ReferenceKind,
    ResolvedReference,
} from './expressions/checker';
export {
    evaluate,
    evaluateCondition,
    evaluateNumber,
    EvaluationError,
} from './expressions/evaluator';
export type {
    ConditionResult,
    EvaluationContext,
    ScopeView,
    Value,
} from './expressions/evaluator';
export {
    ExpressionSyntaxError,
    formatDiagnostic,
    closest,
    didYouMean,
} from './expressions/diagnostics';
export type { Diagnostic, Severity } from './expressions/diagnostics';
export { highlight } from './expressions/highlight';
export type { HighlightKind, Segment } from './expressions/highlight';
