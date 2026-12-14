import { DEPENDENCY_RULES, DependencyRule } from './dependencyRules';
import {
  DependencyCertainty,
  DependencyImpactItem,
  RequirementAnalysisResult,
} from './types';

interface Clause {
  text: string;
  isNegated: boolean;
  isConditional: boolean;
  source: 'REQUEST' | 'CONFIRMED' | 'UNCLEAR' | 'MISSING';
  sourceTitle?: string;
  evidenceVerified?: boolean;
}

const NEGATION_PATTERN =
  /\b(no|not|without|don't|do not|doesn't|does not|won't|will not|exclude|excluded|skip|omit|never|none needed|not needed|not required)\b/i;

const CONDITIONAL_PATTERN =
  /\b(maybe|perhaps|optional|optionally|nice to have|future|later|phase 2|eventually|if needed|if possible|might|could add|consider adding|potentially|possibly)\b/i;

function splitClauses(text: string): string[] {
  return text
    .split(/[.!?;,\n]+/)
    .map((c) => c.trim())
    .filter((c) => c.length > 0);
}

function buildClauses(
  originalRequest: string,
  analysis: RequirementAnalysisResult
): Clause[] {
  const clauses: Clause[] = [];

  const pushText = (
    text: string,
    source: Clause['source'],
    sourceTitle?: string,
    evidenceVerified?: boolean
  ) => {
    if (!text) return;
    for (const chunk of splitClauses(text)) {
      clauses.push({
        text: chunk,
        isNegated: NEGATION_PATTERN.test(chunk),
        isConditional: CONDITIONAL_PATTERN.test(chunk),
        source,
        sourceTitle,
        evidenceVerified,
      });
    }
  };

  pushText(originalRequest, 'REQUEST');

  for (const req of analysis.confirmedRequirements ?? []) {
    pushText(
      `${req.title}. ${req.description}`,
      'CONFIRMED',
      req.title,
      req.evidenceVerified
    );
  }
  for (const unc of analysis.unclearRequirements ?? []) {
    pushText(
      `${unc.title}. ${unc.whyUnclear}`,
      'UNCLEAR',
      unc.title,
      unc.evidenceVerified
    );
  }
  for (const miss of analysis.missingInformation ?? []) {
    pushText(`${miss.decision}. ${miss.whyItMatters}`, 'MISSING', miss.decision, false);
  }

  return clauses;
}

function evaluateRule(
  rule: DependencyRule,
  clauses: Clause[],
  analysis: RequirementAnalysisResult
): DependencyImpactItem | null {
  const matchingClauses = clauses.filter((clause) => rule.pattern.test(clause.text));

  const missingDecisionMatch =
    rule.missingDecisionPattern &&
    (analysis.missingInformation ?? []).some((m) =>
      rule.missingDecisionPattern!.test(m.decision)
    );

  // Filter out negated-only matches to avoid false positives (e.g., "no payment integration needed")
  const nonNegatedMatches = matchingClauses.filter((c) => !c.isNegated);

  if (nonNegatedMatches.length === 0 && !missingDecisionMatch) {
    return null;
  }

  const hasConfirmedVerified = nonNegatedMatches.some(
    (c) => c.source === 'CONFIRMED' && c.evidenceVerified !== false
  );
  const allConditional =
    nonNegatedMatches.length > 0 &&
    !missingDecisionMatch &&
    nonNegatedMatches.every((c) => c.isConditional);

  let certainty: DependencyCertainty = 'INFERRED';
  if (allConditional) {
    certainty = 'CONDITIONAL';
  } else if (hasConfirmedVerified) {
    certainty = 'EXPLICIT';
  }

  const sourceSet = new Set<string>();
  for (const match of nonNegatedMatches) {
    if (match.sourceTitle) {
      sourceSet.add(match.sourceTitle);
    }
  }
  if (missingDecisionMatch && rule.missingDecisionPattern) {
    for (const m of analysis.missingInformation ?? []) {
      if (rule.missingDecisionPattern.test(m.decision)) {
        sourceSet.add(m.decision);
      }
    }
  }

  const sourceRequirements = Array.from(sourceSet);
  const explanationPrefix =
    certainty === 'CONDITIONAL'
      ? 'Conditional/optional implication: '
      : certainty === 'EXPLICIT'
      ? 'Explicit requirement dependency: '
      : '';

  return {
    id: rule.id,
    category: rule.category,
    unresolvedDecision: rule.unresolvedDecision,
    affectedRequirements: [...rule.affectedRequirements],
    impactExplanation: `${explanationPrefix}${rule.impactExplanation}`,
    severity: rule.severity,
    ruleBasis: rule.ruleBasis,
    sourceRequirements: sourceRequirements.length > 0 ? sourceRequirements : undefined,
    certainty,
    relatedDependencies: [],
  };
}

/**
 * Computes deterministic, explainable dependency impacts from an extensible rule registry
 * with negation filtering, conditional detection, source traceability, deduplication,
 * and cross-category linking. Zero additional Gemini calls.
 */
export async function analyzeDependencies(
  originalRequest: string,
  analysis: RequirementAnalysisResult,
  rules: DependencyRule[] = DEPENDENCY_RULES
): Promise<DependencyImpactItem[]> {
  const safeRequest = typeof originalRequest === 'string' ? originalRequest : '';
  const safeAnalysis: RequirementAnalysisResult = {
    projectTitle: analysis?.projectTitle ?? '',
    confirmedRequirements: Array.isArray(analysis?.confirmedRequirements)
      ? analysis.confirmedRequirements
      : [],
    unclearRequirements: Array.isArray(analysis?.unclearRequirements)
      ? analysis.unclearRequirements
      : [],
    missingInformation: Array.isArray(analysis?.missingInformation)
      ? analysis.missingInformation
      : [],
    ambiguityAnalysis: Array.isArray(analysis?.ambiguityAnalysis)
      ? analysis.ambiguityAnalysis
      : [],
    assumptionAnalysis: Array.isArray(analysis?.assumptionAnalysis)
      ? analysis.assumptionAnalysis
      : [],
  };

  const clauses = buildClauses(safeRequest, safeAnalysis);
  const byId = new Map<string, DependencyImpactItem>();
  const matchedRules: DependencyRule[] = [];

  for (const rule of rules) {
    if (byId.has(rule.id)) continue;
    const item = evaluateRule(rule, clauses, safeAnalysis);
    if (item) {
      byId.set(rule.id, item);
      matchedRules.push(rule);
    }
  }

  // Link cross-category dependencies only when both rules actually matched
  for (const rule of matchedRules) {
    const item = byId.get(rule.id)!;
    const related = (rule.relatedRuleIds ?? []).filter((relId) => byId.has(relId));
    if (related.length > 0) {
      item.relatedDependencies = related;
    } else {
      delete item.relatedDependencies;
    }
  }

  return Array.from(byId.values());
}
