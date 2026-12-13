import { Router } from 'express';
import {
  acceptWorkspaceInvitation,
  createWorkspace,
  createWorkspaceInvitation,
  deleteWorkspace,
  generateWorkspaceInviteLink,
  getWorkspaceDetail,
  listWorkspaces,
  previewWorkspaceJoinLink,
  removeWorkspaceMember,
  requestProjectAccess,
  resendWorkspaceInvitation,
  reviewWorkspaceJoinRequest,
  revokeWorkspaceInvitation,
  revokeWorkspaceInviteLink,
  submitWorkspaceJoinRequest,
  transferWorkspaceOwnership,
  updateWorkspace,
  updateWorkspaceMemberRole,
} from '../controllers/workspacesController';
import { requireAuth } from '../middleware/auth';

const router = Router();

router.use(requireAuth);

router.get('/', listWorkspaces);
router.post('/', createWorkspace);

router.post('/invitations/accept', acceptWorkspaceInvitation);
router.get('/join/:token', previewWorkspaceJoinLink);
router.post('/join/:token', submitWorkspaceJoinRequest);

router.get('/:workspaceId', getWorkspaceDetail);
router.patch('/:workspaceId', updateWorkspace);
router.delete('/:workspaceId', deleteWorkspace);

router.post('/:workspaceId/transfer-ownership', transferWorkspaceOwnership);
router.patch('/:workspaceId/members/:memberId', updateWorkspaceMemberRole);
router.delete('/:workspaceId/members/:memberId', removeWorkspaceMember);

router.post('/:workspaceId/invitations', createWorkspaceInvitation);
router.post('/:workspaceId/invitations/:inviteId/resend', resendWorkspaceInvitation);
router.delete('/:workspaceId/invitations/:inviteId', revokeWorkspaceInvitation);

router.post('/:workspaceId/invite-link', generateWorkspaceInviteLink);
router.delete('/:workspaceId/invite-link', revokeWorkspaceInviteLink);

router.post('/:workspaceId/join-requests/:requestId/review', reviewWorkspaceJoinRequest);
router.post('/:workspaceId/projects/:analysisId/request-access', requestProjectAccess);

export default router;
