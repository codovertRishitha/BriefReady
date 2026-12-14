# BriefReady

**From Vague Requests to Development-Ready Briefs.**  
*Less Confusion, More Precision — AI-powered requirement intelligence that turns informal client messages and documents into structured, reviewable project briefs.*

---

## The Problem

Freelancers, independent developers, and small product teams rarely receive clean specifications. Client requirements arrive as informal emails, chat threads, or call notes filled with subjective terms (*"modern"*, *"fast"*, *"ASAP"*), contradictions, and omitted technical decisions. Treating unverified assumptions as commitments leads directly to scope creep, misestimation, and unpaid rework.

## How BriefReady Solves It

BriefReady analyzes raw client requests without forcing clients into rigid intake forms:

1. **Evidence-Grounded Extraction:** Classifies **Confirmed Requirements** (each backed by a verbatim quote verified against the source text via `verifyEvidenceQuote`), **Unclear Requirements**, and **Missing Information**.
2. **Ambiguity, Assumption & Contradiction Guard:** Flags vague wording, unverified interpretations, and conflicting statements so assumptions never silently become commitments.
3. **Deterministic Dependency Impact Analysis:** Evaluates signals across the request to show how unresolved decisions (e.g., payments, auth, roles, timeline) affect downstream modules.
4. **Actionable Clarification & Scope:** Generates prioritized clarification questions, keeps **Core Scope** strictly separated from **Optional AI Recommendations**, and provides a **Client-Ready Clarification Composer** with Gmail prefilled draft handoff.
5. **Editable Final Brief & Team Collaboration:** Synchronizes or regenerates an editable Markdown brief and supports project-level collaboration and team workspaces.

---

## The Three-Stage Analysis Journey

Every project follows a clear three-stage workflow:

1. **Requirement Analysis** (`/analyses/:id/requirements`) — Inspect Confirmed, Unclear, and Missing items, review ambiguities/assumptions/contradictions, explore Dependency Impact Analysis, and edit or reclassify individual requirements.
2. **Clarification & Scope** (`/analyses/:id/clarification`) — Review, edit, resolve, soft-delete/restore, or answer clarification questions; compose client-ready clarification emails (Gmail web compose handoff, `mailto:`, or copy); confirm **Core Scope** separately from **Optional AI Recommendations**.
3. **Final Project Brief** (`/analyses/:id/brief`) — Preview or edit the synchronized Markdown brief, regenerate from confirmed decisions, copy, export `.md`, or create 14-day expiring read-only share links (`/shared/:token`).

---

## Project Collaboration & Workspaces

**Project Collaboration** (`/analyses/:id/collaboration` and the global **Collaboration Hub** at `/collaboration`) is a separate destination from the three-stage analysis workflow:

- **Access & Members:** Explicit project-level roles (`PROJECT_OWNER`, `EDITOR`, `CLIENT_REVIEWER`, `VIEWER`), email/link invitations, and workspace access requests.
- **Discussion:** Chronological comment feed (not chat).
- **Decisions:** Append-only decision-history timeline with superseding support.
- **Workspaces** (`/workspaces`, `/workspaces/:workspaceId`): Organize teams (`WORKSPACE_OWNER`, `WORKSPACE_ADMIN`, `WORKSPACE_MEMBER`), invite members, and associate private projects. **Workspace membership alone does not grant access to any project**—project access is always granted explicitly at the project level.

---

## Key Implemented Features

- **Text & Document Input:** Plain text (up to 15,000 characters) or **PDF, DOCX, and TXT** uploads (up to 5 MB). *(Image/OCR requirement upload is not part of the analysis flow.)*
- **Multi-Provider AI Model Selection:** Supports **ASI:One Mini** (`asi1-mini`, default), **ASI:One** (`asi1`), **ASI:One Ultra** (`asi1-ultra`), and **Gemini** (`gemini-3.5-flash-lite`).
- **Gmail Prefilled Compose Handoff:** Opens a prefilled Gmail compose tab using the user's browser Google session alongside project contacts and recent recipients. *(BriefReady does not send emails directly.)*
- **Guided Product Tour:** 4 chapters, 12 steps across routes with user-scoped progress and Help-menu replay/resume.
- **Authentication & Judge Access:** JWT (`httpOnly` cookie + Bearer fallback) registration/login, plus optional public `VITE_JUDGE_ACCESS_EMAIL` / `VITE_JUDGE_ACCESS_PASSWORD` display on `/login` for low-privilege judge accounts.

### Current Limitations & Future Roadmap

- **Current limitations:** Scanned/image-only PDFs requiring OCR are rejected; Slack clarification output is not implemented; Gmail handoff opens a prefilled compose draft rather than sending email via OAuth/SMTP; production `NODE_ENV=production` disables `AI_PROVIDER=mock`.
- **Future roadmap:** Direct email delivery integrations, richer document export formats (PDF/DOCX), and automated webhook notifications.

---

## Technology Stack

- **Frontend:** React 18, TypeScript, Vite, Tailwind CSS, React Router, Framer Motion, Lucide React, Zod
- **Backend:** Node.js, Express.js, TypeScript, Mongoose, Zod, Helmet, CORS, Multer, `pdf-parse`, `mammoth`
- **AI Integrations:** ASI:One (`asi1-mini`, `asi1`, `asi1-ultra`) and Google Gemini (`@google/genai`, `gemini-3.5-flash-lite`)
- **Database:** MongoDB (local Docker `mongo:8.0` for development; MongoDB Atlas for production)
- **Testing:** Vitest, Supertest, React Testing Library, Playwright

---

## High-Level Architecture

```mermaid
flowchart LR
    U["User (Browser)"] --> FE["React + Vite Frontend<br/>(client/ · Port 5180)"]
    FE -->|"/api/* (Cookie / Bearer JWT)"| API["Express.js REST API<br/>(server/ · Port 5500)"]
    API -->|"Text / PDF / DOCX / TXT"| PARSE["Document Parser<br/>(pdf-parse, mammoth)"]
    API -->|"Extract, Compose, Brief"| AI["AI Router<br/>(ASI:One or Gemini + Zod + Quote Guard)"]
    AI --> DEP["Rule-Based Dependency Engine"]
    API --> DB[("MongoDB + Mongoose<br/>17 Collections")]
    API -->|"GET /api/shared/:token"| PUB["Read-Only Shared Brief"]
```

---

## Quick Local Setup

```bash
# 1. Start local MongoDB (from BriefReady/)
docker compose up -d

# 2. Install & configure backend
cd server
npm install
cp .env.example .env   # Add ASI_ONE_API_KEY and/or GEMINI_API_KEY
npm run dev            # Runs on http://localhost:5500

# 3. Install & run frontend (in a new terminal)
cd client
npm install
npm run dev            # Runs on http://localhost:5180
```

---

## Environment Configuration

- **Backend (`server/.env`):** See [server/.env.example](server/.env.example) for all variables (`PORT`, `MONGODB_URI`, `TEST_MONGODB_URI`, `JWT_SECRET`, `JWT_EXPIRES_IN`, `CLIENT_URL`, `AI_PROVIDER`, `ASI_ONE_API_KEY`, `ASI_ONE_MODEL`, `GEMINI_API_KEY`, `GEMINI_MODEL`, rate-limit & proxy settings).
- **Frontend (`client/.env`):** See [client/.env.example](client/.env.example) for `VITE_API_URL` and optional public Judge Access display variables (`VITE_JUDGE_ACCESS_EMAIL`, `VITE_JUDGE_ACCESS_PASSWORD`).

---

## Testing & Verification Commands

```bash
# Backend (inside server/)
npm run typecheck
npm test                  # Unit tests (Vitest)
npm run test:integration  # Integration tests (requires local MongoDB)
npm run build

# Frontend (inside client/)
npm run typecheck
npm test                  # Unit/component tests (Vitest)
npm run test:e2e:smoke    # Playwright smoke tests
npm run build
```

---

## Documentation Index

- [Developer Setup Guide](docs/SETUP.md)
- [Architecture & Implementation](docs/ARCHITECTURE.md)
- [API Reference](docs/API_REFERENCE.md)
- [Database, Indexes & Migrations](docs/DATABASE.md)
- [Deployment Guide (Vercel, Render, Atlas)](DEPLOYMENT.md)
- [Implementation Audit](docs/IMPLEMENTATION_AUDIT.md)
