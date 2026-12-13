import 'dotenv/config';
import mongoose from 'mongoose';
import { env } from '../config/env';
import { ProjectInvitation } from '../models/ProjectInvitation';
import { ProjectMember } from '../models/ProjectMember';

const MEMBER_ROLE_MAP: Record<string, string> = {
  OWNER: 'PROJECT_OWNER',
  TEAM_MEMBER: 'EDITOR',
  CLIENT: 'CLIENT_REVIEWER',
};

const INVITE_ROLE_MAP: Record<string, string> = {
  TEAM_MEMBER: 'EDITOR',
  CLIENT: 'CLIENT_REVIEWER',
};

export interface RoleMigrationResult {
  dryRun: boolean;
  membersMatched: number;
  membersUpdated: number;
  invitationsMatched: number;
  invitationsUpdated: number;
}

/**
 * Idempotent migration converting legacy ProjectMember and ProjectInvitation role strings
 * to the Milestone 2 role taxonomy. Never deletes records or touches unrelated fields.
 *
 * CLI usage:
 *   npm run db:migrate-roles           # dry-run (default)
 *   npm run db:migrate-roles -- --apply  # apply updates
 */
export async function migrateLegacyProjectRoles(dryRun = true): Promise<RoleMigrationResult> {
  let membersMatched = 0;
  let membersUpdated = 0;
  for (const [legacyRole, newRole] of Object.entries(MEMBER_ROLE_MAP)) {
    const count = await ProjectMember.countDocuments({ role: legacyRole });
    membersMatched += count;
    if (!dryRun && count > 0) {
      const res = await ProjectMember.updateMany(
        { role: legacyRole },
        { $set: { role: newRole } }
      );
      membersUpdated += res.modifiedCount;
    }
  }

  let invitationsMatched = 0;
  let invitationsUpdated = 0;
  for (const [legacyRole, newRole] of Object.entries(INVITE_ROLE_MAP)) {
    const count = await ProjectInvitation.countDocuments({ role: legacyRole });
    invitationsMatched += count;
    if (!dryRun && count > 0) {
      const res = await ProjectInvitation.updateMany(
        { role: legacyRole },
        { $set: { role: newRole } }
      );
      invitationsUpdated += res.modifiedCount;
    }
  }

  return {
    dryRun,
    membersMatched,
    membersUpdated,
    invitationsMatched,
    invitationsUpdated,
  };
}

if (require.main === module) {
  const apply = process.argv.includes('--apply');
  mongoose.set('strictQuery', true);
  mongoose
    .connect(env.MONGODB_URI, { autoIndex: false })
    .then(async () => {
      const result = await migrateLegacyProjectRoles(!apply);
      console.log(
        `[db:migrate-roles] mode=${result.dryRun ? 'DRY_RUN' : 'APPLY'}`,
        JSON.stringify(result)
      );
      await mongoose.disconnect();
    })
    .catch((err) => {
      console.error('[db:migrate-roles] Failed:', err instanceof Error ? err.message : String(err));
      process.exit(1);
    });
}
