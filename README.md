# BriefReady

**From Vague to Clear, Make Every Scope Appear.**  
*Less Confusion, More Precision — AI-powered requirement intelligence that turns informal client messages into structured, development-ready project briefs.*

BriefReady is a full-stack TypeScript web application built with React, Express, MongoDB, and Google's `@google/genai` SDK. It analyzes raw client emails, chat threads, and meeting notes to separate confirmed requirements from ambiguities, flag unverified assumptions, map deterministic dependency impacts, generate prioritized clarification questions, and assemble an editable, shareable project brief.

---

## The Problem & Solution

### The Problem
Freelancers, independent developers, and small agencies rarely receive clean specifications. Instead, client requirements arrive as informal emails, WhatsApp messages, Slack threads, or call notes packed with vague adjectives (*"modern"*, *"fast"*, *"ASAP"*), contradictory statements, and omitted technical decisions. Treating unverified assumptions as commitments leads directly to scope creep, misestimation, unpaid rework, and missed deadlines.

### The BriefReady Solution
Rather than forcing clients to adopt a rigid intake form, **BriefReady analyzes the client's existing message directly**:
- **Evidence-Grounded Extraction:** Separates **Confirmed Requirements** (backed by verbatim quotes verified against the source text), **Unclear Requirements**, and **Missing Information**.
- **Ambiguity & Assumption Guard:** Explicitly flags vague wording, subjective terms, contradictions, and unverified assumptions so they never silently become project commitments.
- **Deterministic Dependency Awareness:** Pairs Gemini analysis with a rule-based dependency engine to show how unresolved decisions (e.g., payment gateway, auth method, user roles) ripple across other system components.
- **Actionable Scope & Brief Output:** Produces prioritized clarification questions, a two-column scope checklist (strictly separating core scope from optional AI suggestions), and an editable, shareable Markdown project brief.

---

## Key Features

### 1. Evidence-Backed Requirement & Risk Analysis (Text + PDF/DOCX/TXT Upload)
Paste any informal request (up to 15,000 characters), load the built-in example, or upload a **PDF**, **DOCX**, or **TXT** document (max **5 MB**; scanned/image-only PDFs requiring OCR are not supported). Extracted text feeds into the exact same analysis pipeline without storing original binary files on disk. BriefReady classifies **Confirmed Requirements**, **Unclear Requirements**, **Missing Information**, and **Ambiguities / Assumptions / Contradictions**, and runs a deterministic quote-verification check (`verifyEvidenceQuote`) to flag any unverified AI citations.

<!-- Screenshot placeholder: Capture RequirementAnalysisPage (/analyses/:id/requirements) showing the 3 summary cards, Confirmed Requirements with Supporting Evidence, and Ambiguity & Assumption Detection. -->

### 2. Rule-Based Dependency Impact Analysis
A deterministic TypeScript rule engine evaluates signals across the client request and extracted requirements to map how unresolved decisions (payments, authentication, roles, target devices, hosting, data retention, e-commerce variants, and launch timelines) affect downstream modules with `HIGH`, `MEDIUM`, or `LOW` impact severity.

<!-- Screenshot placeholder: Capture Dependency Impact Analysis section on RequirementAnalysisPage (/analyses/:id/requirements) showing Unresolved Decision -> Potentially Affected Areas cards. -->

### 3. Prioritized Clarification Questions, Soft-Delete & Clarification Composer
BriefReady generates contextual clarification questions tagged by category, priority (`HIGH` / `MEDIUM` / `LOW`), and rationale. Users can edit questions inline, change priority, mark items resolved, add custom questions, copy individual or all questions, and soft-delete or restore questions via the **Active / Deleted** tabs. Users can also open the **Client-Ready Clarification Composer** (`Compose Message`) to generate editable Email and Slack drafts from selected unresolved questions (with copy-to-clipboard and `mailto:` support; BriefReady never sends messages directly and uses no email/Slack API provider).

<!-- Screenshot placeholder: Capture Section A of ClarificationScopePage (/analyses/:id/clarification) showing question cards, priority selector, Resolved toggle, and Active/Deleted tabs. -->

### 4. Two-Column Scope Checklist & Editable Project Brief
- **Column 1 (Suggested Scope Items):** Core deliverables with selection checkboxes, bulk *Select all / Clear all*, inline editing, and custom item creation.
- **Column 2 (Optional AI Recommendations):** Strictly separated and never auto-selected into confirmed scope; items can be promoted to Column 1 on demand.
- **Final Project Brief:** Editable Markdown editor with one-click *Regenerate Brief*, *Save Brief*, *Copy Brief*, and `.md` file export.

<!-- Screenshot placeholder: Capture Sections B & C of ClarificationScopePage (/analyses/:id/clarification) showing the two-column scope checklist and Final Project Brief editor. -->

### 5. Scoped Read-Only Sharing & Workspace History
Generate 14-day expiring, revocable public share links (`/shared/:token`) scoped to `FULL`, `ANALYSIS`, `QUESTIONS`, or `SCOPE` without exposing account data, and manage saved briefs with search, status filtering (`DRAFT`, `IN_REVIEW`, `READY`), sorting, and duplication.

<!-- Screenshot placeholder: Capture ShareModal or SharedBriefPage (/shared/:token) alongside HistoryPage (/history). -->

---

## System Architecture & Tech Stack

### Architecture Diagram

```mermaid
flowchart LR
    U["User (Browser)"] --> FE["React + Vite Frontend<br/>(TypeScript, Tailwind CSS)"]
    FE -->|"/api/* (Cookie / Bearer JWT)"| API["Express.js REST API<br/>(Helmet, CORS, Zod Validation, Rate Limiter)"]
    API -->|"1. Extract & Classify"| AI1["Gemini API (@google/genai)<br/>+ Zod + Quote Verification"]
    AI1 --> DEP["Rule-Based Dependency Engine<br/>(8 Deterministic Signal Rules)"]
    DEP -->|"2. Questions, Scope & Brief"| AI2["Gemini API (@google/genai)<br/>+ Zod Schema Validation"]
    AI2 --> DB[("MongoDB + Mongoose<br/>Analyses, Questions, Scope, Shares, Users")]
    DB --> FE
    API -->|"GET /api/shared/:token"| PUB["Read-Only Shared Brief View"]
```

### Technology Stack

- **Frontend:** React 18 (`^18.3.1`), TypeScript (`^5.7.2`), Vite (`^4.3.4` plugin), Tailwind CSS (`^3.4.17`), React Router (`^7.1.1`), Framer Motion (`^11.15.0`), Lucide React (`^0.469.0`), Zod (`^3.24.1` for auth forms)
- **Backend:** Node.js (v22+ / v24 tested), Express.js (`^4.21.2`), TypeScript (`^5.7.2`), `tsx` (`^4.19.2`)
- **AI & Validation:** Google Gemini via `@google/genai` (`^3.7.0`, default `gemini-3.5-flash-lite`), Zod (`^3.24.1`), custom deterministic `verifyEvidenceQuote` and `analyzeDependencies` engines
- **Database & Authentication:** MongoDB with Mongoose (`^8.9.5`), JWT (`jsonwebtoken` `^9.0.2`), `bcryptjs` (`^2.4.3`), `cookie-parser` (`^1.4.7`), `helmet` (`^8.0.0`), `cors` (`^2.8.5`), in-memory rate limiter
- **Deployment Configuration:** `render.yaml` (Render Web Service blueprint for `server/`), `client/vercel.json` and `client/.env.production` (Vercel SPA configuration for `client/`). See [DEPLOYMENT.md](DEPLOYMENT.md) for deployment steps.

---

## Challenges & What's Next

### Technical Challenges
- **Enforcing Reliable Structured LLM Output:** Both Gemini stages (`requirementAnalysisService.ts` and `questionsAndScopeService.ts`) wrap untrusted client text in `<CLIENT_REQUEST>` tags to mitigate prompt injection, request `application/json` responses, unwrap single-element array responses, and validate every field with Zod schemas and safe enum fallbacks.
- **Preventing Hallucinated Commitments & Quotes:** `verifyEvidenceQuote()` deterministically checks AI-supplied evidence against the original client request (normalized substring or ≥80% multi-word overlap) and surfaces unverified quotes in the UI. Separately, `questionsAndScopeService.ts` forces `selected: false` on all optional AI recommendations so unrequested features never enter confirmed scope automatically.
- **Deterministic Dependency Mapping:** Rather than relying solely on LLM prose for architectural impact, `dependencyAnalysisService.ts` evaluates 8 deterministic signal rules to produce consistent, explainable `Unresolved Decision -> Affected Requirements` mappings.
- **Cross-Origin Production Hardening:** Git history documents fixes for Vercel Rollup overrides, CORS origin allowlisting, `http://` to `https://` API URL normalization, API key quote stripping/redaction, and model updates (`gemini-3.5-flash-lite`).

### Future Roadmap
The following items from the original proposal and [Implementation Audit](docs/IMPLEMENTATION_AUDIT.md) remain to be built:
1. **Immediate & MVP Polish:** Add automated tests (unit/integration) and ESLint configuration, enable inline editing of individual confirmed/unclear/missing requirements in the UI, add rate limiting to `/api/auth/*`, and align `server/.env.example` with live-only Gemini behavior.
2. **Intelligent Integrations:** Direct import of client requests from Gmail, Slack, and WhatsApp.
3. **Collaborative Client Clarification:** Interactive client responses, inline comments, and scope approval workflows on shared links (currently read-only).
4. **Project Lifecycle Intelligence:** Requirement version history, scope-change detection, and exports/integrations with project management tools.
5. **Domain-Specific Datasets & Benchmarks:** Curated requirement datasets for evaluating ambiguity and classification accuracy.

---

## Quick Local Setup

### Prerequisites
- **Node.js** 22+ (verified with Node `v24.18.0` and npm `11.16.0`)
- **MongoDB** instance (local MongoDB or MongoDB Atlas URI)
- **Google Gemini API Key** (required for running analyses)

### 1. Clone & Install Dependencies

```bash
git clone https://github.com/codovertRishitha/BriefReady.git
cd BriefReady

# Install backend dependencies
cd server
npm install

# Install frontend dependencies
cd ../client
npm install
```

### 2. Configure Backend Environment

Copy `server/.env.example` to `server/.env` and fill in your values:

```env
PORT=5500
MONGODB_URI=<your-mongodb-connection-string>
JWT_SECRET=<your-jwt-secret-min-8-chars>
JWT_EXPIRES_IN=never
CLIENT_URL=http://localhost:5180
NODE_ENV=development
GEMINI_API_KEY=<your-gemini-api-key>
GEMINI_MODEL=gemini-3.5-flash-lite
```

#### Backend Environment Variables

| Variable | Required? | Description | Default |
|---|---|---|---|
| `PORT` | No | Backend HTTP server port | `5500` |
| `MONGODB_URI` | Yes | MongoDB connection string | — |
| `JWT_SECRET` | Yes | Secret for signing JWT tokens/cookies (min 8 chars) | — |
| `JWT_EXPIRES_IN` | No | Token & cookie expiration (`7d`, `24h`, `30m`, or `never`) | `7d` |
| `CLIENT_URL` | No | Comma-separated allowed CORS origins | `https://briefready-client-e7li.vercel.app,http://localhost:5180` |
| `CLIENT_URL_PATTERN` | No | Optional regex for staging preview CORS origins | `""` |
| `NODE_ENV` | No | Runtime mode (`development`, `production`, `test`) | `development` |
| `TRUST_PROXY_HOPS` | No | Reverse-proxy hop count for `express` (`1` on Render) | `1` |
| `AUTH_RATE_LIMIT_WINDOW_MS` | No | Auth rate-limit window in milliseconds | `900000` (15m) |
| `AUTH_RATE_LIMIT_MAX` | No | Max `/login` or `/register` requests per IP per window | `10` |
| `AI_PROVIDER` | No | `gemini` (default, requires key) or `mock` (offline deterministic local dev; blocked in `production`) | `gemini` |
| `GEMINI_API_KEY` | Yes when `AI_PROVIDER=gemini` | Google Gemini API key (server-side only; not required when `AI_PROVIDER=mock`) | `""` |
| `GEMINI_MODEL` | No | Gemini model identifier | `gemini-3.5-flash-lite` |
| `TEST_MONGODB_URI` | Tests only | Explicit isolated test DB URI (must contain `test`, never Atlas SRV) | `mongodb://127.0.0.1:27017/briefready_test` |

#### Frontend Environment Variables (Production / Custom API)

| Variable | Required? | Description | Default |
|---|---|---|---|
| `VITE_API_URL` | No (dev) / Recommended (prod) | Backend base URL without trailing `/api` | Uses Vite `/api` proxy in dev; `https://briefready-1-qfpi.onrender.com` fallback in prod |

### 3. Run Locally

Open two terminals:

```bash
# Terminal 1 — Start Backend API (from server/)
cd server
npm run dev
```

```bash
# Terminal 2 — Start Frontend Dev Server (from client/)
cd client
npm run dev
```

- **Frontend:** `http://localhost:5180` (proxies `/api` requests to `http://localhost:5500`)
- **Backend API:** `http://localhost:5500`
- **Health Check:** `GET http://localhost:5500/api/health`

### 4. Local MongoDB (Docker Compose)

Requires **Node.js 24+** (`v24.18.0` verified), **npm 11+**, and **Docker Desktop**:

```bash
# Start local MongoDB 8.0 (bound to 127.0.0.1:27017)
docker compose up -d

# Stop local MongoDB (preserves named volume briefready_mongo_data)
docker compose down
```

Local development URI: `mongodb://127.0.0.1:27017/briefready`

### 5. Testing, Linting & CI

```bash
# Backend (from server/)
npm run lint
npm run typecheck
npm test                  # Unit tests (no DB or Gemini key required)
TEST_MONGODB_URI=mongodb://127.0.0.1:27017/briefready_test npm run test:integration
npm run build

# Frontend (from client/)
npm run lint
npm run typecheck
npm test                  # Vitest + React Testing Library
npm run test:e2e:smoke    # Playwright critical smoke tests (requires running app + TEST_GEMINI_MOCK=true)
npm run test:e2e          # Full Playwright E2E regression suite
npm run build
```

- **Local Mock Mode (No Gemini Key Required):** Copy `server/.env.example` to `server/.env` (sets `AI_PROVIDER="mock"`), start local MongoDB with `docker compose up -d`, then run `npm run dev` in both `server/` and `client/`. The UI shows a **Demo Mode · Mock AI** indicator so simulated output is never confused with live Gemini results.
- **Test-Only Mock:** Automated tests set `NODE_ENV=test` and `TEST_GEMINI_MOCK=true` so CI and local tests never hit Gemini.
- **Live Gemini Mode & Staging:** Set `AI_PROVIDER="gemini"` and provide a valid server-side `GEMINI_API_KEY`. Missing keys fail immediately with `503 AI_NOT_CONFIGURED` (never silently fall back to mock). `AI_PROVIDER="mock"` is rejected at startup when `NODE_ENV="production"`.
- **Test Database Safety:** `test:integration` fails closed if `TEST_MONGODB_URI` is missing, uses `mongodb+srv://`, or targets a database name without `test`.
- **CI (`.github/workflows/ci.yml`):** Runs on pushes to `kavish` (smoke E2E + all checks) and PRs targeting `main` (full E2E + all checks) using an isolated `mongo:8.0` service container and test-only Gemini mocking. CI never deploys.
- **Staging Architecture:** Vercel Preview deployments must set `VITE_API_URL` to `https://briefready-api-staging.onrender.com` (Render Free service backed by a separate MongoDB Atlas Free M0 staging cluster). Production (`main`) remains untouched.

---

## Team Members

- **Rishitha Doddi** — [GitHub (`codovertRishitha`)](https://github.com/codovertRishitha)  
                        [LinkedIn (`Rishitha Doddi`)](https://www.linkedin.com/in/rishitha-doddi-505002338/)
- **Kavish Arora** — [GitHub (`kavishsivak`)](https://github.com/kavishsivak)  
                        [LinkedIn (`Kavish Arora`)](https://www.linkedin.com/in/kavish-arora-2189513b6/)

---

*For a detailed engineering breakdown of implemented features, deviations from the original proposal, known issues, and verification status, see [docs/IMPLEMENTATION_AUDIT.md](docs/IMPLEMENTATION_AUDIT.md).*
