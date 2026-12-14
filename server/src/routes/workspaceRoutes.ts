import { Router } from 'express';
import {
  acceptInvitation,
  addComment,
  createInvitation,
  deleteComment,
  editComment,
  getCollaborationHub,
  getWorkspaceSummary,
  grantWorkspaceMemberAccess,
  recordDecision,
  reviewProjectAccessRequest,
  revokeInvitation,
  revokeMember,
  updateProjectMemberRole,
  updateProjectWorkspaceSettings,
} from '../controllers/workspaceController';
import { requireAuth } from '../middleware/auth';

const router = Router();

router.use(requireAuth);

router.get('/collaboration/hub', getCollaborationHub);
router.post('/invitations/accept', acceptInvitation);
router.get('/analyses/:id/workspace', getWorkspaceSummary);
router.patch('/analyses/:id/workspace/settings', updateProjectWorkspaceSettings);
router.post('/analyses/:id/workspace/members', grantWorkspaceMemberAccess);
router.patch('/analyses/:id/workspace/members/:memberId', updateProjectMemberRole);
router.delete('/analyses/:id/workspace/members/:memberId', revokeMember);
router.post('/analyses/:id/workspace/access-requests/:requestId/review', reviewProjectAccessRequest);
router.post('/analyses/:id/workspace/invitations', createInvitation);
router.delete('/analyses/:id/workspace/invitations/:inviteId', revokeInvitation);
router.post('/analyses/:id/workspace/comments', addComment);
router.patch('/analyses/:id/workspace/comments/:commentId', editComment);
router.delete('/analyses/:id/workspace/comments/:commentId', deleteComment);
router.post('/analyses/:id/workspace/decisions', recordDecision);

export default router;
