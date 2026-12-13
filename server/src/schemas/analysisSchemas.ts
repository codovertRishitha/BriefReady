import { z } from 'zod';
import { aiModelSchema } from '../services/ai/modelRegistry';

export const prioritySchema = z.enum(['HIGH', 'MEDIUM', 'LOW']);
export const requirementClassificationSchema = z.enum(['CONFIRMED', 'UNCLEAR', 'MISSING']);

export const confirmedRequirementSchema = z.object({
  id: z.string().trim().min(1),
  title: z.string().trim().min(1).max(300),
  description: z.string().trim().max(4000).default(''),
  evidence: z.string().trim().max(4000).default(''),
  evidenceVerified: z.boolean().optional(),
  category: z.string().trim().max(100).default('General'),
  status: z.literal('CONFIRMED').default('CONFIRMED'),
});

export const unclearRequirementSchema = z.object({
  id: z.string().trim().min(1),
  title: z.string().trim().min(1).max(300),
  originalWording: z.string().trim().max(4000).default(''),
  evidenceVerified: z.boolean().optional(),
  whyUnclear: z.string().trim().max(4000).default(''),
  ambiguityCategory: z.string().trim().max(100).default('General Ambiguity'),
  unresolvedDetails: z.array(z.string()).default([]),
  potentialAssumptions: z.array(z.string()).default([]),
});

export const missingInformationItemSchema = z.object({
  id: z.string().trim().min(1),
  decision: z.string().trim().min(1).max(300),
  whyItMatters: z.string().trim().max(4000).default(''),
  potentialImpact: z.string().trim().max(4000).default(''),
  relevantContext: z.string().trim().max(200).default('Project Scope'),
  priority: prioritySchema.default('MEDIUM'),
});

export const ambiguityItemSchema = z.object({
  id: z.string().trim().min(1),
  kind: z.enum(['AMBIGUITY', 'ASSUMPTION', 'CONFLICT', 'SUBJECTIVE_TERM']),
  originalText: z.string().trim().max(4000).default(''),
  evidenceVerified: z.boolean().optional(),
  explanation: z.string().trim().max(4000).default(''),
  category: z.string().trim().max(100).default('Scope'),
  potentialConsequence: z.string().trim().max(4000).default(''),
  isExplicitlyStated: z.literal(false).default(false),
});

export const dependencyImpactItemSchema = z.object({
  id: z.string().trim().min(1),
  unresolvedDecision: z.string().trim().min(1).max(300),
  affectedRequirements: z.array(z.string()).default([]),
  impactExplanation: z.string().trim().max(4000).default(''),
  severity: prioritySchema.default('MEDIUM'),
  ruleBasis: z.string().trim().max(500).default(''),
  category: z.string().trim().max(100).optional(),
  sourceRequirements: z.array(z.string()).optional(),
  certainty: z.enum(['EXPLICIT', 'INFERRED', 'CONDITIONAL']).optional(),
  relatedDependencies: z.array(z.string()).optional(),
});

export const createAnalysisSchema = z.object({
  projectTitle: z.string().trim().max(200).optional(),
  originalRequest: z
    .string()
    .trim()
    .min(10, 'Please enter at least 10 characters describing the project request')
    .max(15000, 'Request cannot exceed 15,000 characters'),
  aiModel: aiModelSchema.optional(),
});

export const updateAnalysisModelSchema = z.object({
  aiModel: aiModelSchema,
});

export const updateAnalysisSchema = z.object({
  projectTitle: z.string().trim().min(1).max(200).optional(),
  originalRequest: z.string().trim().min(10).max(15000).optional(),
  status: z.enum(['DRAFT', 'IN_REVIEW', 'READY']).optional(),
  summaryNotes: z.string().max(10000).optional(),
  finalBrief: z.string().max(50000).optional(),
  briefManualOverride: z.boolean().optional(),
  confirmedRequirements: z.array(confirmedRequirementSchema).optional(),
  unclearRequirements: z.array(unclearRequirementSchema).optional(),
  missingInformation: z.array(missingInformationItemSchema).optional(),
  ambiguityAnalysis: z.array(ambiguityItemSchema).optional(),
  assumptionAnalysis: z.array(ambiguityItemSchema).optional(),
  dependencyAnalysis: z.array(dependencyImpactItemSchema).optional(),
});

export const updateSingleRequirementSchema = z
  .object({
    currentClassification: requirementClassificationSchema,
    targetClassification: requirementClassificationSchema.optional(),
    title: z.string().trim().min(1, 'Title cannot be empty').max(300).optional(),
    description: z.string().trim().min(1, 'Description cannot be empty').max(4000).optional(),
    category: z.string().trim().max(100).optional(),
    priority: prioritySchema.optional(),
  })
  .refine(
    (data) =>
      data.targetClassification !== undefined ||
      data.title !== undefined ||
      data.description !== undefined ||
      data.category !== undefined ||
      data.priority !== undefined,
    { message: 'At least one field or targetClassification must be provided' }
  );

export const createQuestionSchema = z.object({
  question: z.string().trim().min(3, 'Question cannot be empty').max(2000),
  category: z.string().trim().max(100).default('General'),
  relatedRequirement: z.string().trim().max(200).default(''),
  whyItMatters: z.string().trim().max(1000).default(''),
  priority: prioritySchema.default('MEDIUM'),
});

export const updateQuestionSchema = z.object({
  id: z.string().min(1),
  question: z.string().trim().min(3).max(2000).optional(),
  category: z.string().trim().max(100).optional(),
  relatedRequirement: z.string().trim().max(200).optional(),
  whyItMatters: z.string().trim().max(1000).optional(),
  priority: prioritySchema.optional(),
  resolved: z.boolean().optional(),
  order: z.number().int().min(0).optional(),
});

export const createScopeItemSchema = z.object({
  title: z.string().trim().min(2, 'Title is required').max(200),
  description: z.string().trim().max(2000).default(''),
  whySuggested: z.string().trim().max(1000).default(''),
  potentialBenefit: z.string().trim().max(1000).default(''),
  relatedRequirement: z.string().trim().max(200).default(''),
  category: z.string().trim().max(100).default('Custom'),
  selected: z.boolean().default(true),
  isOptionalRecommendation: z.boolean().default(false),
  priority: prioritySchema.default('MEDIUM'),
});

export const updateScopeItemSchema = z.object({
  id: z.string().min(1),
  title: z.string().trim().min(2).max(200).optional(),
  description: z.string().trim().max(2000).optional(),
  whySuggested: z.string().trim().max(1000).optional(),
  potentialBenefit: z.string().trim().max(1000).optional(),
  relatedRequirement: z.string().trim().max(200).optional(),
  category: z.string().trim().max(100).optional(),
  selected: z.boolean().optional(),
  isOptionalRecommendation: z.boolean().optional(),
  priority: prioritySchema.optional(),
  resolved: z.boolean().optional(),
  order: z.number().int().min(0).optional(),
});

export const bulkScopeUpdateSchema = z.object({
  action: z.enum(['SELECT_ALL', 'CLEAR_ALL']),
  isOptionalRecommendation: z.boolean().default(false),
});

export const createShareSchema = z.object({
  scope: z.enum(['FULL', 'ANALYSIS', 'QUESTIONS', 'SCOPE']).default('FULL'),
  expiresInDays: z.number().int().min(1).max(90).optional(),
});

export const syncBriefSchema = z.object({
  force: z.boolean().optional().default(false),
});

export const composeClarificationSchema = z.object({
  channel: z.literal('EMAIL').default('EMAIL'),
  questionIds: z
    .array(z.string().trim().min(1))
    .min(1, 'Select at least one unresolved question')
    .max(50, 'Cannot compose more than 50 questions at once'),
});
