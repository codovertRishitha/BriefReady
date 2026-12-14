export function buildMockRequirementAnalysis() {
  return {
    projectTitle: 'Clothing Brand E-Commerce Store',
    confirmedRequirements: [
      {
        id: 'req-1',
        title: 'Product Pages',
        description: 'Display product catalog and individual product detail pages.',
        evidence: 'It should have product pages',
        category: 'Catalog',
      },
      {
        id: 'req-2',
        title: 'Payment Integration',
        description: 'Accept online payments during checkout.',
        evidence: 'payment integration',
        category: 'Payments',
      },
      {
        id: 'req-3',
        title: 'Admin Panel',
        description: 'Provide an administrative dashboard.',
        evidence: 'an admin panel',
        category: 'Admin',
      },
    ],
    unclearRequirements: [
      {
        id: 'unc-1',
        title: 'Modern Design',
        originalWording: 'modern e-commerce website',
        whyUnclear: 'Subjective visual style without brand guidelines.',
        ambiguityCategory: 'SUBJECTIVE_TERM',
        unresolvedDetails: ['Reference sites', 'Color palette'],
        potentialAssumptions: ['Minimalist storefront'],
      },
    ],
    missingInformation: [
      {
        id: 'miss-1',
        decision: 'Payment gateway selection',
        whyItMatters: 'Determines SDK, webhooks, and supported regions.',
        potentialImpact: 'Affects checkout implementation.',
        relevantContext: 'Payments',
        priority: 'HIGH',
      },
    ],
    ambiguityAnalysis: [
      {
        id: 'amb-1',
        kind: 'SUBJECTIVE_TERM',
        originalText: 'modern e-commerce website',
        explanation: 'Modern is subjective.',
        category: 'Design',
        potentialConsequence: 'Design rework',
      },
    ],
    assumptionAnalysis: [
      {
        id: 'assump-1',
        originalText: 'Not explicitly specified',
        explanation: 'Assumes single currency checkout.',
        category: 'Payments',
        potentialConsequence: 'Multi-currency rework',
      },
    ],
    contradictions: [],
  };
}

export function buildMockQuestionsAndScope() {
  return {
    questions: [
      {
        question: 'Which payment gateway (Stripe, Razorpay, or PayPal) should be integrated?',
        category: 'Payments',
        relatedRequirement: 'Payment Integration',
        whyItMatters: 'Required before implementing checkout.',
        priority: 'HIGH',
      },
    ],
    coreScope: [
      {
        title: 'Product Catalog & Detail Pages',
        description: 'Browse products and view variants.',
        whySuggested: 'Requested in client brief.',
        potentialBenefit: 'Core storefront experience.',
        relatedRequirement: 'Product Pages',
        category: 'Core',
        selected: true,
        priority: 'HIGH',
      },
    ],
    optionalRecommendations: [
      {
        title: 'Wishlist & Saved Items',
        description: 'Allow shoppers to bookmark products.',
        whySuggested: 'Improves repeat visits.',
        potentialBenefit: 'Higher conversion.',
        relatedRequirement: 'Product Pages',
        category: 'Enhancement',
        priority: 'LOW',
      },
    ],
    finalBrief: '# Project Brief: Clothing Brand E-Commerce Store\n\n## Project Overview\nMocked brief.',
  };
}
