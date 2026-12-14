import 'dotenv/config';
import mongoose from 'mongoose';
import { env } from '../config/env';
import { Analysis } from '../models/Analysis';
import { ClarificationQuestion } from '../models/ClarificationQuestion';
import { ProjectAccessRequest } from '../models/ProjectAccessRequest';
import { ProjectComment } from '../models/ProjectComment';
import { ProjectContact } from '../models/ProjectContact';
import { ProjectDecision } from '../models/ProjectDecision';
import { ProjectInvitation } from '../models/ProjectInvitation';
import { ProjectMember } from '../models/ProjectMember';
import { ScopeItem } from '../models/ScopeItem';
import { ShareLink } from '../models/ShareLink';
import { User } from '../models/User';
import { UserRecentRecipient } from '../models/UserRecentRecipient';
import { UserSettings } from '../models/UserSettings';
import { Workspace } from '../models/Workspace';
import { WorkspaceInvitation } from '../models/WorkspaceInvitation';
import { WorkspaceJoinRequest } from '../models/WorkspaceJoinRequest';
import { WorkspaceMember } from '../models/WorkspaceMember';

/**
 * Idempotent production index creation using `createIndexes()` (never drops or syncs indexes).
 * Safe to run before deploying new workspace/collaboration collections against MongoDB Atlas.
 */
async function main(): Promise<void> {
  mongoose.set('strictQuery', true);
  await mongoose.connect(env.MONGODB_URI, { autoIndex: false });

  const models = [
    User,
    UserSettings,
    UserRecentRecipient,
    Workspace,
    WorkspaceMember,
    WorkspaceInvitation,
    WorkspaceJoinRequest,
    Analysis,
    ClarificationQuestion,
    ScopeItem,
    ShareLink,
    ProjectMember,
    ProjectInvitation,
    ProjectAccessRequest,
    ProjectContact,
    ProjectComment,
    ProjectDecision,
  ];

  for (const model of models) {
    await model.createIndexes();
    console.log(`[db:indexes] Ensured indexes for ${model.modelName}`);
  }

  await mongoose.disconnect();
  console.log('[db:indexes] Completed successfully.');
}

main().catch((err) => {
  console.error('[db:indexes] Failed:', err instanceof Error ? err.message : String(err));
  process.exit(1);
});
