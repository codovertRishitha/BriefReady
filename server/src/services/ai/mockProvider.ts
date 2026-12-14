/**
 * Deterministic, input-aware offline mock AI provider.
 *
 * Activated strictly when AI_PROVIDER=mock (non-production) or
 * NODE_ENV=test && TEST_GEMINI_MOCK=true.
 * Never makes external network requests or imports the Gemini SDK.
 * All quoted evidence is extracted verbatim from the submitted <CLIENT_REQUEST>
 * so verifyEvidenceQuote() passes honestly without fabricating quotes.
 */

function extractClientRequest(userPrompt: string): string {
  const match = /<CLIENT_REQUEST>\s*([\s\S]*?)\s*<\/CLIENT_REQUEST>/i.exec(userPrompt);
  return (match ? match[1] : userPrompt).trim();
}

function splitSentences(text: string): string[] {
  return text
    .split(/[.!?\n]+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 6);
}

function deriveProjectTitle(requestText: string): string {
  const lower = requestText.toLowerCase();
  if (lower.includes('clothing') || lower.includes('e-commerce') || lower.includes('ecommerce')) {
    return 'Clothing Brand E-Commerce Store';
  }
  if (lower.includes('clinic') || lower.includes('hospital') || lower.includes('appointment')) {
    return 'Clinic Booking & Patient Portal';
  }
  if (lower.includes('saas') || lower.includes('analytics') || lower.includes('dashboard')) {
    return 'SaaS Analytics Platform';
  }
  const firstWords = requestText
    .replace(/[^\w\s-]/g, '')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 5)
    .join(' ');
  return firstWords ? `${firstWords} (Demo)` : 'Project Brief (Demo)';
}

function findQuote(sentences: string[], pattern: RegExp, fallback: string): string {
  const hit = sentences.find((s) => pattern.test(s));
  return hit ? hit.slice(0, 140) : fallback.slice(0, 140);
}

const FEATURE_DETECTORS: Array<{
  pattern: RegExp;
  title: string;
  description: string;
  category: string;
  missingDecision: string;
  whyMissing: string;
  question: string;
  scopeTitle: string;
  scopeDesc: string;
}> = [
  {
    pattern: /\b(product pages|catalog|products|inventory|cart|clothing|e-commerce|ecommerce)\b/i,
    title: 'Product Pages',
    description: 'Display product catalog and individual product detail pages.',
    category: 'Catalog',
    missingDecision: 'Product variants & inventory rules',
    whyMissing: 'Determines SKU data model and stock validation.',
    question: 'Do products require variants (size, color, SKU) and real-time inventory tracking?',
    scopeTitle: 'Product Catalog & Detail Pages',
    scopeDesc: 'Browse products and view individual product details.',
  },
  {
    pattern: /\b(payment|payments|checkout|stripe|razorpay|paypal|billing|subscription)\b/i,
    title: 'Payment Integration',
    description: 'Accept online payments during checkout.',
    category: 'Payments',
    missingDecision: 'Payment gateway selection',
    whyMissing: 'Determines SDK, webhooks, and supported currencies.',
    question: 'Which payment gateway (Stripe, Razorpay, or PayPal) should be integrated?',
    scopeTitle: 'Checkout & Payment Integration',
    scopeDesc: 'Process online orders securely with webhook verification.',
  },
  {
    pattern: /\b(admin|panel|dashboard|roles|permissions|staff|manager)\b/i,
    title: 'Admin Panel',
    description: 'Provide an administrative management dashboard.',
    category: 'Admin',
    missingDecision: 'Admin roles & permission levels',
    whyMissing: 'Determines authorization boundaries and audit requirements.',
    question: 'What user roles and permissions are needed in the admin panel?',
    scopeTitle: 'Admin Management Dashboard',
    scopeDesc: 'Role-protected dashboard for managing core project records.',
  },
  {
    pattern: /\b(login|auth|signup|register|account|booking|appointments)\b/i,
    title: 'User Accounts & Authentication',
    description: 'Allow users to register, sign in, and manage their sessions.',
    category: 'Authentication',
    missingDecision: 'Authentication method & session policy',
    whyMissing: 'Determines email/password vs. OAuth vs. magic links.',
    question: 'Which sign-in methods are required (email/password, OAuth, SSO)?',
    scopeTitle: 'Authentication & User Accounts',
    scopeDesc: 'Secure registration, login, and session management.',
  },
  {
    pattern: /\b(upload|uploads|pdf|docx|document|attachments|files)\b/i,
    title: 'Document Uploads',
    description: 'Allow users to upload and process files securely.',
    category: 'Files',
    missingDecision: 'Allowed file types, max sizes & storage target',
    whyMissing: 'Shapes validation, security scanning, and storage costs.',
    question: 'What file formats, maximum sizes, and retention period are required?',
    scopeTitle: 'File Upload & Storage Workflow',
    scopeDesc: 'Validated upload flow with persistent storage.',
  },
  {
    pattern: /\b(notification|notifications|email|sms|push|alerts|reminders)\b/i,
    title: 'Automated Notifications',
    description: 'Send status alerts or reminders to users.',
    category: 'Notifications',
    missingDecision: 'Notification channels & delivery provider',
    whyMissing: 'Determines provider costs, templates, and opt-out rules.',
    question: 'Which notification channels (email, SMS, push) and triggers are needed?',
    scopeTitle: 'Notification Triggers & Templates',
    scopeDesc: 'Automated user alerts for key lifecycle events.',
  },
];

const SUBJECTIVE_PATTERN = /\b(modern|fast|simple|clean|user-friendly|beautiful|sleek|asap|urgent)\b/i;

export function buildDeterministicRequirementAnalysis(userPrompt: string) {
  const requestText = extractClientRequest(userPrompt);
  const sentences = splitSentences(requestText);
  const fallbackQuote = sentences[0] || requestText.slice(0, 120) || 'Project request submitted';

  const matched = FEATURE_DETECTORS.filter((d) => d.pattern.test(requestText));

  const confirmedRequirements =
    matched.length > 0
      ? matched.map((m, idx) => ({
          id: `req-${idx + 1}`,
          title: m.title,
          description: m.description,
          evidence: findQuote(sentences, m.pattern, fallbackQuote),
          category: m.category,
        }))
      : [
          {
            id: 'req-1',
            title: 'Core Project Deliverable',
            description: 'Implement the core workflow described in the submitted request.',
            evidence: fallbackQuote,
            category: 'Core',
          },
        ];

  const subjectiveMatch = SUBJECTIVE_PATTERN.exec(requestText);
  const unclearRequirements = subjectiveMatch
    ? [
        {
          id: 'unc-1',
          title: 'Subjective Quality & Timeline Expectation',
          originalWording: findQuote(sentences, SUBJECTIVE_PATTERN, subjectiveMatch[0]),
          whyUnclear: `Term "${subjectiveMatch[0]}" is subjective and needs concrete acceptance criteria.`,
          ambiguityCategory: 'SUBJECTIVE_TERM',
          unresolvedDetails: ['Reference examples or visual guidelines', 'Measurable acceptance criteria'],
          potentialAssumptions: ['Standard responsive web interface'],
        },
      ]
    : [
        {
          id: 'unc-1',
          title: 'Acceptance Criteria',
          originalWording: fallbackQuote,
          whyUnclear: 'Concrete acceptance criteria and edge cases are not yet defined.',
          ambiguityCategory: 'AMBIGUITY',
          unresolvedDetails: ['Key edge cases', 'Definition of done'],
          potentialAssumptions: ['Standard single-tenant MVP scope'],
        },
      ];

  const missingInformation =
    matched.length > 0
      ? matched.slice(0, 3).map((m, idx) => ({
          id: `miss-${idx + 1}`,
          decision: m.missingDecision,
          whyItMatters: m.whyMissing,
          potentialImpact: 'May affect architecture, cost, or delivery schedule.',
          relevantContext: m.category,
          priority: idx === 0 ? 'HIGH' : 'MEDIUM',
        }))
      : [
          {
            id: 'miss-1',
            decision: 'Target launch timeline & hosting platform',
            whyItMatters: 'Shapes MVP scope and deployment architecture.',
            potentialImpact: 'May delay launch or change infrastructure costs.',
            relevantContext: 'Delivery',
            priority: 'HIGH',
          },
        ];

  const ambiguityAnalysis = subjectiveMatch
    ? [
        {
          id: 'amb-1',
          kind: 'SUBJECTIVE_TERM' as const,
          originalText: findQuote(sentences, SUBJECTIVE_PATTERN, subjectiveMatch[0]),
          explanation: `"${subjectiveMatch[0]}" is subjective and requires measurable targets.`,
          category: 'Scope',
          potentialConsequence: 'Design or delivery rework',
        },
      ]
    : [];

  const assumptionAnalysis = [
    {
      id: 'assump-1',
      originalText: 'Not explicitly specified',
      explanation: 'Simulated mock output assumes standard web deployment unless confirmed.',
      category: 'Assumptions',
      potentialConsequence: 'Requires client confirmation before implementation.',
    },
  ];

  return {
    projectTitle: deriveProjectTitle(requestText),
    confirmedRequirements,
    unclearRequirements,
    missingInformation,
    ambiguityAnalysis,
    assumptionAnalysis,
    contradictions: [],
  };
}

export function buildDeterministicQuestionsAndScope(userPrompt: string) {
  let parsedAnalysis: {
    projectTitle?: string;
    confirmedRequirements?: Array<{ title: string; description: string; category: string }>;
  } = {};

  const jsonMatch = /VALIDATED_REQUIREMENT_ANALYSIS:\s*([\s\S]*?)\s*DEPENDENCY_IMPACT_ANALYSIS:/i.exec(
    userPrompt
  );
  if (jsonMatch) {
    try {
      parsedAnalysis = JSON.parse(jsonMatch[1].trim()) as typeof parsedAnalysis;
    } catch {
      parsedAnalysis = {};
    }
  }

  const requestText = extractClientRequest(userPrompt);
  const matched = FEATURE_DETECTORS.filter((d) => d.pattern.test(requestText));
  const title = parsedAnalysis.projectTitle || deriveProjectTitle(requestText);

  const questions =
    matched.length > 0
      ? matched.map((m, idx) => ({
          question: m.question,
          category: m.category,
          relatedRequirement: m.title,
          whyItMatters: m.whyMissing,
          priority: idx === 0 ? 'HIGH' : 'MEDIUM',
        }))
      : [
          {
            question: 'What is the target launch date and primary user workflow for MVP?',
            category: 'Timeline',
            relatedRequirement: 'Core Project Deliverable',
            whyItMatters: 'Defines Day-1 scope versus later enhancements.',
            priority: 'HIGH',
          },
        ];

  const coreScope =
    matched.length > 0
      ? matched.map((m, idx) => ({
          title: m.scopeTitle,
          description: m.scopeDesc,
          whySuggested: 'Derived from submitted request (mock AI mode).',
          potentialBenefit: 'Delivers requested core functionality.',
          relatedRequirement: m.title,
          category: 'Core',
          selected: true,
          priority: idx === 0 ? 'HIGH' : 'MEDIUM',
        }))
      : [
          {
            title: 'Core Workflow Implementation',
            description: 'Build the primary requested user flow.',
            whySuggested: 'Derived from submitted request (mock AI mode).',
            potentialBenefit: 'Provides usable baseline MVP.',
            relatedRequirement: 'Core Project Deliverable',
            category: 'Core',
            selected: true,
            priority: 'HIGH',
          },
        ];

  const optionalRecommendations = [
    {
      title: 'Saved Drafts & Export History',
      description: 'Allow users to revisit and export previous iterations.',
      whySuggested: 'Optional demo recommendation (not requested by client).',
      potentialBenefit: 'Improves usability and auditability.',
      relatedRequirement: coreScope[0].relatedRequirement,
      category: 'Enhancement',
      priority: 'LOW',
    },
  ];

  const finalBrief = [
    `# Project Brief: ${title}`,
    '',
    '## Project Overview',
    requestText || 'Project request submitted in offline mock mode.',
    '',
    '## Confirmed Requirements',
    ...(parsedAnalysis.confirmedRequirements && parsedAnalysis.confirmedRequirements.length > 0
      ? parsedAnalysis.confirmedRequirements.map((r) => `- **${r.title}**: ${r.description}`)
      : coreScope.map((s) => `- **${s.title}**: ${s.description}`)),
    '',
    '## Selected Core Scope',
    ...coreScope.map((s) => `- **${s.title}**: ${s.description}`),
    '',
    '## Clarification Questions',
    ...questions.map((q, i) => `${i + 1}. [${q.priority}] ${q.question}`),
  ].join('\n');

  return {
    questions,
    coreScope,
    optionalRecommendations,
    finalBrief,
  };
}

export function buildDeterministicComposerDraft(userPrompt: string): unknown {
  const channelMatch = /CHANNEL:\s*(EMAIL|SLACK)/i.exec(userPrompt);
  const channel = (channelMatch?.[1] || 'EMAIL').toUpperCase();
  const titleMatch = /PROJECT_TITLE:\s*(.+)/i.exec(userPrompt);
  const projectTitle = (titleMatch?.[1] || 'Your Project').trim();
  const questionsBlockMatch = /QUESTIONS:\s*([\s\S]*?)<\/CLARIFICATION_COMPOSER>/i.exec(userPrompt);
  const rawLines = (questionsBlockMatch?.[1] || '')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  const cleanQuestions = rawLines.map((line) =>
    line
      .replace(/^\d+\.\s*/, '')
      .replace(/^\[(?:HIGH|MEDIUM|LOW)\]\s*/i, '')
      .replace(/^\([^)]*\)\s*/, '')
      .split(/\s+—\s+Why it matters:/i)[0]
      .trim()
  );

  if (channel === 'SLACK') {
    return {
      body: [
        `Hey — quick check-in on *${projectTitle}* before we finalize scope.`,
        'Could you confirm the items below when you have a moment?',
        '',
        ...cleanQuestions.map((q) => `• ${q}`),
        '',
        'No rush, just reply here whenever works and we will lock everything in.',
      ].join('\n'),
    };
  }

  return {
    subject: `Quick clarifications for ${projectTitle}`,
    body: [
      'Hi,',
      '',
      `Thanks for sharing the details for ${projectTitle}. Before we finalize the scope and timeline, could you please confirm the following items?`,
      '',
      ...cleanQuestions.map((q, idx) => `${idx + 1}. ${q}`),
      '',
      'Once we have your feedback, we will update the project brief and move straight into the next step.',
      '',
      'Best regards,',
    ].join('\n'),
  };
}

export function getMockAiResponse(userPrompt: string): unknown {
  if (userPrompt.includes('<CLARIFICATION_COMPOSER>')) {
    return buildDeterministicComposerDraft(userPrompt);
  }
  if (userPrompt.includes('VALIDATED_REQUIREMENT_ANALYSIS')) {
    return buildDeterministicQuestionsAndScope(userPrompt);
  }
  return buildDeterministicRequirementAnalysis(userPrompt);
}
