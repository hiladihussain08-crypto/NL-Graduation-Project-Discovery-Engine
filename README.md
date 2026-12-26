# Shared-Expense Discovery Engine

Tags public posts about splitting expenses in India against an editable codebook, then shows
which step of the settlement chain keeps balances open. Built for the Google Pay growth case
(shared expenses fully settled within 7 days).

## Run locally
```bash
npm install
cp .env.example .env.local     # then put your GEMINI_API_KEY in it (free, see below)
npm run dev                    # http://localhost:3000
npm test                       # logic tests
```

## Deploy on Vercel
1. Push this folder to a GitHub repo.
2. Vercel > Add New Project > import the repo (framework: Next.js is auto-detected).
3. Settings > Environment Variables: add `GEMINI_API_KEY` (and optionally `GEMINI_MODEL`, `RATE_LIMIT_PER_HOUR`).
4. Deploy, then open the URL in a private window and click "Load demo posts" > "Tag with AI".
5. Free tier has no bill, but it has rate limits. If you switch to a paid key, set a monthly spend limit.

## Free API key (Gemini)
Get a key at https://aistudio.google.com/apikey (Google account, no card needed at the time of writing).
Free-tier limits are per model and change, so check Google's rate-limits page. The app retries when it hits a limit.
Data catch: on the free tier Google may use prompts to improve its products and humans may review them.
Only send public text, never private messages, names, phone numbers or payment details.
To use Claude instead, set `ANTHROPIC_API_KEY` and leave `GEMINI_API_KEY` empty (paid).

## Files you will edit
- `lib/codebook.ts`: every tag, definition and the system prompt. Change it and the whole app follows.
- `lib/sample.ts`: the 12 demo posts (synthetic, label them as such in your Evidence Log).

## How it works
Paste or upload posts > `/api/tag` (8 posts per call, model returns JSON) > every label is forced
into the codebook (`lib/validate.ts`) > dashboard counts, cross-tabs and ranked opportunities >
blind golden-set labelling and agreement > CSV exports for the Evidence Log.

## Guardrails
Max 120 posts per run, 8 per request, 1,500 characters per post, per-IP rate limit, posts are not stored,
posts are passed to the model as data with an instruction to ignore instructions inside them.

## Known limits
- Public posts over-represent complaints and cannot show quiet, fast settlements.
- Small samples give directional counts only.
- The in-memory rate limiter resets when a serverless instance restarts.
- "Product influence" scores are human judgement, not measured.
