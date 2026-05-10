/**
 * Canonical Graph — single source of truth for voice-first call routing.
 *
 * Routing uses deterministic identifiers only (`node_01`, `path_success`, …).
 * Human-readable copy lives in `explanation` fields and metadata; it must never
 * be used as routing keys at runtime.
 */

/** Deterministic identifier for nodes, paths, snapshots, and routing edges. */
export type DeterministicId = string;

/** Reference to a versioned JSON Schema (or equivalent) used for fail-closed validation. */
export interface SchemaRef {
  readonly schemaId: `schema_${string}`;
}

/**
 * Declares which mutable context fields a node may read or write.
 * Runtime enforcement: undeclared access is a schema violation and must fail-closed.
 */
export interface ContextFieldBinding {
  /** Dot/bracket path within `ExecutionContext.variables` (deterministic, machine-safe). */
  readonly fieldPath: string;
  readonly schemaRef: SchemaRef;
}

export type ActionKind =
  | 'dial'
  | 'play_prompt'
  | 'transfer'
  | 'api_lookup'
  | (string & Record<never, never>);

export interface SemanticVersion {
  readonly major: number;
  readonly minor: number;
  readonly patch: number;
  readonly prerelease?: string;
}

/** Immutable identity for a compiled graph artifact (used by subflows and replay). */
export interface GraphVersionIdentity {
  readonly graphId: `graph_${string}`;
  readonly versionId: `ver_${string}`;
  readonly semanticVersion: SemanticVersion;
}

export interface GraphMetadata {
  readonly title: string;
  readonly description?: string;
}

/**
 * Top-level resource and latency caps enforced by the deterministic executor.
 */
export interface ResourceBudgets {
  /** Wall-clock budget for the entire graph invocation (ms). */
  readonly overallLatencyBudgetMs: number;
  readonly maxRetries: number;
  readonly maxCallStackDepth: number;
  readonly maxApiCalls: number;
}

export type ObservabilityEventKind =
  | 'node_enter'
  | 'node_exit'
  | 'node_failure'
  | 'node_timeout'
  | 'compliance_decision'
  | 'schema_violation'
  | 'resource_budget_exceeded';

/**
 * Contract for structured telemetry emitted during execution (metadata only; routing stays in the graph).
 */
export interface ObservabilityConfig {
  readonly enabledEventKinds: readonly ObservabilityEventKind[];
  /** Schema for payloads attached to emitted events (entry/exit fields, errors, compliance payloads). */
  readonly structuredEventPayloadSchemaRef: SchemaRef;
}

export type VersionActorKind = 'user' | 'service' | 'pipeline' | 'system';

export interface VersionActor {
  readonly actorKind: VersionActorKind;
  /** Deterministic actor id (e.g. principal_01), not a display name. */
  readonly actorId: DeterministicId;
}

export type GraphDiffOperation =
  | { readonly op: 'node_added'; readonly nodeId: DeterministicId }
  | { readonly op: 'node_removed'; readonly nodeId: DeterministicId }
  | { readonly op: 'node_replaced'; readonly nodeId: DeterministicId }
  | { readonly op: 'edge_changed'; readonly fromId: DeterministicId; readonly toId: DeterministicId }
  | { readonly op: 'budget_changed'; readonly field: keyof ResourceBudgets }
  | { readonly op: 'metadata_changed' };

/** Diff between two immutable graph snapshots (for audit and rollback planning). */
export interface GraphVersionDiff {
  readonly diffId: `diff_${string}`;
  readonly fromVersionId: `ver_${string}`;
  readonly toVersionId: `ver_${string}`;
  readonly authoredBy: VersionActor;
  readonly operations: readonly GraphDiffOperation[];
}

/** Rollback pointer to a prior immutable version (executor resolves via registry). */
export interface RollbackCapability {
  readonly targetVersionId: `ver_${string}`;
  readonly reasonCode: `reason_${string}`;
  readonly authorizedBy: VersionActor;
}

/** Immutable snapshot for versioned replay and audit. */
export interface GraphVersionSnapshot {
  readonly snapshotId: `snap_${string}`;
  readonly capturedAtIso: string;
  readonly identity: GraphVersionIdentity;
  readonly authoredBy: VersionActor;
  readonly graph: CanonicalGraph;
  readonly parentSnapshotId?: `snap_${string}`;
  readonly diffFromParent?: GraphVersionDiff;
  readonly rollback?: RollbackCapability;
}

/**
 * Shared shape for every graph vertex. Routing uses `id` and path ids only.
 * `graphNodeKind` narrows to {@link ActionNode}, {@link DecisionNode}, or {@link SubflowNode}.
 */
export interface GraphNode {
  readonly id: DeterministicId;
  /**
   * Machine-stable discriminator for exhaustive handling in callers.
   * Runtime routing keys remain `id` and explicit path ids, not this string alone.
   */
  readonly graphNodeKind: 'action' | 'decision' | 'subflow';
  /**
   * Human-readable rationale for authors and operators.
   * Never use this string for branching at runtime.
   */
  readonly explanation: string;
  /** Typed inputs the executor supplies to this node (validated fail-closed). */
  readonly inputSchemaRef: SchemaRef;
  /** Typed outputs this node may emit into context (validated fail-closed). */
  readonly outputSchemaRef: SchemaRef;
  readonly declaredReadFields: readonly ContextFieldBinding[];
  readonly declaredWriteFields: readonly ContextFieldBinding[];
  /**
   * When true, mandatory compliance pre-hooks must run before the node body;
   * hooks are non-bypassable for this node instance.
   */
  readonly compliancePreHookRequired: boolean;
}

/**
 * Execution node: side effects such as dial, prompt, transfer, API lookup.
 * Must define timeout and explicit failure/timeout continuations (no dead-ends).
 */
export interface ActionNode extends GraphNode {
  readonly graphNodeKind: 'action';
  readonly actionKind: ActionKind;
  readonly timeoutMs: number;
  /** Continuation when the action completes successfully. */
  readonly successPathId: DeterministicId;
  readonly failurePathId: DeterministicId;
  readonly timeoutPathId: DeterministicId;
}

/**
 * Decision node: branching on predicates (time of day, context, STT intent, etc.).
 * If/then semantics require success, failure, timeout, and default fallback routes.
 */
export interface DecisionNode extends GraphNode {
  readonly graphNodeKind: 'decision';
  readonly decisionKind: string;
  readonly evaluationTimeoutMs: number;
  readonly successPathId: DeterministicId;
  readonly failurePathId: DeterministicId;
  readonly timeoutPathId: DeterministicId;
  readonly fallbackPathId: DeterministicId;
}

/**
 * Invokes another compiled graph as a nested subflow (composition / reuse).
 */
export interface SubflowNode extends GraphNode {
  readonly graphNodeKind: 'subflow';
  readonly targetGraphVersion: GraphVersionIdentity;
  /** Entry node inside the target graph (deterministic id in that graph’s namespace). */
  readonly targetEntryNodeId: DeterministicId;
  readonly returnSuccessPathId: DeterministicId;
  readonly returnFailurePathId: DeterministicId;
  readonly returnTimeoutPathId: DeterministicId;
}

/** Closed union of all concrete node variants stored in {@link CanonicalGraph.nodes}. */
export type GraphNodeVariant = ActionNode | DecisionNode | SubflowNode;

export interface ComplianceDecisionRecord {
  readonly hookId: `hook_${string}`;
  readonly allowed: boolean;
  readonly detailSchemaRef: SchemaRef;
  /** Opaque handle to structured payload validated by detailSchemaRef. */
  readonly detailRef: DeterministicId;
}

/**
 * Mutable execution state for one graph invocation.
 * Only paths declared on nodes may read/write `variables` (fail-closed enforcement).
 */
export interface ExecutionContext {
  callerId: string;
  dnis: string;
  /** Typed variable bag; field-level schemas enforced via node declarations. */
  variables: Record<string, unknown>;
  complianceResults: Record<DeterministicId, ComplianceDecisionRecord>;
  /** Monotonic step counter across visited nodes (observability / guardrails). */
  stepCount: number;
  /** Decremented from `ResourceBudgets.overallLatencyBudgetMs` by the executor. */
  remainingLatencyBudgetMs: number;
  remainingApiCalls: number;
  currentDepth: number;
}

/** Top-level canonical routing graph — sole runtime source of truth after compilation. */
export interface CanonicalGraph {
  readonly identity: GraphVersionIdentity;
  readonly metadata: GraphMetadata;
  readonly resourceBudgets: ResourceBudgets;
  readonly observability: ObservabilityConfig;
  /** Registry of all nodes addressable by deterministic id. */
  readonly nodes: Readonly<Record<DeterministicId, GraphNodeVariant>>;
  /** Entry node for this graph (must exist in `nodes`). */
  readonly entryNodeId: DeterministicId;
  /** Immutable snapshots referenced for replay/diff/rollback workflows. */
  readonly versionSnapshots?: readonly GraphVersionSnapshot[];
}
