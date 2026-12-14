import crypto from 'crypto';
import mongoose from 'mongoose';
import { Analysis, BriefSyncStatus, IAnalysis } from '../models/Analysis';
import { ClarificationQuestion, IClarificationQuestion } from '../models/ClarificationQuestion';
import { IScopeItem, ScopeItem } from '../models/ScopeItem';

export interface BriefSyncSourceSnapshot {
  analysis: Pick<
    IAnalysis,
    | 'projectTitle'
    | 'originalRequest'
    | 'confirmedRequirements'
    | 'unclearRequirements'
    | 'missingInformation'
    | 'ambiguityAnalysis'
    | 'assumptionAnalysis'
    | 'dependencyAnalysis'
  >;
  questions: Array<
    Pick<IClarificationQuestion, 'question' | 'priority' | 'resolved' | 'category' | 'order'>
  >;
  scopeItems: Array<
    Pick<
      IScopeItem,
      'title' | 'description' | 'selected' | 'isOptionalRecommendation' | 'priority' | 'order'
    >
  >;
}

export type BriefGeneratorFn = (
  snapshot: BriefSyncSourceSnapshot
) => string | Promise<string>;

export interface BriefSyncResult {
  updated: boolean;
  reason: 'SYNCED' | 'UNCHANGED' | 'MANUAL_OVERRIDE' | 'STALE_WRITE_IGNORED' | 'FAILED' | 'NOT_FOUND';
  status: BriefSyncStatus;
  error?: string;
  analysis?: Record<string, unknown>;
}

/**
 * Deterministic Markdown brief builder — single source of truth shared across
 * automatic synchronization and explicit regeneration.
 */
export function buildCanonicalBriefMarkdown(snapshot: BriefSyncSourceSnapshot): string {
  const { analysis, questions, scopeItems } = snapshot;
  const confirmed = Array.isArray(analysis.confirmedRequirements)
    ? analysis.confirmedRequirements
    : [];
  const missing = Array.isArray(analysis.missingInformation) ? analysis.missingInformation : [];
  const assumptions = Array.isArray(analysis.assumptionAnalysis)
    ? analysis.assumptionAnalysis
    : [];
  const coreSelected = scopeItems.filter((s) => !s.isOptionalRecommendation && s.selected);
  const optionalAll = scopeItems.filter((s) => s.isOptionalRecommendation);

  return [
    `# Project Brief: ${analysis.projectTitle}`,
    '',
    `## Project Overview`,
    analysis.originalRequest,
    '',
    `## Confirmed Requirements`,
    ...(confirmed.length > 0
      ? confirmed.map((r) => `- **${r.title}**: ${r.description}`)
      : ['- None explicitly confirmed yet']),
    '',
    `## Unresolved Decisions & Missing Information`,
    ...(missing.length > 0
      ? missing.map((m) => `- **${m.decision}** (${m.priority}): ${m.whyItMatters}`)
      : ['- No missing decisions flagged']),
    '',
    `## Clarification Questions`,
    ...(questions.length > 0
      ? questions.map(
          (q, i) =>
            `${i + 1}. [${q.priority}] ${q.question}${q.resolved ? ' *(Resolved)*' : ''}`
        )
      : ['- None']),
    '',
    `## Selected Core Scope`,
    ...(coreSelected.length > 0
      ? coreSelected.map((s) => `- **${s.title}**: ${s.description}`)
      : ['- No core scope items selected']),
    '',
    `## Optional / Excluded Features (Not Included in Confirmed Scope)`,
    ...(optionalAll.length > 0
      ? optionalAll.map((s) => `- **${s.title}**: ${s.description}`)
      : ['- None']),
    '',
    `## Important Assumptions Requiring Approval`,
    ...(assumptions.length > 0
      ? assumptions.map((as) => `- ${as.explanation}`)
      : ['- None flagged']),
  ].join('\n');
}

/**
 * Computes a deterministic SHA-256 fingerprint of all source data that feeds the brief.
 * Used to skip redundant regenerations when nothing meaningful changed.
 */
export function computeBriefSourceHash(snapshot: BriefSyncSourceSnapshot): string {
  const canonicalPayload = {
    projectTitle: snapshot.analysis.projectTitle,
    originalRequest: snapshot.analysis.originalRequest,
    confirmedRequirements: snapshot.analysis.confirmedRequirements ?? [],
    unclearRequirements: snapshot.analysis.unclearRequirements ?? [],
    missingInformation: snapshot.analysis.missingInformation ?? [],
    ambiguityAnalysis: snapshot.analysis.ambiguityAnalysis ?? [],
    assumptionAnalysis: snapshot.analysis.assumptionAnalysis ?? [],
    dependencyAnalysis: snapshot.analysis.dependencyAnalysis ?? [],
    questions: snapshot.questions.map((q) => ({
      question: q.question,
      priority: q.priority,
      resolved: Boolean(q.resolved),
      category: q.category,
      order: q.order,
    })),
    scopeItems: snapshot.scopeItems.map((s) => ({
      title: s.title,
      description: s.description,
      selected: Boolean(s.selected),
      isOptionalRecommendation: Boolean(s.isOptionalRecommendation),
      priority: s.priority,
      order: s.order,
    })),
  };

  return crypto
    .createHash('sha256')
    .update(JSON.stringify(canonicalPayload))
    .digest('hex');
}

export async function loadBriefSnapshot(
  analysisId: string
): Promise<{ analysisDoc: IAnalysis; snapshot: BriefSyncSourceSnapshot } | null> {
  if (!mongoose.Types.ObjectId.isValid(analysisId)) return null;

  const analysisDoc = await Analysis.findById(analysisId);
  if (!analysisDoc) return null;

  const [questions, scopeItems] = await Promise.all([
    ClarificationQuestion.find({ analysisId: analysisDoc._id, deletedAt: null }).sort({
      order: 1,
      createdAt: 1,
    }),
    ScopeItem.find({ analysisId: analysisDoc._id }).sort({ order: 1, createdAt: 1 }),
  ]);

  return {
    analysisDoc,
    snapshot: {
      analysis: analysisDoc,
      questions,
      scopeItems,
    },
  };
}

/**
 * Reusable synchronization service invoked after question, scope, or requirement edits,
 * and directly via POST /api/analyses/:id/brief/sync.
 *
 * Guarantees:
 * - Always reads the latest persisted state from MongoDB (never stale client state).
 * - Skips regeneration when source hash is unchanged (unless force=true).
 * - Preserves manually edited briefs unless force=true.
 * - Uses monotonic briefSourceVersion + conditional write so slower older runs
 *   cannot overwrite a newer synchronized brief.
 * - Never discards already-persisted source edits if generation fails.
 */
export async function synchronizeBriefForAnalysis(
  analysisId: string,
  options: { force?: boolean; generator?: BriefGeneratorFn } = {}
): Promise<BriefSyncResult> {
  const force = Boolean(options.force);
  const generator = options.generator ?? buildCanonicalBriefMarkdown;

  const loaded = await loadBriefSnapshot(analysisId);
  if (!loaded) {
    return { updated: false, reason: 'NOT_FOUND', status: 'FAILED', error: 'Analysis not found' };
  }

  const { analysisDoc, snapshot } = loaded;
  const sourceHash = computeBriefSourceHash(snapshot);

  // Skip redundant regeneration if nothing changed and brief is already synced
  if (
    !force &&
    analysisDoc.briefSourceHash === sourceHash &&
    analysisDoc.briefSyncStatus === 'SYNCED' &&
    Boolean(analysisDoc.finalBrief?.trim())
  ) {
    return {
      updated: false,
      reason: 'UNCHANGED',
      status: 'SYNCED',
      analysis: analysisDoc.toJSON() as Record<string, unknown>,
    };
  }

  // Atomically reserve a monotonic source version before generating
  const bumped = await Analysis.findByIdAndUpdate(
    analysisId,
    { $inc: { briefSourceVersion: 1 } },
    { new: true }
  );
  if (!bumped) {
    return { updated: false, reason: 'NOT_FOUND', status: 'FAILED', error: 'Analysis not found' };
  }
  const targetVersion = bumped.briefSourceVersion ?? 1;

  // Protect manually authored brief edits unless user explicitly forces replacement
  if (bumped.briefManualOverride && !force) {
    const marked = await Analysis.findOneAndUpdate(
      {
        _id: analysisId,
        $or: [
          { briefSourceVersion: { $exists: false } },
          { briefSourceVersion: { $lte: targetVersion } },
        ],
      },
      {
        $set: {
          briefSourceHash: sourceHash,
          briefSyncStatus: 'MANUAL_OVERRIDE',
          briefLastError: '',
        },
      },
      { new: true }
    );
    const current = marked ?? bumped;
    return {
      updated: false,
      reason: 'MANUAL_OVERRIDE',
      status: 'MANUAL_OVERRIDE',
      analysis: current.toJSON() as Record<string, unknown>,
    };
  }

  try {
    const generatedBrief = await generator(snapshot);

    // Conditional write: refuse to overwrite if a newer version has already been synced
    const updated = await Analysis.findOneAndUpdate(
      {
        _id: analysisId,
        $or: [
          { briefSyncedVersion: { $exists: false } },
          { briefSyncedVersion: { $lte: targetVersion } },
        ],
      },
      {
        $set: {
          finalBrief: generatedBrief,
          briefSyncedVersion: targetVersion,
          briefSourceHash: sourceHash,
          briefManualOverride: false,
          briefLastSyncedAt: new Date(),
          briefSyncStatus: 'SYNCED',
          briefLastError: '',
        },
      },
      { new: true }
    );

    if (!updated) {
      const latest = await Analysis.findById(analysisId);
      return {
        updated: false,
        reason: 'STALE_WRITE_IGNORED',
        status: latest?.briefSyncStatus ?? 'SYNCED',
        analysis: latest ? (latest.toJSON() as Record<string, unknown>) : undefined,
      };
    }

    return {
      updated: true,
      reason: 'SYNCED',
      status: 'SYNCED',
      analysis: updated.toJSON() as Record<string, unknown>,
    };
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'Failed to synchronize final project brief';
    const failed = await Analysis.findByIdAndUpdate(
      analysisId,
      {
        $set: {
          briefSyncStatus: 'FAILED',
          briefLastError: message.slice(0, 500),
        },
      },
      { new: true }
    );
    return {
      updated: false,
      reason: 'FAILED',
      status: 'FAILED',
      error: message,
      analysis: failed ? (failed.toJSON() as Record<string, unknown>) : undefined,
    };
  }
}

/**
 * Non-throwing wrapper called after source mutations (questions, scope, requirements).
 * Guarantees persisted edits are never lost if brief synchronization fails.
 */
export async function trySyncBriefAfterMutation(analysisId: string): Promise<BriefSyncResult> {
  try {
    return await synchronizeBriefForAnalysis(analysisId);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unexpected brief sync error';
    console.error('[trySyncBriefAfterMutation] Failed:', message);
    return {
      updated: false,
      reason: 'FAILED',
      status: 'FAILED',
      error: message,
    };
  }
}
