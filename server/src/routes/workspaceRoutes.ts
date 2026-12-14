import { Router } from 'express';
import {
  acceptInvitation,
  addComment,
  createInvitation,
  getWorkspaceSummary,
  recordDecision,
  revokeInvitation,
  revokeMember,
} from '../controllers/workspaceController';
import { requireAuth } from '../middleware/auth';

const router = Router();

router.use(requireAuth);

router.post('/invitations/accept', acceptInvitation);
router.get('/analyses/:id/workspace', getWorkspaceSummary);
router.post('/analyses/:id/workspace/invitations', createInvitation);
router.delete('/analyses/:id/workspace/invitations/:inviteId', revokeInvitation);
router.delete('/analyses/:id/workspace/members/:memberId', revokeMember);
router.post('/analyses/:id/workspace/comments', addComment);
router.post('/analyses/:id/workspace/decisions', recordDecision);

export default router;
