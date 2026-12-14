# Architecture & Implementation Guide

## 1. Directory Structure

```text
BriefReady/
├── client/                         # React 18 + Vite + Tailwind CSS SPA (port 5180)
│   ├── public/favicon.svg          # Browser tab icon
│   ├── src/
│   │   ├── components/
│   │   │   ├── common/             # AiModelSelector, ClarificationComposerModal, MarkdownPreview,
│   │   │   │                       # ProjectWorkflowNav, RecipientPicker, ShareModal, WorkspacePanel
│   │   │   ├── layout/             # AppShell (sidebar + header), ProtectedRoute
│   │   │   ├── tour/               # SpotlightOverlay (Guided Product Tour UI)
│   │   │   ├── ui/                 # Primitives (Button, Card, Badge, Modal, SpotlightCard), Select
│   │   │   └── visuals/            # HeroScene3D (Canvas + Framer Motion 3D hero)
│   │   ├── contexts/               # AuthContext, ThemeContext, ToastContext, TourContext
│   │   ├── lib/                    # api.ts, aiModels.ts, gmail.ts, mailto.ts
│   │   ├── pages/                  # Landing, Auth, Dashboard, History, RequirementAnalysis,
│   │   │                           # ClarificationScope, FinalBrief, CollaborationHub,
│   │   │                           # ProjectCollaboration, Workspaces, WorkspaceDetail,
│   │   │                           # Settings, SharedBrief, AcceptInvite, WorkspaceInviteAccept
│   │   ├── tour/                   # tourConfig.ts (4 chapters, 12 steps)
│   │   └── __tests__/              # Vitest + React Testing Library specs
│   └── e2e/                        # Playwright E2E specs
└── server/                         # Express + TypeScript + Mongoose REST API (port 5500)
    └── src/
        ├── config/                 # env.ts (Zod-validated), db.ts (Mongoose connect)
        ├── controllers/            # auth, analysis, question, scope, brief, composer,
        │                           # contacts, share, settings, workspace, workspaces
        ├── middleware/             # auth.ts (JWT cookie/Bearer), rateLimit.ts, upload.ts, validate.ts, errorHandler.ts
        ├── models/                 # 17 Mongoose models
        ├── routes/                 # Modular Express routers mounted in app.ts
        ├── schemas/                # Zod v3 request/response schemas
        ├── scripts/                # createIndexes.ts, migrateProjectRoles.ts
        ├── services/               # collaborationAuthService, workspaceAuthService,
        │                           # documentParserService, briefSyncService, ai/*
        └── evaluation/             # ASI:One adapter & benchmark runner
```

---

## 2. Authentication & Authorization

### Authentication
- Passwords are hashed with `bcryptjs` (12 salt rounds) in [authController.ts](../server/src/controllers/authController.ts).
- Login and registration issue a signed JWT (`signToken`) both in an `httpOnly` cookie (`briefready_token`, with `sameSite: 'none'` and `secure: true` in production) and in the JSON response (`token`) for `Authorization: Bearer` fallback in [client/src/lib/api.ts](../client/src/lib/api.ts).
- [requireAuth](../server/src/middleware/auth.ts) verifies the JWT from cookie or Bearer header and attaches `req.user = { id, name, email }`.

### Two-Tier Role-Based Access Control
BriefReady enforces a strict separation between **Workspace** roles and **Project** roles:

- **Workspace Roles** ([WorkspaceMember.ts](../server/src/models/WorkspaceMember.ts)): `WORKSPACE_OWNER`, `WORKSPACE_ADMIN`, `WORKSPACE_MEMBER`.
- **Project Roles** ([ProjectMember.ts](../server/src/models/ProjectMember.ts)): `PROJECT_OWNER`, `EDITOR`, `CLIENT_REVIEWER`, `VIEWER`.

**Critical Authorization Rule** ([collaborationAuthService.ts](../server/src/services/collaborationAuthService.ts)):
> Workspace membership—including `WORKSPACE_OWNER` and `WORKSPACE_ADMIN`—**never** automatically grants access to any project inside that workspace. Project access is resolved strictly from `Analysis.userId` (`PROJECT_OWNER`) or an explicit `ProjectMember` record.

| Capability | `PROJECT_OWNER` | `EDITOR` | `CLIENT_REVIEWER` | `VIEWER` |
| :--- | :---: | :---: | :---: | :---: |
| View analysis, brief, discussion, decisions | Yes | Yes | Yes | Yes |
| Edit requirements, questions, scope & trigger AI | Yes | Yes | No | No |
| Answer clarification questions & approve/reject scope | Yes | Yes | Yes | No |
| Post discussion comments & record decisions | Yes | Yes | Yes | No |
| Manage members, invitations, access requests, delete project | Yes | No | No | No |

---

## 3. Analysis Pipeline & Three-Stage Workflow

```mermaid
flowchart TD
    IN["Text Input or PDF/DOCX/TXT Upload (<= 5 MB)"] --> PARSE["documentParserService<br/>(pdf-parse / mammoth)"]
    PARSE --> AI1["analyzeRequirements<br/>(ASI:One or Gemini + Zod + verifyEvidenceQuote)"]
    AI1 --> DEP["analyzeDependencies<br/>(Deterministic Rule Engine)"]
    AI1 --> QS["generateQuestionsAndScope<br/>(Questions + Core Scope + Optional AI Recommendations)"]
    DEP --> QS
    QS --> DB[("MongoDB: Analysis, ClarificationQuestion, ScopeItem")]
    DB --> S1["Stage 1: /analyses/:id/requirements"]
    DB --> S2["Stage 2: /analyses/:id/clarification"]
    DB --> S3["Stage 3: /analyses/:id/brief<br/>(briefSyncService)"]
```

### AI Provider & Model Selection
[modelRegistry.ts](../server/src/services/ai/modelRegistry.ts) defines four supported models:
- `asi1-mini` (**ASI:One Mini**, default)
- `asi1` (**ASI:One**)
- `asi1-ultra` (**ASI:One Ultra**)
- `gemini-3.5-flash-lite` (**Gemini**)

[geminiClient.ts](../server/src/services/ai/geminiClient.ts) routes structured JSON calls to the selected model's provider (`asi1` or `gemini`). `mock` mode is only permitted in non-production environments (`NODE_ENV !== 'production'`). Never silently falls back between providers.

### Stage 2: Clarification Composer & Gmail Handoff
- [composerController.ts](../server/src/controllers/composerController.ts) generates editable `EMAIL` drafts from selected unresolved questions (Slack output is not implemented).
- [RecipientPicker.tsx](../client/src/components/common/RecipientPicker.tsx) lets users pick from saved `ProjectContact`s, `UserRecentRecipient`s, or manual emails.
- [client/src/lib/gmail.ts](../client/src/lib/gmail.ts) opens a prefilled Gmail compose tab (`https://mail.google.com/mail/?view=cm&...`) using the user's existing browser Google session, alongside copy-to-clipboard and `mailto:` options. BriefReady does not send emails directly.

### Stage 3: Final Project Brief Synchronization
- [briefSyncService.ts](../server/src/services/briefSyncService.ts) tracks `briefSourceVersion`, `briefSyncedVersion`, `briefSourceHash`, `briefManualOverride`, and `briefSyncStatus` (`SYNCED`, `STALE`, `MANUAL_OVERRIDE`, `FAILED`).
- Manual edits in `/analyses/:id/brief` set `briefManualOverride: true` so background/automatic syncs do not overwrite user prose unless explicitly forced (`Regenerate Brief`).

---

## 4. Collaboration & Workspaces Architecture

- **Global Collaboration Hub (`/collaboration`):** [CollaborationHubPage.tsx](../client/src/pages/CollaborationHubPage.tsx) calls `GET /api/collaboration/hub` to list projects the user owns or has explicit `ProjectMember` access to (filterable by `All Projects`, `Owned by me`, `Shared with me`, `Workspace projects`) and surfaces pending `ProjectAccessRequest`s strictly for projects where the user is `PROJECT_OWNER`.
- **Project Collaboration (`/analyses/:id/collaboration`):** [ProjectCollaborationPage.tsx](../client/src/pages/ProjectCollaborationPage.tsx) provides three tabs:
  - **Access & Members:** Invite external users, grant access to workspace members, update/revoke roles, and approve/reject `ProjectAccessRequest`s.
  - **Discussion:** Chronological comment feed (`ProjectComment`).
  - **Decisions:** Append-only decision timeline (`ProjectDecision`) with `supersedesId` links.
- **Workspaces (`/workspaces`, `/workspaces/:workspaceId`):** Managed by [workspacesController.ts](../server/src/controllers/workspacesController.ts) for workspace membership, email/link invitations, join requests, and requesting access to workspace-associated projects.

---

## 5. Guided Product Tour

- Configured in [client/src/tour/tourConfig.ts](../client/src/tour/tourConfig.ts) with **4 chapters** and **12 steps** spanning `/dashboard`, `/analyses/:id/requirements`, `/analyses/:id/clarification`, `/analyses/:id/brief`, `/analyses/:id/collaboration`, `/workspaces`, and `/settings`.
- Managed by [TourContext.tsx](../client/src/contexts/TourContext.tsx) and rendered via [SpotlightOverlay.tsx](../client/src/components/tour/SpotlightOverlay.tsx).
- Progress (`hasSeen`, `status`, `currentChapter`, `currentStep`, `completedChapters`) is persisted per user in `UserSettings` via `PATCH /api/settings` and can be resumed or restarted from the header Help menu.
