/**
 * Structured JSON logs with personal data removed. Never log raw request bodies.
 * Keys that may hold personal data are dropped; email-shaped strings are masked anywhere.
 */
const SENSITIVE_KEY =
  /email|name|phone|token|cookie|authorization|secret|password|address/i;
const EMAIL_PATTERN = /[^\s@"'<>]+@[^\s@"'<>]+\.[^\s@"'<>]+/g;

export function redact(value: unknown, depth = 0): unknown {
  if (depth > 6) return "[depth]";
  if (typeof value === "string") return value.replace(EMAIL_PATTERN, "[email]");
  if (Array.isArray(value)) return value.map((v) => redact(v, depth + 1));
  if (value instanceof Error) {
    // Keep the database error code and the underlying cause: drizzle wraps driver and
    // connection errors as "Failed query: ...", which hides the real reason.
    const out: Record<string, unknown> = {
      error: value.name,
      message: redact(value.message, depth + 1),
    };
    const code = (value as { code?: unknown }).code;
    if (typeof code === "string") out.code = code;
    if (value.cause !== undefined) out.cause = redact(value.cause, depth + 1);
    return out;
  }
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      out[k] = SENSITIVE_KEY.test(k) ? "[redacted]" : redact(v, depth + 1);
    }
    return out;
  }
  return value;
}

type Level = "info" | "warn" | "error";

function write(
  level: Level,
  event: string,
  fields: Record<string, unknown> = {},
) {
  const line = JSON.stringify({
    level,
    event,
    time: new Date().toISOString(),
    ...(redact(fields) as Record<string, unknown>),
  });
  if (level === "error") console.error(line);
  else if (level === "warn") console.warn(line);
  else console.info(line);
}

export const log = {
  info: (event: string, fields?: Record<string, unknown>) =>
    write("info", event, fields),
  warn: (event: string, fields?: Record<string, unknown>) =>
    write("warn", event, fields),
  error: (event: string, fields?: Record<string, unknown>) =>
    write("error", event, fields),
};
