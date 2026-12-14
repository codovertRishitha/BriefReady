import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { BenchmarkExecutionRecord, BenchmarkRunSummary } from './benchmarkRunner';
import { BenchmarkWorkflowId } from './benchmarkDataset';

export const RUBRIC_DIMENSIONS = [
  { id: 'requirement_completeness', label: '1. Requirement completeness (0–2)', workflows: ['REQUIREMENT_ANALYSIS'] },
  { id: 'correct_classification', label: '2. Correct classification (0–2)', workflows: ['REQUIREMENT_ANALYSIS'] },
  { id: 'ambiguity_detection', label: '3. Ambiguity detection (0–2)', workflows: ['REQUIREMENT_ANALYSIS'] },
  { id: 'contradiction_detection', label: '4. Contradiction detection (0–2)', workflows: ['REQUIREMENT_ANALYSIS'] },
  { id: 'assumption_detection', label: '5. Assumption detection & restraint (0–2)', workflows: ['REQUIREMENT_ANALYSIS'] },
  { id: 'evidence_fidelity', label: '6. Evidence fidelity (0–2)', workflows: ['REQUIREMENT_ANALYSIS'] },
  { id: 'clarification_usefulness', label: '7. Clarification-question usefulness (0–2)', workflows: ['QUESTIONS_AND_SCOPE', 'COMPOSER_EMAIL', 'COMPOSER_SLACK'] },
  { id: 'scope_relevance', label: '8. Scope recommendation relevance (0–2)', workflows: ['QUESTIONS_AND_SCOPE', 'COMPOSER_EMAIL', 'COMPOSER_SLACK'] },
] as const;

export interface AggregatedRow {
  provider: string;
  model: string;
  workflow: string;
  scenarioId: string;
  executions: number;
  successCount: number;
  failureCount: number;
  blockedCount: number;
  httpAttempts: number;
  schemaValidRate: number;
  evidenceVerificationRate: number | null;
  medianLatencyMs: number;
  minLatencyMs: number;
  maxLatencyMs: number;
  promptTokens: number;
  completionTokens: number;
  reasoningTokens: number;
  cachedPromptTokens: number;
  totalTokens: number;
  estimatedCostUsd: number | null;
  retryCount: number;
  errorCategories: string;
}

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0
    ? Number(((sorted[mid - 1] + sorted[mid]) / 2).toFixed(2))
    : sorted[mid];
}

function csvEscape(val: unknown): string {
  const s = val === null || val === undefined ? '' : String(val);
  if (/[",\n\r]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

function aggregateGroup(records: BenchmarkExecutionRecord[], scenarioIdLabel: string): AggregatedRow {
  const first = records[0];
  const latencies = records.map((r) => r.latencyMs);
  const schemaValidCount = records.filter((r) => r.schemaValid).length;

  let evVerified = 0;
  let evTotal = 0;
  for (const r of records) {
    if (typeof r.evidenceVerifiedCount === 'number' && typeof r.evidenceTotalCount === 'number') {
      evVerified += r.evidenceVerifiedCount;
      evTotal += r.evidenceTotalCount;
    }
  }

  let promptTokens = 0;
  let completionTokens = 0;
  let reasoningTokens = 0;
  let cachedPromptTokens = 0;
  let totalTokens = 0;
  let costSum = 0;
  let hasCost = false;

  for (const r of records) {
    if (r.usage) {
      promptTokens += r.usage.promptTokens;
      completionTokens += r.usage.completionTokens;
      reasoningTokens += r.usage.reasoningTokens;
      cachedPromptTokens += r.usage.cachedPromptTokens;
      totalTokens += r.usage.totalTokens;
    }
    if (typeof r.estimatedCostUsd === 'number') {
      costSum += r.estimatedCostUsd;
      hasCost = true;
    }
  }

  const errors = Array.from(
    new Set(records.map((r) => r.errorCategory).filter((c): c is NonNullable<typeof c> => Boolean(c)))
  );

  return {
    provider: first.provider,
    model: first.model,
    workflow: first.workflow,
    scenarioId: scenarioIdLabel,
    executions: records.length,
    successCount: records.filter((r) => r.status === 'SUCCESS').length,
    failureCount: records.filter((r) => r.status === 'FAILED').length,
    blockedCount: records.filter((r) => r.status === 'BLOCKED_PREREQUISITE_FAILED').length,
    httpAttempts: records.reduce((acc, r) => acc + r.httpAttempts, 0),
    schemaValidRate: Number((schemaValidCount / records.length).toFixed(4)),
    evidenceVerificationRate: evTotal > 0 ? Number((evVerified / evTotal).toFixed(4)) : null,
    medianLatencyMs: median(latencies),
    minLatencyMs: latencies.length ? Math.min(...latencies) : 0,
    maxLatencyMs: latencies.length ? Math.max(...latencies) : 0,
    promptTokens,
    completionTokens,
    reasoningTokens,
    cachedPromptTokens,
    totalTokens,
    estimatedCostUsd: hasCost ? Number(costSum.toFixed(8)) : null,
    retryCount: records.reduce((acc, r) => acc + r.retryCount, 0),
    errorCategories: errors.join('|') || 'NONE',
  };
}

export function buildAggregatedRows(records: BenchmarkExecutionRecord[]): AggregatedRow[] {
  const byKey = new Map<string, BenchmarkExecutionRecord[]>();
  for (const rec of records) {
    const key = `${rec.provider}::${rec.model}::${rec.workflow}::${rec.scenarioId}`;
    const list = byKey.get(key) ?? [];
    list.push(rec);
    byKey.set(key, list);
  }
  return Array.from(byKey.values()).map((group) => aggregateGroup(group, group[0].scenarioId));
}

export function buildModelWorkflowSummaryRows(records: BenchmarkExecutionRecord[]): AggregatedRow[] {
  const byKey = new Map<string, BenchmarkExecutionRecord[]>();
  for (const rec of records) {
    const key = `${rec.provider}::${rec.model}::${rec.workflow}`;
    const list = byKey.get(key) ?? [];
    list.push(rec);
    byKey.set(key, list);
  }
  return Array.from(byKey.values()).map((group) => aggregateGroup(group, 'ALL'));
}

export function formatCsvSummary(records: BenchmarkExecutionRecord[]): string {
  const rows = buildAggregatedRows(records);
  const headers = [
    'provider',
    'model',
    'workflow',
    'scenarioId',
    'executions',
    'successCount',
    'failureCount',
    'blockedCount',
    'httpAttempts',
    'schemaValidRate',
    'evidenceVerificationRate',
    'medianLatencyMs',
    'minLatencyMs',
    'maxLatencyMs',
    'promptTokens',
    'completionTokens',
    'reasoningTokens',
    'cachedPromptTokens',
    'totalTokens',
    'estimatedCostUsd',
    'retryCount',
    'errorCategories',
  ];

  const lines = [headers.join(',')];
  for (const row of rows) {
    lines.push(
      [
        row.provider,
        row.model,
        row.workflow,
        row.scenarioId,
        row.executions,
        row.successCount,
        row.failureCount,
        row.blockedCount,
        row.httpAttempts,
        row.schemaValidRate,
        row.evidenceVerificationRate ?? '',
        row.medianLatencyMs,
        row.minLatencyMs,
        row.maxLatencyMs,
        row.promptTokens,
        row.completionTokens,
        row.reasoningTokens,
        row.cachedPromptTokens,
        row.totalTokens,
        row.estimatedCostUsd ?? '',
        row.retryCount,
        row.errorCategories,
      ]
        .map(csvEscape)
        .join(',')
    );
  }
  return lines.join('\n') + '\n';
}

export function formatMarkdownSummary(summary: BenchmarkRunSummary): string {
  const modelWorkflowRows = buildModelWorkflowSummaryRows(summary.records);
  const detailedRows = buildAggregatedRows(summary.records);

  const lines: string[] = [
    '# BriefReady AI Provider Benchmark Summary',
    '',
    '> **Directional Evaluation Note:** With a small repetition count (default 3), latency, token, and quality metrics are directional indicators intended to support human rubric review rather than statistically conclusive proofs.',
    '',
    '## Reproducibility Metadata',
    `- **Dataset Version:** \`${summary.datasetVersion}\``,
    `- **Runner Version:** \`${summary.runnerVersion}\``,
    `- **Execution Mode:** \`${summary.mode}\``,
    `- **Repetitions per (Model, Scenario, Workflow):** ${summary.repetitions}`,
    `- **Started At:** ${summary.startedAt}`,
    `- **Completed At:** ${summary.completedAt}`,
    `- **Planned Logical Executions:** ${summary.plannedLogicalExecutions}`,
    `- **Executed Logical Count:** ${summary.executedLogicalCount}`,
    `- **Actual HTTP Attempts:** ${summary.actualHttpAttempts}`,
    `- **Outcome Breakdown:** ${summary.successCount} succeeded, ${summary.failureCount} failed, ${summary.blockedCount} blocked (prerequisite failed), ${summary.skippedCount} skipped`,
    ...(summary.stoppedEarlyReason ? [`- **Stopped Early Reason:** ${summary.stoppedEarlyReason}`] : []),
    '',
    '## Provider Accounting & Budget Summary',
    `- **ASI:One Budget:** max=${summary.asiBudget.maxBudgetUsd !== null ? `$${summary.asiBudget.maxBudgetUsd.toFixed(4)}` : 'None (mock)'}, cumulativeEst=$${summary.asiBudget.cumulativeEstimatedCostUsd.toFixed(6)}, remaining=${summary.asiBudget.remainingBudgetUsd !== null ? `$${summary.asiBudget.remainingBudgetUsd.toFixed(6)}` : 'N/A'}, missingUsage=${summary.asiBudget.missingUsageEncountered}`,
    ...(summary.asiBudget.stopReason ? [`- **ASI:One Budget Stop Reason:** ${summary.asiBudget.stopReason}`] : []),
    `- **Gemini Usage (Separate):** requests=${summary.geminiUsage.executedRequests}, promptTokens=${summary.geminiUsage.promptTokens}, completionTokens=${summary.geminiUsage.completionTokens}, reasoningTokens=${summary.geminiUsage.reasoningTokens}, totalTokens=${summary.geminiUsage.totalTokens}, costStatus=${summary.geminiUsage.costStatus}`,
    '',
    '## Aggregated Summary by Model & Workflow',
    '| Provider | Model | Workflow | Execs | Success | Failed | Blocked | HTTP Attempts | Schema Valid | Evidence Rate | Median Latency (ms) | Range (ms) | Total Tokens | Reasoning Tokens | Est. Cost (USD) | Retries | Errors |',
    '|---|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---|---:|---:|---:|---:|---|',
  ];

  for (const r of modelWorkflowRows) {
    lines.push(
      `| ${r.provider} | \`${r.model}\` | ${r.workflow} | ${r.executions} | ${r.successCount} | ${r.failureCount} | ${r.blockedCount} | ${r.httpAttempts} | ${(r.schemaValidRate * 100).toFixed(0)}% | ${r.evidenceVerificationRate !== null ? `${(r.evidenceVerificationRate * 100).toFixed(1)}%` : 'N/A'} | ${r.medianLatencyMs} | ${r.minLatencyMs}–${r.maxLatencyMs} | ${r.totalTokens} | ${r.reasoningTokens} | ${r.estimatedCostUsd !== null ? `$${r.estimatedCostUsd.toFixed(6)}` : 'Unavailable'} | ${r.retryCount} | ${r.errorCategories} |`
    );
  }

  lines.push(
    '',
    '## Breakdown by Scenario',
    '| Provider | Model | Workflow | Scenario | Success | Failed | Blocked | HTTP Attempts | Schema Valid | Evidence Rate | Median Latency (ms) | Total Tokens | Est. Cost (USD) | Errors |',
    '|---|---|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|'
  );

  for (const r of detailedRows) {
    lines.push(
      `| ${r.provider} | \`${r.model}\` | ${r.workflow} | ${r.scenarioId} | ${r.successCount} | ${r.failureCount} | ${r.blockedCount} | ${r.httpAttempts} | ${(r.schemaValidRate * 100).toFixed(0)}% | ${r.evidenceVerificationRate !== null ? `${(r.evidenceVerificationRate * 100).toFixed(1)}%` : 'N/A'} | ${r.medianLatencyMs} | ${r.totalTokens} | ${r.estimatedCostUsd !== null ? `$${r.estimatedCostUsd.toFixed(6)}` : 'Unavailable'} | ${r.errorCategories} |`
    );
  }

  return lines.join('\n') + '\n';
}

export interface BlindReviewPackage {
  reviewItems: Array<{
    blindId: string;
    scenarioId: string;
    workflow: BenchmarkWorkflowId;
    ok: boolean;
    output: unknown;
  }>;
  answerKey: Array<{
    blindId: string;
    executionId: string;
    provider: string;
    model: string;
    scenarioId: string;
    workflow: BenchmarkWorkflowId;
    repetition: number;
  }>;
  rubricMarkdown: string;
}

export function buildBlindReviewPackage(records: BenchmarkExecutionRecord[]): BlindReviewPackage {
  // Deterministic pseudonymized ordering by SHA-256 hash of executionId so model identity is obscured during review.
  const tagged = records.map((r) => ({
    sortKey: crypto.createHash('sha256').update(r.executionId).digest('hex'),
    record: r,
  }));
  tagged.sort((a, b) => a.sortKey.localeCompare(b.sortKey));

  const reviewItems: BlindReviewPackage['reviewItems'] = [];
  const answerKey: BlindReviewPackage['answerKey'] = [];

  tagged.forEach(({ record }, idx) => {
    const blindId = `SAMPLE-${String(idx + 1).padStart(3, '0')}`;
    reviewItems.push({
      blindId,
      scenarioId: record.scenarioId,
      workflow: record.workflow,
      ok: record.ok,
      output: record.output,
    });
    answerKey.push({
      blindId,
      executionId: record.executionId,
      provider: record.provider,
      model: record.model,
      scenarioId: record.scenarioId,
      workflow: record.workflow,
      repetition: record.repetition,
    });
  });

  const rubricLines = [
    '# Blind Human Quality Review Rubric (0–2 Scale)',
    '',
    'Score each applicable dimension from **0** (poor / missing), **1** (partial), to **2** (strong / accurate).',
    'For `COMPOSER_EMAIL` and `COMPOSER_SLACK`, map relevance, clarity, completeness, and actionability to dimensions **7** (question fidelity/clarity) and **8** (actionability/tone without invented facts).',
    '',
    '| Blind ID | Scenario | Workflow | 1. Req Complete | 2. Classification | 3. Ambiguity | 4. Contradiction | 5. Assumption | 6. Evidence | 7. Clarifications / Clarity | 8. Scope / Actionability | Reviewer Notes |',
    '|---|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---|',
    ...reviewItems.map(
      (item) =>
        `| ${item.blindId} | ${item.scenarioId} | ${item.workflow} | | | | | | | | | |`
    ),
  ];

  return {
    reviewItems,
    answerKey,
    rubricMarkdown: rubricLines.join('\n') + '\n',
  };
}

export function writeBenchmarkReports(summary: BenchmarkRunSummary, outputDir: string): void {
  fs.mkdirSync(outputDir, { recursive: true });
  const blindDir = path.join(outputDir, 'blind-review');
  fs.mkdirSync(blindDir, { recursive: true });

  fs.writeFileSync(path.join(outputDir, 'summary.csv'), formatCsvSummary(summary.records), 'utf8');
  fs.writeFileSync(
    path.join(outputDir, 'summary.md'),
    formatMarkdownSummary(summary),
    'utf8'
  );

  const blind = buildBlindReviewPackage(summary.records);
  fs.writeFileSync(
    path.join(blindDir, 'review-items.json'),
    JSON.stringify(blind.reviewItems, null, 2),
    'utf8'
  );
  fs.writeFileSync(
    path.join(blindDir, 'answer-key.json'),
    JSON.stringify(blind.answerKey, null, 2),
    'utf8'
  );
  fs.writeFileSync(path.join(blindDir, 'rubric-template.md'), blind.rubricMarkdown, 'utf8');
}
