import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterEach, describe, expect, it } from 'vitest';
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
  runBenchmark,
} from '../../src/evaluation/benchmarkRunner';

const tempDirs: string[] = [];

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('Benchmark Dataset & Runner Infrastructure', () => {
  it('defines all 8 synthetic scenarios (S1–S8) and maps all 4 LLM workflow IDs explicitly', () => {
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

    const s7 = BENCHMARK_SCENARIOS.find((s) => s.id === 'S7')!;
    expect(s7.clientRequest.length).toBeGreaterThanOrEqual(5000);
    expect(WORKFLOW_SCENARIO_MAP.REQUIREMENT_ANALYSIS).toEqual(['S1', 'S2', 'S3', 'S4', 'S5', 'S6', 'S7']);
    expect(WORKFLOW_SCENARIO_MAP.QUESTIONS_AND_SCOPE).toEqual(['S1', 'S2', 'S3', 'S4', 'S5', 'S6', 'S7']);
    expect(WORKFLOW_SCENARIO_MAP.COMPOSER_EMAIL).toEqual(['S8']);
    expect(WORKFLOW_SCENARIO_MAP.COMPOSER_SLACK).toEqual(['S8']);
  });

  it('blocks live API execution unless allowLiveApi: true is explicitly set', async () => {
    await expect(
      runBenchmark({
        mode: 'live',
        repetitions: 1,
      })
    ).rejects.toThrow(/Live benchmark execution is blocked/);
  });

  it('runs mocked benchmark across all 4 models, writes sanitized JSON/CSV/MD/blind-review outputs, and isolates failures', async () => {
    const outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'briefready-bench-'));
    tempDirs.push(outDir);

    const summary = await runBenchmark({
      mode: 'mock',
      targets: ALL_BENCHMARK_TARGETS,
      scenarioIds: ['S1', 'S8'],
      repetitions: 2,
      outputDir: outDir,
    });

    // S1 has 2 workflows + S8 has 2 workflows = 4 workflows * 4 models * 2 reps = 32 executions
    expect(summary.totalExecutions).toBe(32);
    expect(summary.successCount).toBe(32);
    expect(summary.failureCount).toBe(0);

    writeBenchmarkReports(summary, outDir);

    const csv = fs.readFileSync(path.join(outDir, 'summary.csv'), 'utf8');
    const md = fs.readFileSync(path.join(outDir, 'summary.md'), 'utf8');
    const reviewItems = JSON.parse(
      fs.readFileSync(path.join(outDir, 'blind-review', 'review-items.json'), 'utf8')
    ) as Array<{ blindId: string; model?: string; provider?: string }>;
    const answerKey = JSON.parse(
      fs.readFileSync(path.join(outDir, 'blind-review', 'answer-key.json'), 'utf8')
    ) as Array<{ blindId: string; model: string; provider: string }>;

    expect(csv).toContain('gemini-3.5-flash-lite');
    expect(csv).toContain('asi1-mini');
    expect(csv).toContain('asi1-ultra');
    expect(md).toContain('Directional Evaluation Note');
    expect(reviewItems).toHaveLength(32);
    expect(answerKey).toHaveLength(32);
    // Blind review items must not expose provider or model identity
    for (const item of reviewItems) {
      expect(item.model).toBeUndefined();
      expect(item.provider).toBeUndefined();
    }
  });

  it('isolates individual execution failures and aggregates cost/missing usage accurately', async () => {
    const summary = await runBenchmark({
      mode: 'live',
      targets: [{ provider: 'asi1', model: 'asi1' }],
      scenarioIds: ['S8'],
      repetitions: 1,
      customExecutor: async ({ workflow }) => {
        if (workflow === 'COMPOSER_EMAIL') {
          return {
            ok: false,
            latencyMs: 120,
            retryCount: 1,
            httpStatus: 429,
            errorCategory: 'RATE_LIMIT',
            errorMessage: 'Rate limit exceeded',
            jsonParsed: false,
            schemaValid: false,
            usage: null,
            estimatedCostUsd: null,
            costStatus: 'UNAVAILABLE',
          };
        }
        return {
          ok: true,
          data: { body: 'Slack draft ok' },
          latencyMs: 95,
          retryCount: 0,
          httpStatus: 200,
          errorCategory: null,
          errorMessage: null,
          jsonParsed: true,
          schemaValid: true,
          usage: {
            promptTokens: 500,
            completionTokens: 200,
            totalTokens: 700,
            cachedPromptTokens: 100,
            reasoningTokens: 50,
          },
          estimatedCostUsd: 0.000585,
          costStatus: 'MEASURED_USAGE',
        };
      },
    });

    expect(summary.totalExecutions).toBe(2);
    expect(summary.successCount).toBe(1);
    expect(summary.failureCount).toBe(1);

    const csv = formatCsvSummary(summary.records);
    expect(csv).toContain('RATE_LIMIT');
    expect(csv).toContain('0.000585');

    const md = formatMarkdownSummary(summary);
    expect(md).toContain('COMPOSER_EMAIL');
    expect(md).toContain('COMPOSER_SLACK');

    const blind = buildBlindReviewPackage(summary.records);
    expect(blind.rubricMarkdown).toContain('SAMPLE-001');
  });
});
