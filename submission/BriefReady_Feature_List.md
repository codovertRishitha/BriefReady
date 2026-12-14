# BriefReady — Complete Implemented Feature List

## 1. Requirement Input & Analysis
- Plain-text client request intake (up to 15,000 characters) with character counter and example loader.
- Multi-format document upload (**PDF, DOCX, TXT**, up to 5 MB) via `documentParserService` (rejects unsupported formats and image-only PDFs).
- Structured extraction into **Confirmed Requirements** (with verbatim source quotes verified by `verifyEvidenceQuote`), **Unclear Requirements**, and **Missing Information**.
- **Ambiguity, Assumption & Contradiction Detection** separating unverified interpretations from confirmed facts.
- **Rule-Based Dependency Impact Analysis** mapping unresolved decisions to affected downstream modules with `HIGH` / `MEDIUM` / `LOW` severity.
- Inline editing and reclassification of individual requirements (`PATCH /api/analyses/:id/requirements/:reqId`).

## 2. Clarification, Composer & Scope
- Prioritized **Clarification Questions** (`HIGH` / `MEDIUM` / `LOW`) with inline editing, category tags, resolution toggles, soft-delete/restore (`Active` / `Deleted` tabs), and `CLIENT_REVIEWER` answer submission.
- **Client-Ready Clarification Composer** generating editable `EMAIL` drafts from selected unresolved questions.
- **Recipient Picker** with project contacts (`ProjectContact`), recent recipients (`UserRecentRecipient`), To/CC/BCC fields, and deduplication.
- **Gmail Prefilled Compose Handoff** (opens `mail.google.com` in a new tab with `noopener`/`noreferrer`), plus `mailto:` and copy-to-clipboard options.
- **Two-Column Scope Checklist** strictly separating **Core Scope Items** from **Optional AI Recommendations** (explicit promotion required).

## 3. Final Project Brief & Sharing
- Dedicated **Final Project Brief** stage (`/analyses/:id/brief`) with **Preview** and **Edit Markdown** modes.
- `briefSyncService` synchronization with `briefManualOverride` protection so user edits are not silently overwritten.
- One-click **Regenerate Brief**, **Copy Brief**, and `.md` file download.
- Scoped, 14-day expiring, revocable read-only share links (`/shared/:token`) supporting `FULL`, `ANALYSIS`, `QUESTIONS`, and `SCOPE` without exposing private account data.

## 4. Collaboration & Workspaces
- **Global Collaboration Hub (`/collaboration`):** Central project discovery (`All Projects`, `Owned by me`, `Shared with me`, `Workspace projects`) and owner-authorized pending access request summary.
- **Project Collaboration (`/analyses/:id/collaboration`):** **Access & Members** (explicit project roles `PROJECT_OWNER`, `EDITOR`, `CLIENT_REVIEWER`, `VIEWER`, invitations, workspace grants, access requests), chronological **Discussion** feed, and append-only **Decisions** timeline with `supersedesId`.
- **Workspaces (`/workspaces`, `/workspaces/:workspaceId`):** Multi-step workspace creation, member roles (`WORKSPACE_OWNER`, `WORKSPACE_ADMIN`, `WORKSPACE_MEMBER`), email/link invitations, join requests, and explicit project access requests.

## 5. AI Models, Onboarding & Platform
- **AI Model Selection:** **ASI:One Mini** (`asi1-mini`, default), **ASI:One** (`asi1`), **ASI:One Ultra** (`asi1-ultra`), and **Gemini** (`gemini-3.5-flash-lite`) with per-user defaults and per-analysis overrides.
- **Guided Product Tour:** 4-chapter, 12-step spotlight tour across routes with per-user persistence and Help-menu pause/resume/restart.
- **Auth, History & UX:** JWT `httpOnly` cookie + Bearer auth, rate limiting, History search/filter/duplicate/delete, Light/Dark/System theme persistence, and optional public `VITE_JUDGE_ACCESS_*` login panel.
