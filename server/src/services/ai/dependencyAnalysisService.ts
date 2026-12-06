import { DependencyImpactItem, RequirementAnalysisResult } from './types';

function combineAnalysisText(
  originalRequest: string,
  analysis: RequirementAnalysisResult
): string {
  const parts = [
    originalRequest,
    ...analysis.confirmedRequirements.map((r) => `${r.title} ${r.description}`),
    ...analysis.unclearRequirements.map((u) => `${u.title} ${u.whyUnclear}`),
    ...analysis.missingInformation.map((m) => `${m.decision} ${m.whyItMatters}`),
  ];
  return parts.join(' ').toLowerCase();
}

/**
 * Computes deterministic dependency impacts strictly from established analysis signals
 * and predefined technical dependency rules — clearly distinguishing possible impacts
 * from confirmed dependencies.
 */
export async function analyzeDependencies(
  originalRequest: string,
  analysis: RequirementAnalysisResult
): Promise<DependencyImpactItem[]> {
  const lower = originalRequest.toLowerCase();
  const combined = combineAnalysisText(originalRequest, analysis);
  const dependencies: DependencyImpactItem[] = [];

  const hasPaymentSignal =
    /\b(payment|checkout|stripe|razorpay|paypal|billing|subscription|invoice|pay)\b/.test(combined);

  if (hasPaymentSignal) {
    dependencies.push({
      id: 'dep-payment-provider',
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
    });
  }

  const hasAuthSignal =
    /\b(auth|login|signup|register|account|user|profile|session|password|oauth)\b/.test(combined);

  if (hasAuthSignal) {
    dependencies.push({
      id: 'dep-auth-method',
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
    });
  }

  const hasRoleSignal =
    /\b(admin|role|permission|staff|manager|moderator|rbac|dashboard|team|multi-user)\b/.test(
      combined
    );

  if (hasRoleSignal) {
    dependencies.push({
      id: 'dep-user-roles',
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
    });
  }

  const hasDeviceSignal =
    /\b(mobile|responsive|desktop|tablet|ios|android|app|web|browser|modern)\b/.test(combined);

  if (hasDeviceSignal) {
    dependencies.push({
      id: 'dep-supported-devices',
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
    });
  }

  const hasDeploymentSignal =
    /\b(host|hosting|deploy|deployment|aws|vercel|cloud|server|domain|infrastructure)\b/.test(
      combined
    ) || analysis.missingInformation.some((m) => /host|deploy|infra/i.test(m.decision));

  if (hasDeploymentSignal) {
    dependencies.push({
      id: 'dep-deployment-platform',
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
    });
  }

  const hasDataRetentionSignal =
    /\b(data|privacy|gdpr|retention|delete|export|analytics|history|audit|storage)\b/.test(
      combined
    );

  if (hasDataRetentionSignal) {
    dependencies.push({
      id: 'dep-data-retention',
      unresolvedDecision: 'Unspecified Data Retention, Privacy & Export Rules',
      affectedRequirements: [
        'Database Schema & Archival',
        'Account Deletion & Privacy Compliance',
        'Backup & Audit Logging',
      ],
      impactExplanation:
        'Possible impact: Unspecified retention or privacy expectations may affect database soft-delete design, user data export, and compliance requirements.',
      severity: 'LOW',
      ruleBasis: 'Deterministic Rule: Data/Storage Signal -> Database & Privacy Decisions',
    });
  }

  if (
    lower.includes('clothing') ||
    lower.includes('product') ||
    lower.includes('e-commerce') ||
    lower.includes('ecommerce')
  ) {
    dependencies.push({
      id: 'dep-catalog-variants',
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
    });
  }

  if (
    /\b(asap|urgent|soon|quickly|deadline|timeline|launch)\b/.test(combined) ||
    analysis.missingInformation.some((m) => /timeline|deadline|launch/i.test(m.decision))
  ) {
    dependencies.push({
      id: 'dep-timeline-mvp',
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
    });
  }

  return dependencies;
}
