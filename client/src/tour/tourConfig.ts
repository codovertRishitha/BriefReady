export interface TourStepDef {
  step: number; // 1..12
  chapter: number; // 1..4
  title: string;
  description: string;
  route: string | ((analysisId: string) => string);
  requiresAnalysis?: boolean;
  target: string; // data-tour attribute value
}

export interface TourChapterDef {
  chapter: number; // 1..4
  title: string;
  summary: string;
  steps: number[];
}

export const TOUR_CHAPTERS: readonly TourChapterDef[] = [
  {
    chapter: 1,
    title: 'Getting Started',
    summary: 'Navigate the dashboard, create an analysis, and supply client requirements.',
    steps: [1, 2, 3],
  },
  {
    chapter: 2,
    title: 'Understanding AI Findings',
    summary: 'Review requirement classifications, deeper risk insights, and clarification questions.',
    steps: [4, 5, 6],
  },
  {
    chapter: 3,
    title: 'Clarifying and Finalizing Scope',
    summary: 'Separate core scope from optional ideas, compose Gmail drafts, and finalize your brief.',
    steps: [7, 8, 9],
  },
  {
    chapter: 4,
    title: 'Working Together and Personalization',
    summary: 'Collaborate on projects, organize workspaces, and configure AI models.',
    steps: [10, 11, 12],
  },
] as const;

export const TOUR_STEPS: readonly TourStepDef[] = [
  // Chapter 1 — Getting Started
  {
    step: 1,
    chapter: 1,
    title: 'Dashboard & Navigation',
    description:
      'Use the sidebar to switch between New Analysis, History, Workspaces, and Settings. You can replay or resume this Product Tour anytime from the Help button in the header.',
    route: '/dashboard',
    target: 'sidebar-nav',
  },
  {
    step: 2,
    chapter: 1,
    title: 'Creating an Analysis',
    description:
      'Start a new project analysis here by entering an optional project title and choosing your AI model. BriefReady saves each analysis so you can iterate across all three workflow stages.',
    route: '/dashboard',
    target: 'create-analysis-card',
  },
  {
    step: 3,
    chapter: 1,
    title: 'Providing Client Requirements',
    description:
      'Paste plain-text client notes or upload a PDF, DOCX, or TXT document (up to 5 MB). BriefReady extracts confirmed requirements, ambiguities, and missing decisions without turning assumptions into commitments.',
    route: '/dashboard',
    target: 'client-request-input',
  },

  // Chapter 2 — Understanding AI Findings
  {
    step: 4,
    chapter: 2,
    title: 'Requirement Findings',
    description:
      'Step 1 separates findings into Confirmed, Unclear, and Missing requirements — each backed by quoted evidence and source context so nothing is fabricated.',
    route: (id) => `/analyses/${id}/requirements`,
    requiresAnalysis: true,
    target: 'requirement-findings',
  },
  {
    step: 5,
    chapter: 2,
    title: 'Analysis Insights',
    description:
      'Review Assumptions, Ambiguities, Contradictions, and downstream Dependencies to spot scope risks early before committing to estimates or timelines.',
    route: (id) => `/analyses/${id}/requirements`,
    requiresAnalysis: true,
    target: 'analysis-insights',
  },
  {
    step: 6,
    chapter: 2,
    title: 'Clarification Questions & Scope Checklist',
    description:
      'Step 2 turns uncertainties into prioritized Clarification Questions (where Client Reviewers can also submit answers) alongside an interactive Scope Checklist.',
    route: (id) => `/analyses/${id}/clarification`,
    requiresAnalysis: true,
    target: 'clarification-questions',
  },

  // Chapter 3 — Clarifying and Finalizing Scope
  {
    step: 7,
    chapter: 3,
    title: 'Core Scope vs Optional AI Recommendations',
    description:
      'Core Scope holds requirements intended for delivery. Optional AI Recommendations are kept separate and are never added to confirmed scope unless you explicitly promote them.',
    route: (id) => `/analyses/${id}/clarification`,
    requiresAnalysis: true,
    target: 'scope-checklist',
  },
  {
    step: 8,
    chapter: 3,
    title: 'Client Clarification Email (Gmail Handoff)',
    description:
      'Open Compose Message to select unresolved questions, choose To/CC/BCC recipients from Project Contacts, Workspace Members, Recent, or manual entry, edit the draft, Copy Full Email, or Open in Gmail. Gmail handles sending.',
    route: (id) => `/analyses/${id}/clarification`,
    requiresAnalysis: true,
    target: 'compose-email-btn',
  },
  {
    step: 9,
    chapter: 3,
    title: 'Final Project Brief',
    description:
      'Step 3 presents a formatted Preview of your client-ready brief, plus Edit Markdown, Save Brief, Copy Brief, Export .md, and Regenerate/Sync controls.',
    route: (id) => `/analyses/${id}/brief`,
    requiresAnalysis: true,
    target: 'final-brief-card',
  },

  // Chapter 4 — Working Together and Personalization
  {
    step: 10,
    chapter: 4,
    title: 'Project Collaboration',
    description:
      'Separate from the 3 numbered analysis stages, Project Collaboration provides Access & Members, a chronological Discussion feed (not real-time chat), and an append-only Decisions timeline across PROJECT_OWNER, EDITOR, CLIENT_REVIEWER, and VIEWER roles.',
    route: (id) => `/analyses/${id}/collaboration`,
    requiresAnalysis: true,
    target: 'collaboration-tabs',
  },
  {
    step: 11,
    chapter: 4,
    title: 'Workspaces',
    description:
      'Organize teams across Workspaces with Owner, Admin, and Member roles, email invites, and join requests. Creating a workspace follows 4 steps (Details, Add Projects, Invite Members, Review & Create) — and joining a workspace never automatically grants access to its projects.',
    route: '/workspaces',
    target: 'workspaces-overview',
  },
  {
    step: 12,
    chapter: 4,
    title: 'AI Model Selection and Settings',
    description:
      'Choose your personal default model (ASI:One Mini `asi1-mini`, ASI:One `asi1`, ASI:One Ultra `asi1-ultra`, or Gemini `gemini-3.5-flash-lite`) for new analyses. On private projects any member can change the model; on workspace projects only the Project Owner can.',
    route: '/settings',
    target: 'settings-ai-model',
  },
] as const;

export function getStepDef(stepNumber: number): TourStepDef {
  return TOUR_STEPS.find((s) => s.step === stepNumber) ?? TOUR_STEPS[0];
}

export function getChapterDef(chapterNumber: number): TourChapterDef {
  return TOUR_CHAPTERS.find((c) => c.chapter === chapterNumber) ?? TOUR_CHAPTERS[0];
}
