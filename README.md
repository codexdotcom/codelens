# CodeLens

AI code review that adapts to the reader. Paste a snippet, pick a language and an
experience level, and get structured findings — bugs, style, performance and
security — with a fix for each one.

![Next.js](https://img.shields.io/badge/Next.js-14-black)
![TypeScript](https://img.shields.io/badge/TypeScript-5-3178c6)
![Tests](https://img.shields.io/badge/tests-jest-c21325)
![License](https://img.shields.io/badge/license-MIT-green)

---

## Why it exists

Most AI review tools answer at one level of expertise. A beginner gets told about
"null pointer dereferences"; a senior engineer gets told what a variable is.
CodeLens takes the reader as an input: **Beginner** mode explains problems in
plain language and caps the list at the five that matter most, while **Advanced**
mode reports everything and argues in terms of SOLID, OWASP categories and Big-O.

The second problem it addresses is consistency. An LLM asked the same question
twice will happily rate the same issue `high` one day and `medium` the next.
CodeLens keeps past findings in a vector store, retrieves the ones similar to the
code under review, and runs a second model pass that flags where the new review
contradicts the old ones.

## Features

- **Two review personas** — beginner and advanced, driven by separate system prompts
- **Structured findings** — typed JSON (type, severity, line, explanation, fix, corrected code) rather than prose
- **Consistency checking** — new findings reconciled against similar past ones
- **Pipeline transparency** — every run reports each stage's status and duration in the UI
- **Python, JavaScript and Java**, with drag-and-drop or file upload
- **Local review history** — the last 10 reviews, restorable in one click
- **PDF export and shareable summaries**
- **Light/dark themes**, keyboard-driven (`Ctrl`/`Cmd` + `Enter` to run)
- **Graceful degradation** — with no vector store configured it runs as a plain single-pass review

## How it works

```mermaid
flowchart LR
    A[POST /api/review] --> B[Rate limit<br/>validate + sanitize]
    B --> C[1. RETRIEVE<br/>similar past findings]
    C --> D[2. REVIEW<br/>primary model call]
    D --> E[3. RECONCILE<br/>consistency model call]
    E --> F[4. STORE<br/>findings as vectors]
    F --> G[Review + pipeline trace]
```

Only step 2 is fatal. Retrieval, reconciliation and storage each record their own
failure into the pipeline trace and let the request continue, so a Pinecone
outage costs you the consistency notes — not the review.

| Step | What happens | On failure |
| --- | --- | --- |
| Retrieve | Embed the snippet, pull the 5 most similar past findings scoring above 0.7 | Non-fatal |
| Review | One model call returns the structured review | Fatal — surfaces as a 500 |
| Reconcile | Second model call compares new findings against past ones | Non-fatal; skipped with no history |
| Store | Each finding is embedded and upserted with its metadata | Non-fatal |

## Tech stack

**Next.js 14** (App Router) · **TypeScript** · **Tailwind CSS** · **Anthropic API**
· **Pinecone** · **Voyage AI** embeddings · **Zod** · **Jest**

## Getting started

Requires Node.js 20+ and an [Anthropic API key](https://console.anthropic.com/).

```bash
git clone https://github.com/codexdotcom/codelens.git
cd codelens
npm install
cp .env.example .env.local   # add your ANTHROPIC_API_KEY
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

### Optional: enable the vector store

Retrieval, reconciliation and storage stay switched off until Pinecone is
configured. To turn them on, add `PINECONE_API_KEY` to `.env.local` and create
the index:

```bash
npx tsx scripts/setup-pinecone.ts
```

Adding `VOYAGE_API_KEY` enables real code embeddings; without it the store falls
back to a deterministic local embedding that keeps the pipeline running but is
not semantic.

### Environment variables

| Variable | Required | Default | Purpose |
| --- | --- | --- | --- |
| `ANTHROPIC_API_KEY` | Yes | — | Review and reconciliation calls |
| `PINECONE_API_KEY` | No | — | Enables retrieval, reconciliation and storage |
| `PINECONE_INDEX` | No | `codelens-reviews` | Index name |
| `VOYAGE_API_KEY` | No | — | Semantic code embeddings |
| `MAX_CODE_LENGTH` | No | `15000` | Max characters accepted per review |
| `RATE_LIMIT_MAX_REQUESTS` | No | `10` | Requests per window, per IP |
| `RATE_LIMIT_WINDOW_MS` | No | `60000` | Rate limit window |

## API

### `POST /api/review`

```json
{
  "code": "def divide(a, b):\n    return a / b",
  "language": "python",
  "difficulty": "beginner"
}
```

```json
{
  "success": true,
  "data": {
    "summary": "Good start — one case will crash the program.",
    "issues": [
      {
        "type": "bug",
        "severity": "high",
        "line": 2,
        "title": "Dividing by zero crashes the function",
        "explanation": "If b is 0, Python raises ZeroDivisionError and the program stops.",
        "suggestion": "Check for zero before dividing and decide what to return.",
        "fixedCode": "def divide(a, b):\n    if b == 0:\n        return None\n    return a / b"
      }
    ],
    "overallScore": 65,
    "languageDetected": "python"
  },
  "agent": {
    "pastFindingsUsed": 3,
    "consistencyNotes": ["Issue #1 matches past finding #2 — recommendations are consistent"],
    "findingsStored": 1,
    "pipeline": [{ "step": "retrieve", "durationMs": 214, "status": "success" }]
  },
  "rateLimit": { "remaining": 9, "resetInSeconds": 60 }
}
```

| Status | Meaning |
| --- | --- |
| `400` | Validation failed — the `details` array names the offending fields |
| `415` | `Content-Type` was not `application/json` |
| `429` | Rate limited — see `retryAfterSeconds` |
| `500` | Review failed; the cause is logged server-side, not returned |

### `GET /api/health`

Reports per-subsystem status for the Anthropic key, vector store and rate
limiter. Returns `degraded` rather than failing when the API key is missing.

## Engineering notes

Things worth pointing at in the source:

- **Untrusted input is treated as untrusted** — Zod schema in strict mode (unknown fields rejected), null bytes and control characters stripped before the code reaches the prompt, and a hard character cap.
- **Model output is treated as untrusted too** — responses are shape-checked, scores clamped to 0–100 and incomplete issues dropped, because the model is not schema-constrained ([`src/lib/ai-reviewer.ts`](src/lib/ai-reviewer.ts)).
- **Errors don't leak** — the API returns a generic 500 message; the stack goes to the server log.
- **Sliding-window rate limiting** per client IP, with response headers (`X-RateLimit-Remaining`, `Retry-After`) and periodic sweeping of expired keys.
- **Security headers** — CSP, `X-Frame-Options`, `Referrer-Policy` and `Permissions-Policy` applied in middleware.
- **The API key never reaches the client** — server-only modules are marked as such and the browser only ever talks to `/api/review`.

## Testing

```bash
npm test           # unit + integration tests
npm run typecheck  # tsc --noEmit
npm run lint
```

Coverage focuses on the places where a bug would be silent: input validation and
sanitization, the rate limiter's window behaviour, and the pipeline's
orchestration and failure handling (mocked at the network boundary).

## Project structure

```
src/
├── app/
│   ├── api/review/route.ts     # POST endpoint: rate limit, validate, run pipeline
│   ├── api/health/route.ts     # subsystem health check
│   └── page.tsx                # editor + results UI
├── components/                 # editor, results, history, pipeline trace, theming
├── lib/
│   ├── anthropic.ts            # client + response parsing (server only)
│   ├── ai-reviewer.ts          # prompts and the primary review call
│   ├── compound-agent.ts       # pipeline orchestration
│   ├── vector-store.ts         # Pinecone + embeddings
│   ├── rate-limiter.ts         # sliding-window limiter
│   ├── validation.ts           # Zod schema + sanitization
│   └── types.ts                # shared domain types
├── middleware.ts               # security headers
└── __tests__/
```

## Deployment

Deploys to [Vercel](https://vercel.com/new) as-is: import the repository, set the
environment variables above, and deploy. The rate limiter keeps state in memory,
so a multi-instance deployment should move it to a shared store such as Redis.

## License

MIT
