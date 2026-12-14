# BriefReady — Implementation Audit & Current-State Summary

## Current-State Summary (Updated December 14, 2026)

> **Note:** The Round 3 Phase 0 audit below is preserved for historical engineering context. Many gaps identified in that baseline have since been implemented and verified.

### Completed Implementation
- **Three-Stage Analysis Workflow:** Requirement Analysis (`/analyses/:id/requirements`), Clarification & Scope (`/analyses/:id/clarification`), and Final Project Brief (`/analyses/:id/brief`) with `briefSyncService` automatic/forced synchronization and manual override preservation.
- **Document Input:** Plain text (up to 15,000 chars) and PDF/DOCX/TXT uploads (up to 5 MB) via `documentParserService`.
- **Multi-Provider AI Selection:** `asi1-mini` (default), `asi1`, `asi1-ultra`, and `gemini-3.5-flash-lite` via `modelRegistry.ts` and `geminiClient.ts`.
- **Clarification Composer & Gmail Handoff:** Editable `EMAIL` drafts (`composerService.ts`), project/recent recipient selection (`contactsController.ts`), and prefilled Gmail web compose handoff (`gmail.ts` / `mailto.ts`).
- **Workspaces & Project Collaboration:** 17 Mongoose models supporting two-tier RBAC (`WORKSPACE_OWNER`, `WORKSPACE_ADMIN`, `WORKSPACE_MEMBER` vs. `PROJECT_OWNER`, `EDITOR`, `CLIENT_REVIEWER`, `VIEWER`), `/workspaces`, `/analyses/:id/collaboration`, and the global Collaboration Hub at `/collaboration` (`GET /api/collaboration/hub`).
- **Guided Product Tour:** 4 chapters, 12 steps (`tourConfig.ts`), persisted per user in `UserSettings`.
- **Testing, Linting & CI:** Vitest unit & integration suites (`server/tests/*`, `client/src/__tests__/*`), Playwright E2E (`client/e2e/*`), ESLint configs, and `.github/workflows/ci.yml`.

### Current Behavior & Corrections to Historical Notes
- **AI Providers:** BriefReady is no longer Gemini-only; `AI_PROVIDER` defaults to `asi1` (`asi1-mini`), with `gemini` (`gemini-3.5-flash-lite`) supported alongside it. `AI_PROVIDER=mock` is explicitly blocked when `NODE_ENV=production`.
- **Input Formats:** Image upload / OCR is **not** part of the requirement-analysis flow (PDF, DOCX, TXT, and plain text only).
- **Clarification Channels:** Slack output was removed; the Clarification Composer generates `EMAIL` drafts only and hands off to Gmail web compose or `mailto:` without sending emails directly.

### Known Limitations & Deferred Work
- **Dependency Advisories:** `mongodb@6.20.0` (via `mongoose@8.24.12`) and `zod@3.25.76` carry upstream advisories whose fixes require major-version upgrades (`mongoose@9.x`, `zod@4.x`), deferred pending explicit approval.
- **Deferred Future Work:** Direct email delivery (SMTP/OAuth), PDF/DOCX brief export, and OCR for scanned PDFs.

### Recent Verification Evidence
- Milestone B (`9df593f`): `server` `tsc` build passed, `collaborationHub.integration.test.ts` (2/2 passed), `client` `CollaborationHubPage.test.tsx` (2/2 passed), and `client` `tsc -b && vite build` passed.
- Milestone C: Fresh `npm audit --omit=dev` and full `npm audit` verified across `server/` and `client/`, plus production config and `createIndexes()` safety review.

---

# [Historical — Phase 0 Audit Baseline]
# BriefReady — Round 3 Repository Audit & Implementation Plan

**Audit Date:** December 11, 2026  
**Repository:** `D:\BriefsReady\BriefReady`  
**Branch:** `kavish` (tracking `origin/kavish` at `f38ad33`; `main` / `origin/main` at `8e0d973`)  
**Remotes:** `origin` (`https://github.com/kavishsivak/BriefReady.git`), `upstream` (`https://github.com/codovertRishitha/BriefReady.git`)  
**Phase:** Phase 0 — Audit & Planning (No implementation changes made)

> **Note on Pre-Existing Working Tree State:** Prior to this audit, `docs/IMPLEMENTATION_AUDIT.md` was already modified in the working tree (cleared to 0 bytes relative to `HEAD` commit `f38ad33`). Per project instructions, all verified findings from the repository and Round 2 baseline are preserved and expanded into this authoritative Round 3 audit.

---

## 1. Executive Summary

BriefReady is a full-stack TypeScript application (`client/` React 18 + Vite + Tailwind CSS; `server/` Express + Mongoose + `@google/genai`) that transforms informal client requests into structured requirement analyses, deterministic dependency impact maps, prioritized clarification questions, two-column scope checklists, and editable/shareable Markdown briefs.

### Verified Baseline Strengths
- **Coherent MVP Architecture:** Real MongoDB persistence across 6 Mongoose models (`User`, `UserSettings`, `Analysis`, `ClarificationQuestion`, `ScopeItem`, `ShareLink`), Zod validation on API inputs and Gemini JSON outputs, JWT + HTTP-only cookie authentication, and scoped/expiring/revocable read-only share links.
- **Anti-Hallucination Guardrails:** `verifyEvidenceQuote()` (`server/src/services/ai/requirementAnalysisService.ts`) checks AI-quoted evidence against the original request; `questionsAndScopeService.ts` enforces `selected: false` and `isOptionalRecommendation: true` on optional AI suggestions.
- **Prompt Injection Defense:** Client requests are wrapped in `<CLIENT_REQUEST>...</CLIENT_REQUEST>` tags with explicit system instructions to treat them as untrusted data.

### Critical Gaps & Round 3 Readiness Findings
1. **Zero Automated Tests, Linting, or CI:** Neither `client/` nor `server/` has test runners, test files, ESLint config, or `.github/workflows/`.
2. **Broken Offline/Mock Mode & Outdated `.env.example`:** `server/.env.example` still claims leaving `GEMINI_API_KEY` blank activates a built-in mock analyzer, but `geminiClient.ts` throws `503 AI_NOT_CONFIGURED`.
3. **Local Build Blocked Without Install:** `client/node_modules` and `server/node_modules` are absent, and Docker Desktop daemon is not currently running locally (`//./pipe/dockerDesktopLinuxEngine` unavailable).
4. **No Brief Auto-Sync:** Editing requirements, questions, or scope items updates MongoDB, but `analysis.finalBrief` is only updated when the user manually clicks "Regenerate Brief" + "Save Brief" in `ClarificationScopePage.tsx`.
5. **No Individual Requirement Editing/Reclassification:** `RequirementAnalysisPage.tsx` renders requirement cards read-only; only `projectTitle` and `status` are editable in the UI even though `updateAnalysisSchema` accepts requirement arrays.
6. **Limited Dependency Engine:** `dependencyAnalysisService.ts` is hardcoded to 8 regex/keyword rules.
7. **No Email Provider, File Upload, or Multi-User Collaboration:** No `nodemailer`/Resend/Postmark, no `multer`/PDF/DOCX parsing, and all analyses are strictly single-owner (`analysis.userId === req.user.id`).

---

## 2. Actual Technology Stack & Version Inventory

### Root & Tooling
- **Node.js (observed):** `v24.18.0`
- **npm (observed):** `11.16.0` (Note: `npm.ps1` is blocked by Windows PowerShell ExecutionPolicy; `npm.cmd` works)
- **Docker CLI (observed):** `29.9.3` (daemon currently stopped)

### Frontend (`client/package.json` & `client/package-lock.json`)
| Package | Declared / Resolved | Purpose |
|---|---|---|
| `react`, `react-dom` | `^18.3.1` | UI framework |
| `react-router-dom` | `^7.1.1` | Client-side routing (`BrowserRouter`) |
| `typescript` | `^5.7.2` | Strict type checking (`noEmit: true`) |
| `vite` | `7.3.8` (resolved via lockfile; not directly in `devDependencies`) | Dev server (port `5180`) & bundler |
| `@vitejs/plugin-react` | `^4.3.4` | React Fast Refresh & JSX |
| `tailwindcss` | `^3.4.17` | Utility CSS (`postcss` `^8.4.49`, `autoprefixer` `^10.4.20`) |
| `framer-motion` | `^11.15.0` | Animations |
| `lucide-react` | `^0.469.0` | Icons |
| `zod` | `^3.24.1` | Auth form validation |
| `rollup` (override) | `npm:@rollup/wasm-node@^4.70.0` | Vercel Linux Rollup native-binary workaround |

### Backend (`server/package.json` & `server/package-lock.json`)
| Package | Declared / Resolved | Purpose |
|---|---|---|
| `express` | `^4.21.2` | HTTP API server (`app.set('trust proxy', 1)`) |
| `typescript` | `^5.7.2` | Compiles to `dist/` (`module: CommonJS`) |
| `tsx` | `^4.19.2` | Dev watch runner (`tsx watch src/server.ts`) |
| `mongoose` | `^8.9.5` | MongoDB ODM |
| `@google/genai` | `^3.7.0` | Gemini SDK (default model `gemini-3.5-flash-lite`) |
| `zod` | `^3.24.1` | Env, request body, and AI JSON validation |
| `jsonwebtoken` | `^9.0.2` | JWT signing/verification |
| `bcryptjs` | `^2.4.3` | Password hashing (cost factor 12) |
| `cookie-parser` | `^1.4.7` | Parses `briefready_token` cookie |
| `cors` | `^2.8.5` | Origin allowlist with `credentials: true` |
| `helmet` | `^8.0.0` | Security headers |
| `dotenv` | `^16.4.7` | Loads `.env` |

---

## 3. Architecture Overview & Execution Flows

```mermaid
flowchart LR
    U["Browser (React 18 + Vite)"] -->|"/api/* (Cookie + Bearer fallback)"| API["Express API (server/src/app.ts)"]
    API -->|"1. Extract & Classify"| AI1["analyzeRequirements() + verifyEvidenceQuote()"]
    AI1 -->|"2. Deterministic Rules"| DEP["analyzeDependencies() (8 rules)"]
    DEP -->|"3. Questions, Scope & Brief"| AI2["generateQuestionsAndScope()"]
    AI2 --> DB[("MongoDB (6 Collections)")]
    API -->|"GET /api/shared/:token"| PUB["SharedBriefPage (Read-Only)"]
```

### Core Execution Flows
1. **Analysis Creation (`POST /api/analyses` — `analysisController.ts:createAnalysis`):**
   - Protected by `requireAuth` and `aiAnalysisRateLimit` (20 requests / 15 min per user, bypassed when `NODE_ENV === 'test'`).
   - Uses an in-memory `Set<string>` (`inFlightAnalyses`) to prevent concurrent analyses per user.
   - Executes 3 sequential steps: `analyzeRequirements()` (Gemini call 1) → `analyzeDependencies()` (deterministic) → `generateQuestionsAndScope()` (Gemini call 2).
   - Persists `Analysis`, `ClarificationQuestion[]`, and `ScopeItem[]` in MongoDB (non-transactional sequential writes).
2. **Authentication (`authController.ts`, `middleware/auth.ts`, `lib/api.ts`, `AuthContext.tsx`):**
   - `register` / `login` issue a JWT signed with `JWT_SECRET` (`JWT_EXPIRES_IN` defaults to `'never'`), set an `httpOnly` cookie `briefready_token`, and also return `token` in the JSON body.
   - Frontend stores `token` in `localStorage` (`briefready_token_fallback`) and sends both `credentials: 'include'` and `Authorization: Bearer <token>`.
3. **Read-Only Sharing (`shareController.ts`, `SharedBriefPage.tsx`):**
   - `POST /api/analyses/:id/share` creates a 24-byte `base64url` token scoped to `FULL | ANALYSIS | QUESTIONS | SCOPE` with optional `expiresInDays` (1–90; UI hardcodes 14 days).
   - `GET /api/shared/:token` returns sanitized analysis data without `userId` or account fields.

---

## 4. Existing Features & Implementation Status

| Feature | Status | Evidence | Notes |
|---|---|---|---|
| Informal text input (10–15,000 chars) + example | **Implemented** | `DashboardPage.tsx`, `analysisSchemas.ts` | Text-only; no file upload |
| Requirement extraction & classification | **Implemented** | `requirementAnalysisService.ts`, `RequirementAnalysisPage.tsx` | Read-only in UI after creation |
| Evidence quote verification | **Implemented** | `verifyEvidenceQuote()` (`requirementAnalysisService.ts:121-135`) | Exact substring or ≥80% bag-of-words overlap |
| Ambiguities, assumptions, contradictions | **Implemented** | `requirementAnalysisService.ts`, `Analysis.ts` | Contradictions merged into `ambiguityAnalysis` |
| Deterministic dependency analysis | **Implemented** | `dependencyAnalysisService.ts` | Limited to 8 hardcoded keyword rules |
| Clarification questions + soft-delete/restore | **Implemented** | `questionController.ts`, `ClarificationScopePage.tsx` | Inline edit, priority, resolved toggle, Active/Deleted tabs |
| Two-column scope checklist | **Implemented** | `scopeController.ts`, `ClarificationScopePage.tsx` | Core vs. Optional; bulk select/clear; promote optional |
| Editable project brief & `.md` export | **Implemented (Manual Sync)** | `ClarificationScopePage.tsx:73-116, 1072` | Requires manual "Regenerate Brief" + "Save Brief" |
| History search, filter, sort, duplicate, delete | **Implemented** | `HistoryPage.tsx`, `analysisController.ts` | Cascade deletes questions, scope, share links |
| Scoped, expiring, revocable share links | **Implemented** | `ShareModal.tsx`, `SharedBriefPage.tsx`, `shareController.ts` | Strictly read-only |
| User settings & theme persistence | **Implemented** | `SettingsPage.tsx`, `settingsController.ts` | Name + `light`/`dark`/`system` theme |

---

## 5. Round 2 Limitations & Known Defects

1. **`server/.env.example` Mismatch:** Comments state leaving `GEMINI_API_KEY` blank activates a built-in mock analyzer, but `geminiClient.ts:12-20` throws `503 AI_NOT_CONFIGURED`.
2. **Dead Legacy AI Modules:** `server/src/services/ai/clarificationService.ts` and `scopeSuggestionService.ts` are exported from `index.ts` but unused anywhere.
3. **Unused Schema/Model Fields:** `updateScopeItemSchema` (`analysisSchemas.ts:68`) accepts `resolved: z.boolean().optional()` which does not exist on `ScopeItem`; `Analysis.summaryNotes` is stored/editable in API but not exposed in UI.
4. **No Auth Rate Limiting:** `authRoutes.ts` has no rate limiter on `/login` or `/register` (unlike `/api/analyses`).
5. **Dual Token Persistence Risk:** Returning JWT in JSON and storing it in `localStorage` (`briefready_token_fallback`) weakens XSS protection compared to pure HTTP-only cookies, though it was added as a cross-origin fallback.
6. **Non-Transactional Multi-Document Writes:** `createAnalysis` and `deleteAnalysis` perform separate Mongoose calls without sessions/transactions; partial failures can leave orphaned child documents.
7. **Unvalidated Requirement Array Patches:** `updateAnalysisSchema` (`analysisSchemas.ts:18-23`) uses `z.array(z.any())` for requirement arrays, lacking item-level validation.
8. **95-Second Client Timeout:** `client/src/lib/api.ts:35` aborts requests after 95s; cold-starting Render + 2 sequential Gemini calls can approach this limit.
9. **Brief Drift:** Changes to questions, scope, or requirements do not automatically update `analysis.finalBrief` or sync across `RequirementAnalysisPage` and `ClarificationScopePage`.

---

## 6. Round 3 Requirement-to-Code Mapping

| Round 3 Requirement | Current Code Touchpoints | Required Changes |
|---|---|---|
| **1. Auto-sync/regenerate final brief** | `ClarificationScopePage.tsx` (`buildBriefMarkdown`, `handleSaveBrief`), `analysisController.ts`, `questionController.ts`, `scopeController.ts` | Extract deterministic brief builder on backend (and/or shared formatter); auto-regenerate `finalBrief` on requirement/question/scope mutations unless user has locked manual edits (track `briefManualOverride` or `lastAutoSyncedAt`). |
| **2. Edit & reclassify individual requirements** | `RequirementAnalysisPage.tsx`, `analysisSchemas.ts` (`z.array(z.any())`), `analysisController.ts:updateAnalysis` | Replace `z.array(z.any())` with strict Zod item schemas; add UI inline edit + reclassification controls (e.g., Unclear ↔ Confirmed, Missing → Confirmed/Unclear) with re-verification of evidence. |
| **3. Expand dependency analysis** | `server/src/services/ai/dependencyAnalysisService.ts` | Expand beyond 8 static regex rules to a **hybrid engine**: expanded deterministic rule catalog (15–20+ domain/integration/compliance/realtime/media/search/notification rules) + optional AI-assisted dependency enrichment in non-mock mode, clearly tagged with `ruleBasis`. |
| **4. Setup & usable offline/mock mode** | `server/src/services/ai/geminiClient.ts`, `requirementAnalysisService.ts`, `questionsAndScopeService.ts`, `server/src/config/env.ts`, `server/.env.example` | Add `AI_MODE=auto|gemini|mock` (or automatic deterministic mock fallback when `GEMINI_API_KEY` is empty in `development`/`test`). Mock must produce realistic, input-aware `RequirementAnalysisResult` & `QuestionsAndScopeResult` passing all Zod schemas and `verifyEvidenceQuote()`. |
| **5. Client-Ready Clarification Composer** | New service/controller/route + UI in `ClarificationScopePage.tsx` | Generate context-aware Email (subject + body) and Slack drafts from unresolved questions. Support editing before copy/send. Email sending is optional/deferred unless a free/approved provider is configured (none exists today). |
| **6. Multi-Format Project Input (PDF, DOCX, TXT)** | `DashboardPage.tsx`, `analysisRoutes.ts`, `analysisController.ts`, new `documentParserService.ts` | Add `multer` (memory storage, strict size/MIME/magic-byte limits) + `pdf-parse` (or `pdfjs-dist`) + `mammoth` + UTF-8 `.txt` reader; extract text, normalize whitespace, enforce 15,000-char limit (or configurable cap), and feed into `createAnalysis`. |
| **7. Interactive Shared Project Workspace** | New `ProjectMember`, `ProjectInvite`, `ProjectComment`, `ScopeProposal` / `DecisionLog` models; RBAC middleware; `Analysis` membership queries | Add invitation + account-based workspace membership (`OWNER`, `TEAM_MEMBER`, `CLIENT`), backend RBAC enforcement on every endpoint, clarification answers, comments, scope proposals/approvals, and decision tracking. Keep `/api/shared/:token` strictly separate and read-only. |

*(Excluded/Deferred: Multilingual responses, BYOK Gemini keys, standalone image OCR, production DB migrations.)*

---

## 7. Frontend & Backend Architecture Gaps

- **Frontend:**
  - Monolithic page components: `ClarificationScopePage.tsx` is 1,255 lines and `RequirementAnalysisPage.tsx` is 614 lines; state, API calls, and Markdown generation are tightly coupled inside page components.
  - No shared data-fetching cache or polling/sync layer (e.g., React Query or lightweight polling hook) for collaborative updates.
  - No file-upload dropzone or progress/validation UX.
- **Backend:**
  - Ownership checks (`verifyAnalysisOwnership` / `getOwnedAnalysisOrThrow`) are duplicated across `analysisController.ts`, `questionController.ts`, and `scopeController.ts` and hardcode `analysis.userId === userId`. These must be centralized into a **Workspace Authorization Service/Middleware** supporting `OWNER | TEAM_MEMBER | CLIENT` capabilities.
  - `inFlightAnalyses` is an in-memory `Set<string>` (single-instance only; fine for single Render dyno, not multi-instance).
  - Rate limiter (`rateLimit.ts`) is in-memory and not applied to `/api/auth/*`.

---

## 8. Database & Data-Model Implications

- **Current Collections (6):** `users`, `usersettings`, `analyses`, `clarificationquestions`, `scopeitems`, `sharelinks`.
- **Schema Design Observations:**
  - `Analysis` stores `confirmedRequirements`, `unclearRequirements`, `missingInformation`, `ambiguityAnalysis`, `assumptionAnalysis`, and `dependencyAnalysis` as `Schema.Types.Mixed` arrays. This makes item-level editing straightforward without extra joins, provided Zod validates item structure on `PATCH`.
  - `ClarificationQuestion` and `ScopeItem` are separate collections indexed by `analysisId`.
- **Round 3 Additions (Additive Only — No Production Migrations):**
  - `Analysis`: add optional `briefManualOverride?: boolean`, `briefLastSyncedAt?: Date`, `inputSourceType?: 'TEXT' | 'PDF' | 'DOCX' | 'TXT'`, `inputFileName?: string`.
  - `ClarificationQuestion`: add optional `answer?: string`, `answeredBy?: ObjectId`, `answeredAt?: Date` for workspace collaboration.
  - New collections: `ProjectMember`, `ProjectInvitation`, `ProjectComment`, `DecisionLog` (and optional `ScopeProposal` or status fields on `ScopeItem`).
  - **Environment Separation:**
    - **Local Dev:** Docker MongoDB (`mongodb://localhost:27017/briefready`).
    - **CI:** Ephemeral `mongo:7` (or `mongo:8`) service container per GitHub Actions job.
    - **Staging:** Separate MongoDB Atlas free M0 database/cluster (recommended over self-hosted Docker DB on Render because Render free/starter disks are ephemeral and Render has no built-in managed MongoDB).
    - **Production:** Existing deployed Atlas database — strictly untouched.

---

## 9. Authentication, Authorization & Security Findings

1. **Auth Cookies Cross-Origin:** `authController.ts:15-21` sets `sameSite: env.NODE_ENV === 'production' ? 'none' : 'lax'` and `secure: env.NODE_ENV === 'production'`. This is required for Vercel (`*.vercel.app`) → Render (`*.onrender.com`) cross-site cookies, **provided** `NODE_ENV=production` and HTTPS are used.
2. **`localStorage` Token Fallback:** `AuthContext.tsx:35` stores `briefready_token_fallback` in `localStorage`. In `NODE_ENV=production`, cookies work if `SameSite=None; Secure`; keeping `Bearer` fallback helps browsers that block third-party cookies (e.g., Safari ITP), but increases XSS blast radius. Document this tradeoff and ensure strict input sanitization/CSP.
3. **Missing Auth Rate Limiting:** `/api/auth/login` and `/api/auth/register` have no brute-force rate limit. Add `authRateLimit` in Phase 1/2.
4. **Secret Scan Result:** `git grep` across tracked files found **no** exposed API keys, `mongodb+srv://` credentials, or tokens (only a placeholder example URI in `DEPLOYMENT.md:6`).
5. **JWT Expiry:** `JWT_EXPIRES_IN="never"` is the default in `.env.example` and `render.yaml`. For production/staging security, consider finite expiry (e.g. `7d`) with user approval, while keeping existing default behavior documented.

---

## 10. Testing Infrastructure & Baseline Results

### Baseline Verification Results (Run December 11, 2026)
| Check | Command | Outcome | Details |
|---|---|---|---|
| Node.js & npm | `node -v; npm.cmd -v` | **Passed** | Node `v24.18.0`, npm `11.16.0` |
| Docker daemon | `docker --version; docker info` | **Blocked / Stopped** | CLI `29.9.3` installed; daemon pipe not running |
| Secret scan | `git grep -n -E "..."` | **Passed** | No real secrets in tracked files |
| Server build | `cd server && npm.cmd run build` | **Blocked (Exit 1)** | `'tsc' is not recognized` (`server/node_modules` missing) |
| Client build | `cd client && npm.cmd run build` | **Blocked (Exit 1)** | `'tsc' is not recognized` (`client/node_modules` missing) |
| Lint / Unit / E2E | — | **Not Configured** | No `lint` or `test` scripts in `client/` or `server/` |

### Compatibility & Tooling Assessment (for Phase 1)
- **Vitest:** Client uses `vite@7.3.8` (`client/package-lock.json`) and React `18.3.1`. Choose **Vitest 3.x/4.x** compatible with Vite 7 (verify peerDependencies at install time) for both `server/` and `client/`.
- **React Testing Library & `user-event`:** Use `@testing-library/react` (`^16.x` for React 18), `@testing-library/jest-dom`, `@testing-library/user-event`, and `jsdom`.
- **Supertest:** Compatible with Express `^4.21.2` (`supertest` + `@types/supertest`).
- **Playwright:** `@playwright/test` works cleanly with Node 24 and Vite 7.
- **GitHub Actions + MongoDB Service Container:** Standard `services: mongodb: image: mongo:7` on `ubuntu-latest` works out of the box for backend integration tests.

---

## 11. Gemini Mock / Offline-Mode Requirements

- **Current State:** `geminiClient.ts` throws `503 AI_NOT_CONFIGURED` when `GEMINI_API_KEY` is empty.
- **Required Design (Phase 2):**
  - Add `AI_MODE` env var (`auto` | `gemini` | `mock`, default `auto`).
  - In `mock` mode (or `auto` when `GEMINI_API_KEY` is empty in `development`/`test` — never silently mock in `production` unless `AI_MODE=mock` is explicitly set):
    - `analyzeRequirements()` returns deterministic, input-derived `ConfirmedRequirement[]`, `UnclearRequirement[]`, `MissingInformationItem[]`, `AmbiguityItem[]` using verbatim substrings from `originalRequest` so `verifyEvidenceQuote()` passes.
    - `generateQuestionsAndScope()` returns deterministic questions, core scope items, optional recommendations (`selected: false`), and a structured `finalBrief`.
  - Add a response indicator/metadata (or server log) so developers and staging testers know when mock mode is active.

---

## 12. Upload & Document-Processing Recommendations (Phase 4)

- **Supported Formats:** `.pdf`, `.docx`, `.txt`.
- **Libraries:**
  - `multer` (with `memoryStorage()`, avoiding temp-file leaks on Render's ephemeral filesystem).
  - `pdf-parse` (or `pdfjs-dist`) for text-based PDFs.
  - `mammoth` (`extractRawText`) for `.docx`.
  - Native `Buffer.toString('utf8')` with BOM stripping for `.txt`.
- **Security & Validation:**
  - Max file size: **5 MB** per upload (well under Render limits and fast in memory).
  - Validate both file extension, MIME type, and **magic bytes** (`%PDF-` for PDF, `PK\x03\x04` for DOCX, UTF-8 validity/null-byte rejection for TXT).
  - Handle encrypted/corrupted/empty/scanned-image PDFs gracefully with clear `400`/`422` errors (no OCR in Round 3).
  - Enforce extracted text length (min 10 chars, max 15,000 chars — truncate with warning or reject cleanly).

---

## 13. Shared Workspace Data Model & Permission Implications (Phase 5)

### Permission Matrix Feasibility
| Capability | Owner | Team Member | Client | Backend Enforcement |
|---|---|---|---|---|
| Invite / revoke members | Yes | No | No | `requireWorkspaceRole(['OWNER'])` |
| Edit requirements | Yes | Yes | No | `requireWorkspaceRole(['OWNER', 'TEAM_MEMBER'])` |
| Answer clarification questions | Yes | Yes | Yes | `requireWorkspaceRole(['OWNER', 'TEAM_MEMBER', 'CLIENT'])` |
| Comment / discuss | Yes | Yes | Yes | `requireWorkspaceRole(['OWNER', 'TEAM_MEMBER', 'CLIENT'])` |
| Propose scope changes | Yes | Yes | Yes | `requireWorkspaceRole(['OWNER', 'TEAM_MEMBER', 'CLIENT'])` |
| Review / approve scope | Yes | No | Yes | `requireWorkspaceRole(['OWNER', 'CLIENT'])` |
| Final project control (delete, status `READY`, brief lock) | Yes | No | No | `requireWorkspaceRole(['OWNER'])` |

### Real-Time / Sync Architecture Recommendation
- **Recommendation: Adaptive Short-Polling (10–15s interval when tab is visible) + Optimistic/Refetch-on-Focus.**
- **Rationale:** Render's free/starter Web Services spin down on inactivity and have connection/proxy constraints; WebSockets add stateful connection management and reconnection complexity without clear necessity for asynchronous brief collaboration. Polling is stateless, works identically across Vercel + Render + CI, and can be upgraded to SSE later if needed.
- **Preservation of Read-Only Share Links:** `/api/shared/:token` (`ShareLink` model + `SharedBriefPage.tsx`) remains 100% separate, unauthenticated, and read-only.

---

## 14. Email Provider Findings (Phase 3)

- **Current State:** **No email provider or notification dependency exists** in `server/package.json` or `server/src/`.
- **Recommendation:**
  - Build the **Client-Ready Clarification Composer** with full **Email (Subject + Body) and Slack draft generation**, inline editing, and one-click **Copy** + **`mailto:`** fallback.
  - Do **not** introduce a paid email provider or SMTP credentials in Round 3 unless the user explicitly approves a free-tier provider (e.g., Resend free tier or Nodemailer SMTP) in Phase 3.

---

## 15. Deployment & Preview/Staging Recommendations

- **Current Config:**
  - `render.yaml`: Web Service `briefready-api`, `rootDir: server`, `buildCommand: npm install && npm run build`, `startCommand: npm start`, `healthCheckPath: /api/health`.
  - `client/vercel.json`: SPA rewrite `/(.*) -> /index.html`.
  - `client/.env.production`: Hardcodes `VITE_API_URL=https://briefready-1-qfpi.onrender.com` (and `api.ts:21` also hardcodes it as fallback!).
- **Key Findings & Recommendations:**
  1. **Vercel Previews vs. Render Staging:** Route all Vercel preview deployments to **one dedicated Render staging backend** (`briefready-api-staging`) by setting `VITE_API_URL` for the **Preview** environment in Vercel (and removing/overriding the hardcoded production URL in `.env.production` for previews).
  2. **CORS for Preview URLs:** `app.ts` currently uses exact string matching on `CLIENT_URL`. Add an optional `CLIENT_URL_PATTERN` (or preview-origin allowlist suffix, e.g., `^https://briefready-.*-kavish.*\.vercel\.app$`) in staging so dynamic Vercel preview URLs are not blocked by CORS.
  3. **Cross-Environment Auth:** Keep staging and production on separate domains with separate `JWT_SECRET` values so cookies never collide.
  4. **Staging Deployment Trigger:** Recommend manual or `kavish`-branch auto-deploy on Render staging, completely separate from production (`main`).
  5. **Staging Verification:** Automated smoke checks (`/api/health`, auth, mock/staging analysis) after preview readiness + manual multi-user workspace checklist.

---

## 16. CI/CD & Branch Protection Recommendations

- **Current State:** No `.github/workflows/` directory exists.
- **Recommended GitHub Actions Workflows (Phase 1):**
  - **`ci.yml` (runs on push to `kavish` and PRs to `main`):**
    1. `server`: `npm ci`, lint, `tsc --noEmit` / `npm run build`, unit + Supertest integration tests against `mongo:7` service container (`AI_MODE=mock`).
    2. `client`: `npm ci`, lint, `tsc -b`, unit/component tests (Vitest + RTL), `npm run build`.
    3. `e2e` (smoke on `kavish` push; full Playwright suite on PR to `main`): starts MongoDB service + backend (`AI_MODE=mock`) + frontend preview and runs Playwright.
  - **No Auto-Deploy from CI:** CI is verification-only.
- **Recommended Branch Protection (`main` on `upstream`):** Require PR + passing `ci.yml` status checks before merge.

---

## 17. Environment-Variable Inventory (Names & Descriptions Only)

### Server (`server/.env.example`)
| Variable | Required | Description |
|---|---|---|
| `PORT` | No (default `5500`) | HTTP listen port |
| `MONGODB_URI` | Yes | MongoDB connection string (local Docker, CI container, or Atlas) |
| `JWT_SECRET` | Yes (min 8 chars) | Secret key for signing/verifying JWTs |
| `JWT_EXPIRES_IN` | No (default `never`) | Token lifetime (e.g., `7d` or `never`) |
| `CLIENT_URL` | No | Comma-separated allowed CORS origins |
| `NODE_ENV` | No (default `development`) | `development`, `production`, or `test` |
| `GEMINI_API_KEY` | Conditional | Google Gemini API key (required only when `AI_MODE=gemini`, or `auto` in production) |
| `GEMINI_MODEL` | No (default `gemini-3.5-flash-lite`) | Gemini model ID |
| `AI_MODE` *(Proposed R3)* | No (default `auto`) | `auto` \| `gemini` \| `mock` for offline/CI execution |
| `CLIENT_URL_PATTERN` *(Proposed R3)* | No | Optional regex for Vercel preview CORS origins in staging |

### Client (`client/.env.example`)
| Variable | Required | Description |
|---|---|---|
| `VITE_API_URL` | Conditional | Backend base URL without trailing `/api` (empty uses Vite `/api` proxy in dev) |

---

## 18. Risks, Dependencies, Blockers & Unresolved Decisions

1. **Blocker (Local Env):** `node_modules` not installed and Docker Desktop daemon not running locally — must be started/installed in Phase 1 before running local tests.
2. **Risk (Vercel `.env.production` Override):** `client/.env.production` currently points to production Render (`https://briefready-1-qfpi.onrender.com`). Vercel preview builds (`vite build`) read `.env.production` unless overridden by Vercel Preview env vars, which could accidentally send preview traffic to production!
3. **Risk (Vite 7 + Vitest Compatibility):** `client/package-lock.json` uses `vite@7.3.8`; test dependencies must be chosen to match Vite 7.
4. **Risk (Non-Transactional Saves):** Partial failures in `createAnalysis` / `deleteAnalysis` can leave orphaned records.
5. **Risk (Unauthenticated Read-Only vs. Authenticated Workspace Confusion):** Clear UI separation needed between `/shared/:token` and `/workspaces/:id` (or `/analyses/:id`).

---

## 19. Recommended Phased Implementation Sequence

| Phase | Scope | Dependencies | Key Acceptance Criteria |
|---|---|---|---|
| **Phase 0 (Current)** | Repository audit & Round 3 plan | None | `docs/IMPLEMENTATION_AUDIT.md` updated & committed on `kavish`. |
| **Phase 1** | Testing & Reliability Foundation: install deps, ESLint, Vitest (client & server), RTL, Supertest, Playwright, GitHub Actions CI + MongoDB container, local Docker Compose for MongoDB, auth rate limiting | Phase 0 approval | `npm test`, `npm run lint`, `npm run build` pass locally and in GitHub Actions with `mongo:7` and no live Gemini calls. |
| **Phase 2** | 4 Existing Improvements: (1) `AI_MODE=mock` + updated `.env.example`, (2) requirement inline edit/reclassify + strict Zod schemas, (3) auto-sync/regenerate `finalBrief`, (4) expanded hybrid dependency engine | Phase 1 | App runs end-to-end offline in mock mode; requirement edits update brief & pass unit/integration/E2E tests. |
| **Phase 3** | Client-Ready Clarification Composer: Email & Slack draft generator from unresolved questions, editable preview, copy & `mailto:` | Phase 2 | Drafts generated accurately from unresolved questions; editable & copyable; covered by unit + E2E tests. |
| **Phase 4** | Multi-Format Project Input: PDF, DOCX, TXT upload (`multer`, `pdf-parse`, `mammoth`), magic-byte/size validation, memory cleanup | Phase 2 | Valid PDF/DOCX/TXT files extract text into analysis; malformed/oversized files rejected cleanly with 4xx errors. |
| **Phase 5** | Interactive Shared Project Workspace: Invitations, `OWNER`/`TEAM_MEMBER`/`CLIENT` RBAC middleware, clarification answers, comments, scope proposals/approvals, decision log, polling sync | Phases 1–4 | Backend enforces all role permissions (verified by Supertest); read-only `/shared/:token` remains untouched and functional. |
| **Phase 6** | Full Regression, Security Review, Docs & Staging Readiness: Full Playwright E2E, security audit, staging verification checklist, PR prep | Phase 5 | All CI checks green; staging verified via hybrid smoke + manual checklist; ready for PR to `upstream/main`. |

---

## 20. Explicit Decisions Requiring User Approval

1. **Staging Database Choice:** Approve creating a **separate MongoDB Atlas free M0 database** for staging (recommended over Docker-on-Render due to persistence and Render compatibility).
2. **Vercel & Render Staging Setup:** Approve configuring a dedicated **Render staging service** (`briefready-api-staging`) and setting **Vercel Preview `VITE_API_URL`** to point to staging (preventing previews from hitting production).
3. **Email Sending Scope (Phase 3):** Confirm whether **Copy + `mailto:`** is sufficient for Email drafts in Round 3, or if you want to configure a free-tier email provider (e.g., Resend) in Render staging.
4. **JWT Expiration Policy:** Confirm whether to keep `JWT_EXPIRES_IN="never"` or switch staging/production to a finite lifetime (e.g., `7d`).
5. **Phase 1 Authorization:** Approve proceeding to **Phase 1** (installing `node_modules`, adding Vitest/RTL/Supertest/Playwright/ESLint, creating `docker-compose.yml` for local MongoDB, and adding `.github/workflows/ci.yml`).


---

## 21. Phase 1 Completion & Verification

**Completed Date:** December 12, 2026  
**Branch:** `kavish` (local commits only; nothing pushed to `origin` or `upstream`)

### Implemented Changes
1. **Dependencies & Tooling:** Installed `server/` and `client/` lockfile dependencies; added ESLint 9 flat configs (`server/eslint.config.mjs`, `client/eslint.config.mjs`), `lint`, and `typecheck` scripts.
2. **Local MongoDB Compose:** Added `docker-compose.yml` pinned to `mongo:8.0`, bound to `127.0.0.1:27017`, with named volume `briefready_mongo_data` and `mongosh` healthcheck.
3. **Automated Tests:**
   - **Backend:** Vitest + Supertest (`server/tests/unit/`, `server/tests/integration/`) with fail-closed `assertSafeTestDatabaseUri()` guard (`server/tests/helpers/testDb.ts`) and test-only Gemini mock.
   - **Frontend:** Vitest + React Testing Library + `user-event` (`client/src/__tests__/`) covering loading/empty states, validation, duplicate-submit guard, question/scope/brief editing, and share links.
   - **Playwright:** `client/playwright.config.ts`, `client/e2e/smoke.spec.ts`, and `client/e2e/full.spec.ts` using `NODE_ENV=test` + `TEST_GEMINI_MOCK=true`.
4. **Auth Reliability & Security:** Added `express-rate-limit` on `/api/auth/login` and `/api/auth/register`, bounded `trust proxy` via `TRUST_PROXY_HOPS` (default `1`), updated `JWT_EXPIRES_IN` default to `7d` with consistent cookie `maxAge` (`parseJwtExpiryMs`), and added `CLIENT_URL_PATTERN` for staging preview CORS. Production Render settings remain untouched.
5. **GitHub Actions CI:** Added `.github/workflows/ci.yml` (push to `kavish`, PR to `main`, `workflow_dispatch`) with `mongo:8.0` service container, read-only `GITHUB_TOKEN`, and no deployment steps.

### Phase 1 Verification Results
| Check | Result | Notes |
|---|---|---|
| `server`: `npm.cmd run lint` | **Passed** | 0 errors |
| `server`: `npm.cmd run typecheck` | **Passed** | 0 errors |
| `server`: `npm.cmd test` (unit) | **Passed** | 5 files, 17 tests passed |
| `server`: `npm.cmd run build` | **Passed** | `tsc` clean |
| `client`: `npm.cmd run lint` | **Passed** | 0 errors, 4 pre-existing `react-refresh` hook warnings |
| `client`: `npm.cmd run typecheck` | **Passed** | `tsc -b` clean |
| `client`: `npm.cmd test` (unit/component) | **Passed** | 4 files, 5 tests passed |
| `client`: `npm.cmd run build` | **Passed** | `vite build` clean |
| `server`: `test:integration` & `docker compose` | **Blocked locally** | Docker Desktop daemon not running (`//./pipe/dockerDesktopLinuxEngine` unavailable); runs in CI `mongo:8.0` container |
| Playwright E2E (`smoke.spec.ts`, `full.spec.ts`) | **Discovered (`--list` passed); execution blocked locally** | Requires running MongoDB daemon + Chromium install (`npx playwright install chromium`); configured to run in CI |
| Atlas / Render / Vercel Staging Dashboards | **Awaiting user action** | Requires user dashboard login & personal secret entry |


---

## 22. Phase 1.1 — Final Verification & Security Review

**Completed Date:** December 12, 2026  
**Branch:** `kavish` (local commits only; nothing pushed to `origin` or `upstream`)

### Local Verification Summary
| Check | Result | Notes |
|---|---|---|
| `server`: `lint`, `typecheck`, `build` | **Passed** | 0 errors |
| `server`: `npm.cmd test` (unit) | **Passed** | 6 files, 21 tests passed (includes new `corsAndCookies.test.ts`) |
| `server`: `test:integration` (`mongo:8.0`) | **Passed** | 1 file, 3 tests passed against `mongodb://127.0.0.1:27017/briefready_test` |
| `client`: `lint`, `typecheck`, `build` | **Passed** | 0 errors (4 pre-existing `react-refresh` warnings) |
| `client`: `npm.cmd test` (unit/RTL) | **Passed** | 4 files, 5 tests passed |
| Playwright `smoke.spec.ts` (`1.50.0`, Chromium) | **Passed** | 1/1 passed against local backend (`TEST_GEMINI_MOCK=true`) + Docker `mongo:8.0` |
| Playwright `full.spec.ts` (`1.50.0`, Chromium) | **Passed** | 2/2 passed (smoke + full) after fixing strict-mode locators, waiting for share-link revocation confirmation, and closing `ShareModal` before signing out |

### Security Review Findings
1. **Bearer-Token Fallback (`briefready_token_fallback`) — Severity: Medium:**
   - Stored in `localStorage` (`client/src/contexts/AuthContext.tsx:35`), read by `client/src/lib/api.ts:25` and `client/src/contexts/ThemeContext.tsx:58`.
   - Accessible to JavaScript: any XSS vulnerability could exfiltrate the `7d` JWT from `localStorage` (note: HTTP-only cookies prevent direct token exfiltration via `document.cookie`, though XSS can still perform same-origin authenticated actions).
   - **Precedence (`server/src/middleware/auth.ts:20-25`):** `req.cookies.briefready_token` takes precedence over `Authorization: Bearer`.
   - **Cleanup:** `AuthContext.tsx` removes `briefready_token_fallback` on `logout()` and when `/auth/me` fails on refresh.
   - **Recommendation:** Retain temporarily for cross-site Vercel Preview ↔ Render staging compatibility; evaluate migrating to a same-site proxy/custom domain or removing `localStorage` token persistence in a future auth hardening pass.
2. **CORS & Cookie Configuration — Verified Locally:**
   - `CLIENT_URL` exact matching and `CLIENT_URL_PATTERN` regex verified in `server/tests/unit/corsAndCookies.test.ts` (allows exact/matching origins with `Access-Control-Allow-Credentials: true`, responds `204` to `OPTIONS`, never returns `*`, rejects arbitrary/spoofed Vercel origins with no `Access-Control-Allow-Origin` header).
   - Logout clears `briefready_token` with matching `HttpOnly`, `Path=/`, and `SameSite` attributes.
   - *Staging-only note:* `SameSite=None; Secure` and cross-browser third-party cookie behavior (e.g., Safari ITP) require live browser verification after staging is deployed.
   - *Minor hygiene note:* Disallowed CORS origins currently pass `new Error('Not allowed by CORS')` to Express's generic error handler, returning `500` and logging a stack trace (still safely omits CORS headers).
3. **CI Workflow (`.github/workflows/ci.yml`):**
   - Verified triggers (`push: kavish`, `pull_request: main`, `workflow_dispatch`), read-only `GITHUB_TOKEN`, isolated `mongo:8.0` service container, `TEST_GEMINI_MOCK=true`, concurrency cancellation, no `pull_request_target`, no secrets, and no auto-deploy.
   - Hosted GitHub Actions execution remains unverified until the user pushes `kavish`.


---

## 23. Phase 2.1 — Automatic Final Brief Synchronization

**Completed Date:** December 12, 2026  
**Branch:** `kavish` (local commit only; nothing pushed to `origin` or `upstream`)

### Architecture & Implementation
- **Reusable Sync Service:** Added `server/src/services/briefSyncService.ts` (`buildCanonicalBriefMarkdown`, `computeBriefSourceHash`, `loadBriefSnapshot`, `synchronizeBriefForAnalysis`, `trySyncBriefAfterMutation`).
- **Additive Analysis Metadata (`server/src/models/Analysis.ts`):** Added optional fields `briefSourceVersion`, `briefSyncedVersion`, `briefSourceHash`, `briefManualOverride`, `briefLastSyncedAt`, `briefSyncStatus` (`SYNCED | OUT_OF_DATE | MANUAL_OVERRIDE | FAILED`), and `briefLastError`. Existing documents without these fields remain supported.
- **Trigger Points:**
  - `questionController.ts`: create, update, soft-delete, restore, permanent delete.
  - `scopeController.ts`: create, update, bulk update, delete.
  - `analysisController.ts`: `createAnalysis` initializes sync metadata; `updateAnalysis` marks manual overrides when `finalBrief` is saved directly, and automatically invokes `trySyncBriefAfterMutation` when source fields (including requirements for Phase 2.2) change without `finalBrief`.
  - New endpoint: `POST /api/analyses/:id/brief/sync` (`briefController.ts`, `{ force?: boolean }`, ownership-enforced).
- **Concurrency, Deduplication & Failure Safety:**
  - SHA-256 `briefSourceHash` skips regeneration when source data is unchanged.
  - Atomic `briefSourceVersion` bump + conditional `briefSyncedVersion <= targetVersion` write prevents older concurrent runs from overwriting newer briefs.
  - `trySyncBriefAfterMutation` isolates failures so persisted question/scope edits and previous `finalBrief` are never lost.
- **Manual Brief Protection & UX (`client/src/pages/ClarificationScopePage.tsx`):**
  - Saving manual edits sets `briefManualOverride: true`; subsequent source edits preserve the manual text and display **Manual edits preserved** with an explicit **Replace with Latest** action (`force: true`).
  - Debounced refresh (`150ms`) with sequence ref (`syncSeqRef`) batches rapid edits and prevents stale responses from overwriting newer UI state.
  - Clear status badges: **Synchronizing brief…**, **Brief up to date**, **Manual edits preserved**, **Sync failed** (with **Retry Sync**).
- **Integration Test Safety Fix:** Set `fileParallelism: false` in `server/vitest.config.ts` so multiple integration test files do not race on the shared `briefready_test` database.

### Verification Results
| Check | Result | Notes |
|---|---|---|
| `server` `lint`, `typecheck`, `build` | **Passed** | 0 errors |
| `server` unit tests (`npm.cmd test`) | **Passed** | 7 files, 23 tests (includes `briefSync.test.ts`) |
| `server` integration tests (`mongo:8.0`) | **Passed** | 2 files, 7 tests (includes `briefSync.integration.test.ts`) |
| `client` `lint`, `typecheck`, `build` | **Passed** | 0 errors (4 pre-existing `react-refresh` warnings) |
| `client` unit/RTL tests (`npm.cmd test`) | **Passed** | 4 files, 6 tests |
| Playwright `smoke.spec.ts` + `full.spec.ts` | **Passed** | Auto-sync verified on question resolve + full page reload |


---

## 24. Phase 2.2 — Individual Requirement Editing & Reclassification

**Completed Date:** December 12, 2026  
**Branch:** `kavish` (local commit only; nothing pushed to `origin` or `upstream`)

### Requirement Data Structure Verified
- `CONFIRMED` (`confirmedRequirements[]`): `id`, `title`, `description`, `evidence`, `evidenceVerified?`, `category`, `status: 'CONFIRMED'`
- `UNCLEAR` (`unclearRequirements[]`): `id`, `title`, `originalWording`, `evidenceVerified?`, `whyUnclear`, `ambiguityCategory`, `unresolvedDetails[]`, `potentialAssumptions[]`
- `MISSING` (`missingInformation[]`): `id`, `decision`, `whyItMatters`, `potentialImpact`, `relevantContext`, `priority` (`HIGH | MEDIUM | LOW`)

### Backend & Frontend Implementation
- **Strict Zod Validation (`server/src/schemas/analysisSchemas.ts`):** Replaced all `z.array(z.any())` fields in `updateAnalysisSchema` with strict object schemas (`confirmedRequirementSchema`, `unclearRequirementSchema`, `missingInformationItemSchema`, `ambiguityItemSchema`, `dependencyImpactItemSchema`) and added `updateSingleRequirementSchema`.
- **API Endpoint (`PATCH /api/analyses/:id/requirements/:reqId`):** Added `updateRequirement` (`server/src/controllers/analysisController.ts`) supporting independent text edits and reclassification across `CONFIRMED`, `UNCLEAR`, and `MISSING`. Preserves source quotes and metadata, re-verifies evidence via `verifyEvidenceQuote()` when moving into `CONFIRMED`/`UNCLEAR`, enforces ownership (`403`), calls `markModified()`, and invokes `trySyncBriefAfterMutation()` from Phase 2.1.
- **Frontend UI (`client/src/pages/RequirementAnalysisPage.tsx`):** Added inline Edit button on every Confirmed, Unclear, and Missing card with editable title, description/rationale, classification selector, priority selector (for `MISSING`), unsaved-changes badge, validation & API error preservation, duplicate-submit guard (`savingReqRef`), and brief sync status badge.

### Verification Results
| Check | Result | Notes |
|---|---|---|
| `server` `lint`, `typecheck`, `build` | **Passed** | 0 errors |
| `server` unit tests | **Passed** | 8 files, 26 tests (incl. `requirementSchemas.test.ts`) |
| `server` integration tests (`mongo:8.0`) | **Passed** | 3 files, 10 tests (incl. `requirementEdit.integration.test.ts`) |
| `client` `lint`, `typecheck`, `build` | **Passed** | 0 errors (4 pre-existing `react-refresh` warnings) |
| `client` unit/RTL tests | **Passed** | 5 files, 8 tests (incl. `RequirementAnalysisPage.test.tsx`) |
| Playwright `full.spec.ts` | **Passed** | 1/1 (`21.6s`) — edit requirement → reload → verify synced final brief |


---

## 25. Phase 2.3 — Expanded Dependency Analysis Engine

**Completed Date:** December 12, 2026  
**Branch:** `kavish` (local commit only; nothing pushed to `origin` or `upstream`)

### Architecture & Categories
- **Declarative Rule Registry (`server/src/services/ai/dependencyRules.ts`):** Extracted rules from hardcoded `if` blocks into an extensible `DEPENDENCY_RULES` array (`18` total rules):
  - **Preserved 8 original IDs:** `dep-payment-provider`, `dep-auth-method`, `dep-user-roles`, `dep-supported-devices`, `dep-deployment-platform`, `dep-data-retention`, `dep-catalog-variants`, `dep-timeline-mvp`.
  - **Added 10 general-purpose categories:** `dep-notifications-comms`, `dep-file-media-storage`, `dep-search-filtering`, `dep-realtime-sync`, `dep-third-party-integrations`, `dep-security-compliance`, `dep-performance-scale`, `dep-accessibility-i18n`, `dep-reporting-analytics`, `dep-testing-operations`.
- **Adding a Future Rule:** Append a `DependencyRule` object with a unique `id`, non-backtracking word-boundary `pattern`, optional `missingDecisionPattern`, `relatedRuleIds`, and add unit tests in `server/tests/unit/dependencyAnalysis.test.ts`.
- **False-Positive Controls & Explainability (`server/src/services/ai/dependencyAnalysisService.ts`):**
  - Clause-level negation guard suppresses negated-only matches (e.g., *"no payment integration needed"*).
  - Conditional/optional detector marks tentative matches as `CONDITIONAL` instead of `EXPLICIT` / `INFERRED`.
  - Only verified `CONFIRMED` requirements (`evidenceVerified !== false`) produce `EXPLICIT` certainty; user-reclassified items without verified quotes remain `INFERRED`.
  - Deduplication via `Map<string, DependencyImpactItem>` and cross-category `relatedDependencies[]` linking only when both rules match.
  - Zero additional Gemini API calls.
- **Backward Compatibility:** All new fields (`category`, `sourceRequirements`, `certainty`, `relatedDependencies`) are optional in TypeScript types, Zod schemas, and `RequirementAnalysisPage.tsx`. Older saved dependency results render unchanged.

### Verification Results
| Check | Result | Notes |
|---|---|---|
| `server` `lint`, `typecheck`, `build` | **Passed** | 0 errors |
| `server` unit tests | **Passed** | 8 files (incl. expanded `dependencyAnalysis.test.ts`) |
| `server` integration tests (`mongo:8.0`) | **Passed** | 3 files, 10 tests (`11.75s`) |
| `client` `lint`, `typecheck`, `build` | **Passed** | 0 errors (4 pre-existing `react-refresh` warnings) |
| `client` unit/RTL tests (`--fileParallelism=false`) | **Passed** | 5 files, 9 tests (initial parallel fork pool timed out on Windows; passed cleanly sequentially) |


---

## 26. Phase 2.4 — Offline Mock AI Provider & Setup Improvements

**Completed Date:** December 12, 2026  
**Branch:** `kavish` (local commit only; nothing pushed to `origin` or `upstream`)

### Architecture & Configuration
- **Explicit Provider Selection (`server/src/config/env.ts`):** Added `AI_PROVIDER` (`'gemini' | 'mock'`, default `'gemini'`). Invalid values fail startup via Zod. `NODE_ENV=production` with `AI_PROVIDER=mock` is explicitly rejected via `superRefine`.
- **Provider Routing (`server/src/services/ai/geminiClient.ts`):** Added `getActiveAiProvider()`. Routes to `mockProvider.ts` only when `AI_PROVIDER=mock` or `NODE_ENV=test && TEST_GEMINI_MOCK=true`. Gemini mode never silently falls back to mock on missing key (`503 AI_NOT_CONFIGURED`) or upstream errors.
- **Deterministic Input-Aware Mock (`server/src/services/ai/mockProvider.ts`):** Replaced the hardcoded `testMock.ts` with a deterministic provider that extracts verbatim evidence quotes from `<CLIENT_REQUEST>`, detects domain features/subjective wording, and generates schema-valid requirements, questions, core/optional scope (`selected: false`), and `finalBrief`. Zero Gemini SDK or network calls.
- **UI Mode Visibility:** `GET /api/health` exposes `aiProvider` (`'gemini' | 'mock'`, no secrets). `Analysis` persists optional `aiProvider` on creation. Subtle **Demo Mode · Mock AI** badges appear on `DashboardPage`, `RequirementAnalysisPage`, and `ClarificationScopePage` only in mock mode.
- **Setup Docs:** Updated `server/.env.example` (sets `AI_PROVIDER="mock"` for frictionless local setup) and `README.md` (documents local mock, test-only mock, live Gemini, and production/staging guardrails).

### Verification Results
| Check | Result | Notes |
|---|---|---|
| `server` `lint`, `typecheck`, `build` | **Passed** | 0 errors |
| `server` unit tests | **Passed** | 9 files (incl. `aiProvider.test.ts` validating env guardrails, `503` missing key, mock output & `verifyEvidenceQuote`) |
| `server` integration tests (`mongo:8.0`) | **Passed** | 3 files, 10 tests |
| `client` `lint`, `typecheck`, `build` | **Passed** | 0 errors (4 pre-existing `react-refresh` warnings) |
| `client` unit/RTL tests (`--fileParallelism=false`) | **Passed** | 5 files, 10 tests (incl. Demo Mode badge toggle) |
| Playwright E2E (`AI_PROVIDER=mock`, no `GEMINI_API_KEY`) | **Passed** | Verified full end-to-end offline workflow without Gemini key |


---

## 27. Phase 3 — Client-Ready Clarification Composer

**Completed Date:** December 12, 2026  
**Branch:** `kavish` (local commit only; nothing pushed to `origin` or `upstream`)

### Architecture & Implementation
- **Provider-Abstracted Service (`server/src/services/ai/composerService.ts`):** Uses the existing `generateStructuredJson()` boundary (zero direct SDK calls in controllers). Validates outputs with strict Zod schemas (`emailDraftSchema`, `slackDraftSchema`). Supports both live Gemini and deterministic offline `mockProvider.ts` (`<CLARIFICATION_COMPOSER>`).
- **API Endpoint (`POST /api/analyses/:id/clarifications/compose`):** Added `composeClarification` (`server/src/controllers/composerController.ts`) and `composeClarificationSchema`. Enforces auth, ownership (`403`), valid ObjectIds (`400`), and strictly rejects deleted or already-resolved question IDs (`400`). No new DB collection (ephemeral client-side editing).
- **Frontend UI:** Added `client/src/components/common/ClarificationComposerModal.tsx` and `client/src/lib/mailto.ts`, wired via **Compose Message** in `ClarificationScopePage.tsx`.
  - Independent per-channel draft state (`EMAIL` / `SLACK`).
  - Overwrite confirmation when regenerating an edited draft.
  - Duplicate-submit guard (`generatingRef`) and empty state when no unresolved questions exist.
  - **Email:** editable Subject + Body, **Copy Email** (`Subject: ...\n\n<body>`), optional recipient input (blank by default), encoded `mailto:` link with length guard (`1900` chars). Never claims email was sent.
  - **Slack:** editable message + **Copy Slack Message**. No Slack OAuth/API sending.
  - **Mode Visibility:** Shows **Demo Mode · Mock AI** badge when generated in mock mode.

### Verification Results
| Check | Result | Notes |
|---|---|---|
| `server` `lint`, `typecheck`, `build` | **Passed** | 0 errors |
| `server` unit tests | **Passed** | 10 files (incl. `composer.test.ts`) |
| `server` integration tests (`mongo:8.0`) | **Passed** | 4 files (incl. `composer.integration.test.ts`) |
| `client` `lint`, `typecheck`, `build` | **Passed** | 0 errors (4 pre-existing `react-refresh` warnings) |
| `client` unit/RTL tests (`--fileParallelism=false`) | **Passed** | 6 files (incl. `ClarificationComposer.test.tsx`) |
| Playwright E2E (`AI_PROVIDER=mock`, no key) | **Passed** | Smoke + full E2E incl. Composer Email & Slack generation |


---

## 28. Phase 4 — Multi-Format Project Input (PDF, DOCX, TXT)

**Completed Date:** December 12, 2026  
**Branch:** `kavish` (local commit only; nothing pushed to `origin` or `upstream`)

### Architecture & Dependencies
- **Added Server Dependencies:** `multer@^2.0.0` (patched 2.x memory storage, MIT), `pdf-parse@^1.1.1` (MIT), `mammoth@^1.8.0` (BSD-2-Clause), plus `@types/multer@^2.0.0` and `@types/pdf-parse@^1.1.4`.
- **Extraction Service (`server/src/services/documentParserService.ts`):**
  - Supports `.pdf`, `.docx`, and `.txt` only (rejects `.doc`, `.docm`, `.rtf`, images).
  - Layered validation: extension allowlist → MIME check → magic-byte/content inspection (`%PDF-`, `PK\x03\x04`, fatal UTF-8 decode + null-byte rejection + BOM stripping).
  - Limits: **5 MB** max upload size, **10–15,000** extracted characters, **15s** extraction timeout.
  - Preserves PDF page markers (`--- Page N ---`), detects encrypted/password-protected PDFs (`422 PDF_ENCRYPTED`), and rejects scanned/image-only PDFs (`422 PDF_NO_EXTRACTABLE_TEXT` — OCR not supported).
  - Sanitizes filenames (`sanitizeFileName`), processes in memory with zero permanent binary storage (no GridFS, no object storage, no temp upload directory), and never logs document contents.
- **Shared Analysis Pipeline (`POST /api/analyses/upload`):**
  - Protected by `requireAuth`, `aiAnalysisRateLimit`, and `handleSingleDocumentUpload` (`server/src/middleware/upload.ts`).
  - Refactored `analysisController.ts` to share `runAndPersistAnalysis()` between manual text (`POST /api/analyses`) and document upload (`POST /api/analyses/upload`).
  - Persists optional `inputSourceType` (`TEXT | PDF | DOCX | TXT`) and `inputFileName` on `Analysis`.
- **Frontend UI:** Added `api.postForm()` (`client/src/lib/api.ts`), PDF/DOCX/TXT upload selector with file metadata, remove/replace controls, client-side validation, and duplicate-submit guard in `DashboardPage.tsx`, plus a subtle source badge on `RequirementAnalysisPage.tsx`.

### Verification Results
| Check | Result | Notes |
|---|---|---|
| `server` `lint`, `typecheck`, `build` | **Passed** | 0 errors |
| `server` unit tests | **Passed** | 11 files (incl. `documentParser.test.ts`) |
| `server` integration tests (`mongo:8.0`) | **Passed** | 5 files (incl. `upload.integration.test.ts`) |
| `client` `lint`, `typecheck`, `build` | **Passed** | 0 errors (4 pre-existing `react-refresh` warnings) |
| `client` unit/RTL tests (`--fileParallelism=false`) | **Passed** | 6 files, 14 tests |
| Playwright `upload.spec.ts` (`AI_PROVIDER=mock`) | **Passed** | Verified TXT upload → source badge → reload persistence |


---

## 29. Phase 4.1 — Document Parser Security and Successful Extraction Verification

**Completed Date:** December 12, 2026  
**Branch:** `kavish` (local commit only; nothing pushed to `origin` or `upstream`)

### Dependency Verification & Upgrades (`server/`)
- **Resolved Versions Before Upgrade:** `multer@2.0.0`, `mammoth@1.8.0`, `pdf-parse@1.1.1` (transitive `jszip@3.10.2`, `bluebird@3.4.7`).
- **Upgraded Packages:** `npm.cmd install multer@^2.5.0 mammoth@^1.12.3` -> resolved **`multer@2.5.0`** (fixes CVE-2026-113872 / 2.x advisories), **`mammoth@1.12.3`** (fixes ReDoS / earlier traversal advisories), **`pdf-parse@1.1.1`** (retained).
- **`npm audit` Results:**
  - Total vulnerabilities reduced from **16** (`2 low, 10 moderate, 2 high, 2 critical`) to **14** (`2 low, 9 moderate, 1 high, 2 critical`).
  - `npm audit --omit=dev`: **3** remaining production advisories (`mongodb` critical, `mongoose` critical -> `mongoose@9.13.4` semver-major; `zod` high -> `zod@4.6.7` semver-major) and **0** advisories in `multer`, `mammoth`, `pdf-parse`, or their transitive dependencies. Semver-major `mongoose` and `zod` upgrades are deferred outside Phase 4.1.
- **`pdf-parse@1.1.1` Deep Import & Buffer Handling:** `pdf-parse/lib/pdf-parse.js` remains necessary because `pdf-parse/index.js` executes a `!module.parent` self-test attempting to read `./test/data/05-versions-space.pdf`. `extractPdfText()` now passes `new Uint8Array(buffer)` so bundled `pdf.js v1.10.100` never reads from Node's shared `Buffer` pool or Vitest `Buffer` shims.

### Archive & Resource-Exhaustion Safeguards (`server/src/services/documentParserService.ts`)
- Added `inspectDocxArchiveLimits(buffer)` to inspect ZIP End-of-Central-Directory (`PK\x05\x06`) and Central Directory (`PK\x01\x02`) headers **before** `mammoth.extractRawText()` decompresses entries:
  - `MAX_DOCX_ENTRIES = 250`
  - `MAX_DOCX_UNCOMPRESSED_BYTES = 20 * 1024 * 1024` (20 MB)
  - `MAX_DOCX_COMPRESSION_RATIO = 100` (enforced when compressed size > 1 KB)
  - Verifies `word/document.xml` is present.
- **Remaining Limitation:** `withTimeout()` (`Promise.race`, `15s`) guards async promises but cannot preempt synchronous CPU-bound parsing on the single Node.js event loop. Protection relies on the `5 MB` Multer memory cap, `inspectDocxArchiveLimits`, and `10–15,000` character extracted-text bounds; worker-thread isolation remains a future option if untrusted high-complexity PDFs require preemption.

### Synthetic Fixtures & Verification Results
- Added programmatic generators in `server/tests/helpers/syntheticDocuments.ts` (`buildSyntheticPdf`, `buildSyntheticDocx`).
- Verified single-page and multi-page PDF extraction (page markers `--- Page N ---` and ordering), multi-paragraph Unicode DOCX extraction, ZIP-bomb rejection, and full HTTP `POST /api/analyses/upload` integration for PDF, DOCX, and TXT (persisted `inputSourceType`, `inputFileName`, `evidenceVerified: true`, `briefSyncStatus: 'SYNCED'`, no retained binary data, no partial records on invalid files).

| Check | Result | Notes |
|---|---|---|
| `server` `lint`, `typecheck`, `build` | **Passed** | 0 errors |
| `server` unit tests | **Passed** | 11 files, 43 tests (`documentParser.test.ts`: 7/7) |
| `server` integration tests (`mongo:8.0`) | **Passed** | 5 files, 16 tests (`upload.integration.test.ts`: 4/4) |
| `client` `lint`, `typecheck`, `build` | **Passed** | 0 errors (4 pre-existing `react-refresh` warnings) |
| `client` unit/RTL tests (`--fileParallelism=false`) | **Passed** | 6 files, 14 tests |
| Playwright `e2e/upload.spec.ts` (`AI_PROVIDER=mock`) | **Passed** | 1 passed (22.0s) |


---

## 30. Phase 4.2A — Existing AI Architecture and ASI:One Provider Evaluation Audit

**Completed Date:** December 13, 2026  
**Branch:** `kavish` (audit & planning only; zero live API calls, zero credits consumed, nothing pushed)

### 30.1 Current AI Architecture and Provider Flow
- **Configuration (`server/src/config/env.ts`):**
  - `AI_PROVIDER` is `z.enum(['gemini', 'mock']).default('gemini')`.
  - `superRefine` rejects `NODE_ENV === 'production' && AI_PROVIDER === 'mock'` at startup.
  - `GEMINI_API_KEY` defaults to `''` and `GEMINI_MODEL` defaults to `'gemini-3.5-flash-lite'`.
- **Provider Dispatch (`server/src/services/ai/geminiClient.ts`):**
  - `getActiveAiProvider(): 'gemini' | 'mock'` returns `'mock'` only when `env.AI_PROVIDER === 'mock'` or (`env.NODE_ENV === 'test'` and `process.env.TEST_GEMINI_MOCK === 'true'`). It never silently falls back to mock when Gemini fails or is unconfigured.
  - `generateStructuredJson<T>({ systemInstruction, userPrompt, temperature })` is the **sole LLM gateway** across the entire backend.
  - Health endpoint (`GET /api/health` in `server/src/app.ts`) and persisted `Analysis.aiProvider` (`'gemini' | 'mock'` in `server/src/models/Analysis.ts`) expose the active provider.

### 30.2 Complete AI-Powered vs. Deterministic Workflow Inventory

**LLM-Backed Workflows (all route through `generateStructuredJson`):**
1. **Requirement Extraction & Classification (`analyzeRequirements`)**
   - **Entry points:** `POST /api/analyses`, `POST /api/analyses/upload` → `analysisController.runAndPersistAnalysis()` → `server/src/services/ai/requirementAnalysisService.ts`.
   - **Calls:** `1` LLM call per analysis (`temperature: 0.15`).
   - **Output & Validation:** `aiRequirementResponseSchema` (Zod) + deterministic `verifyEvidenceQuote()` on `confirmedRequirements`, `unclearRequirements`, `ambiguityAnalysis`.
   - **Errors:** `400 VALIDATION_ERROR` (< 10 chars), `503 AI_NOT_CONFIGURED`, `502 AI_EMPTY_RESPONSE` / `AI_UPSTREAM_ERROR` / `AI_SCHEMA_VALIDATION_ERROR`.
2. **Clarification Questions, Scope & Initial Brief (`generateQuestionsAndScope`)**
   - **Entry points:** `POST /api/analyses`, `POST /api/analyses/upload` → `runAndPersistAnalysis()` → `server/src/services/ai/questionsAndScopeService.ts` (also wrapped by `clarificationService.ts` and `scopeSuggestionService.ts`).
   - **Calls:** `1` LLM call per analysis (`temperature: 0.25`) consuming `originalRequest`, `RequirementAnalysisResult`, and `DependencyImpactItem[]`.
   - **Output & Validation:** `aiQuestionsAndScopeSchema` (Zod). Enforces `selected: false` on all `optionalRecommendations`.
3. **Client-Ready Clarification Composer (`composeClarificationDraft`)**
   - **Entry points:** `POST /api/analyses/:id/clarifications/compose` → `composerController.ts` → `server/src/services/ai/composerService.ts`.
   - **Calls:** `1` LLM call per draft (`temperature: 0.3`), branched by `channel` (`EMAIL` vs `SLACK`).
   - **Output & Validation:** `emailDraftSchema` (`subject`, `body`) or `slackDraftSchema` (`body`).

**Deterministic (Non-LLM) Workflows — excluded from LLM benchmark:**
- `analyzeDependencies` (`dependencyAnalysisService.ts` + `dependencyRules.ts`): clause-level regex/rule engine with negation/conditional certainty tagging.
- `briefSyncService.ts` (`POST /api/analyses/:id/brief/sync`, `trySyncBriefAfterMutation`): deterministic Markdown builder (`buildCanonicalBriefMarkdown`) + SHA-256 fingerprint (`computeBriefSourceHash`) + optimistic concurrency & `briefManualOverride` guard.
- `verifyEvidenceQuote` (`requirementAnalysisService.ts`): verbatim / 80%-word-overlap matcher.
- `documentParserService.ts`: deterministic PDF/DOCX/TXT extraction.

### 30.3 Gemini Implementation Findings
- **SDK & Model:** `@google/genai@^3.7.0`, default model `gemini-3.5-flash-lite`.
- **Request Shape:** `ai.models.generateContent({ model, contents: userPrompt, config: { systemInstruction, responseMimeType: 'application/json', temperature } })`.
- **Portability & Observability Gaps:**
  - `generateStructuredJson<T>()` discards `response.usageMetadata` (token counts) and request latency.
  - Relies on Gemini's `responseMimeType: 'application/json'` without passing a JSON Schema object and calls `JSON.parse(text)` directly without stripping Markdown code fences (` ```json ... ``` `).
  - No explicit SDK request timeout (`AbortController`), retry/backoff on `429`/`5xx`, or rate-limit header handling.

### 30.4 Mock Provider Findings
- `server/src/services/ai/mockProvider.ts` implements deterministic, input-aware generators for all 3 LLM workflows (`buildDeterministicRequirementAnalysis`, `buildDeterministicQuestionsAndScope`, `buildDeterministicComposerDraft`), dispatched by prompt markers (`<CLARIFICATION_COMPOSER>`, `VALIDATED_REQUIREMENT_ANALYSIS`, or default).
- Extracts verbatim quotes from `<CLIENT_REQUEST>` so `verifyEvidenceQuote()` passes honestly without fabricating quotes.
- Must remain unchanged for offline local dev (`AI_PROVIDER=mock`) and CI/E2E (`NODE_ENV=test && TEST_GEMINI_MOCK=true`).

### 30.5 ASI:One API Compatibility Findings (Verified December 13, 2026)
- **Official Docs:** `https://docs.asi1.ai` (Chat Completions, Structured Outputs, Models & Pricing, Token Usage).
- **Endpoint & Auth:** `POST https://api.asi1.ai/v1/chat/completions`, `Authorization: Bearer $ASI_ONE_API_KEY` (compatible with OpenAI SDK `baseURL: 'https://api.asi1.ai/v1'`).
- **Models & Working Context Windows:**
  - `asi1-mini` (~160,000 tokens): speed-optimized, low latency.
  - `asi1` (~300,000 tokens): adaptive default balancing reasoning depth, speed, and cost.
  - `asi1-ultra` (~800,000 tokens): deep-thinking mode for heavy/complex synthesis.
- **Published Pricing (USD per 1M tokens):**
  - `asi1-mini`: `$0.18` input / `$0.018` cached input / `$0.45` output.
  - `asi1`: `$0.50` input / `$0.05` cached input / `$1.90` output.
  - `asi1-ultra`: `$1.26` input / `$0.126` cached input / `$3.96` output.
  - Reasoning tokens are billed at the model's output rate.
- **Structured Output & Parameters:**
  - Supports `response_format: { type: 'json_schema', json_schema: { name, strict: true, schema } }` on `/v1/chat/completions`; strict mode requires `additionalProperties: false` on every object and all keys listed in `required` (optional fields use `["string", "null"]`).
  - `temperature` range `0`–`2` (defaults: `1.0` for `asi1`/`asi1-mini`, `0.7` for `asi1-ultra`).
- **Token Usage & Reasoning Caveats:**
  - Chat Completions returns `usage.prompt_tokens`, `usage.completion_tokens`, `usage.total_tokens`, `usage.prompt_tokens_details.cached_tokens`, and `usage.completion_tokens_details.reasoning_tokens` (subset of `completion_tokens`).
  - On `asi1` and `asi1-ultra`, if reasoning exhausts `max_tokens` before producing a final answer, ASI:One automatically retries up to `32,768` tokens and bills **all** generated tokens across attempts.
- **HTTP Error Codes:** `401` (invalid/missing key), `402` (billing/credit limit reached), `429` (RPM/TPM rate limit; use `Retry-After` / exponential backoff).
- **Account-Level Facts Still Requiring Verification:** Exact RPM/TPM tier limits on the user's account, whether displayed included credits apply to API calls, and whether `asi1-mini`/`asi1`/`asi1-ultra` honor `temperature <= 0.3` identically with `json_schema` strict mode.

### 30.6 Existing Test Coverage & Gaps
- **Covered:** 11 server unit files (43 tests incl. `aiProvider.test.ts`, `composer.test.ts`, `verifyEvidenceQuote.test.ts`, `dependencyAnalysis.test.ts`), 5 server integration files (16 tests), 6 client unit/RTL files (14 tests), 3 Playwright E2E specs — all offline/mocked.
- **Gaps:** No OpenAI-compatible/ASI:One adapter tests, no `usage`/latency telemetry tests, no fenced-JSON parsing resilience tests, and no live cross-provider quality/cost harness.

### 30.7 Proposed Synthetic Benchmark Matrix (Phase 4.2C)
- **Models Compared:** Gemini (`gemini-3.5-flash-lite`) vs. ASI:One `asi1-mini`, `asi1`, `asi1-ultra`.
- **8 Synthetic Scenarios (all 3 LLM workflows):**
  1. `S1-clear-ecommerce`: Well-defined store spec (catalog, cart, Stripe). Tests precision without inventing ambiguities.
  2. `S2-incomplete-clinic`: Booking portal missing auth, HIPAA/privacy, notifications, and cancellation rules.
  3. `S3-vague-saas`: Subjective terms ("modern", "blazing fast", "intuitive", "scalable") for `SUBJECTIVE_TERM` & evidence quoting.
  4. `S4-contradictory-mvp`: Conflicting statements ("launch in 2 weeks with zero budget" vs "custom ML + native iOS/Android + SSO"; "no login needed" vs "role-based admin dashboard").
  5. `S5-hidden-assumptions`: Unspecified payment gateway, hosting, mobile targets, and data retention to verify assumption restraint.
  6. `S6-interdependent-tech`: Multi-tenant RBAC + webhooks + PDF/DOCX export + audit logs exercising downstream dependency & scope linkage.
  7. `S7-lengthy-enterprise`: ~6,000-char multi-section brief testing context retention, latency, and token cost.
  8. `S8-composer-email-slack`: Unresolved `HIGH`/`MEDIUM` questions drafted for both `EMAIL` and `SLACK` channels.

### 30.8 Quality-Scoring Methodology (Human-Reviewable Rubric)
- **Functional Correctness (Pass/Fail per call):** HTTP 200, valid JSON parse, Zod schema pass, zero unhandled `502`s, `verifyEvidenceQuote` pass rate (`>= 85%` target).
- **Semantic Quality (0–2 scale per dimension, human-scored blind across models):**
  1. Requirement coverage (no missed explicit features).
  2. Classification accuracy (`CONFIRMED` vs `UNCLEAR` vs `MISSING` without over-promoting vague wishes).
  3. Evidence grounding (verbatim quotes, zero fabricated evidence).
  4. Ambiguity & contradiction detection.
  5. Assumption restraint ("never turn an assumption into a project commitment").
  6. Clarification question relevance & actionability.
  7. Scope feasibility & strict separation of `optionalRecommendations` (`selected: false`).
  8. Composer tone, brevity, and zero invented recipients/answers.

### 30.9 Token, Latency, and Cost Measurement Methodology
- Add an opt-in metadata wrapper (`generateStructuredJsonWithMetadata`) capturing wall-clock `latencyMs`, `model`, `promptTokens`, `completionTokens`, `reasoningTokens`, `cachedTokens`, `totalTokens`, and `attempts` (retries).
- Execute **3 repetitions** per `(model, scenario, workflow)` with identical prompts and `temperature` (`0.15` / `0.25` / `0.3`); aggregate **median**, **p95 latency**, **mean tokens**, **USD cost per request & per full 2-call analysis** (using published rates), and **failure/retry rate**.

### 30.10 Integration Risks & Recommended Implementation Design (Phase 4.2B)
- **MongoDB Schema Constraint:** `Analysis.ts` enforces `aiProvider: { enum: ['gemini', 'mock'] }`. To honor the constraint against modifying MongoDB schemas during evaluation, Phase 4.2B should keep `generateStructuredJson` backward-compatible, introduce `server/src/services/ai/asiOneProvider.ts` (using `fetch` or `openai` SDK against `https://api.asi1.ai/v1/chat/completions`), and keep `Analysis` persistence unchanged (or map benchmark-runner telemetry externally in JSON/CSV artifacts without altering Mongoose schemas).
- **JSON Fence & Strict Schema Risk:** Strip Markdown code fences before `JSON.parse` and evaluate `json_object` vs strict `json_schema` (noting ASI:One's `additionalProperties: false` + all-`required` rule vs Zod's `.nullish()` transforms).
- **Timeout & Retry Risk:** Wrap `fetch` in an `AbortController` timeout (e.g., `45s`–`60s`, higher for `asi1-ultra` deep thinking) and bounded exponential backoff on `429`/`502`/`503` (respecting `Retry-After`), **never** silently falling back to `mock`.

### 30.11 Explicit Prerequisites for Phase 4.2B and 4.2C
1. User review and explicit approval of this Phase 4.2A audit and design.
2. Explicit user-authorized maximum spending cap before any live API call.
3. One minimal 1-call credit-accounting verification check on ASI:One before running the full Phase 4.2C benchmark.


---

## 31. Phase 4.2B — ASI:One Evaluation Adapter and Benchmark Infrastructure

**Completed Date:** December 13, 2026  
**Branch:** `kavish` (evaluation-only infrastructure; zero live API calls, zero credits consumed, nothing pushed)

### 31.1 Adapter Architecture & Files Created / Modified
- **Evaluation-Only Boundary:** ASI:One is strictly isolated under `server/src/evaluation/`. Runtime `AI_PROVIDER` (`'gemini' | 'mock'`), `Analysis.ts` Mongoose enums, `geminiClient.ts`, and `mockProvider.ts` remain untouched.
- **Files Created:**
  - `server/src/evaluation/asiOneSchemaConverter.ts` — Zod-to-ASI:One strict JSON Schema converter (`additionalProperties: false`, all keys in `required`, optional/nullable/default/catch wrapped as nullable, `.pipe(...)` unwrapped to target schema; throws clearly on unsupported constructs like `ZodRecord`).
  - `server/src/evaluation/asiOneAdapter.ts` — Isolated `fetch`-based adapter targeting `POST https://api.asi1.ai/v1/chat/completions` with `Authorization: Bearer $ASI_ONE_API_KEY`, secret sanitization, centralized `ASI_ONE_PRICING`, `AbortController` timeouts (`45s` for `asi1-mini`/`asi1`, `90s` for `asi1-ultra`), and bounded retries (`maxRetries = 2`) for `429`/`5xx`/timeouts/network errors (respecting `Retry-After` + exponential backoff with jitter; never retrying `401`, `402`, `400`, malformed JSON, or Zod validation errors).
  - `server/src/evaluation/benchmarkDataset.ts` — Versioned synthetic dataset (`DATASET_VERSION = '2026-12-13.v1'`) with scenarios `S1`–`S8` and explicit `WORKFLOW_SCENARIO_MAP` covering `REQUIREMENT_ANALYSIS`, `QUESTIONS_AND_SCOPE`, `COMPOSER_EMAIL`, and `COMPOSER_SLACK`.
  - `server/src/evaluation/benchmarkRunner.ts` — Multi-model runner (`gemini-3.5-flash-lite`, `asi1-mini`, `asi1`, `asi1-ultra`), defaulting `repetitions = 3` and `allowLiveApi = false`, capturing usage (`promptTokens`, `completionTokens`, `totalTokens`, `cachedPromptTokens`, `reasoningTokens`), latency, retries, evidence verification rate, and estimated USD cost, with per-execution `try/catch` isolation and raw JSON output (`raw/<executionId>.json`).
  - `server/src/evaluation/benchmarkReporter.ts` — Generates `summary.csv`, `summary.md` (with directional-comparison note), and blind human-review artifacts (`blind-review/review-items.json`, `blind-review/answer-key.json`, `blind-review/rubric-template.md` on a `0–2` scale across 8 dimensions).
  - `server/src/evaluation/runBenchmarkCli.ts` — CLI entrypoint supporting `--mode=mock` (default) and gated `--mode=live --confirm-spend`.
  - `server/tests/unit/asiOneAdapter.test.ts` and `server/tests/unit/benchmarkRunner.test.ts`.
- **Files Modified:**
  - `server/.env.example` (added optional `ASI_ONE_API_KEY=""` placeholder).
  - `.gitignore` (ignored `benchmark-output/` and `server/benchmark-output/`).
  - `server/src/services/ai/requirementAnalysisService.ts`, `questionsAndScopeService.ts`, `composerService.ts` (exported existing schema constants and system instructions without changing runtime behaviour).

### 31.2 Usage Guide (Mocked vs. Future Authorized Live Run)
- **Mocked Benchmark (offline, zero credits):**
  ```powershell
  cd D:\BriefsReady\BriefReady\server
  npx.cmd tsx src/evaluation/runBenchmarkCli.ts --mode=mock --reps=1
  ```
- **Future Authorized Live Benchmark (Phase 4.2C, requires explicit approval & spend cap):**
  - Requires `ASI_ONE_API_KEY` and `GEMINI_API_KEY` in local environment plus explicit `--mode=live --confirm-spend --reps=3`.
  - At `3` repetitions across all `4` models (`16` scenario-workflow pairs/model × `3` reps = `48` executions/model, `192` total executions across 4 models: `144` ASI:One calls + `48` Gemini calls).

### 31.3 Verification Results (Phase 4.2B)
| Check | Result | Notes |
|---|---|---|
| `server` `lint`, `typecheck`, `build` | **Passed** | 0 errors |
| `server` unit tests (`--fileParallelism=false`) | **Passed** | 13 files, 59 tests (`asiOneAdapter.test.ts`: 12/12, `benchmarkRunner.test.ts`: 4/4) |
| `server` integration tests (`mongo:8.0`) | **Passed** | 5 files, 16 tests |
| Mocked Benchmark CLI (`--mode=mock --reps=1`) | **Passed** | 64/64 executions succeeded |

### 31.4 Known Limitations & Confirmations
- **Limitations:** `zodToAsiStrictJsonSchema` does not support `ZodRecord` or `ZodIntersection`; Gemini cost estimation in `benchmarkRunner.ts` records `costStatus: 'UNAVAILABLE'` (token counts are captured via `usageMetadata`, while Gemini pricing is not hardcoded); `asi1`/`asi1-ultra` internal reasoning-retry token overhead is only observable via total `completion_tokens` / `reasoning_tokens` returned by the API.
- **Confirmations:** Zero live API calls were made, zero ASI:One credits were consumed, Gemini and mock providers remain intact, ASI:One remains evaluation-only, MongoDB schemas are unchanged, and no remote was pushed.


---

## 32. Phase 4.2B.1 — Live Evaluation Safety and Production-Flow Fidelity

**Completed Date:** December 13, 2026  
**Branch:** `kavish` (mocked tests only; zero live API requests, zero credits consumed, nothing pushed)

### 32.1 CLI Selection, Preflight & Request Limits (`server/src/evaluation/runBenchmarkCli.ts`, `benchmarkRunner.ts`)
- Added `"benchmark": "tsx src/evaluation/runBenchmarkCli.ts"` in `server/package.json`.
- **Filters (validated strictly before execution):** `--models=<csv>`, `--scenarios=<csv>`, `--workflows=<csv>` (`REQUIREMENT_ANALYSIS`, `QUESTIONS_AND_SCOPE`, `COMPOSER_EMAIL`, `COMPOSER_SLACK`), `--reps=<int>`. Unknown values fail fast.
- **Request Limits:**
  - `--max-requests=<int>` caps **logical executions** (checked before starting each execution).
  - `--max-http-attempts=<int>` caps **actual outbound HTTP attempts including retries** via `HttpAttemptGuard` passed into `callAsiOneStructured()` and `callGeminiEvaluation()`. Blocked retries are never counted as HTTP attempts and fail with `HTTP_ATTEMPT_LIMIT_REACHED`.
- **Preflight (`--dry-run`):** Computes and prints selected providers/models, scenarios, workflows, repetitions, `plannedLogicalExecutions`, `maxPossibleHttpAttempts`, applicable limits, and prerequisite dependencies without network requests.

### 32.2 Separate Provider Authorization & Cumulative Budget Guard
- **ASI:One Live Authorization:** Requires `--mode=live`, `--confirm-asi-spend` (or legacy alias `--confirm-spend`, which never authorizes Gemini), and an explicit positive `--max-asi-budget-usd=<amount>` (no hardcoded default).
- **Gemini Live Authorization:** Requires `--confirm-gemini-spend` separately. Mixed runs require both confirmations.
- **Cumulative ASI:One Budget Guard (`benchmarkRunner.ts`):**
  - Tracks cumulative `estimatedCostUsd` across all selected ASI:One models (`asi1-mini`, `asi1`, `asi1-ultra`) without resetting between models, and includes billable usage from failed attempts when returned.
  - Performs a conservative pre-request reservation (`estimateAsiReservationUsd`) before each ASI:One execution and stops cleanly if `reservation > remainingBudget`.
  - **Missing Usage Metadata Policy:** If an ASI:One request succeeds (or returns HTTP 200) without usable billing metadata, `missingUsageEncountered` is flagged and subsequent ASI:One requests are halted conservatively.
  - **Best-Effort Stop-Loss Limitation:** Because actual token counts are unknown pre-request and `asi1`/`asi1-ultra` can perform provider-side reasoning retries up to `32,768` tokens (billing all generated tokens across attempts), this guard is a **best-effort stop-loss**, not a mathematically guaranteed hard financial ceiling. A provider-side account spending limit is required for a true financial ceiling.
  - **Gemini Accounting:** Tracked separately in `geminiUsage` (`executedRequests`, `promptTokens`, `completionTokens`, `reasoningTokens`, `totalTokens`, `costStatus: 'UNAVAILABLE'`) and never mixed into the ASI:One budget.

### 32.3 Production-Flow Fidelity (`BLOCKED_PREREQUISITE_FAILED`)
- Removed the empty `RequirementAnalysisResult` fallback when `REQUIREMENT_ANALYSIS` fails.
- Each repetition (`1..repetitions`) tracks its own `REQUIREMENT_ANALYSIS` outcome independently. If `REQUIREMENT_ANALYSIS` fails in repetition `r`, `QUESTIONS_AND_SCOPE` in repetition `r` is **not** sent to any provider (`httpAttempts: 0`) and is recorded as `status: 'BLOCKED_PREREQUISITE_FAILED'` referencing `blockedByExecutionId`.
- Aggregate CSV and Markdown reports (`benchmarkReporter.ts`) distinguish `successCount`, `failureCount`, `blockedCount`, `skippedCount`, `plannedLogicalExecutions`, `executedLogicalCount`, and `actualHttpAttempts`.

### 32.4 Practical Command Examples
- **Mocked single-request preflight (executed in verification):**
  ```powershell
  npm.cmd run benchmark -- --mode=mock --models=asi1-mini --scenarios=S8 --workflows=COMPOSER_EMAIL --reps=1 --dry-run
  ```
- **Mocked selected benchmark (executed in verification):**
  ```powershell
  npm.cmd run benchmark -- --mode=mock --models=asi1-mini --scenarios=S1,S8 --reps=1
  ```
- **Live ASI:One command syntax (example only and not executed):**
  ```powershell
  npm.cmd run benchmark -- --mode=live --confirm-asi-spend --max-asi-budget-usd=<CAP> --models=asi1-mini --scenarios=S8 --workflows=COMPOSER_EMAIL --reps=1
  ```
- **Mixed-provider live command syntax (example only and not executed):**
  ```powershell
  npm.cmd run benchmark -- --mode=live --confirm-asi-spend --confirm-gemini-spend --max-asi-budget-usd=<CAP> --reps=3 --max-requests=192 --max-http-attempts=480
  ```

### 32.5 Verification Results (Phase 4.2B.1)
| Check | Result | Notes |
|---|---|---|
| `server` `lint`, `typecheck`, `build` | **Passed** | 0 errors |
| `server` unit tests (`--fileParallelism=false --testTimeout=30000`) | **Passed** | 13 files, 63 tests (`asiOneAdapter.test.ts`: 13/13, `benchmarkRunner.test.ts`: 7/7) |
| `server` integration tests (`mongo:8.0`) | **Passed** | 5 files, 16 tests |
| Mocked CLI `--dry-run` & `--scenarios=S1,S8` | **Passed** | 1 planned dry-run; 4/4 mocked executions (`httpAttempts=0`) |


---

## 33. Final Release — ASI:One `asi1-mini` Adoption, Shared Workspace, Judge Demo & Deployment Guide

**Completed Date:** December 13, 2026  
**Branch:** `kavish` (local commits only; nothing pushed to `origin` or `upstream`)

### 33.1 Preserved Phase 4.2C Partial Benchmark Decision
- **Stopped cleanly at:** `121 / 144` completed logical executions (`149` HTTP attempts, **`$2.175703`** cumulative estimated ASI:One cost vs `$3.00` local budget stop-loss; `23` `asi1-ultra` executions intentionally unattempted).
- **Per-Model Results (preserved in `server/benchmark-output/phase-42c-asi1-full-144/`):**
  - `asi1-mini`: `48/48` succeeded, `0` retries, `0` reasoning tokens, `197,866` total tokens, **`$0.061161` est. cost**.
  - `asi1`: `39` succeeded, `6` failed (`5 TIMEOUT`, `1 UPSTREAM_TRANSIENT`), `3` `BLOCKED_PREREQUISITE_FAILED`, `21` retries, `226,809` reasoning tokens, **`$0.716126` est. cost**.
  - `asi1-ultra`: `21` succeeded, `3` failed (`2 TIMEOUT`, `1 UPSTREAM_TRANSIENT`), `1` `BLOCKED_PREREQUISITE_FAILED`, `11` retries, `228,124` reasoning tokens, **`$1.398416` est. cost** (`23` remaining intentionally unattempted).
- **Decision:** Adopt **ASI:One (`asi1-mini`)** as default primary runtime provider based on observed completion reliability and cost, preserve Gemini (`gemini-3.5-flash-lite`) as alternative and deterministic `mock` for offline/tests, with **no automatic fallback** between providers.

### 33.2 Phase 4.2D — Runtime ASI:One Adoption
- Updated `server/src/config/env.ts` (`AI_PROVIDER: 'asi1' | 'gemini' | 'mock'`, default `'asi1'`; `ASI_ONE_API_KEY`; `ASI_ONE_MODEL` default `'asi1-mini'`). Production `AI_PROVIDER=mock` remains blocked.
- Updated `server/src/models/Analysis.ts` (`aiProvider` enum expanded additively to `['asi1', 'gemini', 'mock']`, default `'asi1'`). Existing `'gemini'` and `'mock'` records remain valid with zero destructive migration required.
- Updated `server/src/services/ai/geminiClient.ts` to route `'asi1'` directly to `callAsiOneStructured()` (with strict JSON Schema passed from `requirementAnalysisService.ts`, `questionsAndScopeService.ts`, and `composerService.ts`), preserving `'gemini'` and `'mock'` with zero silent fallback.
- Updated `server/package.json` `"benchmark"` script to `"tsx -r dotenv/config src/evaluation/runBenchmarkCli.ts"`.
- Updated `client/src/types/index.ts`, `DashboardPage.tsx`, and `ClarificationComposerModal.tsx` types to `'asi1' | 'gemini' | 'mock'`.

### 33.3 Phase 5 — Interactive Shared Project Workspace (Backend Foundation)
- Added `ProjectMember`, `ProjectInvitation` (SHA-256 `tokenHash`, expiration, revocation, single-account acceptance), `ProjectComment`, and `ProjectDecision` models (`server/src/models/`).
- Added `resolveAnalysisAccess()` (`server/src/services/collaborationAuthService.ts`) enforcing `OWNER`, `TEAM_MEMBER`, and `CLIENT` permissions on every `/api/analyses/:id/workspace/...` endpoint plus `POST /api/invitations/accept`.
- **Not yet wired in frontend UI:** Shared workspace management drawer and `/invite/:token` page remain follow-up UI tasks.

### 33.4 Phase 5.1 — Isolated Judge Demo Experience (Backend Foundation)
- Added `isDemo` / `demoExpiresAt` on `User` (`server/src/models/User.ts`).
- Added `POST /api/demo/session` (rate-limited, creates isolated ephemeral user with `2h` JWT + synthetic seeded project) and `POST /api/demo/reset` (restricted to `isDemo === true` users; returns `403` for real users).
- **Not yet wired in frontend UI:** "Try Judge Demo" button on `LoginPage.tsx` remains a follow-up UI task.

### 33.5 Deployment Checklist (Render + Vercel + Atlas)
- **Render Backend Environment Variables:**
  - `NODE_ENV=production`
  - `MONGODB_URI=<Atlas connection string>`
  - `JWT_SECRET=<strong random secret>`
  - `JWT_EXPIRES_IN=7d`
  - `TRUST_PROXY_HOPS=1`
  - `CLIENT_URL=<Vercel production origin>`
  - `CLIENT_URL_PATTERN=<optional strict Vercel preview regex>`
  - `AI_PROVIDER=asi1`
  - `ASI_ONE_API_KEY=<user-entered secret>`
  - `ASI_ONE_MODEL=asi1-mini`
  - `GEMINI_API_KEY=<optional, only if switching AI_PROVIDER=gemini>`
  - `GEMINI_MODEL=gemini-3.5-flash-lite`
- **Build / Start Commands (Render):** Build `npm ci && npm run build`; Start `npm start`.
- **Vercel Frontend Environment Variable:** `VITE_API_URL=<Render backend base URL>`.
- **Database Migration:** Additive only (`Analysis.aiProvider` enum adds `'asi1'`; new collections auto-created with indexes). Zero destructive changes to existing records.
- **Post-Deploy Smoke Check:** `GET /api/health` → confirm `"status": "ok"` and `"aiProvider": "asi1"`.
- **Rollback:** Set `AI_PROVIDER=gemini` (with `GEMINI_API_KEY`) on Render and restart, or redeploy previous commit `9fa58fb`.


---

## 34. Final Phase — Shared Workspace UI, Judge Demo UI & Release Verification

**Completed Date:** December 13, 2026  
**Branch:** `kavish` (local commit only; nothing pushed to `origin` or `upstream`)

### 34.1 Frontend Features Implemented
- **Shared Workspace Panel (`client/src/components/common/WorkspacePanel.tsx`, mounted in `ClarificationScopePage.tsx`):**
  - Displays owner, members, roles (`OWNER | TEAM_MEMBER | CLIENT`), and active invitations with expiry/status.
  - Owners can create `CLIENT` or `TEAM_MEMBER` invitation links, copy them, revoke pending invitations, and remove members.
  - All participants can post and view timestamped comments.
  - `OWNER` and `CLIENT` can approve/reject scope items (refreshing the checklist); `TEAM_MEMBER` sees only `DECISION_NOTE`.
  - Defensive payload validation prevents rendering crashes on unexpected API responses.
- **Invitation Acceptance Page (`client/src/pages/AcceptInvitePage.tsx`, route `/invite/:token`):**
  - Validates token format, guides unauthenticated users to Sign in / Register, handles invalid/revoked/expired/reused errors, and redirects to `/analyses/:id/clarification` after acceptance.
- **Judge Demo UI (`client/src/pages/AuthPages.tsx`, `AuthContext.tsx`, `AppShell.tsx`):**
  - Visible **Try Judge Demo** button on `LoginPage` calls `POST /api/demo/session`, stores the restricted 2-hour demo session, and navigates directly to the isolated synthetic project.
  - Compact **Judge Demo Mode** banner with **Reset Demo Data** (`POST /api/demo/reset`) is shown strictly for `user.isDemo === true`.

### 34.2 Security Hardening
- `server/src/middleware/auth.ts`: `requireAuth` now selects `isDemo` and `demoExpiresAt` and rejects expired demo sessions with `401 Unauthorized` even if a token outlived the expected window.
- Invitation tokens remain SHA-256 hashed (`tokenHash`), single-account bound, expiring, and revocable. Raw tokens are never logged.

### 34.3 Final Verification Results
| Check | Result | Notes |
|---|---|---|
| `server` `lint`, `typecheck`, `build` | **Passed** | 0 errors |
| `server` unit tests (`--fileParallelism=false --testTimeout=30000`) | **Passed** | 13 files |
| `server` integration tests (`mongo:8.0`, `--testTimeout=30000`) | **Passed** | 6 files, 18 tests |
| `client` `lint`, `typecheck`, `build` | **Passed** | 0 errors (4 pre-existing `react-refresh` warnings) |
| `client` unit/RTL tests (`--fileParallelism=false --pool=threads`) | **Passed** | 7 files, 17 tests |
| Playwright `e2e/smoke.spec.ts` | **Passed** | 1 passed (3.2s) |
| Playwright `e2e/demo-and-workspace.spec.ts` | **Passed** | 1 passed (4.2s) |

### 34.4 Rollback Note
- **Prefer provider switch over older code rollback:** Because new analyses may persist `aiProvider: 'asi1'`, switching `AI_PROVIDER=gemini` (with `GEMINI_API_KEY`) on this release commit preserves full read/write compatibility with all documents. Rolling back to pre-Phase-4.2D code (`9fa58fb` or earlier) would reject `'asi1'` in Mongoose enum validation if those records are re-saved.


---

## 35. Final Production Readiness Fixes (P0–P2)

**Completed Date:** December 13, 2026  
**Branch:** `kavish` (local commit only; nothing pushed to `origin` or `upstream`)

### 35.1 P0 — Invited Collaborator Project Access
- Updated `getAnalysis` in `server/src/controllers/analysisController.ts` to authorize via `resolveAnalysisAccess()` instead of `getOwnedAnalysisOrThrow()`. Active `OWNER`, `CLIENT`, and `TEAM_MEMBER` participants can now read invited projects; `shareLinks` are returned **only** to `OWNER`.
- Updated `listAnalyses` in `server/src/controllers/analysisController.ts` to return owned analyses **and** active `ProjectMember` analyses without duplicates, adding `memberRole` (`OWNER | CLIENT | TEAM_MEMBER`) while preserving status/search filters.
- Verified end-to-end with expanded two-account integration assertions in `server/tests/integration/workspaceAndDemo.integration.test.ts` (invite → accept → `GET /api/analyses/:id` → `GET /api/analyses` list → `shareLinks` hidden → owner-only `PATCH`/`DELETE` blocked → outsider `403` → removal revokes `GET /api/analyses/:id`).

### 35.2 P1 — Render Blueprint (`render.yaml`)
- Updated `render.yaml` to use `npm ci && npm run build`, `JWT_EXPIRES_IN: 7d`, `TRUST_PROXY_HOPS: 1`, `CLIENT_URL` / `CLIENT_URL_PATTERN` (`sync: false`), `AI_PROVIDER: asi1`, `ASI_ONE_API_KEY` (`sync: false`), `ASI_ONE_MODEL: asi1-mini`, and optional `GEMINI_API_KEY` / `GEMINI_MODEL`.

### 35.3 P2 — Standalone Image Input (Offline OCR)
- Added `tesseract.js` + `@tesseract.js-data/eng` (100% offline local traineddata, zero external OCR calls, zero new `npm audit` advisories — total remains `14`).
- Extended `server/src/services/documentParserService.ts` for `.png`, `.jpg`, `.jpeg`, and `.webp`: magic-byte checks, extension-to-subtype match, pure-Node header dimension/pixel-count guards (`4096×4096`, `16 MP`), `5 MB` upload cap, `15s` timeout, worker termination in `finally`, and explicit rejection of blank/unreadable images (`422 IMAGE_NO_EXTRACTABLE_TEXT`).
- Updated `Analysis.ts` (`inputSourceType` enum adds `'IMAGE'`) and `client/src/pages/DashboardPage.tsx` (`ALLOWED_EXTENSIONS`, `accept=`, label/error text).
- **Scanned-PDF status:** Scanned/image-only PDFs remain unsupported and explicitly return `422 PDF_NO_EXTRACTABLE_TEXT`.

### 35.4 MongoDB Atlas Index Deployment Strategy
- `server/src/config/db.ts` uses Mongoose default `autoIndex: true` (no TTL indexes on project, decision, or invitation records).
- Declared indexes: `ProjectMember` (`{ analysisId, userId }` unique compound), `ProjectInvitation` (`tokenHash` unique, `expiresAt` ordinary), `ProjectComment` (`analysisId`), `ProjectDecision` (`analysisId`), `User` (`email` unique, `isDemo`), `Analysis` (`userId`).
- Before/after first deploy on Atlas, confirm the DB user has `createIndex` privilege (or run `Model.syncIndexes()` on the new collections once).

### 35.5 Verification Results
| Check | Result | Notes |
|---|---|---|
| `server` `lint`, `typecheck`, `build` | **Passed** | 0 errors |
| `server` unit tests (`--fileParallelism=false --testTimeout=30000`) | **Passed** | 14 files, 68 tests (`imageParser.test.ts`: 4/4, `documentParser.test.ts`: 7/7) |
| `server` integration tests (`mongo:8.0`, `--testTimeout=30000`) | **Passed** | 6 files, 18 tests |
| `client` `lint`, `typecheck`, `build` | **Passed** | 0 errors (4 pre-existing `react-refresh` warnings) |
| `client` unit/RTL tests (`--fileParallelism=false --pool=threads`) | **Passed** | 7 files, 17 tests |


---

## 36. Milestone 0 — Post-Launch Product Overhaul Audit & Implementation Plan

**Audit Date:** December 13, 2026  
**Branch:** `kavish` (`730131e`, synced with `origin/kavish`, clean working tree)  
**Scope:** Strictly read-only audit & planning. No source code modified, no tests/builds/lints executed, no commits created, no pushes made.

### 36.1 Feature A — Removal of Judge Demo Mode & Slack Clarification

#### Judge Demo Mode (Exact Locations to Remove / Clean)
- **Server:**
  - `server/src/controllers/demoController.ts` (delete)
  - `server/src/routes/demoRoutes.ts` (delete)
  - `server/src/app.ts` (remove `demoRoutes` import and `/api/demo` mount)
  - `server/src/models/User.ts` (remove `isDemo`, `demoExpiresAt` — note existing `demo+*@briefready.local` records in any local DB are untouched unless explicitly cleaned later)
  - `server/src/middleware/auth.ts` (remove `isDemo`/`demoExpiresAt` selection & expiry check)
  - `server/src/scripts/createIndexes.ts` (stays valid; `User.email` index remains)
  - `server/tests/integration/workspaceAndDemo.integration.test.ts` (remove demo test block; retain workspace collaboration tests)
- **Client:**
  - `client/src/pages/AuthPages.tsx` (remove `Try Judge Demo` button, `handleTryDemo`, `demoLoading`, helper copy)
  - `client/src/contexts/AuthContext.tsx` (remove `DemoSessionResponse`, `startDemoSession`, `isDemo` wiring)
  - `client/src/components/layout/AppShell.tsx` (remove `Judge Demo Mode` banner & `handleResetDemo` calling `/demo/reset`)
  - `client/src/types/index.ts` (remove `isDemo`, `demoExpiresAt` on `User`)
  - `client/src/__tests__/WorkspaceAndDemo.test.tsx` (remove demo test block)
  - `client/e2e/demo-and-workspace.spec.ts` (delete or rewrite for normal account workspace E2E)

#### Slack Clarification Output (Exact Locations to Remove / Preserve)
- **Remove (Slack clarification drafting):**
  - `server/src/schemas/analysisSchemas.ts` (`composeClarificationSchema`: change `channel: z.enum(['EMAIL', 'SLACK'])` → `z.literal('EMAIL')` or default `'EMAIL'`)
  - `server/src/services/ai/composerService.ts` (remove `SLACK_SYSTEM_INSTRUCTION`, `slackDraftSchema`, `'SLACK'` branch)
  - `server/src/services/ai/mockProvider.ts` (remove `CHANNEL === 'SLACK'` branch in `buildDeterministicComposerDraft`)
  - `client/src/components/common/ClarificationComposerModal.tsx` (remove Slack tab/state/draft editor/copy UI)
  - `server/tests/unit/composer.test.ts`, `server/tests/integration/composer.integration.test.ts`, `client/src/__tests__/ClarificationComposer.test.tsx` (remove Slack assertions, keep Email assertions)
- **Preserve / Leave Unchanged:**
  - `server/src/evaluation/*` & `server/benchmark-output/*` (historical Phase 4.2C benchmark evidence includes `COMPOSER_SLACK` — preserve historical artifacts intact)
  - `server/src/services/ai/dependencyRules.ts` (Slack integration detection rule for analyzing client requirements mentioning Slack)
  - `client/src/pages/DashboardPage.tsx:220` & `LandingPage.tsx:64` (incoming input-source examples like "paste emails, Slack messages"; optionally update `"Gemini AI structures them"` copy on `DashboardPage.tsx:220`)

### 36.2 Feature B — Dedicated Workspace Overhaul (Two-Tier RBAC)

#### Current Reusable Baseline
- Existing single-tier project collaboration already exists:
  - Models: `ProjectMember` (`OWNER | TEAM_MEMBER | CLIENT`), `ProjectInvitation` (SHA-256 `tokenHash`, expiry, revocation, single-account acceptance), `ProjectComment`, `ProjectDecision`.
  - Auth helper: `server/src/services/collaborationAuthService.ts` (`resolveAnalysisAccess`).
  - Endpoints: `/api/analyses/:id/workspace`, `/api/invitations/accept`.
  - UI: `client/src/components/common/WorkspacePanel.tsx` (embedded in `ClarificationScopePage.tsx`), `client/src/pages/AcceptInvitePage.tsx` (`/invite/:token`).

#### Conflicts with Approved Requirements
1. **No first-class `Workspace` entity:** Currently, invitations and membership live directly on `Analysis` (`project` level). Users cannot belong to multiple workspaces or manage workspace-level membership independently from project access.
2. **Project roles mismatch:** Current roles are `OWNER | TEAM_MEMBER | CLIENT` (missing `EDITOR` and `VIEWER`, and `CLIENT` needs renaming/mapping to `CLIENT_REVIEWER` with backward-compatible reads).
3. **No join-request workflow or private/workspace visibility toggle:** `Analysis` has no `workspaceId` (`null` = private, `ObjectId` = shared with exactly one workspace).
4. **Embedded UI only:** No `/workspaces` or `/workspaces/:workspaceId` route or sidebar navigation entry in `AppShell.tsx`.

#### Required Schema & API Additions
- **New Models:**
  - `Workspace` (`name`, `slug`, `description`, `ownerId`, `createdAt`, `updatedAt`)
  - `WorkspaceMember` (`workspaceId`, `userId`, `role: 'WORKSPACE_OWNER' | 'WORKSPACE_ADMIN' | 'WORKSPACE_MEMBER'`, `joinedAt`, unique `{ workspaceId, userId }`)
  - `WorkspaceInvitation` (`workspaceId`, `tokenHash` unique, `role: 'WORKSPACE_ADMIN' | 'WORKSPACE_MEMBER'`, `expiresAt`, `revokedAt`, `acceptedBy`, `acceptedAt`)
  - `WorkspaceJoinRequest` (`workspaceId`, `userId`, `status: 'PENDING' | 'APPROVED' | 'REJECTED'`, `reviewedBy`, `reviewedAt`, unique partial pending index)
- **Updated Models:**
  - `Analysis`: add optional `workspaceId?: ObjectId | null` (`default: null` → private; never auto-grants access to all workspace members).
  - `ProjectMember`: expand role enum to `['PROJECT_OWNER', 'EDITOR', 'CLIENT_REVIEWER', 'VIEWER']` (support legacy aliases `'OWNER'`, `'TEAM_MEMBER'`, `'CLIENT'` during transition/migration script).
- **Critical Authorization Invariant:**
  - Membership in `WorkspaceMember` **NEVER** implies access to any `Analysis` in that workspace. Every analysis read/write/AI endpoint must require explicit ownership OR explicit `ProjectMember` record.
- **New Routes:** `/api/workspaces` (CRUD), `/api/workspaces/:wid/members`, `/api/workspaces/:wid/invitations`, `/api/workspaces/:wid/join-requests`, `/api/workspaces/invitations/accept`.
- **New Frontend Routes/Components:** `/workspaces` (`WorkspacesPage.tsx`), `/workspaces/:id` (`WorkspaceDetailPage.tsx`), sidebar link in `AppShell.tsx`, workspace selector & explicit member-grant UI in `WorkspacePanel.tsx`.

### 36.3 Feature C — Gmail Clarification Workflow (Replacing `mailto:`)

#### Current Baseline vs. Gap
- `client/src/lib/mailto.ts` uses `buildMailtoUri()` (`mailto:` opens external desktop mail app, max 1900 chars, single `recipient` field).
- `ClarificationComposerModal.tsx` has no To/CC/BCC chips, no workspace/project contact picker, and no private recent-recipients history.

#### Required Schema, API & Frontend Changes
- **New Models:**
  - `ProjectContact` (`analysisId`, `name`, `email`, `createdBy`, unique `{ analysisId, email }`) — visible only to project members.
  - `UserRecentRecipient` (`userId`, `email`, `lastUsedAt`, unique `{ userId, email }`) — strictly private to each user.
- **API:** `GET/POST/DELETE /api/analyses/:id/contacts` (requires project access), `GET/POST /api/settings/recent-recipients` (strictly `req.user!.id`).
- **Frontend (`client/src/lib/gmail.ts` replacing `mailto.ts`):**
  - Build `https://mail.google.com/mail/?view=cm&fs=1&to=...&cc=...&bcc=...&su=...&body=...` opened via `window.open(url, '_blank', 'noopener,noreferrer')`.
  - Support multiple `To`, `CC`, `BCC` email chips, contact suggestions from workspace members (if workspace project), project contacts, and private recent recipients, plus manual entry with optional "Save as project contact".
  - Retain copy-to-clipboard and URL-length guard (`~2000+` chars warning to copy body if exceeded).
  - Zero Gmail OAuth, zero direct sending, zero false "sent" indicator.

### 36.4 Feature D — Per-User & Per-Analysis AI Model Selection

#### Current Baseline vs. Gap
- `server/src/config/env.ts` configures global `AI_PROVIDER` (`asi1` default) and `ASI_ONE_MODEL` (`asi1-mini` default).
- `server/src/services/ai/geminiClient.ts` reads only global env vars; `Analysis` persists `aiProvider` (`'asi1' | 'gemini' | 'mock'`) but **no `aiModel`** field!
- `UserSettings` (`server/src/models/UserSettings.ts`) stores only `theme` — no `defaultAiModel`.
- `updateSettingsSchema` (`server/src/schemas/authSchemas.ts`) accepts only `theme` and `name`.

#### Required Schema, API & Frontend Changes
- **Supported Model IDs:** `'asi1-mini'` (default), `'asi1'`, `'asi1-ultra'`, `'gemini-3.5-flash-lite'`.
- **Schema:**
  - `UserSettings`: add `defaultAiModel: { type: String, enum: [...], default: 'asi1-mini' }`.
  - `Analysis`: add `aiModel: { type: String, enum: [...], default: 'asi1-mini' }` (backward-compatible default for legacy records).
- **Provider Abstraction (`geminiClient.ts`):**
  - Accept optional `providerOverride` & `modelOverride` in `generateStructuredJson()` (never silently falling back across providers; throws `503 AI_NOT_CONFIGURED` if that model's server-side API key is missing).
  - Mock mode (`AI_PROVIDER=mock` in non-prod) remains intact and ignores live keys.
- **Permissions (Enforced Server-Side):**
  - Private project (`workspaceId === null`): any authorized project member with access can change `aiModel`.
  - Workspace project (`workspaceId !== null`): **only `PROJECT_OWNER`** can change `aiModel`; other members can view it.
  - Triggering AI operations (`POST /analyses`, `/upload`, `/clarifications/compose`): `PROJECT_OWNER` and `EDITOR` only; `CLIENT_REVIEWER` and `VIEWER` receive `403`.
- **Frontend:** Default model selector in `SettingsPage.tsx`; per-analysis model selector on `DashboardPage.tsx`, `RequirementAnalysisPage.tsx`, and `ClarificationScopePage.tsx` (read-only badge when user lacks permission). Update `"Gemini AI structures them"` copy in `DashboardPage.tsx:220`.

### 36.5 Feature E — Guided Product Tour (11 Steps, 4 Chapters)

#### Current Baseline
- Zero onboarding/tour infrastructure exists today (`AppShell.tsx` has no Help trigger, `UserSettings` has no tour state).

#### Required Architecture
- **Schema (`UserSettings`):** add `tourState`: `{ completed: boolean, dismissed: boolean, currentChapter: number, currentStep: number, completedChapters: number[], updatedAt: Date }`.
- **API:** extend `GET/PATCH /api/settings` (or `/api/settings/tour`) to persist progress per authenticated user.
- **Frontend (`client/src/components/tour/`):**
  - `tourConfig.ts` (11 steps across 4 chapters mapped to real `data-tour="..."` attributes in `AppShell`, `DashboardPage`, `RequirementAnalysisPage`, `ClarificationScopePage`, `WorkspacesPage`, `SettingsPage`).
  - `TourProvider.tsx` & `SpotlightOverlay.tsx` (responsive spotlight card with Back, Next, Skip, Close; pauses at end of each chapter with persistent **Continue Tutorial** pill; chapter replay & restart via Help button in `AppShell` header).
  - Auto-starts once after first successful login and dashboard readiness (when `!tourState.completed && !tourState.dismissed`).
  - Zero fake/simulated projects created.

### 36.6 Recommended Milestone Sequence & Dependencies
1. **Milestone 1 — Remove Judge Demo & Slack Output + Update Model Catalog Copy** (lowest risk, clears obsolete paths before adding workspace/Gmail/tour).
2. **Milestone 2 — AI Model Selection (Per-User Default + Per-Analysis + Role Guards)** (`UserSettings`, `Analysis.aiModel`, `geminiClient` override, `SettingsPage`, `DashboardPage`).
3. **Milestone 3 — Workspace Overhaul (Two-Tier RBAC + Dedicated Pages)** (`Workspace`, `WorkspaceMember`, `WorkspaceInvitation`, `WorkspaceJoinRequest`, `Analysis.workspaceId`, new `ProjectMember` roles, `/workspaces` UI, explicit member-grant panel).
4. **Milestone 4 — Gmail Clarification Workflow** (depends on Milestone 1 Slack removal & Milestone 3 workspace member contacts; adds `ProjectContact`, `UserRecentRecipient`, `client/src/lib/gmail.ts`, To/CC/BCC modal UI).
5. **Milestone 5 — Guided Product Tour (11 Steps, 4 Chapters)** (must run **last** so `data-tour` targets point at final navigation, workspace, AI selector, and Gmail composer elements).
6. **Milestone 6 — Full Integration, Security, Migration Script & Regression Verification** (single comprehensive test pass across all features + Atlas `createIndexes()` update).

### 36.7 Key Risks & Migration Notes
- **Legacy `ProjectMember` roles:** Existing documents use `OWNER`, `TEAM_MEMBER`, `CLIENT`. Map them cleanly in an additive migration helper (`OWNER→PROJECT_OWNER`, `TEAM_MEMBER→EDITOR`, `CLIENT→CLIENT_REVIEWER`) or accept both during read resolution before migrating.
- **Historical `Analysis` records:** Existing records lack `workspaceId` (treated as `null` = private) and `aiModel` (inferred from `aiProvider`: `asi1→asi1-mini`, `gemini→gemini-3.5-flash-lite`).
- **Two-tier isolation risk:** Never allow a `WorkspaceMember` query to bypass `ProjectMember` checks on `GET /api/analyses/:id`, `listAnalyses`, comments, decisions, or contacts.
- **API key readiness:** Selecting `gemini-3.5-flash-lite` in production requires `GEMINI_API_KEY` to be configured on Render; if absent, fail cleanly with `503 AI_NOT_CONFIGURED` (never fall back silently).
- **Atlas indexes:** New collections (`Workspace`, `WorkspaceMember`, `WorkspaceInvitation`, `WorkspaceJoinRequest`, `ProjectContact`, `UserRecentRecipient`) must be added to `server/src/scripts/createIndexes.ts` using `Model.createIndexes()`.

### 36.8 Unresolved Questions for Review Before Milestone 1
1. Should legacy `ProjectMember` roles (`OWNER`, `TEAM_MEMBER`, `CLIENT`) be migrated permanently in a one-off script, or accepted as aliases alongside the new enum?
2. Should `CLIENT_REVIEWER` still be allowed to **answer** clarification questions (and persist `resolved` / `answer` text) directly on `ClarificationQuestion`, since today `questionController.ts` is owner-only?
3. When opening Gmail Compose with a very long email draft (`> ~2,000` chars), should the button still open Gmail with a truncated-body warning + Copy button, or block opening and prompt Copy?
4. Should any existing local/test `demo+*@briefready.local` users remain untouched in databases when Judge Demo code is removed?

---

## 37. Milestone 1 — Judge Demo Mode & Slack Clarification Removal

**Branch:** `kavish` (based on `730131e`). No pushes performed; one scoped local commit created.

### 37.1 Removal A — Judge Demo Mode
- **Deleted files:**
  - `server/src/controllers/demoController.ts`
  - `server/src/routes/demoRoutes.ts`
  - `client/e2e/demo-and-workspace.spec.ts`
- **Backend changes:**
  - `server/src/app.ts` — removed `demoRoutes` import and `/api/demo` route mount.
  - `server/src/models/User.ts` — removed `isDemo` and `demoExpiresAt` schema fields/types.
  - `server/src/middleware/auth.ts` — removed `isDemo demoExpiresAt` selection and demo-expiry check.
  - `server/tests/integration/workspaceAndDemo.integration.test.ts` — removed judge demo session isolation test block; retained workspace/invitation/RBAC tests.
- **Frontend changes:**
  - `client/src/pages/AuthPages.tsx` — removed `Try Judge Demo` button, `handleTryDemo`, `demoLoading`, divider, and helper text.
  - `client/src/contexts/AuthContext.tsx` — removed `DemoSessionResponse`, `startDemoSession`, and `isDemo` wiring.
  - `client/src/components/layout/AppShell.tsx` — removed `Judge Demo Mode` banner, `resettingDemo`, `handleResetDemo`, and unused `api` import.
  - `client/src/types/index.ts` — removed `isDemo` and `demoExpiresAt` on `User`.
  - `client/src/__tests__/WorkspaceAndDemo.test.tsx` — removed demo login test and updated describe/test labels.
- **Data preservation:** No database records were deleted, modified, or migrated. Any existing `demo+*@briefready.local` users and their analyses remain untouched in MongoDB; they simply receive no special demo-mode treatment in application code.

### 37.2 Removal B — Slack Clarification Output
- **Backend changes:**
  - `server/src/schemas/analysisSchemas.ts` — narrowed `composeClarificationSchema.channel` to `z.literal('EMAIL').default('EMAIL')`.
  - `server/src/services/ai/composerService.ts` — removed `SLACK_SYSTEM_INSTRUCTION`, `slackDraftSchema`, and the `SLACK` branch; narrowed `ComposerChannel` to `'EMAIL'`.
  - `server/src/services/ai/mockProvider.ts` — removed the `CHANNEL === 'SLACK'` branch from `buildDeterministicComposerDraft`.
  - `server/src/evaluation/benchmarkRunner.ts` — moved `slackDraftSchema` and `SLACK_SYSTEM_INSTRUCTION` locally as historical Phase 4.2C evaluation-only constants so production `composerService.ts` has zero Slack exports while the evaluation runner continues to compile cleanly.
  - `server/tests/unit/composer.test.ts` — updated to assert `EMAIL` is accepted and `SLACK` is rejected.
  - `server/tests/integration/composer.integration.test.ts` — updated to verify `POST /api/analyses/:id/clarifications/compose` rejects `channel: 'SLACK'` with HTTP `400`.
- **Frontend changes:**
  - `client/src/components/common/ClarificationComposerModal.tsx` — removed channel switcher, Slack state/handlers/editor/copy UI, and `Demo Mode · Mock AI` label; preserved Email draft generation, editing, overwrite confirmation, clipboard copy, and `mailto:` link.
  - `client/src/__tests__/ClarificationComposer.test.tsx` — updated to Email-only and asserted Slack button is not rendered.
  - `client/e2e/full.spec.ts` — updated composer E2E flow to Email-only.
- **Preserved items:**
  - Historical Phase 4.2C benchmark artifacts (`server/benchmark-output/` and `server/src/evaluation/`).
  - Deterministic dependency engine Slack rule (`server/src/services/ai/dependencyRules.ts`).
  - Input-source examples mentioning Slack messages (`client/src/pages/DashboardPage.tsx:220`, `client/src/pages/LandingPage.tsx:64`).

### 37.3 Focused Verification Results
- **Server:**
  - `npm.cmd run typecheck` (`tsc --noEmit`): PASS
  - `npm.cmd run build` (`tsc`): PASS
  - `npx.cmd vitest run --fileParallelism=false --testTimeout=30000 tests/unit/composer.test.ts tests/unit/authSecurity.test.ts`: PASS (`composer.test.ts` 2/2, `authSecurity.test.ts` 4/4)
  - `TEST_MONGODB_URI=mongodb://127.0.0.1:27017/briefready_test npx.cmd vitest run --fileParallelism=false --testTimeout=90000 tests/unit/corsAndCookies.test.ts tests/integration/composer.integration.test.ts tests/integration/workspaceAndDemo.integration.test.ts tests/integration/api.integration.test.ts`: PASS (4/4 files, 10/10 tests)
    - Note: On the initial cold run of `corsAndCookies.test.ts`, the first test hit the 30s timeout during dynamic `import('../../src/app')` (63s); rerunning with `--testTimeout=90000` passed all 4 tests cleanly.
- **Client:**
  - `npm.cmd run typecheck` (`tsc -b`): PASS
  - `npm.cmd run build` (`tsc -b && vite build`): PASS
  - `npx.cmd vitest run --fileParallelism=false --pool=threads src/__tests__/ClarificationComposer.test.tsx src/__tests__/WorkspaceAndDemo.test.tsx`: PASS (2/2 files, 6/6 tests)

---

## 38. Milestone 2 — Two-Tier Workspace Architecture & Collaboration Overhaul

**Branch:** `kavish` (based on `b30a434`). No pushes performed; one scoped local commit created.

### 38.1 Architecture & New Models
- **Two independent permission layers:**
  1. **Workspace Layer:** `WORKSPACE_OWNER`, `WORKSPACE_ADMIN`, `WORKSPACE_MEMBER` (enforced by `server/src/services/workspaceAuthService.ts`).
  2. **Project Layer:** `PROJECT_OWNER`, `EDITOR`, `CLIENT_REVIEWER`, `VIEWER` (enforced by `server/src/services/collaborationAuthService.ts`).
- **Isolation guarantee:** `resolveAnalysisAccess` inspects **only** `Analysis.userId` and explicit `ProjectMember` records. Workspace membership — including `WORKSPACE_OWNER` and `WORKSPACE_ADMIN` — **never** grants access to any project's contents.
- **Single-workspace association:** `Analysis.workspaceId` (`ObjectId | null`, default `null`) represents either a private project (`null`) or a project associated with exactly one workspace.
- **New Mongoose models:**
  - `server/src/models/Workspace.ts` (includes hashed, expirable, revocable shareable invite link metadata)
  - `server/src/models/WorkspaceMember.ts` (unique `{ workspaceId, userId }`)
  - `server/src/models/WorkspaceInvitation.ts` (hashed tokens, partial unique active `{ workspaceId, email }`, resend count)
  - `server/src/models/WorkspaceJoinRequest.ts` (partial unique `PENDING` `{ workspaceId, userId }`)
  - `server/src/models/ProjectAccessRequest.ts` (partial unique `PENDING` `{ analysisId, userId }`)
- **Updated Mongoose models:**
  - `server/src/models/Analysis.ts` — added `workspaceId` + compound index `{ workspaceId: 1, updatedAt: -1 }`.
  - `server/src/models/ProjectMember.ts` — expanded enum to include new roles + legacy aliases (`OWNER`, `TEAM_MEMBER`, `CLIENT`) with `normalizeProjectRole()`.
  - `server/src/models/ProjectInvitation.ts` — expanded enum + `normalizeInviteRole()`; new writes always use normalized roles.
  - `server/src/models/ClarificationQuestion.ts` — added `clientResponse`, `clientRespondedBy`, `clientRespondedAt` for `CLIENT_REVIEWER` answers while unresolved.

### 38.2 Backend APIs
- **New Workspace APIs (`/api/workspaces`, `server/src/routes/workspacesRoutes.ts`):**
  - `GET /api/workspaces`, `POST /api/workspaces`
  - `GET /api/workspaces/:workspaceId`, `PATCH /api/workspaces/:workspaceId`, `DELETE /api/workspaces/:workspaceId` (preserves all projects as `workspaceId: null` private projects)
  - `POST /api/workspaces/:workspaceId/transfer-ownership`
  - `PATCH /api/workspaces/:workspaceId/members/:memberId`, `DELETE /api/workspaces/:workspaceId/members/:memberId` (revokes dependent project memberships and converts departing owner's projects in that workspace to private)
  - `POST /api/workspaces/:workspaceId/invitations`, `POST .../invitations/:inviteId/resend`, `DELETE .../invitations/:inviteId`, `POST /api/workspaces/invitations/accept`
  - `POST /api/workspaces/:workspaceId/invite-link`, `DELETE /api/workspaces/:workspaceId/invite-link`, `GET /api/workspaces/join/:token`, `POST /api/workspaces/join/:token`
  - `POST /api/workspaces/:workspaceId/join-requests/:requestId/review`
  - `POST /api/workspaces/:workspaceId/projects/:analysisId/request-access`
- **Updated Project Collaboration APIs (`server/src/routes/workspaceRoutes.ts` & `analysisRoutes.ts`):**
  - `PATCH /api/analyses/:id/workspace/settings` — associate with one workspace the owner belongs to, or set private (`null`).
  - `POST /api/analyses/:id/workspace/members` — explicitly grant a workspace member a project role.
  - `PATCH /api/analyses/:id/workspace/members/:memberId` — change project member role.
  - `POST /api/analyses/:id/workspace/access-requests/:requestId/review` — approve/reject pending access requests.
  - `POST /api/analyses/:id/questions/:questionId/answer` — allows `PROJECT_OWNER`, `EDITOR`, and `CLIENT_REVIEWER` to submit/edit their own answer while unresolved; blocks `VIEWER`.
  - Updated `analysisController`, `questionController`, `scopeController`, `composerController`, and `briefController` to enforce `resolveAnalysisAccess` capabilities consistently (`VIEWER` read-only, `CLIENT_REVIEWER` cannot edit requirements/scope or trigger AI, `EDITOR` cannot delete project or manage membership).

### 38.3 Dedicated Frontend
- `client/src/pages/WorkspacesPage.tsx` (`/workspaces`) — overview cards, role badges, counts, create workspace modal, join-by-link modal.
- `client/src/pages/WorkspaceDetailPage.tsx` (`/workspaces/:workspaceId`) — tabs for Projects (accessible + metadata-only discoverable projects with Request Access), Members, Invitations & Links, Join Requests, and Settings.
- `client/src/pages/WorkspaceInviteAcceptPage.tsx` (`/workspaces/invite/:token`, `/workspaces/join/:token`) — handles unauthenticated sign-in/register redirects and authenticated accept/request-to-join.
- `client/src/components/common/WorkspacePanel.tsx` — upgraded with Privacy/Workspace selector, explicit workspace member granting, role changes, pending access request review, and role-aware controls (`VIEWER` read-only).
- `client/src/components/layout/AppShell.tsx` & `client/src/App.tsx` — added **Workspaces** nav link and routes.

### 38.4 Legacy Migration & Indexes
- **Migration script:** `server/src/scripts/migrateProjectRoles.ts` (`npm run db:migrate-roles` dry-run by default; `--apply` to update). Idempotently maps `OWNER→PROJECT_OWNER`, `TEAM_MEMBER→EDITOR`, `CLIENT→CLIENT_REVIEWER` on `ProjectMember` and `TEAM_MEMBER→EDITOR`, `CLIENT→CLIENT_REVIEWER` on `ProjectInvitation`. Never deletes records.
- **Indexes:** Added `Workspace`, `WorkspaceMember`, `WorkspaceInvitation`, `WorkspaceJoinRequest`, and `ProjectAccessRequest` to `server/src/scripts/createIndexes.ts` (uses idempotent `createIndexes()`, never `syncIndexes()`).
- **Manual Atlas deployment step:** Run `npm run db:indexes` and `npm run db:migrate-roles` (dry-run first, then `-- --apply`) against Atlas with a user holding `readWrite` + `createIndex` permissions. Not executed against production in this milestone.

### 38.5 Verification Results
- **Server:**
  - `npm.cmd run typecheck` (`tsc --noEmit`): **PASS**
  - `npm.cmd run build` (`tsc`): **PASS**
  - `TEST_MONGODB_URI=mongodb://127.0.0.1:27017/briefready_test` integration tests:
    - `tests/integration/workspacesOverhaul.integration.test.ts`: **PASS** (2/2 — two-tier isolation, invite/join-request/approval, Workspace Admin boundaries, project privacy, `CLIENT_REVIEWER`/`VIEWER` guards, safe workspace deletion, idempotent role migration). Also wrapped env mock flags in `vi.hoisted(...)` after the initial run noticed `beforeAll` ran after static `app` import.
    - `tests/integration/workspaceAndDemo.integration.test.ts`: **PASS** (1/1 — updated 4 legacy role assertions to `CLIENT_REVIEWER`/`EDITOR`).
    - `tests/integration/composer.integration.test.ts`: **PASS** (2/2)
    - `tests/integration/api.integration.test.ts`: **PASS** (3/3)
- **Client:**
  - `npm.cmd run typecheck` (`tsc -b`): **PASS** (after replacing missing `EmptyState` import in `WorkspacesPage.tsx` with `<Card>`)
  - `npm.cmd run build` (`tsc -b && vite build`): **PASS**
  - `npx.cmd vitest run --fileParallelism=false --pool=forks src/__tests__/WorkspaceAndDemo.test.tsx`: **PASS** (3/3)

### 38.6 Remaining Limitations
- Production Atlas indexes and legacy role migration have not been executed yet (manual deployment steps above).
- Client-side `CLARIFICATION` question answer input UI on `ClarificationScopePage.tsx` can be wired to the new `POST /api/analyses/:id/questions/:questionId/answer` endpoint in a follow-up UI pass.
- No email sending is configured (invitations produce copyable secure links, consistent with Round 3 decisions).

### 38.7 Milestone 2 Final Closure — CLIENT_REVIEWER Clarification Answer UI
- **Backend metadata polish (no schema change):**
  - `server/src/controllers/analysisController.ts` (`getAnalysis`) and `server/src/controllers/questionController.ts` (`getQuestions`, `answerQuestion`) now populate `clientRespondedBy` (`name email`) so authorized members immediately see responder identity and timestamp.
- **Frontend UI (`client/src/pages/ClarificationScopePage.tsx`, `client/src/types/index.ts`):**
  - Added inline **Client Response** display and editor inside each clarification question card backed by `POST /api/analyses/:id/questions/:questionId/answer`.
  - `CLIENT_REVIEWER` can submit and edit their own answer only while `!q.resolved`; resolved questions show a locked state notice explaining edits are disabled.
  - `VIEWER` remains strictly read-only (no Submit/Edit Answer, no question/priority/resolve/delete/composer controls).
  - Question editing, resolution, deletion, priority, and composer controls are gated behind `canEditRequirements` / `canTriggerAi` (backend remains authoritative).
- **Focused verification:**
  - Server: `npm.cmd run typecheck` **PASS**, `tests/integration/workspacesOverhaul.integration.test.ts` **PASS** (2/2, covering answer submit, edit while unresolved, populated `clientRespondedBy.email` & `clientRespondedAt`, `403` after resolution, and `403` for `VIEWER`).
  - Client: `npm.cmd run typecheck` **PASS**, `npm.cmd run build` **PASS**, `src/__tests__/ClarificationAnswers.test.tsx` **PASS** (2/2).

---

## 39. Milestone 3 — AI Model Selection & Per-Analysis Configuration

**Branch:** `kavish` (based on `60a941b`). No pushes performed; one scoped local commit created.

### 39.1 Supported Models & Registry
- Centralized registry: `server/src/services/ai/modelRegistry.ts` and `client/src/lib/aiModels.ts`.
- Supported selectable models:
  - `asi1-mini` (**ASI:One Mini**, default) — `asi1`
  - `asi1` (**ASI:One**) — `asi1`
  - `asi1-ultra` (**ASI:One Ultra**) — `asi1`
  - `gemini-3.5-flash-lite` (**Gemini**) — `gemini`

### 39.2 Two-Level Persistence & Legacy Compatibility
- **Personal default (`UserSettings.defaultAiModel`):** defaults to `'asi1-mini'`, validated and persisted via `GET /api/settings` and `PATCH /api/settings`. Note: schema enum/default are inlined in `UserSettings.ts` to avoid circular module initialization with `modelRegistry.ts`.
- **Per-analysis (`Analysis.aiModel`):** persisted on creation (text and document upload) using creator's explicit override or personal default (`asi1-mini` fallback). Changing a user's personal default never modifies existing analyses.
- **Legacy compatibility (no destructive backfill required):** `resolveAnalysisEffectiveModel()` deterministically resolves analyses missing `aiModel` from `aiProvider` (`gemini → gemini-3.5-flash-lite`, otherwise `asi1-mini`). `Analysis.toJSON()` always returns an effective `aiModel`.

### 39.3 Centralized Model Resolution & AI Workflows Covered
- `generateStructuredJson()` in `server/src/services/ai/geminiClient.ts` accepts `model?: AiModelId` and resolves provider + model strictly from `resolveModelSpec(options.model)` without silently falling back to another provider or global `AI_PROVIDER` / `ASI_ONE_MODEL`.
- Missing `GEMINI_API_KEY` or `ASI_ONE_API_KEY` throws HTTP `503` with error code `AI_NOT_CONFIGURED`.
- Integrated across all LLM-powered workflows:
  - `analyzeRequirements` (`server/src/services/ai/requirementAnalysisService.ts`)
  - `generateQuestionsAndScope` (`server/src/services/ai/questionsAndScopeService.ts`)
  - `composeClarificationDraft` (`server/src/services/ai/composerService.ts` + `composerController.ts`, reading `resolveAnalysisEffectiveModel(access.analysis)`)
  - Deterministic services (`dependencyAnalysisService.ts`, `briefSyncService.ts`) do not make LLM calls.

### 39.4 Authorization Policy (`PATCH /api/analyses/:id/model`)
- Added `canChangeModel` to `resolveAnalysisAccess()` in `server/src/services/collaborationAuthService.ts`:
  - **Private analyses (`workspaceId: null`):** all authorized project roles (`PROJECT_OWNER`, `EDITOR`, `CLIENT_REVIEWER`, `VIEWER`) may change the selected model. Model-change permission never grants AI execution permission.
  - **Workspace analyses (`workspaceId != null`):** only `PROJECT_OWNER` may change the model. `EDITOR`, `CLIENT_REVIEWER`, `VIEWER`, `WORKSPACE_OWNER`, and `WORKSPACE_ADMIN` receive `403`.
- AI execution remains restricted to `PROJECT_OWNER` and `EDITOR` (`canTriggerAi`).
- Unsupported model identifiers are rejected with HTTP `400`.

### 39.5 UI Changes
- New reusable `client/src/components/common/AiModelSelector.tsx` (`cards` and `compact` variants).
- `SettingsPage.tsx`: **Default AI Model** selector card (states clearly it applies to newly created analyses only).
- `DashboardPage.tsx`: preselects user's personal default and sends `aiModel` on both `POST /api/analyses` and `POST /api/analyses/upload`.
- `RequirementAnalysisPage.tsx`: compact `Model: ...` badge + **AI Configuration** card. Editable for all authorized users on private analyses and for `PROJECT_OWNER` on workspace analyses; non-owners on workspace analyses see the selected model and `"Model selection is managed by the project owner."`.

### 39.6 Focused Verification Results
- **Server:**
  - `npm.cmd run typecheck` (`tsc --noEmit`): **PASS**
  - `npm.cmd run build` (`tsc`): **PASS**
  - `tests/integration/aiModelSelection.integration.test.ts`: **PASS** (3/3 — default/update/override/isolation, legacy compatibility, private vs workspace authorization across all roles + `WORKSPACE_OWNER`, `CLIENT_REVIEWER`/`VIEWER` AI-trigger blocks, invalid model `400`, missing `GEMINI_API_KEY` & `ASI_ONE_API_KEY` returning `503 AI_NOT_CONFIGURED` without fallback, no credentials leaked).
- **Client:**
  - `npm.cmd run typecheck` (`tsc -b`): **PASS**
  - `npm.cmd run build` (`tsc -b && vite build`): **PASS**
  - `src/__tests__/AiModelSelection.test.tsx`: **PASS** (3/3 — Settings persistence, Dashboard default preselection & override, Workspace non-owner read-only explanation).

---

## 40. Milestone 4 — Gmail Clarification Workflow

**Branch:** `kavish` (based on `6045527`). No pushes performed; one scoped local commit created.

### 40.1 Architecture & New Models
- **Project-scoped contacts (`server/src/models/ProjectContact.ts`):** stores `analysisId`, `name`, lowercase `email`, optional `organization`, `createdBy`, unique compound index `{ analysisId: 1, email: 1 }`.
- **User-private recent recipients (`server/src/models/UserRecentRecipient.ts`):** stores `userId`, lowercase `email`, `name`, `lastUsedAt`. Strictly scoped to the authenticated user, bounded to `MAX_RECENT_RECIPIENTS_PER_USER = 20`, unique compound index `{ userId: 1, email: 1 }`, sorted index `{ userId: 1, lastUsedAt: -1 }`. **Never** stores email subjects or bodies.
- **Indexes:** Added both models to `server/src/scripts/createIndexes.ts` (uses idempotent `createIndexes()`, never `syncIndexes()`).

### 40.2 Backend APIs (`server/src/routes/contactsRoutes.ts`, `contactsController.ts`)
- `GET /api/analyses/:id/contacts` — requires `resolveAnalysisAccess`. Returns `projectContacts` (project-only), `workspaceMembers` (only if `analysis.workspaceId` is non-null; minimal `{ userId, name, email, workspaceRole }`, never exposes project content), and `canManageContacts`.
- `POST /api/analyses/:id/contacts` — requires `canEditRequirements` (`PROJECT_OWNER | EDITOR`), validates email, returns `409` on duplicate.
- `PATCH /api/analyses/:id/contacts/:contactId` & `DELETE /api/analyses/:id/contacts/:contactId` — scoped to `{ _id, analysisId }`, prevents cross-project access (`404`).
- `GET /api/contacts/recent` & `POST /api/contacts/recent` — strictly scoped to `req.user!.id`, strips any extra fields via Zod, deduplicates, trims beyond 20 entries.

### 40.3 Gmail Web Compose Handoff & Long-Draft Handling
- New helper `client/src/lib/gmail.ts`:
  - Uses `https://mail.google.com/mail/?view=cm&fs=1` with URL-encoded `to`, `cc`, `bcc`, `su`, and `body`.
  - Cross-category deduplication: `To` takes precedence over `CC`, `CC` over `BCC`.
  - Conservative URL threshold: `MAX_GMAIL_URL_LENGTH = 2000`.
  - When the complete encoded URL exceeds `2000` chars: **never** silently truncates the body; omits `body` from the URL while keeping recipients and subject, displays a clear warning, and instructs the user to use **Copy Full Email**.
  - Opens Gmail via `window.open(url, '_blank', 'noopener,noreferrer')`, handling popup blocking explicitly.
  - BriefReady **never** sends emails, never uses `mailto:`, and never displays false "Sent" / "Delivered" statuses.

### 40.4 Recipient Picker & Composer UX
- New `client/src/components/common/RecipientPicker.tsx` supporting **To / CC / BCC**, search across **Project Contacts**, **Workspace Members** (workspace-associated analyses only), and **Your Recent Recipients** (private), plus **Manual Recipient** entry with **Use once** or **Save as project contact**.
- Updated `client/src/components/common/ClarificationComposerModal.tsx` to integrate `RecipientPicker`, preserve editable draft state across recipient changes and Gmail handoffs, copy full untruncated email, and record recent recipients only on actual selection or Gmail handoff.

### 40.5 Focused Verification Results
- **Server:**
  - `npm.cmd run typecheck` (`tsc --noEmit`): **PASS**
  - `npm.cmd run build` (`tsc`): **PASS**
  - `tests/integration/gmailContacts.integration.test.ts`: **PASS** (2/2 — isolation, role boundaries, workspace non-member `403`, cross-project `404`, duplicate `409`, invalid email `400`, private recent recipients bounded to 20 with zero subject/body persisted)
- **Client:**
  - `npm.cmd run typecheck` (`tsc -b`): **PASS**
  - `npm.cmd run build` (`tsc -b && vite build`): **PASS**
  - `src/__tests__/GmailComposer.test.tsx`: **PASS** (3/3 — URL encoding/dedupe/threshold, recipient picker/Gmail new tab/draft preservation/popup block, long-draft warning + Copy Full Email)
  - `src/__tests__/ClarificationComposer.test.tsx`: **PASS** (3/3)

### 40.6 Deployment Notes
- Run `npm run db:indexes` manually against MongoDB Atlas to create indexes for `ProjectContact` and `UserRecentRecipient` before deploying.
- No Gmail OAuth credentials or email-service environment variables are required.

### 40.7 Milestone 4 Final Closure — Reliable Gmail Popup Detection & Opener Isolation
- **Bug found:** Calling `window.open(url, '_blank', 'noopener,noreferrer')` always returns `null` per the HTML Living Standard (even when the tab opens), causing false popup-blocked warnings in real browsers.
- **Fix (`client/src/lib/gmail.ts`):** `openGmailComposeWindow()` now synchronously calls `window.open('about:blank', '_blank')` inside the user click handler, verifies `!win || win.closed || typeof win.closed === 'undefined'`, immediately severs `win.opener = null`, and navigates via `win.location.replace(url)` (with `location.href` fallback).
- **Security preserved:** Gmail never retains access to the BriefReady window through `window.opener`; no `mailto:`, OAuth, or email sending was introduced; URL encoding, threshold, and draft preservation remain unchanged.
- **Verification:** `client` `npm.cmd run typecheck` **PASS**, `npm.cmd run build` **PASS**, `src/__tests__/GmailComposer.test.tsx` **PASS** (3/3 — verified `about:blank` open, `fakePopup.opener === null`, `location.replace` to Gmail URL, no false popup warning, and genuine `null` return triggers popup-blocked warning). Note: automated unit tests run in jsdom rather than live Chrome; interactive manual Chrome smoke test recommended before release.

---

## 41. Phase 5 — Frontend UX Restructuring & Polish

**Branch:** `kavish` (based on `797cc74`). No pushes performed; one scoped local commit created.

### 41.1 Three-Stage Analysis Workflow & Separate Project Collaboration
- New shared navigation `client/src/components/common/ProjectWorkflowNav.tsx` separates:
  1. `1. Requirement Analysis` (`/analyses/:id/requirements`)
  2. `2. Clarification & Scope` (`/analyses/:id/clarification`) — now contains Section A (Clarification Questions) + Section B (Scope Checklist) only.
  3. `3. Final Project Brief` (`/analyses/:id/brief`, new `FinalBriefPage.tsx`)
  - Separate non-numbered destination: `Project Collaboration` (`/analyses/:id/collaboration`, new `ProjectCollaborationPage.tsx`).

### 41.2 Dedicated Project Collaboration Page (`/analyses/:id/collaboration`)
- Three tabs accessible to all project members (backend + UI enforce role boundaries):
  1. **Access & Members** (single scrollable page with 4 sections, no subtabs):
     - A. Project Visibility & Workspace Association (Private vs single Workspace + direct workspace link)
     - B. Project Members (roles, owner management)
     - C. Pending Invitations & Workspace Grants (direct workspace member grants, external invite links, Pending/Accepted/Expired/Revoked status, role descriptions, revoke)
     - D. Project Access Requests (pending requests with Approve + role selector / Reject)
  2. **Discussion** — chronological comment feed with author, timestamp, **Edited** indicator (`editedAt`), edit/delete for own comments, and `PROJECT_OWNER` moderation delete; `VIEWER` read-only.
  3. **Decisions** — separate append-only decision-history timeline supporting `SCOPE_APPROVAL`, `SCOPE_REJECTION`, `DECISION_NOTE`, and `supersedesId` (visually marking superseded entries without deleting/editing history). Updated `collaborationAuthService.ts` so `PROJECT_OWNER`, `EDITOR`, and `CLIENT_REVIEWER` can record/approve scope decisions while `VIEWER` remains read-only.

### 41.3 Workspace Creation Wizard (`client/src/pages/WorkspacesPage.tsx`)
- Upgraded `Create Workspace` modal into a 4-step guided flow:
  1. **Details** (name, description)
  2. **Add Projects** (checkbox list of user's eligible private projects only; projects already in another workspace are excluded and never transferred silently; backed by `initialProjectIds` in `POST /api/workspaces`)
  3. **Invite Members** (optional email invitations with role)
  4. **Review & Create** (summary before single-submit creation)

### 41.4 Final Project Brief Preview / Edit & Gmail Plain-Text Sanitization
- `FinalBriefPage.tsx` defaults to **Preview Mode** using safe zero-dependency JSX renderer `client/src/components/common/MarkdownPreview.tsx` (zero `dangerouslySetInnerHTML`, no XSS).
- **Edit Markdown** mode preserves unsaved edits across mode switches and keeps Copy Brief, Export `.md`, Regenerate/Sync, and Save Brief intact.
- Added `stripMarkdownForEmail()` in `client/src/lib/gmail.ts` so composed emails copied or handed off to Gmail do not expose literal `**bold**` or `## heading` markers.

### 41.5 Image Input Removal
- Removed `.png`, `.jpg`, `.jpeg`, `.webp` and OCR processing from `server/src/services/documentParserService.ts` and `client/src/pages/DashboardPage.tsx`. PDF, DOCX, TXT, and plain text remain supported.
- Removed obsolete `server/tests/unit/imageParser.test.ts` and `server/tests/helpers/syntheticTextPng.ts`; updated `documentParser.test.ts` and `upload.integration.test.ts` to verify image rejection (`400 UNSUPPORTED_FILE_TYPE`).

### 41.6 Shared Custom `Select` & Modal Scrolling Fix
- New `client/src/components/ui/Select.tsx` styled like the account dropdown (`bg-surface-elevated`, `border-line`, `rounded-xl`, `shadow-card`), portal-rendered to `document.body` with viewport-aware positioning (smart upward flip, horizontal clamping, keyboard `ArrowDown`/`ArrowUp`/`Enter`/`Escape`, click-outside) so menus never clip inside modals/scroll containers. Applied across `AiModelSelector`, `RequirementAnalysisPage`, `WorkspaceDetailPage`, `ProjectCollaborationPage`, and `WorkspacesPage`.
- Upgraded `Modal` in `client/src/components/ui/Primitives.tsx` with `100dvh`/`100vh` height caps, `flex-col` layout, non-shrinking header, `flex-1 min-h-0 overflow-y-auto overscroll-contain` body, optional sticky `footer`, `Escape` handling, and `document.body.style.overflow` scroll locking.
- `ClarificationComposerModal.tsx` now places **Copy Full Email** and **Open in Gmail** in the sticky `footer`, keeping header and actions reachable even when **Add Recipients** expands.

### 41.7 Focused Verification Results
- **Server:**
  - `npm.cmd run typecheck`: **PASS**
  - `npm.cmd run build`: **PASS**
  - `tests/integration/workspaceAndDemo.integration.test.ts`: **PASS** (1/1 — updated for Phase 5 `EDITOR` decision permission + comment edit/delete moderation)
  - `tests/integration/upload.integration.test.ts`: **PASS** (4/4 — TXT, PDF, DOCX, unsupported `.png` rejected with `400`)
  - `tests/unit/documentParser.test.ts`: **PASS** (7/7)
- **Client:**
  - `npm.cmd run typecheck`: **PASS**
  - `npm.cmd run build`: **PASS** (`tsc -b && vite build`)
  - `src/__tests__/Phase5Ux.test.tsx`: **PASS** (6/6 — `MarkdownPreview` XSS safety, `stripMarkdownForEmail`, `Select` keyboard/portal, `Modal` body scroll lock & sticky footer, `ProjectWorkflowNav`, `FinalBriefPage` Preview/Edit preservation)
  - `src/__tests__/AiModelSelection.test.tsx`: **PASS** (3/3)
  - `src/__tests__/GmailComposer.test.tsx`: **PASS** (3/3)
  - `src/__tests__/ClarificationAnswers.test.tsx`: **PASS** (2/2)
- **Browser / Playwright note:** Real-browser Playwright E2E regression was not executed in Phase 5 (reserved for the final integrated regression milestone; `client/e2e/full.spec.ts` should be updated in that final milestone for the new 3-stage `/analyses/:id/brief` route).

---

## 42. Phase 6 — Guided Product Tour

### 42.1 Overview & Alignment with Phase 5
- Implemented a **4-chapter, 12-step** interactive Guided Product Tour (`client/src/tour/tourConfig.ts`) accurately reflecting the Phase 5 UI:
  - **Chapter 1 — Getting Started** (Steps 1–3): Dashboard & Navigation (`/dashboard`), Creating an Analysis (`create-analysis-card`), Providing Client Requirements (`client-request-input`, PDF/DOCX/TXT + plain text; no image OCR).
  - **Chapter 2 — Understanding AI Findings** (Steps 4–6): Requirement Findings (`requirement-findings`), Ambiguity & Dependency Insights (`analysis-insights`), Clarification Questions (`clarification-questions`).
  - **Chapter 3 — Clarifying and Finalizing Scope** (Steps 7–9): Scope Checklist (`scope-checklist`), Gmail Clarification Composer (`compose-email-btn`, Gmail handoff only; no Slack), Final Project Brief (`final-brief-card`, Step 3 of the 3-stage workflow).
  - **Chapter 4 — Working Together and Personalization** (Steps 10–12): Project Collaboration (`collaboration-tabs`, explicitly described as a separate destination rather than Step 4), Workspaces (`workspaces-overview`), AI Model Selection (`settings-ai-model`).
- Zero fake projects, synthetic analysis results, mock workspace data, or AI calls are created during the tour. When a user with no analyses enters Chapter 2 or Chapter 3, the tour displays an informative notice inviting them to create a real analysis first or jump to Chapter 4 while preserving their saved progress.

### 42.2 Server-Side User-Scoped Persistence
- **`server/src/models/UserSettings.ts`**: Added `ProductTourStatus`, `ProductTourState`, `DEFAULT_PRODUCT_TOUR_STATE`, and the `productTour` subdocument on `UserSettings` (scoped per `userId`).
- **`server/src/schemas/authSchemas.ts`**: Added `productTourSchema` (validated steps 1–12, chapters 1–4, valid status enum) to `updateSettingsSchema`.
- **`server/src/controllers/settingsController.ts`**: Persisted `productTour` updates via `PATCH /api/settings` and returned user-scoped `settings.productTour` on `/api/auth/register`, `/api/auth/login`, and `/api/auth/me`.

### 42.3 Frontend Tour Engine, Overlay & Controls
- **`client/src/contexts/TourContext.tsx`**: Manages automatic first-login launch on `/dashboard` (only once when `status === 'not_started' && !hasSeen` and `[data-tour="sidebar-nav"]` is mounted), cross-route navigation, chapter-end pauses (after Steps 3, 6, and 9), non-destructive completed-chapter review (`reviewSession` preserves `returnToState`), `Restart Current Chapter`, `Skip Tutorial`, `Exit Tutorial`, `Pause & Close`, and `Help → Product Tour` replay.
- **`client/src/components/tour/SpotlightOverlay.tsx`**: Renders the spotlight ring, desktop/tablet floating dialog, responsive mobile bottom sheet, `Escape`-key dismissal, `prefers-reduced-motion` scroll handling, missing-target fallback notice, chapter-completion banner, and persistent `Continue Tutorial` floating pill with its 4-item menu (`Continue Tutorial`, `Review Completed Chapter`, `Restart Current Chapter`, `Exit Tutorial`).
- **`client/src/components/layout/AppShell.tsx`**: Added `data-tour="sidebar-nav"` and the **Help → Product Tour** header menu (`data-tour="help-menu"`).
- Added `data-tour` attributes across `DashboardPage.tsx`, `RequirementAnalysisPage.tsx`, `ClarificationScopePage.tsx`, `FinalBriefPage.tsx`, `ProjectCollaborationPage.tsx`, `WorkspacesPage.tsx`, and `SettingsPage.tsx`.

### 42.4 Focused Verification Results
- **Server:**
  - `npm.cmd run typecheck`: **PASS**
  - `npm.cmd run build`: **PASS**
  - `tests/integration/productTourSettings.integration.test.ts`: **PASS** (3/3 — default `not_started` state + logout/login restoration, strict per-user isolation, `400` validation rejection for invalid payloads)
- **Client:**
  - `npm.cmd run typecheck`: **PASS**
  - `npm.cmd run build`: **PASS** (`tsc -b && vite build`)
  - `src/__tests__/ProductTour.test.tsx`: **PASS** (5/5 — 4 chapters / 12 steps Phase 5 accuracy, first-login auto-launch & persistence, chapter-end pause + `Continue Tutorial` pill + non-destructive chapter review, empty-analysis notice with zero fake data/AI calls, cross-route navigation + `Skip Tutorial`)

---

## 43. Final Integrated Regression, Security Review & Deployment Readiness

### 43.1 Git State & Defects Fixed During Phase 7
- **Starting state:** Branch `kavish` (`ahead 8` relative to `origin/kavish`), HEAD `5a48d72` (`feat: add 4-chapter 12-step guided product tour with user-scoped persistence`), clean working tree.
- **Defects discovered and fixed:**
  1. **`server/src/controllers/composerController.ts`**: Removed unused `NotFoundError` import causing `npm run lint` to fail.
  2. **`server/src/models/UserSettings.ts`**: Guarded Mongoose model registration with `mongoose.models.UserSettings || mongoose.model(...)` to prevent `OverwriteModelError` when Vitest resets modules in `tests/unit/aiProvider.test.ts`.
  3. **`server/tests/unit/asiOneAdapter.test.ts`**: Removed stale `slackDraftSchema` import/reference left over after Milestone 1 Slack removal.
  4. **`client/src/contexts/TourContext.tsx` & `client/src/components/layout/AppShell.tsx`**:
     - Exported `useOptionalTour()` for `AppShell` so isolated page unit tests without `<TourProvider>` do not crash.
     - Fixed a real-browser E2E-discovered auto-launch bug in `TourContext.tsx`: when a newly registered/logged-in user transitioned from `/register` or `/login` to `/dashboard`, the effect previously marked `autoStartedUserIdRef.current = user.id` while still on `/register`, preventing the tour from auto-launching on `/dashboard`.
     - Added `overflow-x-hidden` on `AppShell`'s root flex container to eliminate horizontal overflow at `320×568` narrow-mobile viewports.
  5. **E2E & Client Test Alignment (`client/e2e/full.spec.ts`, `client/e2e/smoke.spec.ts`, `client/e2e/upload.spec.ts`, `client/src/__tests__/ClarificationScopePage.test.tsx`)**:
     - Updated tests for the Phase 5 3-stage workflow (`/analyses/:id/brief`, `2. Clarification & Scope`, `Edit Markdown` tab, `FinalBriefPage` Preview/Edit toggle) and Phase 6 auto-launched Product Tour, plus added responsive Playwright checks across `1280×720`, `768×1024`, `390×844`, and `320×568`.

### 43.2 Final Verification Results
All database-backed tests ran strictly against the isolated local Docker MongoDB instance (`mongodb://127.0.0.1:27017/briefready_test`). Production Atlas was never accessed.

- **Server (`D:\BriefsReady\BriefReady\server`):**
  - `npm.cmd run lint`: **PASS** (0 errors, 0 warnings)
  - `npm.cmd run typecheck`: **PASS**
  - `npm.cmd run build`: **PASS**
  - `npx.cmd vitest run --fileParallelism=false --testTimeout=90000`: **PASS (23/23 files, 91/91 tests)**
- **Client (`D:\BriefsReady\BriefReady\client`):**
  - `npm.cmd run lint`: **PASS** (0 errors, 6 pre-existing `react-refresh/only-export-components` warnings)
  - `npm.cmd run typecheck`: **PASS**
  - `npm.cmd run build` (`tsc -b && vite build`): **PASS**
  - `npx.cmd vitest run --fileParallelism=false --pool=forks`: **PASS (12/12 files, 36/36 tests)**
- **Playwright Real-Browser E2E (`client/e2e`, Chromium, `AI_PROVIDER=mock`):**
  - `npx.cmd playwright test`: **PASS (7/7 tests in 43.2s)**
  - Covered: `full.spec.ts` (Product Tour auto-launch & chapter completion, 3-stage navigation, requirement edit & sync, clarification resolve, Gmail Composer modal, Share Link creation/guest view/revocation, Final Brief Preview/Edit Markdown, Project Collaboration Discussion & Decisions tabs, logout & protected-route redirect), responsive viewport checks (`1280×720`, `768×1024`, `390×844`, `320×568` — zero horizontal overflow, tour dialog & Workspaces modal fit cleanly, `Escape` dismissal), `smoke.spec.ts`, and `upload.spec.ts`.

### 43.3 Security Review Summary
- **Route Authentication & Object-Level Authorization:** Verified `router.use(requireAuth)` on `analysisRoutes.ts`, `contactsRoutes.ts`, `settingsRoutes.ts`, `workspaceRoutes.ts`, and `workspacesRoutes.ts`, `requireAuth` on `/api/auth/me`, and intentional public token-gated read-only access on `shareRoutes.ts`. Two-tier workspace/project isolation (`WORKSPACE_OWNER`/`WORKSPACE_ADMIN` cannot bypass project access) and private recent-recipient isolation are verified by integration tests.
- **XSS / Unsafe HTML:** Verified 0 occurrences of `dangerouslySetInnerHTML`, `innerHTML`, or `eval(` in `client/src`. `MarkdownPreview` renders safe React elements (`Phase5Ux.test.tsx`).
- **AI & Secrets:** Verified no automatic fallback between `asi1` and `gemini` (`503 AI_NOT_CONFIGURED` when key missing), `NODE_ENV=production` blocks `AI_PROVIDER=mock`, and no server secrets are exposed to the client bundle.
- **Dependency Advisories (`npm audit --omit=dev`, non-mutating):**
  - **Server:** `mongodb` transitive via `mongoose@8.9.5` (2 critical, 1 high — upstream fix requires major `mongoose@9.13.4`); `zod <4.6.6` (1 high — upstream fix requires major `zod@4.6.7`).
  - **Client:** `zod <4.6.6` (1 high — upstream fix requires major `zod@4.6.7`).
  - Major-version dependency upgrades were intentionally deferred per Phase 7 rules and should be evaluated post-release.

### 43.4 Deployment Readiness & Manual Production Steps
- **Render (`render.yaml`):** `rootDir: server`, `buildCommand: npm ci && npm run build`, `startCommand: npm start`, `healthCheckPath: /api/health`, `PORT=5500`, `NODE_ENV=production`, `TRUST_PROXY_HOPS=1`, `AI_PROVIDER=asi1`, `ASI_ONE_MODEL=asi1-mini`, `GEMINI_MODEL=gemini-3.5-flash-lite`, secrets (`MONGODB_URI`, `JWT_SECRET`, `CLIENT_URL`, `CLIENT_URL_PATTERN`, `ASI_ONE_API_KEY`, `GEMINI_API_KEY`) managed in Render dashboard.
- **Database Scripts (Run Manually Against Production Atlas in Order):**
  1. `npm run db:migrate-roles` (dry-run default) → inspect counts → `npm run db:migrate-roles -- --apply` (migrates legacy `OWNER`→`PROJECT_OWNER`, `TEAM_MEMBER`→`EDITOR`, `CLIENT`→`CLIENT_REVIEWER`).
  2. `npm run db:indexes` (`server/src/scripts/createIndexes.ts`, connects with `autoIndex: false` and calls idempotent `model.createIndexes()` across all 17 models; never drops or syncs indexes).
- **Manual Production Blockers (Not Executed Locally):**
  - User does not currently have MongoDB Atlas access; therefore `db:migrate-roles`, `db:indexes`, and verifying historical production `ASI_ONE_MODEL` values in Atlas remain manual pre-deployment steps.

---

## 44. Production Dependency Security Remediation

### 44.1 Reproduction & Exact Dependency Inventory
- **Starting Git state:** Branch `kavish` (`ahead 9` relative to `origin/kavish`), HEAD `321aa21`, clean working tree.
- **Server (`npm audit --omit=dev`):** 3 production vulnerabilities (2 critical, 1 high; note `mongodb` itself carries 1 critical, 1 high, and 1 moderate advisory):
  1. `mongodb@6.20.0` (transitive via `mongoose@8.24.12`, declared `"^8.9.5"`, which pins `"mongodb": "~6.20.0"`):
     - **`GHSA-qmhq-mh7j-xr7c`** (Critical, `>=3.3.3 <7.8.0`): MongoDB Node.js driver SRV validation can redirect database traffic outside the expected domain (affects `mongodb+srv://` connections). Patched in `mongodb@7.8.0+`.
     - **`GHSA-77w5-j825-v4qm`** (High, `>=6.11.0 <6.22.0`): MongoDB Node.js driver timeout can expose other users' database replies. Patched in `mongodb@6.22.0` / `7.x`.
     - **`GHSA-c5cf-gf4q-92vj`** (Moderate, `>=6.7.0 <7.9.0`): MongoDB Node.js Driver OIDC `ENVIRONMENT` confusion bypasses `ALLOWED_HOSTS` and leaks human-callback bearer tokens. Patched in `mongodb@7.9.0+`.
  2. `zod@3.25.76` (direct dependency, declared `"^3.24.1"`):
     - **`GHSA-mrhx-c7xc-m3w5`** (High, `<4.6.6`): Zod can exhaust memory while validating oversized constrained collections. Patched in `zod@4.6.6+` (`npm audit` proposes `zod@4.6.7`).
- **Client (`npm audit --omit=dev`):** 1 production vulnerability (1 high):
  1. `zod@3.25.76` (direct dependency, declared `"^3.24.1"`):
     - **`GHSA-mrhx-c7xc-m3w5`** (High, `<4.6.6`): Same advisory as server.
- **Development-only advisories (separate from `--omit=dev`):** Full `npm audit` metadata reports `total: 14` (`2 critical, 1 high, 9 moderate, 2 low`) in `server` and `total: 14` (`0 critical, 3 high, 9 moderate, 2 low`) in `client`.

### 44.2 Compatibility Investigation & Why Remediation Is Blocked
- **Mongoose 8.x (`^8.9.5`):** The latest Mongoose 8 release on npm (`mongoose@8.24.13`) still pins `"mongodb": "~6.20.0"`. Therefore, no patch or minor update within Mongoose 8.x resolves `GHSA-qmhq-mh7j-xr7c` (`<7.8.0`), `GHSA-77w5-j825-v4qm` (`<6.22.0`), or `GHSA-c5cf-gf4q-92vj` (`<7.9.0`). Resolving all three requires a **major upgrade** to `mongoose@9.13.4` (`mongodb@7.9.0+`).
- **Zod 3.x (`^3.24.1`):** `zod@3.25.76` is already the latest stable Zod 3.x release. There is **no** Zod 3.x patch for `GHSA-mrhx-c7xc-m3w5`; resolving it requires a **major upgrade** to `zod@4.6.7` (with Zod v4 schema/API compatibility review across `server` and `client`).
- **Connection scheme context:** Local `server/.env` uses the `mongodb://` scheme (non-SRV). Production Render/Atlas `MONGODB_URI` is not accessible locally and remains **unverified** (`mongodb+srv://` is typical for Atlas, which would fall in scope of `GHSA-qmhq-mh7j-xr7c`).
- **Decision:** Per governance rules prohibiting automatic major-version upgrades or forced overrides without explicit approval, **no manifests, lockfiles, or application files were modified**. Remediation is paused awaiting user approval of one of the major-upgrade paths (`mongoose@9.x` and/or `zod@4.x`).
