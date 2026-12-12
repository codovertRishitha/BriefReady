export type PriorityLevel = 'HIGH' | 'MEDIUM' | 'LOW';
export type ImpactSeverity = 'HIGH' | 'MEDIUM' | 'LOW';

export interface ConfirmedRequirement {
  id: string;
  title: string;
  description: string;
  evidence: string;
  evidenceVerified?: boolean;
  category: string;
  status: 'CONFIRMED';
}

export interface UnclearRequirement {
  id: string;
  title: string;
  originalWording: string;
  evidenceVerified?: boolean;
  whyUnclear: string;
  ambiguityCategory: string;
  unresolvedDetails: string[];
  potentialAssumptions: string[];
}

export interface MissingInformationItem {
  id: string;
  decision: string;
  whyItMatters: string;
  potentialImpact: string;
  relevantContext: string;
  priority: PriorityLevel;
}

export interface AmbiguityItem {
  id: string;
  kind: 'AMBIGUITY' | 'ASSUMPTION' | 'CONFLICT' | 'SUBJECTIVE_TERM';
  originalText: string;
  evidenceVerified?: boolean;
  explanation: string;
  category: string;
  potentialConsequence: string;
  isExplicitlyStated: false;
}

export type DependencyCertainty = 'EXPLICIT' | 'INFERRED' | 'CONDITIONAL';

export interface DependencyImpactItem {
  id: string;
  unresolvedDecision: string;
  affectedRequirements: string[];
  impactExplanation: string;
  severity: ImpactSeverity;
  ruleBasis: string;
  category?: string;
  sourceRequirements?: string[];
  certainty?: DependencyCertainty;
  relatedDependencies?: string[];
}

export interface GeneratedClarificationQuestion {
  question: string;
  category: string;
  relatedRequirement: string;
  whyItMatters: string;
  priority: PriorityLevel;
  order: number;
}

export interface GeneratedScopeItem {
  title: string;
  description: string;
  whySuggested: string;
  potentialBenefit: string;
  relatedRequirement: string;
  category: string;
  selected: boolean;
  isOptionalRecommendation: boolean;
  priority: PriorityLevel;
  order: number;
}

export interface RequirementAnalysisResult {
  projectTitle: string;
  confirmedRequirements: ConfirmedRequirement[];
  unclearRequirements: UnclearRequirement[];
  missingInformation: MissingInformationItem[];
  ambiguityAnalysis: AmbiguityItem[];
  assumptionAnalysis: AmbiguityItem[];
}

export interface QuestionsAndScopeResult {
  questions: GeneratedClarificationQuestion[];
  scopeItems: GeneratedScopeItem[];
  finalBrief: string;
}
