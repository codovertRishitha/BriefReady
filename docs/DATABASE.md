# Database, Indexes & Migrations

BriefReady uses **MongoDB** with **Mongoose** (`mongoose@^8.9.5`).

---

## 1. Data Models & Relationships (17 Collections)

| Model | Collection / Purpose | Key Relationships |
| :--- | :--- | :--- |
| `User` | Registered user accounts (`name`, unique `email`, `passwordHash`) | Owns `Analysis`, `UserSettings`, `Workspace` |
| `UserSettings` | Per-user `theme`, `defaultAiModel`, and `tour` state | `userId` (unique FK -> `User`) |
| `UserRecentRecipient` | Recent email recipients for Clarification Composer | `userId` -> `User` |
| `Analysis` | Core project brief (`originalRequest`, requirement arrays, `dependencyAnalysis`, `finalBrief`, brief sync metadata, `aiProvider`, `aiModel`) | `userId` -> `User`, optional `workspaceId` -> `Workspace` |
| `ClarificationQuestion` | Generated/custom questions with `resolved`, `answer`, `deletedAt` soft-delete | `analysisId` -> `Analysis` |
| `ScopeItem` | Core scope items (`isOptionalRecommendation: false`) & optional AI recommendations (`true`) | `analysisId` -> `Analysis` |
| `ShareLink` | Public read-only share tokens (`FULL`, `ANALYSIS`, `QUESTIONS`, `SCOPE`, `expiresAt`) | `analysisId` -> `Analysis` |
| `ProjectMember` | Explicit project-level RBAC (`PROJECT_OWNER`, `EDITOR`, `CLIENT_REVIEWER`, `VIEWER`) | `analysisId` -> `Analysis`, `userId` -> `User` |
| `ProjectInvitation` | Tokenized project invitations | `analysisId` -> `Analysis` |
| `ProjectAccessRequest` | Workspace member requests to access a specific project (`PENDING`, `APPROVED`, `REJECTED`) | `analysisId` -> `Analysis`, `workspaceId` -> `Workspace`, `userId` -> `User` |
| `ProjectContact` | Project-scoped email contacts for Clarification Composer | `analysisId` -> `Analysis` |
| `ProjectComment` | Chronological discussion feed entries | `analysisId` -> `Analysis`, `authorId` -> `User` |
| `ProjectDecision` | Append-only decision timeline (`supersedesId` self-reference) | `analysisId` -> `Analysis`, `decidedBy` -> `User` |
| `Workspace` | Team workspaces (`name`, `description`, `ownerId`) | `ownerId` -> `User` |
| `WorkspaceMember` | Workspace-level RBAC (`WORKSPACE_OWNER`, `WORKSPACE_ADMIN`, `WORKSPACE_MEMBER`) | `workspaceId` -> `Workspace`, `userId` -> `User` |
| `WorkspaceInvitation` | Email invitations to a workspace | `workspaceId` -> `Workspace` |
| `WorkspaceJoinRequest` | Link-based join requests to a workspace | `workspaceId` -> `Workspace`, `userId` -> `User` |

---

## 2. Index Creation (`createIndexes()` Only)

In [server/src/config/db.ts](../server/src/config/db.ts), `autoIndex` is enabled in local development (`NODE_ENV !== 'production'`) and **disabled in production** (`autoIndex: false`) to prevent unexpected runtime index builds on MongoDB Atlas.

To ensure all indexes idempotently before or during a release, run:

```bash
cd server
npm run db:indexes
```

[server/src/scripts/createIndexes.ts](../server/src/scripts/createIndexes.ts) connects with `autoIndex: false` and calls `model.createIndexes()` on all 17 models.

> **Policy:** Never run `syncIndexes()` in production, as `syncIndexes()` can drop existing indexes and cause downtime or data-access regressions.

---

## 3. Existing Migration Scripts & Safe Procedure

### `migrateProjectRoles.ts`
[server/src/scripts/migrateProjectRoles.ts](../server/src/scripts/migrateProjectRoles.ts) idempotently converts legacy role strings (`OWNER` -> `PROJECT_OWNER`, `TEAM_MEMBER` -> `EDITOR`, `CLIENT` -> `CLIENT_REVIEWER`) in `ProjectMember` and `ProjectInvitation`.

- **Dry-run (default — safe, read-only):**
  ```bash
  cd server
  npm run db:migrate-roles
  ```
- **Apply updates (manual, approval-controlled):**
  ```bash
  cd server
  npm run db:migrate-roles -- --apply
  ```

### Production Database Safety Rules
1. Production index creation (`npm run db:indexes`) and migrations (`npm run db:migrate-roles -- --apply`) are **manual and approval-controlled**—never run them automatically against production without explicit sign-off.
2. Always run `--dry-run` first and verify counts before passing `--apply`.
3. Never run destructive `dropDatabase()`, `syncIndexes()`, or unguarded `deleteMany({})` commands against a production URI.
