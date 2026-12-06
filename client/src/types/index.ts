export type PriorityLevel = 'HIGH' | 'MEDIUM' | 'LOW';
export type AnalysisStatus = 'DRAFT' | 'IN_REVIEW' | 'READY';
export type ThemePreference = 'light' | 'dark' | 'system';
export type ShareScope = 'FULL' | 'ANALYSIS' | 'QUESTIONS' | 'SCOPE';

export interface User {
  id: string;
  name: string;
  email: string;
  createdAt: string;
  updatedAt: string;
}

export interface UserSettings {
  id: string;
  userId: string;
  theme: ThemePreference;
}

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

export interface DependencyImpactItem {
  id: string;
  unresolvedDecision: string;
  affectedRequirements: string[];
  impactExplanation: string;
  severity: PriorityLevel;
  ruleBasis: string;
}

export interface Analysis {
  id: string;
  userId: string;
  projectTitle: string;
  originalRequest: string;
  status: AnalysisStatus;
  confirmedRequirements: ConfirmedRequirement[];
  unclearRequirements: UnclearRequirement[];
  missingInformation: MissingInformationItem[];
  ambiguityAnalysis: AmbiguityItem[];
  assumptionAnalysis: AmbiguityItem[];
  dependencyAnalysis: DependencyImpactItem[];
  summaryNotes?: string;
  finalBrief?: string;
  createdAt: string;
  updatedAt: string;
}

export interface AnalysisSummary {
  id: string;
  projectTitle: string;
  originalRequest: string;
  requestPreview: string;
  status: AnalysisStatus;
  counts: {
    confirmed: number;
    unclear: number;
    missing: number;
    questions: number;
    scopeTotal: number;
    scopeSelected: number;
  };
  createdAt: string;
  updatedAt: string;
}

export interface ClarificationQuestion {
  id: string;
  analysisId: string;
  question: string;
  category: string;
  relatedRequirement: string;
  whyItMatters: string;
  priority: PriorityLevel;
  resolved?: boolean;
  deletedAt?: string | null;
  order: number;
  createdAt: string;
  updatedAt: string;
}

export interface ScopeItem {
  id: string;
  analysisId: string;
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
  createdAt: string;
  updatedAt: string;
}

export interface ShareLink {
  id: string;
  analysisId: string;
  token: string;
  scope: ShareScope;
  expiresAt?: string | null;
  createdAt: string;
}

export interface AnalysisBundle {
  analysis: Analysis;
  questions: ClarificationQuestion[];
  deletedQuestions?: ClarificationQuestion[];
  scopeItems: ScopeItem[];
  shareLinks?: ShareLink[];
}
