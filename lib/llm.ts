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

async function callGemini(system: string, user: string): Promise<string> {
  const model = process.env.GEMINI_MODEL || "gemini-3.5-flash-lite";
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": process.env.GEMINI_API_KEY as string },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: system }] },
      contents: [{ role: "user", parts: [{ text: user }] }],
      generationConfig: { temperature: 0, maxOutputTokens: 4096, responseMimeType: "application/json" },
    }),
  });
  if (res.status === 429) throw new LlmError("Model rate limit reached (free tier). Wait a minute and retry.", 429);
  if (!res.ok) {
    const body = await res.text();
    throw new LlmError(`Gemini error ${res.status}: ${body.slice(0, 200)}`, 502);
  }
  const data = (await res.json()) as {
    candidates?: { content?: { parts?: { text?: string }[] } }[];
    promptFeedback?: { blockReason?: string };
  };
  const text = data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("") ?? "";
  if (!text) throw new LlmError(`Gemini returned no text${data.promptFeedback?.blockReason ? ` (blocked: ${data.promptFeedback.blockReason})` : ""}.`);
  return text;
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
