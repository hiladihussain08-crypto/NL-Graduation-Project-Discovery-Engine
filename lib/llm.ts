// One place that talks to the model. Pick the provider with environment variables:
//   GEMINI_API_KEY    -> Google Gemini (has a free tier). Default when this key is set.
//   ANTHROPIC_API_KEY -> Anthropic Claude (paid), used when no Gemini key is set.
// Override the model with GEMINI_MODEL or ANTHROPIC_MODEL.

export class LlmError extends Error {
  status: number;
  constructor(message: string, status = 502) {
    super(message);
    this.status = status;
  }
}

export function providerInUse(): "gemini" | "anthropic" | null {
  if (process.env.GEMINI_API_KEY) return "gemini";
  if (process.env.ANTHROPIC_API_KEY) return "anthropic";
  return null;
}

const RETRYABLE = new Set([429, 500, 503]);
const RETRY_DELAYS_MS = [2000, 4000, 8000];
const BUSY_MESSAGE = "Google's free AI is busy right now. Wait a minute and press Analyze again.";

function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

async function callGeminiModel(model: string, system: string, user: string, retries: number[]): Promise<string> {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
  let lastStatus = 502;
  for (let attempt = 0; attempt <= retries.length; attempt++) {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": process.env.GEMINI_API_KEY as string },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: system }] },
        contents: [{ role: "user", parts: [{ text: user }] }],
        generationConfig: { temperature: 0, maxOutputTokens: 6000, responseMimeType: "application/json" },
      }),
    });

    if (RETRYABLE.has(res.status)) {
      lastStatus = res.status;
      if (attempt < retries.length) {
        await sleep(retries[attempt]);
        continue;
      }
      throw new LlmError(BUSY_MESSAGE, res.status);
    }

    if (!res.ok) {
      const body = await res.text();
      throw new LlmError(`Gemini error ${res.status}: ${body.slice(0, 200)}`, res.status);
    }

    const data = (await res.json()) as {
      candidates?: { content?: { parts?: { text?: string }[] } }[];
      promptFeedback?: { blockReason?: string };
    };
    const text = data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("") ?? "";
    if (!text) throw new LlmError(`Gemini returned no text${data.promptFeedback?.blockReason ? ` (blocked: ${data.promptFeedback.blockReason})` : ""}.`);
    return text;
  }
  throw new LlmError(BUSY_MESSAGE, lastStatus);
}

async function callGemini(system: string, user: string): Promise<string> {
  const model = process.env.GEMINI_MODEL || "gemini-3.5-flash-lite";
  try {
    return await callGeminiModel(model, system, user, RETRY_DELAYS_MS);
  } catch (e) {
    if (!(e instanceof LlmError) || !RETRYABLE.has(e.status)) throw e;
    const fallback = process.env.GEMINI_FALLBACK_MODEL || "gemini-3.5-flash-lite";
    if (fallback === model) throw new LlmError(BUSY_MESSAGE, e.status);
    try {
      return await callGeminiModel(fallback, system, user, []);
    } catch (e2) {
      // A retired fallback model (404) must not hide the original failure.
      if (e2 instanceof LlmError && e2.status === 404) throw e;
      if (e2 instanceof LlmError && RETRYABLE.has(e2.status)) {
        throw new LlmError(BUSY_MESSAGE, e2.status);
      }
      throw e2;
    }
  }
}

async function callAnthropic(system: string, user: string): Promise<string> {
  const { default: Anthropic } = await import("@anthropic-ai/sdk");
  const client = new Anthropic();
  const res = await client.messages.create({
    model: process.env.ANTHROPIC_MODEL || "claude-sonnet-5-5",
    max_tokens: 3000,
    system,
    messages: [{ role: "user", content: user }],
  });
  return res.content.map((b) => (b.type === "text" ? b.text : "")).join("");
}

export async function callModel(system: string, user: string): Promise<string> {
  const p = providerInUse();
  if (p === "gemini") return callGemini(system, user);
  if (p === "anthropic") return callAnthropic(system, user);
  throw new LlmError("No API key set. Add GEMINI_API_KEY (free) or ANTHROPIC_API_KEY.", 500);
}
