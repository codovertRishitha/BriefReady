# BriefReady API Reference

Base URL: `/api` (local dev: `http://localhost:5500/api`).  
All responses use `{ success: true, data: ... }` on success or `{ success: false, error: { code, message, details? } }` on error.  
Authenticated endpoints accept either the `briefready_token` `httpOnly` cookie or `Authorization: Bearer <token>`.

---

## 1. Health

| Method & Path | Auth | Purpose |
| :--- | :--- | :--- |
| `GET /api/health` | Public | Returns `{ service: "briefready-api", status: "ok", aiProvider, timestamp }`. |

---

## 2. Authentication (`/api/auth`)

Auth endpoints (`register`, `login`) are protected by `createAuthRateLimiter` (`AUTH_RATE_LIMIT_MAX` requests per `AUTH_RATE_LIMIT_WINDOW_MS`).

| Method & Path | Auth | Request Body / Notes | Response / Errors |
| :--- | :--- | :--- | :--- |
| `POST /api/auth/register` | Public | `{ name, email, password, confirmPassword }` | `201` `{ user, settings, token }`; `409 CONFLICT` on duplicate email; `400 VALIDATION_ERROR` |
| `POST /api/auth/login` | Public | `{ email, password }` | `200` `{ user, settings, token }`; `401 UNAUTHORIZED` |
| `POST /api/auth/logout` | Public | Clears `briefready_token` cookie | `200` `{ message }` |
| `GET /api/auth/me` | Required | — | `200` `{ user, settings }`; `401 UNAUTHORIZED` |

---

## 3. Settings & Product Tour (`/api/settings`)

| Method & Path | Auth | Request Body | Response |
| :--- | :--- | :--- | :--- |
| `GET /api/settings` | Required | — | `200` `{ user, settings }` (includes `theme`, `defaultAiModel`, `tour`) |
| `PATCH /api/settings` | Required | `{ theme?, name?, defaultAiModel?, tour? }` | `200` `{ user, settings }` |

---

## 4. Analyses, Requirements, Questions, Scope, Brief & Composer (`/api/analyses`)

All `/api/analyses/*` routes require `requireAuth` and enforce project-level RBAC via `resolveAnalysisAccess`. `POST /`, `POST /upload`, and `POST /:id/clarifications/compose` are rate-limited (20 req / 15 min).

### Analyses & Requirements
| Method & Path | Permission | Request / Query | Response / Errors |
| :--- | :--- | :--- | :--- |
| `POST /api/analyses` | Authenticated | `{ projectTitle?, originalRequest, aiModel?, workspaceId? }` | `201` `{ analysis, questions, scopeItems }` |
| `POST /api/analyses/upload` | Authenticated | `multipart/form-data` (`file`: PDF/DOCX/TXT ≤ 5 MB, `projectTitle?`, `aiModel?`, `workspaceId?`) | `201` `{ analysis, questions, scopeItems }`; `400` on unsupported/image-only file |
| `GET /api/analyses` | Authenticated | Query: `search`, `status` (`DRAFT\|IN_REVIEW\|READY`), `sort` (`updated\|newest\|oldest`) | `200` `AnalysisSummary[]` (owned + explicit `ProjectMember` projects) |
| `GET /api/analyses/:id` | Any project member | — | `200` `{ analysis, questions, scopeItems, shareLinks, permissions }`; `403` if not a member |
| `PATCH /api/analyses/:id` | `PROJECT_OWNER` or `EDITOR` | `{ projectTitle?, originalRequest?, status?, summaryNotes?, finalBrief?, briefManualOverride?, ... }` | `200` updated `Analysis`; triggers brief sync when appropriate |
| `PATCH /api/analyses/:id/model` | Private: any member; Workspace: `PROJECT_OWNER` | `{ aiModel }` | `200` updated `Analysis` |
| `PATCH /api/analyses/:id/requirements/:reqId` | `PROJECT_OWNER` or `EDITOR` | `{ targetBucket?, title?, description?, ... }` | `200` updated `Analysis` |
| `POST /api/analyses/:id/duplicate` | Any project member | — | `201` cloned private `Analysis` |
| `DELETE /api/analyses/:id` | `PROJECT_OWNER` | — | `200` `{ message }` (cascades questions, scope, share links, collaboration data) |

### Clarification Questions
| Method & Path | Permission | Request | Response |
| :--- | :--- | :--- | :--- |
| `GET /api/analyses/:id/questions` | Any project member | Query: `includeDeleted=true` optional | `200` `ClarificationQuestion[]` |
| `POST /api/analyses/:id/questions` | `PROJECT_OWNER` or `EDITOR` | `{ question, category?, relatedRequirement?, whyItMatters?, priority? }` | `201` `ClarificationQuestion` |
| `PATCH /api/analyses/:id/questions` | `PROJECT_OWNER` or `EDITOR` | `{ id, question?, category?, priority?, resolved?, ... }` | `200` `ClarificationQuestion` |
| `DELETE /api/analyses/:id/questions/:questionId` | `PROJECT_OWNER` or `EDITOR` | Soft-deletes question (`deletedAt`) | `200` `{ message }` |
| `POST /api/analyses/:id/questions/:questionId/restore` | `PROJECT_OWNER` or `EDITOR` | Restores soft-deleted question | `200` `ClarificationQuestion` |
| `DELETE /api/analyses/:id/questions/:questionId/permanent` | `PROJECT_OWNER` or `EDITOR` | Permanently deletes question | `200` `{ message }` |
| `POST /api/analyses/:id/questions/:questionId/answer` | `OWNER`, `EDITOR`, or `CLIENT_REVIEWER` | `{ answer, resolved? }` | `200` `ClarificationQuestion` |

### Scope Checklist
| Method & Path | Permission | Request | Response |
| :--- | :--- | :--- | :--- |
| `GET /api/analyses/:id/scope` | Any project member | — | `200` `ScopeItem[]` |
| `POST /api/analyses/:id/scope` | `PROJECT_OWNER` or `EDITOR` | `{ title, description?, category?, priority?, isOptionalRecommendation?, selected? }` | `201` `ScopeItem` |
| `PATCH /api/analyses/:id/scope` | `OWNER`, `EDITOR`, or `CLIENT_REVIEWER` (`selected`/`approvalStatus` rules apply) | `{ id, title?, description?, selected?, isOptionalRecommendation?, ... }` | `200` `ScopeItem` |
| `PATCH /api/analyses/:id/scope/bulk` | `PROJECT_OWNER` or `EDITOR` | `{ action: "SELECT_ALL" \| "CLEAR_ALL", isOptionalRecommendation? }` | `200` `ScopeItem[]` |
| `DELETE /api/analyses/:id/scope/:itemId` | `PROJECT_OWNER` or `EDITOR` | — | `200` `{ message }` |

### Final Brief Sync & Clarification Composer
| Method & Path | Permission | Request | Response |
| :--- | :--- | :--- | :--- |
| `POST /api/analyses/:id/brief/sync` | `PROJECT_OWNER` or `EDITOR` | `{ force?: boolean }` | `200` `BriefSyncResult` |
| `POST /api/analyses/:id/clarifications/compose` | `PROJECT_OWNER` or `EDITOR` | `{ channel: "EMAIL", questionIds: string[] }` | `200` `{ channel, subject, body, aiProvider, aiModel, questionCount }` |

---

## 5. Share Links (`/api/analyses/:id/share` & `/api/shared`)

| Method & Path | Auth / Permission | Request | Response |
| :--- | :--- | :--- | :--- |
| `POST /api/analyses/:id/share` | `PROJECT_OWNER` or `EDITOR` | `{ scope: "FULL" \| "ANALYSIS" \| "QUESTIONS" \| "SCOPE", expiresInDays? }` | `201` `ShareLink` |
| `DELETE /api/analyses/:id/share/:shareId` | `PROJECT_OWNER` | — | `200` `{ message }` |
| `GET /api/shared/:token` | Public (sanitized) | — | `200` read-only brief payload (never exposes `userId` or account emails); `404` if invalid/expired |

---

## 6. Project Collaboration & Global Hub

Mounted at `/api` via [workspaceRoutes.ts](../server/src/routes/workspaceRoutes.ts) (all require `requireAuth`).

| Method & Path | Permission | Purpose |
| :--- | :--- | :--- |
| `GET /api/collaboration/hub` | Authenticated | Returns authorized `projects` (owned + shared) and `pendingAccessRequests` (owned projects only). |
| `POST /api/invitations/accept` | Authenticated | Accepts a project invitation `{ token }`. |
| `GET /api/analyses/:id/workspace` | Any project member | Returns collaboration summary (`role`, `permissions`, `owner`, `members`, `invitations`, `accessRequests`, `comments`, `decisions`). |
| `PATCH /api/analyses/:id/workspace/settings` | `PROJECT_OWNER` | Attaches or detaches a project from a workspace. |
| `POST /api/analyses/:id/workspace/members` | `PROJECT_OWNER` | Grants project access to an existing workspace member. |
| `PATCH /api/analyses/:id/workspace/members/:memberId` | `PROJECT_OWNER` | Updates a project member's role (`EDITOR`, `CLIENT_REVIEWER`, `VIEWER`). |
| `DELETE /api/analyses/:id/workspace/members/:memberId` | `PROJECT_OWNER` | Revokes a member's project access. |
| `POST /api/analyses/:id/workspace/access-requests/:requestId/review` | `PROJECT_OWNER` | `{ action: "APPROVE" \| "REJECT", role? }` on a pending `ProjectAccessRequest`. |
| `POST /api/analyses/:id/workspace/invitations` | `PROJECT_OWNER` | Creates an email/link project invitation. |
| `DELETE /api/analyses/:id/workspace/invitations/:inviteId` | `PROJECT_OWNER` | Revokes an active project invitation. |
| `POST /api/analyses/:id/workspace/comments` | `OWNER`, `EDITOR`, or `CLIENT_REVIEWER` | Adds a chronological discussion comment. |
| `PATCH /api/analyses/:id/workspace/comments/:commentId` | Comment author | Edits an existing comment. |
| `DELETE /api/analyses/:id/workspace/comments/:commentId` | Author or `PROJECT_OWNER` | Deletes a comment. |
| `POST /api/analyses/:id/workspace/decisions` | `OWNER`, `EDITOR`, or `CLIENT_REVIEWER` | Appends a `ProjectDecision` (supports `supersedesId`). |

---

## 7. Workspaces (`/api/workspaces`)

All require `requireAuth` and enforce workspace-level RBAC (`WORKSPACE_OWNER`, `WORKSPACE_ADMIN`, `WORKSPACE_MEMBER`).

| Method & Path | Purpose |
| :--- | :--- |
| `GET /api/workspaces` | Lists workspaces where the current user is a member. |
| `POST /api/workspaces` | Creates a workspace (optionally attaching private projects & sending invites). |
| `POST /api/workspaces/invitations/accept` | Accepts a workspace invitation `{ token }`. |
| `GET /api/workspaces/join/:token` / `POST /api/workspaces/join/:token` | Previews or submits a workspace join request via link token. |
| `GET /api/workspaces/:workspaceId` / `PATCH` / `DELETE` | Reads, updates, or deletes a workspace (`WORKSPACE_OWNER` for delete). |
| `POST /api/workspaces/:workspaceId/transfer-ownership` | Transfers `WORKSPACE_OWNER` to another member. |
| `PATCH` / `DELETE /api/workspaces/:workspaceId/members/:memberId` | Updates role or removes a workspace member. |
| `POST /api/workspaces/:workspaceId/invitations` / `/:inviteId/resend` / `DELETE /:inviteId` | Manages workspace email invitations. |
| `POST` / `DELETE /api/workspaces/:workspaceId/invite-link` | Generates or revokes a workspace join link. |
| `POST /api/workspaces/:workspaceId/join-requests/:requestId/review` | Approves or rejects a workspace join request. |
| `POST /api/workspaces/:workspaceId/projects/:analysisId/request-access` | Workspace member requests explicit access to a project in that workspace. |

---

## 8. Contacts & Recent Recipients

Mounted at `/api` via [contactsRoutes.ts](../server/src/routes/contactsRoutes.ts) (all require `requireAuth`).

| Method & Path | Permission | Purpose |
| :--- | :--- | :--- |
| `GET /api/contacts/recent` | Authenticated | Lists recent email recipients for the current user. |
| `POST /api/contacts/recent` | Authenticated | Records `{ recipients: [{ email, name? }] }` after Gmail/mailto handoff. |
| `GET /api/analyses/:id/contacts` | Any project member | Lists saved contacts for a project. |
| `POST /api/analyses/:id/contacts` | `PROJECT_OWNER` or `EDITOR` | Adds a `ProjectContact`. |
| `PATCH /api/analyses/:id/contacts/:contactId` | `PROJECT_OWNER` or `EDITOR` | Updates a `ProjectContact`. |
| `DELETE /api/analyses/:id/contacts/:contactId` | `PROJECT_OWNER` or `EDITOR` | Deletes a `ProjectContact`. |
