export type PriorityLevel = 'HIGH' | 'MEDIUM' | 'LOW';
export type AnalysisStatus = 'DRAFT' | 'IN_REVIEW' | 'READY';
export type ThemePreference = 'light' | 'dark' | 'system';
export type ShareScope = 'FULL' | 'ANALYSIS' | 'QUESTIONS' | 'SCOPE';
export type BriefSyncStatus = 'SYNCED' | 'OUT_OF_DATE' | 'MANUAL_OVERRIDE' | 'FAILED';
export type WorkspaceRole = 'WORKSPACE_OWNER' | 'WORKSPACE_ADMIN' | 'WORKSPACE_MEMBER';
export type NormalizedProjectRole = 'PROJECT_OWNER' | 'EDITOR' | 'CLIENT_REVIEWER' | 'VIEWER';
export type AiModelId = 'asi1-mini' | 'asi1' | 'asi1-ultra' | 'gemini-3.5-flash-lite';

export interface User {
  id: string;
  name: string;
  email: string;
  createdAt: string;
  updatedAt: string;
}

export type ProductTourStatus =
  | 'not_started'
  | 'in_progress'
  | 'paused'
  | 'completed'
  | 'skipped'
  | 'exited';

export interface ProductTourState {
  hasSeen: boolean;
  status: ProductTourStatus;
  currentChapter: number;
  currentStep: number;
  completedChapters: number[];
}

export interface UserSettings {
  id: string;
  userId: string;
  theme: ThemePreference;
  defaultAiModel?: AiModelId;
  productTour?: ProductTourState;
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

export type DependencyCertainty = 'EXPLICIT' | 'INFERRED' | 'CONDITIONAL';

export interface DependencyImpactItem {
  id: string;
  unresolvedDecision: string;
  affectedRequirements: string[];
  impactExplanation: string;
  severity: PriorityLevel;
  ruleBasis: string;
  category?: string;
  sourceRequirements?: string[];
  certainty?: DependencyCertainty;
  relatedDependencies?: string[];
}

export interface Analysis {
  id: string;
  userId: string;
  workspaceId?: string | null;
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
  aiProvider?: 'asi1' | 'gemini' | 'mock';
  aiModel?: AiModelId;
  inputSourceType?: 'TEXT' | 'PDF' | 'DOCX' | 'TXT' | 'IMAGE';
  inputFileName?: string;
  briefSourceVersion?: number;
  briefSyncedVersion?: number;
  briefSourceHash?: string;
  briefManualOverride?: boolean;
  briefLastSyncedAt?: string | null;
  briefSyncStatus?: BriefSyncStatus;
  briefLastError?: string;
  createdAt: string;
  updatedAt: string;
}

export interface BriefSyncResult {
  updated: boolean;
  reason: 'SYNCED' | 'UNCHANGED' | 'MANUAL_OVERRIDE' | 'STALE_WRITE_IGNORED' | 'FAILED' | 'NOT_FOUND';
  status: BriefSyncStatus;
  error?: string;
  analysis?: Analysis;
}

export interface AnalysisSummary {
  id: string;
  projectTitle: string;
  originalRequest: string;
  requestPreview: string;
  status: AnalysisStatus;
  workspaceId?: string | null;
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
  clientResponse?: string;
  clientRespondedBy?:
    | string
    | { id?: string; _id?: string; name?: string; email?: string }
    | null;
  clientRespondedAt?: string | null;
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
  access?: {
    role: NormalizedProjectRole;
    permissions: {
      canManageMembers: boolean;
      canEditRequirements: boolean;
      canTriggerAi: boolean;
      canAnswerQuestions: boolean;
      canApproveScope: boolean;
      canComment: boolean;
      canDeleteProject: boolean;
      canChangeModel?: boolean;
    };
  };
}

export interface WorkspaceSummaryItem {
  id: string;
  name: string;
  description: string;
  ownerId: string;
  role: WorkspaceRole;
  memberCount: number;
  accessibleProjectCount: number;
  createdAt: string;
  updatedAt: string;
}
