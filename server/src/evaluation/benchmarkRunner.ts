import { GoogleGenAI } from '@google/genai';
import fs from 'fs';
import path from 'path';
import { z } from 'zod';
import {
  EMAIL_SYSTEM_INSTRUCTION,
  emailDraftSchema,
  SLACK_SYSTEM_INSTRUCTION,
  slackDraftSchema,
} from '../services/ai/composerService';
import { analyzeDependencies } from '../services/ai/dependencyAnalysisService';
import { getMockAiResponse } from '../services/ai/mockProvider';
import {
  aiQuestionsAndScopeSchema,
  QUESTIONS_AND_SCOPE_SYSTEM_INSTRUCTION,
} from '../services/ai/questionsAndScopeService';
import {
  aiRequirementResponseSchema,
  REQUIREMENT_SYSTEM_INSTRUCTION,
  verifyEvidenceQuote,
} from '../services/ai/requirementAnalysisService';
import { RequirementAnalysisResult } from '../services/ai/types';
import {
  ASI_ONE_MODELS,
  AsiOneExecutionResult,
  AsiOneModel,
  AsiOneUsage,
  callAsiOneStructured,
  CostStatus,
  ErrorCategory,
  sanitizeSecretString,
} from './asiOneAdapter';
import {
  BENCHMARK_SCENARIOS,
  BenchmarkScenario,
  BenchmarkWorkflowId,
  DATASET_VERSION,
} from './benchmarkDataset';

export const RUNNER_VERSION = '1.0.0';
export const DEFAULT_GEMINI_BENCHMARK_MODEL = 'gemini-3.5-flash-lite';

export type BenchmarkProvider = 'gemini' | 'asi1';

export interface BenchmarkModelTarget {
  provider: BenchmarkProvider;
  model: string;
}

export const ALL_BENCHMARK_TARGETS: BenchmarkModelTarget[] = [
  { provider: 'gemini', model: DEFAULT_GEMINI_BENCHMARK_MODEL },
  ...ASI_ONE_MODELS.map((model) => ({ provider: 'asi1' as const, model })),
];

export interface BenchmarkExecutionRecord {
  executionId: string;
  datasetVersion: string;
  runnerVersion: string;
  timestamp: string;
  provider: BenchmarkProvider;
  model: string;
  workflow: BenchmarkWorkflowId;
  scenarioId: string;
  repetition: number;
  generationConfig: {
    temperature: number;
    responseFormat: string;
  };
  ok: boolean;
  latencyMs: number;
  retryCount: number;
  httpStatus: number | null;
  errorCategory: ErrorCategory | null;
  errorMessage: string | null;
  jsonParsed: boolean;
  schemaValid: boolean;
  evidenceVerifiedCount: number | null;
  evidenceTotalCount: number | null;
  evidenceVerificationRate: number | null;
  usage: AsiOneUsage | null;
  estimatedCostUsd: number | null;
  costStatus: CostStatus;
  output: unknown;
}

export type CustomExecutorFn = (params: {
  target: BenchmarkModelTarget;
  workflow: BenchmarkWorkflowId;
  scenario: BenchmarkScenario;
  systemInstruction: string;
  userPrompt: string;
  temperature: number;
  schema: z.ZodTypeAny;
  schemaName: string;
}) => Promise<Omit<AsiOneExecutionResult<unknown>, 'provider' | 'model'> & { model?: string }>;

export interface BenchmarkRunOptions {
  targets?: BenchmarkModelTarget[];
  scenarioIds?: string[];
  workflows?: BenchmarkWorkflowId[];
  repetitions?: number;
  mode: 'mock' | 'live';
  allowLiveApi?: boolean;
  outputDir?: string;
  asiApiKey?: string;
  geminiApiKey?: string;
  customExecutor?: CustomExecutorFn;
  fetchFn?: typeof fetch;
  sleepFn?: (ms: number) => Promise<void>;
}

export interface BenchmarkRunSummary {
  datasetVersion: string;
  runnerVersion: string;
  mode: 'mock' | 'live';
  startedAt: string;
  completedAt: string;
  repetitions: number;
  targets: BenchmarkModelTarget[];
  totalExecutions: number;
  successCount: number;
  failureCount: number;
  outputDir: string | null;
  records: BenchmarkExecutionRecord[];
}

export function getProviderTemperature(
  provider: BenchmarkProvider,
  workflow: BenchmarkWorkflowId
): number {
  if (provider === 'asi1') {
    // ASI:One models default to 1.0 (0.7 for ultra); 0.2 is used uniformly for structured JSON fidelity.
    return 0.2;
  }
  if (workflow === 'REQUIREMENT_ANALYSIS') return 0.15;
  if (workflow === 'QUESTIONS_AND_SCOPE') return 0.25;
  return 0.3;
}

function buildWorkflowPromptAndSchema(
  scenario: BenchmarkScenario,
  workflow: BenchmarkWorkflowId,
  priorRequirementResult?: RequirementAnalysisResult
): {
  systemInstruction: string;
  userPrompt: string;
  schema: z.ZodTypeAny;
  schemaName: string;
} {
  if (workflow === 'REQUIREMENT_ANALYSIS') {
    return {
      systemInstruction: REQUIREMENT_SYSTEM_INSTRUCTION,
      userPrompt: `Analyze the following informal client request and extract structured requirements, ambiguities, missing decisions, assumptions, and contradictions.\n\n<CLIENT_REQUEST>\n${scenario.clientRequest.trim()}\n</CLIENT_REQUEST>`,
      schema: aiRequirementResponseSchema,
      schemaName: 'requirement_analysis',
    };
  }

  if (workflow === 'QUESTIONS_AND_SCOPE') {
    const reqAnalysis: RequirementAnalysisResult = priorRequirementResult ?? {
      projectTitle: scenario.name,
      confirmedRequirements: [],
      unclearRequirements: [],
      missingInformation: [],
      ambiguityAnalysis: [],
      assumptionAnalysis: [],
    };
    const deps = analyzeDependencies(scenario.clientRequest, reqAnalysis);
    return {
      systemInstruction: QUESTIONS_AND_SCOPE_SYSTEM_INSTRUCTION,
      userPrompt: `Generate clarification questions, core scope checklist, optional AI recommendations, and a concise structured project brief.\n\n<CLIENT_REQUEST>\n${scenario.clientRequest.trim()}\n</CLIENT_REQUEST>\n\nVALIDATED_REQUIREMENT_ANALYSIS:\n${JSON.stringify(reqAnalysis, null, 2)}\n\nDEPENDENCY_IMPACT_ANALYSIS:\n${JSON.stringify(deps, null, 2)}`,
      schema: aiQuestionsAndScopeSchema,
      schemaName: 'questions_and_scope',
    };
  }

  const composer = scenario.composerInput ?? {
    projectTitle: scenario.name,
    questions: [
      {
        question: 'Please confirm the target launch scope and authentication method.',
        category: 'General',
        whyItMatters: 'Required to finalize architecture.',
        priority: 'HIGH',
      },
    ],
  };

  const channel = workflow === 'COMPOSER_SLACK' ? 'SLACK' : 'EMAIL';
  const questionLines = composer.questions
    .map(
      (q, i) =>
        `${i + 1}. [${q.priority}] (${q.category}) ${q.question}${
          q.whyItMatters ? ` — Why it matters: ${q.whyItMatters}` : ''
        }`
    )
    .join('\n');

  return {
    systemInstruction:
      channel === 'EMAIL' ? EMAIL_SYSTEM_INSTRUCTION : SLACK_SYSTEM_INSTRUCTION,
    userPrompt: `<CLARIFICATION_COMPOSER>\nCHANNEL: ${channel}\nPROJECT_TITLE: ${composer.projectTitle}\nQUESTIONS:\n${questionLines}\n</CLARIFICATION_COMPOSER>`,
    schema: channel === 'EMAIL' ? emailDraftSchema : slackDraftSchema,
    schemaName: channel === 'EMAIL' ? 'composer_email_draft' : 'composer_slack_draft',
  };
}

function evaluateEvidence(
  rawData: unknown,
  originalRequest: string
): { verifiedCount: number; totalCount: number; rate: number | null; normalized: RequirementAnalysisResult } {
  const data = rawData as z.infer<typeof aiRequirementResponseSchema>;
  const quotes: string[] = [];
  let verifiedCount = 0;

  const confirmedRequirements = data.confirmedRequirements.map((item, idx) => {
    const ok = verifyEvidenceQuote(item.evidence, originalRequest);
    quotes.push(item.evidence);
    if (ok) verifiedCount += 1;
    return {
      id: item.id || `req-${idx + 1}`,
      title: item.title,
      description: item.description,
      evidence: item.evidence,
      evidenceVerified: ok,
      category: item.category,
      status: 'CONFIRMED' as const,
    };
  });

  const unclearRequirements = data.unclearRequirements.map((item, idx) => {
    const ok = verifyEvidenceQuote(item.originalWording, originalRequest);
    quotes.push(item.originalWording);
    if (ok) verifiedCount += 1;
    return {
      id: item.id || `unc-${idx + 1}`,
      title: item.title,
      originalWording: item.originalWording,
      evidenceVerified: ok,
      whyUnclear: item.whyUnclear,
      ambiguityCategory: item.ambiguityCategory,
      unresolvedDetails: item.unresolvedDetails,
      potentialAssumptions: item.potentialAssumptions,
    };
  });

  const ambiguityAnalysis = [
    ...data.ambiguityAnalysis.map((item, idx) => {
      const ok = verifyEvidenceQuote(item.originalText, originalRequest);
      quotes.push(item.originalText);
      if (ok) verifiedCount += 1;
      return {
        id: item.id || `amb-${idx + 1}`,
        kind: item.kind,
        originalText: item.originalText,
        evidenceVerified: ok,
        explanation: item.explanation,
        category: item.category,
        potentialConsequence: item.potentialConsequence,
        isExplicitlyStated: false as const,
      };
    }),
    ...data.contradictions.map((item, idx) => {
      const ok = verifyEvidenceQuote(item.originalText, originalRequest);
      quotes.push(item.originalText);
      if (ok) verifiedCount += 1;
      return {
        id: item.id || `conf-${idx + 1}`,
        kind: 'CONFLICT' as const,
        originalText: item.originalText,
        evidenceVerified: ok,
        explanation: item.explanation,
        category: item.category || 'Contradiction',
        potentialConsequence: item.potentialConsequence,
        isExplicitlyStated: false as const,
      };
    }),
  ];

  const normalized: RequirementAnalysisResult = {
    projectTitle: data.projectTitle || 'Untitled Project Brief',
    confirmedRequirements,
    unclearRequirements,
    missingInformation: data.missingInformation.map((item, idx) => ({
      id: item.id || `miss-${idx + 1}`,
      decision: item.decision,
      whyItMatters: item.whyItMatters,
      potentialImpact: item.potentialImpact,
      relevantContext: item.relevantContext,
      priority: item.priority,
    })),
    ambiguityAnalysis,
    assumptionAnalysis: data.assumptionAnalysis.map((item, idx) => ({
      id: item.id || `assump-${idx + 1}`,
      kind: 'ASSUMPTION' as const,
      originalText: item.originalText,
      evidenceVerified:
        item.originalText.toLowerCase().includes('not explicitly') ||
        verifyEvidenceQuote(item.originalText, originalRequest),
      explanation: item.explanation,
      category: item.category,
      potentialConsequence: item.potentialConsequence,
      isExplicitlyStated: false as const,
    })),
  };

  return {
    verifiedCount,
    totalCount: quotes.length,
    rate: quotes.length > 0 ? Number((verifiedCount / quotes.length).toFixed(4)) : null,
    normalized,
  };
}

async function callGeminiEvaluation(params: {
  model: string;
  systemInstruction: string;
  userPrompt: string;
  temperature: number;
  schema: z.ZodTypeAny;
  apiKey?: string;
}): Promise<Omit<AsiOneExecutionResult<unknown>, 'provider' | 'model'>> {
  const startMs = Date.now();
  const key = (params.apiKey ?? process.env.GEMINI_API_KEY ?? '')
    .trim()
    .replace(/^["']|["']$/g, '');
  if (!key) {
    return {
      ok: false,
      latencyMs: Date.now() - startMs,
      retryCount: 0,
      httpStatus: 503,
      errorCategory: 'MISSING_API_KEY',
      errorMessage: 'GEMINI_API_KEY is not configured for live Gemini evaluation.',
      jsonParsed: false,
      schemaValid: false,
      usage: null,
      estimatedCostUsd: null,
      costStatus: 'UNAVAILABLE',
    };
  }

  try {
    const ai = new GoogleGenAI({ apiKey: key });
    const response = await ai.models.generateContent({
      model: params.model,
      contents: params.userPrompt,
      config: {
        systemInstruction: params.systemInstruction,
        responseMimeType: 'application/json',
        temperature: params.temperature,
      },
    });

    const usageMeta = (response as unknown as {
      usageMetadata?: {
        promptTokenCount?: number;
        candidatesTokenCount?: number;
        totalTokenCount?: number;
        thoughtsTokenCount?: number;
      };
    }).usageMetadata;

    const usage: AsiOneUsage | null =
      usageMeta && typeof usageMeta.promptTokenCount === 'number'
        ? {
            promptTokens: usageMeta.promptTokenCount,
            completionTokens: usageMeta.candidatesTokenCount ?? 0,
            totalTokens:
              usageMeta.totalTokenCount ??
              usageMeta.promptTokenCount + (usageMeta.candidatesTokenCount ?? 0),
            cachedPromptTokens: 0,
            reasoningTokens: usageMeta.thoughtsTokenCount ?? 0,
          }
        : null;

    const rawText = response.text?.trim();
    if (!rawText) {
      return {
        ok: false,
        latencyMs: Date.now() - startMs,
        retryCount: 0,
        httpStatus: 200,
        errorCategory: 'EMPTY_RESPONSE',
        errorMessage: 'Gemini returned an empty response.',
        jsonParsed: false,
        schemaValid: false,
        usage,
        estimatedCostUsd: null,
        costStatus: 'UNAVAILABLE',
      };
    }

    let parsedJson: unknown;
    try {
      parsedJson = JSON.parse(rawText);
    } catch {
      return {
        ok: false,
        rawText,
        latencyMs: Date.now() - startMs,
        retryCount: 0,
        httpStatus: 200,
        errorCategory: 'MALFORMED_JSON',
        errorMessage: 'Gemini returned malformed JSON.',
        jsonParsed: false,
        schemaValid: false,
        usage,
        estimatedCostUsd: null,
        costStatus: 'UNAVAILABLE',
      };
    }

    const normalized = Array.isArray(parsedJson) && parsedJson.length === 1 ? parsedJson[0] : parsedJson;
    const validated = params.schema.safeParse(normalized);
    if (!validated.success) {
      return {
        ok: false,
        rawText,
        latencyMs: Date.now() - startMs,
        retryCount: 0,
        httpStatus: 200,
        errorCategory: 'SCHEMA_VALIDATION',
        errorMessage: `Zod validation failed: ${JSON.stringify(validated.error.flatten().fieldErrors)}`,
        jsonParsed: true,
        schemaValid: false,
        usage,
        estimatedCostUsd: null,
        costStatus: 'UNAVAILABLE',
      };
    }

    return {
      ok: true,
      data: validated.data,
      rawText,
      latencyMs: Date.now() - startMs,
      retryCount: 0,
      httpStatus: 200,
      errorCategory: null,
      errorMessage: null,
      jsonParsed: true,
      schemaValid: true,
      usage,
      estimatedCostUsd: null,
      costStatus: 'UNAVAILABLE',
    };
  } catch (err) {
    const rawMsg = err instanceof Error ? err.message : String(err);
    return {
      ok: false,
      latencyMs: Date.now() - startMs,
      retryCount: 0,
      httpStatus: 502,
      errorCategory: 'UPSTREAM_TRANSIENT',
      errorMessage: sanitizeSecretString(
        rawMsg.replace(/AIza[0-9A-Za-z_-]{20,}/g, '[REDACTED_KEY]'),
        key
      ),
      jsonParsed: false,
      schemaValid: false,
      usage: null,
      estimatedCostUsd: null,
      costStatus: 'UNAVAILABLE',
    };
  }
}

export async function runBenchmark(options: BenchmarkRunOptions): Promise<BenchmarkRunSummary> {
  if (options.mode === 'live' && !options.allowLiveApi && !options.customExecutor) {
    throw new Error(
      'Live benchmark execution is blocked by default. Pass allowLiveApi: true after explicit spending approval.'
    );
  }

  const startedAt = new Date().toISOString();
  const targets = options.targets && options.targets.length > 0 ? options.targets : ALL_BENCHMARK_TARGETS;
  const repetitions = Math.max(1, options.repetitions ?? 3);
  const scenarios = options.scenarioIds
    ? BENCHMARK_SCENARIOS.filter((s) => options.scenarioIds!.includes(s.id))
    : BENCHMARK_SCENARIOS;

  const records: BenchmarkExecutionRecord[] = [];
  const rawDir = options.outputDir ? path.join(options.outputDir, 'raw') : null;
  if (rawDir) {
    fs.mkdirSync(rawDir, { recursive: true });
  }

  for (const target of targets) {
    for (const scenario of scenarios) {
      const workflows = options.workflows
        ? scenario.applicableWorkflows.filter((w) => options.workflows!.includes(w))
        : scenario.applicableWorkflows;

      for (let rep = 1; rep <= repetitions; rep += 1) {
        let lastReqAnalysis: RequirementAnalysisResult | undefined;

        for (const workflow of workflows) {
          const temperature = getProviderTemperature(target.provider, workflow);
          const { systemInstruction, userPrompt, schema, schemaName } = buildWorkflowPromptAndSchema(
            scenario,
            workflow,
            lastReqAnalysis
          );
          const executionId = `${target.provider}_${target.model}_${scenario.id}_${workflow}_rep${rep}`
            .replace(/[^a-zA-Z0-9._-]/g, '_');

          let result: Omit<AsiOneExecutionResult<unknown>, 'provider' | 'model'>;

          try {
            if (options.customExecutor) {
              result = await options.customExecutor({
                target,
                workflow,
                scenario,
                systemInstruction,
                userPrompt,
                temperature,
                schema,
                schemaName,
              });
            } else if (options.mode === 'mock') {
              const t0 = Date.now();
              const mockRaw = getMockAiResponse(userPrompt);
              const validated = schema.safeParse(mockRaw);
              result = validated.success
                ? {
                    ok: true,
                    data: validated.data,
                    rawText: JSON.stringify(mockRaw),
                    latencyMs: Math.max(1, Date.now() - t0),
                    retryCount: 0,
                    httpStatus: 200,
                    errorCategory: null,
                    errorMessage: null,
                    jsonParsed: true,
                    schemaValid: true,
                    usage: null,
                    estimatedCostUsd: null,
                    costStatus: 'UNAVAILABLE',
                  }
                : {
                    ok: false,
                    rawText: JSON.stringify(mockRaw),
                    latencyMs: Math.max(1, Date.now() - t0),
                    retryCount: 0,
                    httpStatus: 200,
                    errorCategory: 'SCHEMA_VALIDATION',
                    errorMessage: 'Mock validation failed',
                    jsonParsed: true,
                    schemaValid: false,
                    usage: null,
                    estimatedCostUsd: null,
                    costStatus: 'UNAVAILABLE',
                  };
            } else if (target.provider === 'asi1') {
              result = await callAsiOneStructured({
                model: target.model as AsiOneModel,
                systemInstruction,
                userPrompt,
                schema,
                schemaName,
                temperature,
                apiKey: options.asiApiKey,
                fetchFn: options.fetchFn,
                sleepFn: options.sleepFn,
              });
            } else {
              result = await callGeminiEvaluation({
                model: target.model,
                systemInstruction,
                userPrompt,
                temperature,
                schema,
                apiKey: options.geminiApiKey,
              });
            }
          } catch (err) {
            result = {
              ok: false,
              latencyMs: 0,
              retryCount: 0,
              httpStatus: null,
              errorCategory: 'UNKNOWN',
              errorMessage: sanitizeSecretString(
                err instanceof Error ? err.message : String(err),
                options.asiApiKey ?? options.geminiApiKey
              ),
              jsonParsed: false,
              schemaValid: false,
              usage: null,
              estimatedCostUsd: null,
              costStatus: 'UNAVAILABLE',
            };
          }

          let evidenceVerifiedCount: number | null = null;
          let evidenceTotalCount: number | null = null;
          let evidenceVerificationRate: number | null = null;

          if (result.ok && workflow === 'REQUIREMENT_ANALYSIS' && result.data) {
            const ev = evaluateEvidence(result.data, scenario.clientRequest);
            evidenceVerifiedCount = ev.verifiedCount;
            evidenceTotalCount = ev.totalCount;
            evidenceVerificationRate = ev.rate;
            lastReqAnalysis = ev.normalized;
          }

          const record: BenchmarkExecutionRecord = {
            executionId,
            datasetVersion: DATASET_VERSION,
            runnerVersion: RUNNER_VERSION,
            timestamp: new Date().toISOString(),
            provider: target.provider,
            model: target.model,
            workflow,
            scenarioId: scenario.id,
            repetition: rep,
            generationConfig: {
              temperature,
              responseFormat: target.provider === 'asi1' ? 'json_schema_strict' : 'application/json',
            },
            ok: result.ok,
            latencyMs: result.latencyMs,
            retryCount: result.retryCount,
            httpStatus: result.httpStatus,
            errorCategory: result.errorCategory,
            errorMessage: result.errorMessage,
            jsonParsed: result.jsonParsed,
            schemaValid: result.schemaValid,
            evidenceVerifiedCount,
            evidenceTotalCount,
            evidenceVerificationRate,
            usage: result.usage,
            estimatedCostUsd: result.estimatedCostUsd,
            costStatus: result.costStatus,
            output: result.data ?? null,
          };

          records.push(record);

          if (rawDir) {
            fs.writeFileSync(
              path.join(rawDir, `${executionId}.json`),
              JSON.stringify(record, null, 2),
              'utf8'
            );
          }
        }
      }
    }
  }

  return {
    datasetVersion: DATASET_VERSION,
    runnerVersion: RUNNER_VERSION,
    mode: options.mode,
    startedAt,
    completedAt: new Date().toISOString(),
    repetitions,
    targets,
    totalExecutions: records.length,
    successCount: records.filter((r) => r.ok).length,
    failureCount: records.filter((r) => !r.ok).length,
    outputDir: options.outputDir ?? null,
    records,
  };
}
