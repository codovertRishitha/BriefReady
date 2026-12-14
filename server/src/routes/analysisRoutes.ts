import { Router } from 'express';
import {
  createAnalysis,
  createAnalysisFromUpload,
  deleteAnalysis,
  duplicateAnalysis,
  getAnalysis,
  listAnalyses,
  updateAnalysis,
  updateAnalysisModel,
  updateRequirement,
} from '../controllers/analysisController';
import {
  answerQuestion,
  createQuestion,
  deleteQuestion,
  getQuestions,
  permanentDeleteQuestion,
  restoreQuestion,
  updateQuestion,
} from '../controllers/questionController';
import {
  bulkUpdateScopeItems,
  createScopeItem,
  deleteScopeItem,
  getScopeItems,
  updateScopeItem,
} from '../controllers/scopeController';
import { syncBrief } from '../controllers/briefController';
import { composeClarification } from '../controllers/composerController';
import { createShareLink, revokeShareLink } from '../controllers/shareController';
import { requireAuth } from '../middleware/auth';
import { createRateLimiter } from '../middleware/rateLimit';
import { handleSingleDocumentUpload } from '../middleware/upload';
import { validateBody } from '../middleware/validate';
import {
  bulkScopeUpdateSchema,
  composeClarificationSchema,
  createAnalysisSchema,
  createQuestionSchema,
  createScopeItemSchema,
  createShareSchema,
  syncBriefSchema,
  updateAnalysisModelSchema,
  updateAnalysisSchema,
  updateQuestionSchema,
  updateScopeItemSchema,
  updateSingleRequirementSchema,
} from '../schemas/analysisSchemas';

const router = Router();

const aiAnalysisRateLimit = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  maxRequests: 20,
  message: 'Too many AI analysis requests. Please wait a few minutes before trying again.',
});

router.use(requireAuth);

// Analyses CRUD
router.post('/', aiAnalysisRateLimit, validateBody(createAnalysisSchema), createAnalysis);
router.post('/upload', aiAnalysisRateLimit, handleSingleDocumentUpload, createAnalysisFromUpload);
router.get('/', listAnalyses);
router.get('/:id', getAnalysis);
router.patch('/:id', validateBody(updateAnalysisSchema), updateAnalysis);
router.patch('/:id/model', validateBody(updateAnalysisModelSchema), updateAnalysisModel);
router.post('/:id/duplicate', duplicateAnalysis);
router.delete('/:id', deleteAnalysis);

// Individual Requirement Editing & Reclassification
router.patch(
  '/:id/requirements/:reqId',
  validateBody(updateSingleRequirementSchema),
  updateRequirement
);

// Clarification Questions
router.get('/:id/questions', getQuestions);
router.post('/:id/questions', validateBody(createQuestionSchema), createQuestion);
router.patch('/:id/questions', validateBody(updateQuestionSchema), updateQuestion);
router.delete('/:id/questions/:questionId', deleteQuestion);
router.post('/:id/questions/:questionId/restore', restoreQuestion);
router.delete('/:id/questions/:questionId/permanent', permanentDeleteQuestion);
router.post('/:id/questions/:questionId/answer', answerQuestion);

// Scope Checklist Items
router.get('/:id/scope', getScopeItems);
router.post('/:id/scope', validateBody(createScopeItemSchema), createScopeItem);
router.patch('/:id/scope', validateBody(updateScopeItemSchema), updateScopeItem);
router.patch('/:id/scope/bulk', validateBody(bulkScopeUpdateSchema), bulkUpdateScopeItems);
router.delete('/:id/scope/:itemId', deleteScopeItem);

// Final Brief Synchronization
router.post('/:id/brief/sync', validateBody(syncBriefSchema), syncBrief);

// Client-Ready Clarification Composer
router.post(
  '/:id/clarifications/compose',
  aiAnalysisRateLimit,
  validateBody(composeClarificationSchema),
  composeClarification
);

// Share Links
router.post('/:id/share', validateBody(createShareSchema), createShareLink);
router.delete('/:id/share/:shareId', revokeShareLink);

export default router;
