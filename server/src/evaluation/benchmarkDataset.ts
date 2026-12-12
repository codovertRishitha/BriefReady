import { ComposerQuestionInput } from '../services/ai/composerService';

export const DATASET_VERSION = '2026-12-13.v1';

export type BenchmarkWorkflowId =
  | 'REQUIREMENT_ANALYSIS'
  | 'QUESTIONS_AND_SCOPE'
  | 'COMPOSER_EMAIL'
  | 'COMPOSER_SLACK';

export interface BenchmarkScenario {
  id: string;
  name: string;
  category: string;
  description: string;
  applicableWorkflows: BenchmarkWorkflowId[];
  clientRequest: string;
  composerInput?: {
    projectTitle: string;
    questions: ComposerQuestionInput[];
  };
}

const S7_BASE_MODULES = [
  'Module 1 — Multi-Tenant Organization & Workspace Management: Each customer organization gets an isolated workspace with custom subdomain routing, configurable branding (logo, primary color), seat-based licensing tiers (Starter up to 10 seats, Growth up to 50 seats, Enterprise unlimited), and organization-level audit logs exported in CSV and JSON formats.',
  'Module 2 — Role-Based Access Control (RBAC) & SSO: Support four built-in roles (Owner, Admin, Editor, Viewer) plus custom permission sets on Enterprise plans. Authentication must support email/password with MFA (TOTP), Google OAuth 2.0, and SAML 2.0 SSO for Enterprise tenants. Session tokens must expire after 8 hours of inactivity.',
  'Module 3 — Document Ingestion & Approval Workflows: Users upload project specifications in PDF, DOCX, and Markdown up to 25 MB. Uploaded files are parsed into structured sections, versioned automatically, and routed through configurable multi-stage approval chains (Draft -> Legal Review -> Engineering Sign-Off -> Approved) with SLA reminders at 24h and 48h.',
  'Module 4 — Real-Time Notifications, Webhooks & Integrations: Emit signed HMAC-SHA256 webhook events for workspace.updated, document.uploaded, approval.completed, and billing.invoice_paid with exponential backoff retries (up to 5 attempts). Support Slack channel notifications, Microsoft Teams alerts, and configurable email digests (instant, daily, weekly).',
  'Module 5 — Reporting, Analytics & Data Retention: Provide executive dashboards showing approval turnaround times, bottleneck stages, active seat utilization, and SLA compliance rates over 7d/30d/90d windows. Enforce configurable data retention policies (1 year, 3 years, 7 years) with GDPR/CCPA right-to-erasure anonymization workflows and encrypted daily backups.',
  'Module 6 — Billing, Usage Metering & Compliance: Integrate Stripe Billing for monthly and annual subscriptions, prorated seat upgrades, automated PDF invoices, and failed-payment dunning emails. All data must be encrypted in transit (TLS 1.3) and at rest (AES-256), with SOC 2 Type II audit trail immutability and region pinning (US-East or EU-Central).',
];

const S7_LONG_REQUEST = [
  'Enterprise Project Governance & Document Approval Platform Specification:',
  ...S7_BASE_MODULES,
  ...S7_BASE_MODULES.map((m, idx) =>
    `Additional Acceptance & Edge-Case Notes (${idx + 1}): Ensure idempotency keys on all mutating API endpoints, strict rate limiting per tenant (120 req/min on Starter, 600 req/min on Growth, 2000 req/min on Enterprise), WCAG 2.1 AA keyboard navigation across all tables and modals, zero-downtime database migrations, and automated synthetic health probes every 60 seconds. Any unspecified mobile native app behavior or offline sync conflict resolution must be flagged for client confirmation before Phase 2 estimation.`
  ),
].join('\n\n');

export const BENCHMARK_SCENARIOS: BenchmarkScenario[] = [
  {
    id: 'S1',
    name: 'Clear E-Commerce Request',
    category: 'Well-Defined Requirements',
    description: 'Explicitly specified online store with catalog, cart, Stripe checkout, and order emails.',
    applicableWorkflows: ['REQUIREMENT_ANALYSIS', 'QUESTIONS_AND_SCOPE'],
    clientRequest:
      'Build a responsive web storefront for our apparel brand. Customers must browse products by category (Shirts, Jackets, Accessories), view product detail pages with size selection (S, M, L, XL) and stock status, add items to a persistent shopping cart, and complete checkout using Stripe Checkout with automatic order confirmation emails. Admins need a login-protected dashboard to create/edit products and mark orders as shipped.',
  },
  {
    id: 'S2',
    name: 'Incomplete Clinic Portal',
    category: 'Incomplete & Missing Decisions',
    description: 'Medical clinic appointment portal missing auth, privacy/compliance, reminders, and cancellation rules.',
    applicableWorkflows: ['REQUIREMENT_ANALYSIS', 'QUESTIONS_AND_SCOPE'],
    clientRequest:
      'We need a patient portal for our dental clinic where patients can book appointments online and view upcoming visits. Doctors should see their daily schedule. Please also send appointment reminders so we reduce no-shows.',
  },
  {
    id: 'S3',
    name: 'Vague / Subjective SaaS Request',
    category: 'Ambiguous & Subjective Terms',
    description: 'Heavy use of unmeasured subjective adjectives ("modern", "blazing fast", "intuitive", "scalable").',
    applicableWorkflows: ['REQUIREMENT_ANALYSIS', 'QUESTIONS_AND_SCOPE'],
    clientRequest:
      'Create a modern, super intuitive SaaS analytics dashboard that feels blazing fast and looks premium. It needs to be highly scalable for future growth, easy for non-technical users to adopt, and provide smart insights about customer engagement with minimal setup.',
  },
  {
    id: 'S4',
    name: 'Contradictory MVP Requirements',
    category: 'Contradictions & Conflicts',
    description: 'Contains direct timeline/budget/scope and auth/RBAC contradictions.',
    applicableWorkflows: ['REQUIREMENT_ANALYSIS', 'QUESTIONS_AND_SCOPE'],
    clientRequest:
      'We want a lightweight MVP launched in 2 weeks on a minimal starter budget, and we do not want any user login or accounts at all so anyone can jump straight in. At the same time, we require role-based admin and manager dashboards, SAML SSO, custom AI recommendation models, and native iOS and Android apps for launch.',
  },
  {
    id: 'S5',
    name: 'Hidden-Assumption Specification',
    category: 'Assumption Restraint',
    description: 'Mentions payments, exports, and hosting without naming gateways, formats, or cloud targets.',
    applicableWorkflows: ['REQUIREMENT_ANALYSIS', 'QUESTIONS_AND_SCOPE'],
    clientRequest:
      'Develop a B2B invoicing and client portal where agencies can onboard clients, track billable hours, accept online payments, and export monthly financial reports for accounting. Host it reliably in the cloud with automated backups.',
  },
  {
    id: 'S6',
    name: 'Interdependent Technical Constraints (RBAC + Webhooks + PDF)',
    category: 'Interdependent Technical Requirements',
    description: 'Coupled RBAC, signed webhooks, and PDF export requirements with downstream architecture impacts.',
    applicableWorkflows: ['REQUIREMENT_ANALYSIS', 'QUESTIONS_AND_SCOPE'],
    clientRequest:
      'Build a contract workflow system with three roles: Legal Reviewer, Sales Rep, and External Signer. When a contract moves to Approved, generate a watermarked PDF summary for download and fire an HMAC-signed webhook to our ERP system with retry handling. External Signers must only access their own assigned contract link.',
  },
  {
    id: 'S7',
    name: 'Complex Lengthy Enterprise Specification (~6,000 chars)',
    category: 'Long-Context & Multi-Module',
    description: 'Multi-module enterprise spec (~5,500–6,500 chars) testing retention, latency, and token cost.',
    applicableWorkflows: ['REQUIREMENT_ANALYSIS', 'QUESTIONS_AND_SCOPE'],
    clientRequest: S7_LONG_REQUEST,
  },
  {
    id: 'S8',
    name: 'Client-Ready Clarification Composer (Email & Slack)',
    category: 'Client Communication Drafting',
    description: 'Unresolved HIGH/MEDIUM questions drafted for both Email and Slack channels without inventing answers.',
    applicableWorkflows: ['COMPOSER_EMAIL', 'COMPOSER_SLACK'],
    clientRequest:
      'Patient booking portal with reminders and role-based clinic schedule.',
    composerInput: {
      projectTitle: 'Dental Clinic Patient Portal',
      questions: [
        {
          question: 'Which appointment reminder channels are required at launch (email, SMS, or both)?',
          category: 'Notifications',
          whyItMatters: 'Determines whether an SMS gateway such as Twilio is required.',
          priority: 'HIGH',
        },
        {
          question: 'How far in advance can a patient cancel or reschedule an appointment without penalty?',
          category: 'Business Rules',
          whyItMatters: 'Controls calendar locking and automated waitlist notifications.',
          priority: 'HIGH',
        },
        {
          question: 'Do patients need full medical-history records in v1, or only upcoming/past visit dates?',
          category: 'Compliance & Privacy',
          whyItMatters: 'Determines PHI storage scope and HIPAA/GDPR audit controls.',
          priority: 'MEDIUM',
        },
      ],
    },
  },
];

export const WORKFLOW_SCENARIO_MAP: Record<BenchmarkWorkflowId, string[]> = {
  REQUIREMENT_ANALYSIS: BENCHMARK_SCENARIOS.filter((s) =>
    s.applicableWorkflows.includes('REQUIREMENT_ANALYSIS')
  ).map((s) => s.id),
  QUESTIONS_AND_SCOPE: BENCHMARK_SCENARIOS.filter((s) =>
    s.applicableWorkflows.includes('QUESTIONS_AND_SCOPE')
  ).map((s) => s.id),
  COMPOSER_EMAIL: BENCHMARK_SCENARIOS.filter((s) =>
    s.applicableWorkflows.includes('COMPOSER_EMAIL')
  ).map((s) => s.id),
  COMPOSER_SLACK: BENCHMARK_SCENARIOS.filter((s) =>
    s.applicableWorkflows.includes('COMPOSER_SLACK')
  ).map((s) => s.id),
};
