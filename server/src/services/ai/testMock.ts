/**
 * Test-only Gemini mock responses for automated integration & Playwright E2E runs.
 * Strictly gated behind NODE_ENV === 'test' && TEST_GEMINI_MOCK === 'true'.
 * (Full product offline/mock mode is deferred to Phase 2.)
 */
export function getTestOnlyGeminiMockResponse(userPrompt: string): unknown {
  if (userPrompt.includes('VALIDATED_REQUIREMENT_ANALYSIS')) {
    return {
      questions: [
        {
          question: 'Which payment gateway (Stripe, Razorpay, or PayPal) should be integrated?',
          category: 'Payments',
          relatedRequirement: 'Payment Integration',
          whyItMatters: 'Required before implementing checkout and webhook verification.',
          priority: 'HIGH',
        },
        {
          question: 'What user roles are needed in the admin panel?',
          category: 'Admin',
          relatedRequirement: 'Admin Panel',
          whyItMatters: 'Determines authorization boundaries.',
          priority: 'MEDIUM',
        },
      ],
      coreScope: [
        {
          title: 'Product Catalog & Detail Pages',
          description: 'Browse products and view individual product details.',
          whySuggested: 'Explicitly requested in client brief.',
          potentialBenefit: 'Core storefront experience.',
          relatedRequirement: 'Product Pages',
          category: 'Core',
          selected: true,
          priority: 'HIGH',
        },
        {
          title: 'Checkout & Payment Integration',
          description: 'Process online orders securely.',
          whySuggested: 'Explicitly requested in client brief.',
          potentialBenefit: 'Enables online purchases.',
          relatedRequirement: 'Payment Integration',
          category: 'Core',
          selected: true,
          priority: 'HIGH',
        },
      ],
      optionalRecommendations: [
        {
          title: 'Wishlist & Saved Items',
          description: 'Allow shoppers to bookmark products for later.',
          whySuggested: 'Increases repeat engagement.',
          potentialBenefit: 'Higher conversion.',
          relatedRequirement: 'Product Pages',
          category: 'Enhancement',
          priority: 'LOW',
        },
      ],
      finalBrief:
        '# Project Brief: Clothing Brand E-Commerce Store\n\n## Project Overview\nE-commerce storefront with product pages, payment integration, and admin panel.',
    };
  }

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
        description: 'Provide an administrative management dashboard.',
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
        unresolvedDetails: ['Reference websites', 'Brand color palette'],
        potentialAssumptions: ['Minimalist responsive storefront'],
      },
    ],
    missingInformation: [
      {
        id: 'miss-1',
        decision: 'Payment gateway selection',
        whyItMatters: 'Determines SDK, webhooks, and supported currencies.',
        potentialImpact: 'Affects checkout architecture.',
        relevantContext: 'Payments',
        priority: 'HIGH',
      },
    ],
    ambiguityAnalysis: [
      {
        id: 'amb-1',
        kind: 'SUBJECTIVE_TERM',
        originalText: 'modern e-commerce website',
        explanation: '"Modern" is subjective and needs visual references.',
        category: 'Design',
        potentialConsequence: 'Design rework',
      },
    ],
    assumptionAnalysis: [
      {
        id: 'assump-1',
        originalText: 'Not explicitly specified',
        explanation: 'Assumes single-currency checkout unless confirmed.',
        category: 'Payments',
        potentialConsequence: 'Multi-currency rework',
      },
    ],
    contradictions: [],
  };
}
