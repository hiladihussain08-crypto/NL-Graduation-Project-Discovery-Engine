const hits = new Map<string, number[]>();

// Best-effort limiter (in-memory, so it resets when the serverless instance restarts).
// For a hard cost cap, also set a monthly spend limit in the provider console.
export function rateLimited(
  ip: string,
  limit = Number(process.env.RATE_LIMIT_PER_HOUR ?? 40),
  windowMs = 60 * 60 * 1000,
): boolean {
  const now = Date.now();
  const recent = (hits.get(ip) ?? []).filter((t) => now - t < windowMs);
  if (recent.length >= limit) {
    hits.set(ip, recent);
    return true;
  }
  recent.push(now);
  hits.set(ip, recent);
  return false;
}
