import 'dotenv/config';
import mongoose from 'mongoose';
import { env } from '../config/env';
import { Analysis } from '../models/Analysis';
import { ClarificationQuestion } from '../models/ClarificationQuestion';
import { ProjectComment } from '../models/ProjectComment';
import { ProjectDecision } from '../models/ProjectDecision';
import { ProjectInvitation } from '../models/ProjectInvitation';
import { ProjectMember } from '../models/ProjectMember';
import { ScopeItem } from '../models/ScopeItem';
import { ShareLink } from '../models/ShareLink';
import { User } from '../models/User';
import { UserSettings } from '../models/UserSettings';

/**
 * Idempotent production index creation using `createIndexes()` (never drops or syncs indexes).
 * Safe to run before deploying new collaboration/demo collections against MongoDB Atlas.
 */
async function main(): Promise<void> {
  mongoose.set('strictQuery', true);
  await mongoose.connect(env.MONGODB_URI, { autoIndex: false });

  const models = [
    User,
    UserSettings,
    Analysis,
    ClarificationQuestion,
    ScopeItem,
    ShareLink,
    ProjectMember,
    ProjectInvitation,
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
