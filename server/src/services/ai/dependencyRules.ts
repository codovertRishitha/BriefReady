import { ImpactSeverity } from './types';

export interface DependencyRule {
  id: string;
  category: string;
  pattern: RegExp;
  missingDecisionPattern?: RegExp;
  unresolvedDecision: string;
  affectedRequirements: string[];
  impactExplanation: string;
  severity: ImpactSeverity;
  ruleBasis: string;
  relatedRuleIds?: string[];
}

/**
 * Extensible deterministic dependency rule registry.
 *
 * Adding a new rule:
 * 1. Append a DependencyRule object with a unique stable `id`.
 * 2. Keep `pattern` non-backtracking (word-boundary alternation only).
 * 3. Add cross-category links via `relatedRuleIds` where helpful.
 * 4. Add unit test cases covering match, negation, conditional, and unrelated inputs.
 */
export const DEPENDENCY_RULES: DependencyRule[] = [
  // --- Original 8 Rules (stable IDs preserved) ---
  {
    id: 'dep-payment-provider',
    category: 'Payments & Transactions',
    pattern:
      /\b(payment|payments|checkout|stripe|razorpay|paypal|billing|subscription|subscriptions|invoice|invoices|refund|payout|monetiz\w*)\b/i,
    unresolvedDecision: 'Unspecified Payment Gateway & Currency Rules',
    affectedRequirements: [
      'Payment Integration',
      'Checkout Flow',
      'Transaction & Webhook Handling',
      'Refund & Tax Calculation',
    ],
    impactExplanation:
      'Possible impact: Selecting Stripe, Razorpay, or PayPal determines client SDKs, webhook verification, KYC lead time, and supported currencies. This is a potential architectural dependency until the gateway is confirmed.',
    severity: 'HIGH',
    ruleBasis: 'Deterministic Rule: Payment Signal -> Checkout & Transaction Architecture',
    relatedRuleIds: ['dep-security-compliance', 'dep-notifications-comms', 'dep-data-retention'],
  },
  {
    id: 'dep-auth-method',
    category: 'Authentication',
    pattern:
      /\b(auth|authentication|login|log in|sign in|signup|sign up|register|registration|account|accounts|session|password|oauth|sso|magic link)\b/i,
    unresolvedDecision: 'Unspecified Authentication Method & Session Policy',
    affectedRequirements: [
      'Login & Registration Architecture',
      'Account Security & Password Reset',
      'Guest vs. Authenticated Flows',
      'Protected API Endpoints',
    ],
    impactExplanation:
      'Possible impact: Choosing between email/password, magic links, OAuth, or guest access may affect login architecture, token/cookie security, and user onboarding flows.',
    severity: 'HIGH',
    ruleBasis: 'Deterministic Rule: Auth Signal -> Login Architecture & Account Security',
    relatedRuleIds: ['dep-user-roles', 'dep-security-compliance'],
  },
  {
    id: 'dep-user-roles',
    category: 'Authorization & Access Control',
    pattern:
      /\b(admin|admins|role|roles|permission|permissions|staff|manager|moderator|rbac|multi-user|team member|workspace member|access control)\b/i,
    unresolvedDecision: 'Unspecified User Roles & Permission Boundaries',
    affectedRequirements: [
      'Role-Based Access Control (RBAC)',
      'Admin Panel Capabilities',
      'Data Visibility & Ownership',
    ],
    impactExplanation:
      'Possible impact: If multiple user types or staff levels exist, unspecified roles may affect authorization middleware, database ownership checks, and admin UI views.',
    severity: 'HIGH',
    ruleBasis: 'Deterministic Rule: Admin/Team Signal -> Permissions & Authorization',
    relatedRuleIds: ['dep-auth-method', 'dep-security-compliance'],
  },
  {
    id: 'dep-supported-devices',
    category: 'UX & Devices',
    pattern:
      /\b(mobile|responsive|desktop|tablet|ios|android|native app|mobile app|cross-browser|viewport)\b/i,
    unresolvedDecision: 'Unspecified Supported Devices & Viewport Priorities',
    affectedRequirements: [
      'Responsive UI Layout',
      'Navigation & Touch Interactions',
      'Cross-Browser & Device QA',
    ],
    impactExplanation:
      'Possible impact: Unspecified target devices (mobile-first web vs. desktop-heavy dashboard vs. native app) may affect layout complexity and testing scope.',
    severity: 'MEDIUM',
    ruleBasis: 'Deterministic Rule: UI/Device Signal -> Responsive Design & Testing',
    relatedRuleIds: ['dep-accessibility-i18n', 'dep-testing-operations'],
  },
  {
    id: 'dep-deployment-platform',
    category: 'Infrastructure & Deployment',
    pattern:
      /\b(host|hosting|deploy|deployment|aws|azure|gcp|vercel|render|cloud|kubernetes|docker|domain|dns|infrastructure)\b/i,
    missingDecisionPattern: /host|deploy|infra|cloud/i,
    unresolvedDecision: 'Unspecified Deployment Platform & Infrastructure Ownership',
    affectedRequirements: [
      'Production Hosting & CI/CD',
      'Environment Secrets & Domain DNS',
      'Database & Media Storage Costs',
    ],
    impactExplanation:
      'Possible impact: Unspecified deployment target (managed PaaS vs. client cloud account) may affect build configuration, CORS/cookie setup, and recurring hosting costs.',
    severity: 'MEDIUM',
    ruleBasis: 'Deterministic Rule: Hosting/Infra Signal -> Infrastructure & Deployment',
    relatedRuleIds: ['dep-testing-operations', 'dep-performance-scale'],
  },
  {
    id: 'dep-data-retention',
    category: 'Data & Privacy',
    pattern:
      /\b(data retention|privacy|gdpr|archival|soft delete|account deletion|audit trail|backup|data export|personal data|pii)\b/i,
    unresolvedDecision: 'Unspecified Data Retention, Privacy & Export Rules',
    affectedRequirements: [
      'Database Schema & Archival',
      'Account Deletion & Privacy Compliance',
      'Backup & Audit Logging',
    ],
    impactExplanation:
      'Possible impact: Unspecified retention or privacy expectations may affect database soft-delete design, user data export, and compliance requirements.',
    severity: 'LOW',
    ruleBasis: 'Deterministic Rule: Data/Privacy Signal -> Database & Privacy Decisions',
    relatedRuleIds: ['dep-security-compliance'],
  },
  {
    id: 'dep-catalog-variants',
    category: 'Data Model & Catalog',
    pattern:
      /\b(clothing|apparel|fashion|e-commerce|ecommerce|product pages|product catalog|sku|inventory|shopping cart|variant|variants)\b/i,
    unresolvedDecision: 'Product Variants (Size/Color) & Inventory Tracking Rules',
    affectedRequirements: [
      'Product Detail Pages',
      'Shopping Cart Line Items',
      'Admin Inventory Management',
    ],
    impactExplanation:
      'Possible impact: Apparel or multi-option catalogs often require per-SKU variant matrices and stock validation, which shapes the product schema and cart logic.',
    severity: 'MEDIUM',
    ruleBasis: 'Deterministic Rule: Catalog Signal -> SKU & Cart Data Model',
    relatedRuleIds: ['dep-payment-provider', 'dep-search-filtering'],
  },
  {
    id: 'dep-timeline-mvp',
    category: 'Delivery & Timeline',
    pattern: /\b(asap|urgent|deadline|timeline|target launch|go-live|milestone|mvp)\b/i,
    missingDecisionPattern: /timeline|deadline|launch/i,
    unresolvedDecision: 'Target Launch Date & MVP Scope Boundary',
    affectedRequirements: [
      'Feature Prioritization (Day 1 vs. Phase 2)',
      'Third-Party Sandbox & Approval Lead Times',
      'QA & Launch Readiness',
    ],
    impactExplanation:
      'Possible impact: Without a concrete launch date, non-essential features may delay core MVP milestones or conflict with external verification lead times.',
    severity: 'MEDIUM',
    ruleBasis: 'Deterministic Rule: Timeline Signal -> Milestone & MVP Scoping',
  },

  // --- New Round 3 General-Purpose Rules ---
  {
    id: 'dep-notifications-comms',
    category: 'Notifications & Communication',
    pattern:
      /\b(notification|notifications|email alert|email confirmation|transactional email|sms|push notification|reminder|reminders|whatsapp|slack alert|newsletter)\b/i,
    unresolvedDecision: 'Unspecified Notification Channels, Provider & Delivery Rules',
    affectedRequirements: [
      'Email / SMS / Push Provider Selection',
      'Notification Templates & Triggers',
      'Delivery Retries & Opt-Out Preferences',
    ],
    impactExplanation:
      'Possible impact: Automated notifications require choosing a delivery provider (free tier vs. paid), configuring sender authentication (SPF/DKIM), and managing user opt-in/out preferences.',
    severity: 'MEDIUM',
    ruleBasis: 'Deterministic Rule: Notification Signal -> Provider & Template Architecture',
    relatedRuleIds: ['dep-third-party-integrations', 'dep-data-retention'],
  },
  {
    id: 'dep-file-media-storage',
    category: 'Media & File Handling',
    pattern:
      /\b(file upload|upload|uploads|pdf|docx|attachment|attachments|avatar|gallery|image upload|video upload|document upload|s3|cloud storage|media library)\b/i,
    unresolvedDecision: 'Unspecified File Storage, Size Limits & Validation Policy',
    affectedRequirements: [
      'File Upload Security & MIME Validation',
      'Object Storage & CDN Hosting',
      'Document Parsing / Virus Scanning',
    ],
    impactExplanation:
      'Possible impact: Handling user files requires defining max sizes, allowed formats, malware/magic-byte validation, and persistent storage (ephemeral container disks cannot retain uploads).',
    severity: 'HIGH',
    ruleBasis: 'Deterministic Rule: File/Media Signal -> Storage & Upload Security',
    relatedRuleIds: ['dep-security-compliance', 'dep-deployment-platform'],
  },
  {
    id: 'dep-search-filtering',
    category: 'Search & Discovery',
    pattern:
      /\b(search|full-text|filter|filters|filtering|sort|sorting|autocomplete|faceted|pagination|browse catalog)\b/i,
    unresolvedDecision: 'Unspecified Search Relevance, Filtering & Indexing Scope',
    affectedRequirements: [
      'Database Indexes & Query Performance',
      'Filter & Sort UX Controls',
      'Pagination & Empty Result States',
    ],
    impactExplanation:
      'Possible impact: Simple database substring search differs greatly from full-text or faceted search in cost, indexing design, and UI complexity.',
    severity: 'LOW',
    ruleBasis: 'Deterministic Rule: Search Signal -> Indexing & Query Architecture',
    relatedRuleIds: ['dep-performance-scale'],
  },
  {
    id: 'dep-realtime-sync',
    category: 'Real-Time & Collaboration',
    pattern:
      /\b(real-time|realtime|live updates|live chat|instant messaging|websocket|websockets|collaborative|collaboration|co-editing|presence|live sync)\b/i,
    unresolvedDecision: 'Unspecified Real-Time Transport & Conflict Resolution Strategy',
    affectedRequirements: [
      'Polling vs. SSE vs. WebSockets',
      'Concurrent Edit Conflict Handling',
      'Hosting Connection Limits',
    ],
    impactExplanation:
      'Possible impact: Real-time collaboration affects backend statefulness, hosting compatibility (some free PaaS tiers restrict long-lived sockets), and optimistic UI conflict handling.',
    severity: 'HIGH',
    ruleBasis: 'Deterministic Rule: Real-Time Signal -> Sync & Transport Architecture',
    relatedRuleIds: ['dep-performance-scale', 'dep-deployment-platform'],
  },
  {
    id: 'dep-third-party-integrations',
    category: 'API & Third-Party Integrations',
    pattern:
      /\b(api integration|third-party|webhook|webhooks|crm|erp|salesforce|hubspot|zapier|google calendar|calendar sync|slack integration|stripe connect|external api)\b/i,
    unresolvedDecision: 'Unspecified Third-Party API Access, Rate Limits & Ownership',
    affectedRequirements: [
      'API Credentials & Secret Management',
      'Webhook Security & Retry Logic',
      'Rate-Limit & Failure Fallback Handling',
    ],
    impactExplanation:
      'Possible impact: External integrations depend on client-owned API accounts, sandbox access, quota limits, and webhook signature verification.',
    severity: 'HIGH',
    ruleBasis: 'Deterministic Rule: Integration Signal -> External API & Webhook Boundaries',
    relatedRuleIds: ['dep-security-compliance', 'dep-notifications-comms'],
  },
  {
    id: 'dep-security-compliance',
    category: 'Security & Compliance',
    pattern:
      /\b(hipaa|soc2|soc 2|pci|pci-dss|iso 27001|compliance|encryption|2fa|mfa|two-factor|multi-factor|penetration test|pen test|audit log|security audit)\b/i,
    unresolvedDecision: 'Unspecified Security Standards & Regulatory Compliance Scope',
    affectedRequirements: [
      'Encryption at Rest & In Transit',
      'Audit Logging & Access Reviews',
      'MFA / Hardened Session Policy',
    ],
    impactExplanation:
      'Possible impact: Compliance frameworks (GDPR, HIPAA, SOC2, PCI) impose strict controls on data residency, vendor BAAs, key management, and auditability.',
    severity: 'HIGH',
    ruleBasis: 'Deterministic Rule: Compliance Signal -> Security Controls & Audits',
    relatedRuleIds: ['dep-data-retention', 'dep-auth-method'],
  },
  {
    id: 'dep-performance-scale',
    category: 'Performance & Scalability',
    pattern:
      /\b(high traffic|scalable|scalability|concurrent users|thousands of users|millions of users|low latency|caching|redis|cdn|load balanc\w*|uptime|sla)\b/i,
    unresolvedDecision: 'Unspecified Traffic Volume, Latency & Scaling Targets',
    affectedRequirements: [
      'Caching & Database Indexing Strategy',
      'Horizontal Scaling & Stateless Sessions',
      'Load Testing & Capacity Planning',
    ],
    impactExplanation:
      'Possible impact: Scaling targets drive database tier selection, caching layers, background job processing, and hosting budget.',
    severity: 'MEDIUM',
    ruleBasis: 'Deterministic Rule: Scale Signal -> Performance & Capacity Architecture',
    relatedRuleIds: ['dep-deployment-platform', 'dep-testing-operations'],
  },
  {
    id: 'dep-accessibility-i18n',
    category: 'Accessibility & Localization',
    pattern:
      /\b(wcag|a11y|accessibility|accessible|screen reader|keyboard navigation|aria|localization|multi-language|multilingual|i18n|translation|rtl|timezone|multi-currency)\b/i,
    unresolvedDecision: 'Unspecified Accessibility Standard & Localization Scope',
    affectedRequirements: [
      'WCAG Level & Assistive-Tech QA',
      'Translation Keys & Locale Formatting',
      'Timezone & Currency Display Rules',
    ],
    impactExplanation:
      'Possible impact: Supporting WCAG compliance or multiple locales affects component markup, string extraction, date/number formatting, and QA effort.',
    severity: 'MEDIUM',
    ruleBasis: 'Deterministic Rule: A11y/i18n Signal -> UI Standards & Locale Architecture',
    relatedRuleIds: ['dep-supported-devices'],
  },
  {
    id: 'dep-reporting-analytics',
    category: 'Reporting & Analytics',
    pattern:
      /\b(analytics|reporting|reports|kpi|kpis|metrics|charts|visualization|csv export|pdf export|telemetry|funnel|conversion tracking)\b/i,
    unresolvedDecision: 'Unspecified Reporting Granularity, Metrics & Export Formats',
    affectedRequirements: [
      'Data Aggregation & Query Design',
      'Charting & Export Generation (CSV/PDF)',
      'Analytics Privacy & Consent',
    ],
    impactExplanation:
      'Possible impact: Reporting requirements determine whether raw queries suffice or pre-aggregated rollups, scheduled exports, or third-party analytics tools are needed.',
    severity: 'LOW',
    ruleBasis: 'Deterministic Rule: Analytics Signal -> Aggregation & Export Design',
    relatedRuleIds: ['dep-data-retention', 'dep-performance-scale'],
  },
  {
    id: 'dep-testing-operations',
    category: 'Testing & Operations',
    pattern:
      /\b(ci\/cd|automated testing|e2e|unit tests|staging environment|monitoring|observability|error tracking|sentry|alerting|disaster recovery|maintenance|rollback)\b/i,
    unresolvedDecision: 'Unspecified QA Automation, Environments & Monitoring Ownership',
    affectedRequirements: [
      'CI Pipeline & Isolated Test Databases',
      'Staging vs. Production Separation',
      'Error Monitoring & On-Call Runbooks',
    ],
    impactExplanation:
      'Possible impact: Operational expectations determine whether CI/CD pipelines, separate staging environments, and runtime monitoring must be provisioned and maintained.',
    severity: 'LOW',
    ruleBasis: 'Deterministic Rule: Ops/QA Signal -> Reliability & Deployment Pipelines',
    relatedRuleIds: ['dep-deployment-platform'],
  },
];
