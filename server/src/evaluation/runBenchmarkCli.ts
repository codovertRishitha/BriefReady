import path from 'path';
import { BenchmarkWorkflowId } from './benchmarkDataset';
import { writeBenchmarkReports } from './benchmarkReporter';
import {
  BenchmarkPreflightPlan,
  buildBenchmarkPreflightPlan,
  runBenchmark,
  validateLiveAuthorization,
} from './benchmarkRunner';

export interface ParsedBenchmarkCliArgs {
  mode: 'mock' | 'live';
  dryRun: boolean;
  confirmAsiSpend: boolean;
  confirmGeminiSpend: boolean;
  maxAsiBudgetUsd?: number;
  models?: string[];
  scenarioIds?: string[];
  workflows?: BenchmarkWorkflowId[];
  repetitions: number;
  maxRequests?: number;
  maxHttpAttempts?: number;
  maxTokens?: number;
  outDir: string;
}

function getArgValue(args: string[], prefix: string): string | undefined {
  const hit = args.find((a) => a.startsWith(`${prefix}=`));
  return hit ? hit.slice(prefix.length + 1) : undefined;
}

function parseCsvList(raw: string | undefined): string[] | undefined {
  if (!raw) return undefined;
  const items = raw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  return items.length > 0 ? items : undefined;
}

function parseOptionalInt(raw: string | undefined, name: string): number | undefined {
  if (raw === undefined) return undefined;
  const val = Number(raw);
  if (!Number.isInteger(val) || val < 1) {
    throw new Error(`${name} must be a positive integer (received "${raw}").`);
  }
  return val;
}

function parseOptionalNumber(raw: string | undefined, name: string): number | undefined {
  if (raw === undefined) return undefined;
  const val = Number(raw);
  if (!Number.isFinite(val) || val <= 0) {
    throw new Error(`${name} must be a positive number (received "${raw}").`);
  }
  return val;
}

export function parseBenchmarkCliArgs(args: string[]): ParsedBenchmarkCliArgs {
  const modeRaw = getArgValue(args, '--mode') ?? 'mock';
  if (modeRaw !== 'mock' && modeRaw !== 'live') {
    throw new Error(`Invalid --mode="${modeRaw}". Expected "mock" or "live".`);
  }

  const legacyConfirmSpend = args.includes('--confirm-spend');
  const confirmAsiSpend = args.includes('--confirm-asi-spend') || legacyConfirmSpend;
  const confirmGeminiSpend = args.includes('--confirm-gemini-spend');

  return {
    mode: modeRaw,
    dryRun: args.includes('--dry-run'),
    confirmAsiSpend,
    confirmGeminiSpend,
    maxAsiBudgetUsd: parseOptionalNumber(
      getArgValue(args, '--max-asi-budget-usd'),
      '--max-asi-budget-usd'
    ),
    models: parseCsvList(getArgValue(args, '--models')),
    scenarioIds: parseCsvList(getArgValue(args, '--scenarios')),
    workflows: parseCsvList(getArgValue(args, '--workflows')) as
      | BenchmarkWorkflowId[]
      | undefined,
    repetitions: parseOptionalInt(getArgValue(args, '--reps'), '--reps') ?? 3,
    maxRequests: parseOptionalInt(getArgValue(args, '--max-requests'), '--max-requests'),
    maxHttpAttempts: parseOptionalInt(
      getArgValue(args, '--max-http-attempts'),
      '--max-http-attempts'
    ),
    maxTokens: parseOptionalInt(getArgValue(args, '--max-tokens'), '--max-tokens'),
    outDir:
      getArgValue(args, '--out') ??
      path.resolve(process.cwd(), 'benchmark-output', `${modeRaw}-${Date.now()}`),
  };
}

export function formatPreflightReport(plan: BenchmarkPreflightPlan, mode: 'mock' | 'live'): string {
  const providerScope =
    plan.includesAsiOne && plan.includesGemini
      ? 'ASI:One + Gemini (both)'
      : plan.includesAsiOne
        ? 'ASI:One only'
        : 'Gemini only';

  return [
    '=== BriefReady Benchmark Preflight Plan ===',
    `Mode:                        ${mode}`,
    `Providers Included:          ${providerScope}`,
    `Selected Models:             ${plan.targets.map((t) => `${t.provider}:${t.model}`).join(', ')}`,
    `Selected Scenarios:          ${plan.scenarioIds.join(', ')}`,
    `Selected Workflows:          ${plan.workflows.join(', ')}`,
    `Repetitions:                 ${plan.repetitions}`,
    `Planned Logical Executions:  ${plan.plannedLogicalExecutions}`,
    `Max Possible HTTP Attempts:  ${plan.maxPossibleHttpAttempts}`,
    `Logical Request Limit:       ${plan.maxRequests ?? 'None'}`,
    `HTTP Attempt Limit:          ${plan.maxHttpAttempts ?? 'None'}`,
    `Dependent Workflows Present: ${plan.hasDependentWorkflows ? 'Yes (QUESTIONS_AND_SCOPE depends on REQUIREMENT_ANALYSIS per repetition)' : 'No'}`,
    '==========================================',
  ].join('\n');
}

async function main() {
  const parsed = parseBenchmarkCliArgs(process.argv.slice(2));
  const preflight = buildBenchmarkPreflightPlan({
    models: parsed.models,
    scenarioIds: parsed.scenarioIds,
    workflows: parsed.workflows,
    repetitions: parsed.repetitions,
    maxRequests: parsed.maxRequests,
    maxHttpAttempts: parsed.maxHttpAttempts,
  });

  console.log(formatPreflightReport(preflight, parsed.mode));

  if (parsed.dryRun) {
    console.log('[Benchmark] Dry-run complete. No requests were executed.');
    return;
  }

  validateLiveAuthorization(preflight, {
    mode: parsed.mode,
    confirmAsiSpend: parsed.confirmAsiSpend,
    confirmGeminiSpend: parsed.confirmGeminiSpend,
    maxAsiBudgetUsd: parsed.maxAsiBudgetUsd,
  });

  const summary = await runBenchmark({
    models: parsed.models,
    scenarioIds: parsed.scenarioIds,
    workflows: parsed.workflows,
    repetitions: parsed.repetitions,
    mode: parsed.mode,
    confirmAsiSpend: parsed.confirmAsiSpend,
    confirmGeminiSpend: parsed.confirmGeminiSpend,
    maxAsiBudgetUsd: parsed.maxAsiBudgetUsd,
    maxRequests: parsed.maxRequests,
    maxHttpAttempts: parsed.maxHttpAttempts,
    maxTokens: parsed.maxTokens,
    outputDir: parsed.outDir,
  });

  writeBenchmarkReports(summary, parsed.outDir);
  console.log(
    `[Benchmark] Completed (${summary.mode}): planned=${summary.plannedLogicalExecutions}, executed=${summary.executedLogicalCount}, httpAttempts=${summary.actualHttpAttempts}, success=${summary.successCount}, failed=${summary.failureCount}, blocked=${summary.blockedCount}, skipped=${summary.skippedCount}. Reports written to ${parsed.outDir}`
  );
}

if (require.main === module) {
  main().catch((err) => {
    console.error('[Benchmark] Error:', err instanceof Error ? err.message : String(err));
    process.exit(1);
  });
}
