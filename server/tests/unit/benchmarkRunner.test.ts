import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  BENCHMARK_SCENARIOS,
  DATASET_VERSION,
  WORKFLOW_SCENARIO_MAP,
} from '../../src/evaluation/benchmarkDataset';
import {
  buildBlindReviewPackage,
  formatCsvSummary,
  formatMarkdownSummary,
  writeBenchmarkReports,
} from '../../src/evaluation/benchmarkReporter';
import {
  ALL_BENCHMARK_TARGETS,
  buildBenchmarkPreflightPlan,
  runBenchmark,
  validateLiveAuthorization,
} from '../../src/evaluation/benchmarkRunner';
import {
  formatPreflightReport,
  parseBenchmarkCliArgs,
} from '../../src/evaluation/runBenchmarkCli';

const tempDirs: string[] = [];

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('Benchmark Dataset, CLI Filters & Preflight', () => {
  it('defines S1–S8 and maps all 4 LLM workflows explicitly', () => {
    expect(DATASET_VERSION).toBe('2026-12-13.v1');
    expect(BENCHMARK_SCENARIOS.map((s) => s.id)).toEqual([
      'S1',
      'S2',
      'S3',
      'S4',
      'S5',
      'S6',
      'S7',
      'S8',
    ]);
    expect(WORKFLOW_SCENARIO_MAP.REQUIREMENT_ANALYSIS).toEqual([
      'S1',
      'S2',
      'S3',
      'S4',
      'S5',
      'S6',
      'S7',
    ]);
    expect(WORKFLOW_SCENARIO_MAP.COMPOSER_EMAIL).toEqual(['S8']);
    expect(WORKFLOW_SCENARIO_MAP.COMPOSER_SLACK).toEqual(['S8']);
  });

  it('parses CLI filters and computes accurate preflight counts for single and multi selections', () => {
    const singleArgs = parseBenchmarkCliArgs([
      '--mode=mock',
      '--models=asi1-mini',
      '--scenarios=S8',
      '--workflows=COMPOSER_EMAIL',
      '--reps=1',
      '--max-requests=5',
      '--max-http-attempts=10',
      '--dry-run',
    ]);
    const singlePlan = buildBenchmarkPreflightPlan({
      models: singleArgs.models,
      scenarioIds: singleArgs.scenarioIds,
      workflows: singleArgs.workflows,
      repetitions: singleArgs.repetitions,
      maxRequests: singleArgs.maxRequests,
      maxHttpAttempts: singleArgs.maxHttpAttempts,
    });
    expect(singlePlan.plannedLogicalExecutions).toBe(1);
    expect(singlePlan.maxPossibleHttpAttempts).toBe(3); // 1 + 2 retries
    expect(singlePlan.includesAsiOne).toBe(true);
    expect(singlePlan.includesGemini).toBe(false);
    expect(singlePlan.hasDependentWorkflows).toBe(false);
    expect(formatPreflightReport(singlePlan, 'mock')).toContain('Planned Logical Executions:  1');

    const multiArgs = parseBenchmarkCliArgs([
      '--models=gemini-3.5-flash-lite,asi1',
      '--scenarios=S1,S2',
      '--workflows=REQUIREMENT_ANALYSIS,QUESTIONS_AND_SCOPE',
      '--reps=2',
    ]);
    const multiPlan = buildBenchmarkPreflightPlan({
      models: multiArgs.models,
      scenarioIds: multiArgs.scenarioIds,
      workflows: multiArgs.workflows,
      repetitions: multiArgs.repetitions,
    });
    // 2 models * 2 scenarios * 2 workflows * 2 reps = 16 logical; Gemini 8*1 + ASI 8*3 = 32 max HTTP
    expect(multiPlan.plannedLogicalExecutions).toBe(16);
    expect(multiPlan.maxPossibleHttpAttempts).toBe(32);
    expect(multiPlan.includesAsiOne).toBe(true);
    expect(multiPlan.includesGemini).toBe(true);
    expect(multiPlan.hasDependentWorkflows).toBe(true);
  });

  it('rejects unknown models, scenarios, workflows, and invalid repetitions', () => {
    expect(() => buildBenchmarkPreflightPlan({ models: ['unknown-model'] })).toThrow(/Unknown model/);
    expect(() => buildBenchmarkPreflightPlan({ scenarioIds: ['S99'] })).toThrow(/Unknown scenario/);
    expect(() => buildBenchmarkPreflightPlan({ workflows: ['BAD_WF'] })).toThrow(/Unknown workflow/);
    expect(() => buildBenchmarkPreflightPlan({ repetitions: 0 })).toThrow(/positive integer/);
    expect(() => parseBenchmarkCliArgs(['--reps=-1'])).toThrow(/positive integer/);
  });
});

describe('Live Provider Authorization', () => {
  it('blocks live ASI:One without confirmation or budget, blocks Gemini without Gemini confirmation, and requires both for mixed runs', async () => {
    const asiPlan = buildBenchmarkPreflightPlan({
      models: ['asi1-mini'],
      scenarioIds: ['S8'],
      workflows: ['COMPOSER_EMAIL'],
      repetitions: 1,
    });
    expect(() =>
      validateLiveAuthorization(asiPlan, { mode: 'live', confirmAsiSpend: false })
    ).toThrow(/--confirm-asi-spend/);
    expect(() =>
      validateLiveAuthorization(asiPlan, {
        mode: 'live',
        confirmAsiSpend: true,
        maxAsiBudgetUsd: 0,
      })
    ).toThrow(/--max-asi-budget-usd/);

    const geminiPlan = buildBenchmarkPreflightPlan({
      models: ['gemini-3.5-flash-lite'],
      scenarioIds: ['S8'],
      workflows: ['COMPOSER_EMAIL'],
      repetitions: 1,
    });
    expect(() =>
      validateLiveAuthorization(geminiPlan, {
        mode: 'live',
        confirmAsiSpend: true,
        maxAsiBudgetUsd: 1,
        confirmGeminiSpend: false,
      })
    ).toThrow(/--confirm-gemini-spend/);

    const mixedPlan = buildBenchmarkPreflightPlan({
      models: ['gemini-3.5-flash-lite', 'asi1-mini'],
      scenarioIds: ['S8'],
      workflows: ['COMPOSER_EMAIL'],
      repetitions: 1,
    });
    expect(() =>
      validateLiveAuthorization(mixedPlan, {
        mode: 'live',
        confirmAsiSpend: true,
        maxAsiBudgetUsd: 1,
        confirmGeminiSpend: false,
      })
    ).toThrow(/--confirm-gemini-spend/);

    await expect(
      runBenchmark({
        mode: 'live',
        models: ['asi1-mini'],
        scenarioIds: ['S8'],
        workflows: ['COMPOSER_EMAIL'],
        repetitions: 1,
      })
    ).rejects.toThrow(/--confirm-asi-spend/);
  });
});

describe('Request Limits, Budget Guard & Production-Flow Fidelity', () => {
  it('enforces maxRequests and maxHttpAttempts (including blocking retries) with zero extra requests', async () => {
    const fetchMock = vi.fn(async () =>
      new Response(JSON.stringify({ error: 'rate limit' }), { status: 429 })
    );

    const summary = await runBenchmark({
      mode: 'live',
      confirmAsiSpend: true,
      maxAsiBudgetUsd: 5,
      models: ['asi1-mini'],
      scenarioIds: ['S1', 'S2'],
      workflows: ['REQUIREMENT_ANALYSIS'],
      repetitions: 2, // 4 planned logical
      maxHttpAttempts: 2,
      maxRetries: 2,
      asiApiKey: 'sk-test-123456',
      fetchFn: fetchMock as unknown as typeof fetch,
      sleepFn: async () => {},
    });

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(summary.actualHttpAttempts).toBe(2);
    expect(summary.plannedLogicalExecutions).toBe(4);
    expect(summary.executedLogicalCount).toBe(1);
    expect(summary.skippedCount).toBe(3);
    expect(summary.stoppedEarlyReason).toMatch(/maxHttpAttempts/);

    const logicalCapSummary = await runBenchmark({
      mode: 'mock',
      targets: ALL_BENCHMARK_TARGETS,
      scenarioIds: ['S1'],
      repetitions: 1, // 4 models * 2 workflows = 8 planned
      maxRequests: 3,
    });
    expect(logicalCapSummary.executedLogicalCount).toBe(3);
    expect(logicalCapSummary.skippedCount).toBe(5);
    expect(logicalCapSummary.stoppedEarlyReason).toMatch(/Logical request limit/);
  });

  it('tracks cumulative ASI:One budget across models, stops on exhaustion or missing usage, and keeps Gemini separate', async () => {
    let callIdx = 0;
    const fetchMock = vi.fn(async () => {
      callIdx += 1;
      return new Response(
        JSON.stringify({
          choices: [{ message: { content: JSON.stringify({ subject: 'S', body: 'B' }) } }],
          usage: {
            prompt_tokens: 10000,
            completion_tokens: 10000,
            total_tokens: 20000,
            prompt_tokens_details: { cached_tokens: 2000 },
            completion_tokens_details: { reasoning_tokens: 3000 },
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    });

    // Budget $0.025: asi1-mini call costs (8000*0.18 + 2000*0.018 + 10000*0.45)/1e6 = $0.005976,
    // then asi1 reservation (~$0.008) fits, asi1 call costs (8000*0.50 + 2000*0.05 + 10000*1.90)/1e6 = $0.0231,
    // cumulative = $0.029076 > $0.025 -> asi1-ultra is stopped!
    const budgetSummary = await runBenchmark({
      mode: 'live',
      confirmAsiSpend: true,
      maxAsiBudgetUsd: 0.025,
      models: ['asi1-mini', 'asi1', 'asi1-ultra'],
      scenarioIds: ['S8'],
      workflows: ['COMPOSER_EMAIL'],
      repetitions: 1,
      asiApiKey: 'sk-test-123456',
      fetchFn: fetchMock as unknown as typeof fetch,
    });

    expect(callIdx).toBe(2);
    expect(budgetSummary.asiBudget.cumulativeEstimatedCostUsd).toBeGreaterThan(0.025);
    expect(budgetSummary.asiBudget.stopReason).toMatch(/budget guard reached/i);
    expect(budgetSummary.skippedCount).toBe(1);

    // Missing usage metadata halts further ASI:One requests conservatively
    const missingUsageFetch = vi.fn(async () =>
      new Response(
        JSON.stringify({
          choices: [{ message: { content: JSON.stringify({ subject: 'S', body: 'B' }) } }],
        }),
        { status: 200 }
      )
    );
    const missingSummary = await runBenchmark({
      mode: 'live',
      confirmAsiSpend: true,
      maxAsiBudgetUsd: 1,
      models: ['asi1-mini', 'asi1'],
      scenarioIds: ['S8'],
      workflows: ['COMPOSER_EMAIL'],
      repetitions: 1,
      asiApiKey: 'sk-test-123456',
      fetchFn: missingUsageFetch as unknown as typeof fetch,
    });
    expect(missingUsageFetch).toHaveBeenCalledTimes(1);
    expect(missingSummary.asiBudget.missingUsageEncountered).toBe(true);
    expect(missingSummary.skippedCount).toBe(1);

    // Gemini usage stays isolated from ASI:One budget
    const mixedSummary = await runBenchmark({
      mode: 'live',
      confirmAsiSpend: true,
      confirmGeminiSpend: true,
      maxAsiBudgetUsd: 1,
      models: ['gemini-3.5-flash-lite', 'asi1-mini'],
      scenarioIds: ['S8'],
      workflows: ['COMPOSER_EMAIL'],
      repetitions: 1,
      customExecutor: async ({ target, httpAttemptGuard }) => {
        httpAttemptGuard.recordAttempt();
        return {
          ok: true,
          data: { subject: 'S', body: 'B' },
          latencyMs: 10,
          retryCount: 0,
          httpAttempts: 1,
          httpStatus: 200,
          errorCategory: null,
          errorMessage: null,
          jsonParsed: true,
          schemaValid: true,
          usage: {
            promptTokens: 100,
            completionTokens: 50,
            totalTokens: 150,
            cachedPromptTokens: 0,
            reasoningTokens: 0,
          },
          estimatedCostUsd: target.provider === 'asi1' ? 0.001 : null,
          costStatus: target.provider === 'asi1' ? 'MEASURED_USAGE' : 'UNAVAILABLE',
        };
      },
    });
    expect(mixedSummary.geminiUsage.executedRequests).toBe(1);
    expect(mixedSummary.geminiUsage.totalTokens).toBe(150);
    expect(mixedSummary.asiBudget.cumulativeEstimatedCostUsd).toBe(0.001);
  });

  it('blocks QUESTIONS_AND_SCOPE when REQUIREMENT_ANALYSIS fails in the same repetition, and isolates repetitions', async () => {
    const outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'briefready-fidelity-'));
    tempDirs.push(outDir);

    let repCall = 0;
    const qScopePrompts: string[] = [];

    const summary = await runBenchmark({
      mode: 'live',
      confirmAsiSpend: true,
      maxAsiBudgetUsd: 5,
      models: ['asi1-mini'],
      scenarioIds: ['S1'],
      repetitions: 2,
      customExecutor: async ({ workflow, userPrompt, httpAttemptGuard }) => {
        if (workflow === 'REQUIREMENT_ANALYSIS') {
          repCall += 1;
          httpAttemptGuard.recordAttempt();
          if (repCall === 1) {
            return {
              ok: false,
              latencyMs: 50,
              retryCount: 0,
              httpAttempts: 1,
              httpStatus: 502,
              errorCategory: 'UPSTREAM_TRANSIENT',
              errorMessage: 'Upstream error',
              jsonParsed: false,
              schemaValid: false,
              usage: null,
              estimatedCostUsd: null,
              costStatus: 'UNAVAILABLE',
            };
          }
          return {
            ok: true,
            data: {
              projectTitle: 'Rep2 Unique Title',
              confirmedRequirements: [],
              unclearRequirements: [],
              missingInformation: [],
              ambiguityAnalysis: [],
              assumptionAnalysis: [],
              contradictions: [],
            },
            latencyMs: 40,
            retryCount: 0,
            httpAttempts: 1,
            httpStatus: 200,
            errorCategory: null,
            errorMessage: null,
            jsonParsed: true,
            schemaValid: true,
            usage: {
              promptTokens: 100,
              completionTokens: 50,
              totalTokens: 150,
              cachedPromptTokens: 0,
              reasoningTokens: 0,
            },
            estimatedCostUsd: 0.0001,
            costStatus: 'MEASURED_USAGE',
          };
        }

        // QUESTIONS_AND_SCOPE should only be called in rep 2!
        qScopePrompts.push(userPrompt);
        httpAttemptGuard.recordAttempt();
        return {
          ok: true,
          data: {
            questions: [],
            coreScope: [],
            optionalRecommendations: [],
            finalBrief: '# Brief',
          },
          latencyMs: 30,
          retryCount: 0,
          httpAttempts: 1,
          httpStatus: 200,
          errorCategory: null,
          errorMessage: null,
          jsonParsed: true,
          schemaValid: true,
          usage: {
            promptTokens: 100,
            completionTokens: 50,
            totalTokens: 150,
            cachedPromptTokens: 0,
            reasoningTokens: 0,
          },
          estimatedCostUsd: 0.0001,
          costStatus: 'MEASURED_USAGE',
        };
      },
      outputDir: outDir,
    });

    // Rep 1: REQ failed, Q&S blocked (no provider call). Rep 2: REQ succeeded, Q&S ran with Rep2 title.
    expect(qScopePrompts).toHaveLength(1);
    expect(qScopePrompts[0]).toContain('Rep2 Unique Title');
    expect(summary.plannedLogicalExecutions).toBe(4);
    expect(summary.executedLogicalCount).toBe(3);
    expect(summary.actualHttpAttempts).toBe(3);
    expect(summary.failureCount).toBe(1);
    expect(summary.blockedCount).toBe(1);
    expect(summary.successCount).toBe(2);

    const blockedRec = summary.records.find((r) => r.status === 'BLOCKED_PREREQUISITE_FAILED')!;
    expect(blockedRec).toBeDefined();
    expect(blockedRec.blockedByExecutionId).toBe('asi1_asi1-mini_S1_REQUIREMENT_ANALYSIS_rep1');
    expect(blockedRec.httpAttempts).toBe(0);

    writeBenchmarkReports(summary, outDir);
    const csv = formatCsvSummary(summary.records);
    const md = formatMarkdownSummary(summary);
    const blind = buildBlindReviewPackage(summary.records);

    expect(csv).toContain('blockedCount');
    expect(md).toContain('1 blocked (prerequisite failed)');
    expect(blind.reviewItems).toHaveLength(4);
  });
});
