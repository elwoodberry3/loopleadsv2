import "server-only";
import { z } from "zod";

/**
 * AI surfaces approved in D7: OpenAI Responses API with web search, and Gemini with Google
 * Search grounding. One question in, the answer text and citations out. A failed call is an
 * error, never an empty answer. Responses are validated loosely (only what is read).
 */
export type AiCallResult =
  | { ok: true; text: string; citations: string[]; model: string | null }
  | {
      ok: false;
      code: "quota" | "http_error" | "invalid_response" | "timeout" | "empty";
      /** HTTP status and the provider's own short error text, for logs only. */
      status?: number;
      detail?: string;
    };

const TIMEOUT_MS = 60_000;

/** Short, non-personal reason from a provider error body or a thrown fetch error. */
export function errorDetail(source: unknown): string | undefined {
  if (source instanceof Error) {
    const cause = (source.cause as { code?: string } | undefined)?.code;
    return [source.name, cause].filter(Boolean).join(":").slice(0, 120);
  }
  const e = (source as { error?: Record<string, unknown> } | null)?.error;
  if (!e || typeof e !== "object") return undefined;
  return [e.status, e.code, e.type, e.message]
    .filter((v) => typeof v === "string" && v)
    .join(" | ")
    .slice(0, 300);
}

async function post(
  doFetch: typeof fetch,
  url: string,
  headers: Record<string, string>,
  body: unknown,
): Promise<{ status: number; json: unknown } | { error: string | undefined }> {
  try {
    const res = await doFetch(url, {
      method: "POST",
      headers: { "content-type": "application/json", ...headers },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    return { status: res.status, json: await res.json().catch(() => null) };
  } catch (e) {
    return { error: errorDetail(e) };
  }
}

function failure(
  r: { status: number; json: unknown } | { error: string | undefined },
): Extract<AiCallResult, { ok: false }> | null {
  if ("error" in r) return { ok: false, code: "timeout", detail: r.error };
  if (r.status === 200) return null;
  return {
    ok: false,
    code: r.status === 429 ? "quota" : "http_error",
    status: r.status,
    detail: errorDetail(r.json),
  };
}

const openAiResponseSchema = z.object({
  model: z.string().optional(),
  output: z.array(
    z.looseObject({
      type: z.string(),
      content: z
        .array(
          z.looseObject({
            type: z.string(),
            text: z.string().optional(),
            annotations: z
              .array(z.looseObject({ url: z.string().optional() }))
              .optional(),
          }),
        )
        .optional(),
    }),
  ),
});

export function createOpenAiClient(opts: {
  apiKey: string;
  model: string;
  fetch?: typeof fetch;
}) {
  const doFetch = opts.fetch ?? fetch;
  return {
    async ask(
      question: string,
      location: { city: string; regionName: string },
    ): Promise<AiCallResult> {
      const r = await post(
        doFetch,
        "https://api.openai.com/v1/responses",
        { authorization: `Bearer ${opts.apiKey}` },
        {
          model: opts.model,
          input: question,
          max_tool_calls: 3,
          tools: [
            {
              type: "web_search",
              user_location: {
                type: "approximate",
                country: "US",
                region: location.regionName,
                city: location.city,
              },
            },
          ],
        },
      );
      const failed = failure(r);
      if (failed || "error" in r) return failed!;
      const parsed = openAiResponseSchema.safeParse(r.json);
      if (!parsed.success)
        return {
          ok: false,
          code: "invalid_response",
          detail: parsed.error.issues[0]?.path.join(".").slice(0, 120),
        };
      let text = "";
      const citations: string[] = [];
      for (const item of parsed.data.output)
        for (const part of item.type === "message" ? (item.content ?? []) : [])
          if (part.type === "output_text") {
            text += part.text ?? "";
            for (const a of part.annotations ?? [])
              if (a.url) citations.push(a.url);
          }
      if (!text) return { ok: false, code: "empty" };
      return {
        ok: true,
        text,
        citations,
        model: parsed.data.model ?? opts.model,
      };
    },
  };
}

const geminiResponseSchema = z.object({
  modelVersion: z.string().optional(),
  candidates: z
    .array(
      z.looseObject({
        content: z
          .looseObject({
            parts: z
              .array(z.looseObject({ text: z.string().optional() }))
              .optional(),
          })
          .optional(),
        groundingMetadata: z
          .looseObject({
            groundingChunks: z
              .array(
                z.looseObject({
                  web: z.looseObject({ uri: z.string().optional() }).optional(),
                }),
              )
              .optional(),
          })
          .optional(),
      }),
    )
    .optional(),
});

export function createGeminiClient(opts: {
  apiKey: string;
  model: string;
  fetch?: typeof fetch;
}) {
  const doFetch = opts.fetch ?? fetch;
  return {
    async ask(question: string): Promise<AiCallResult> {
      const r = await post(
        doFetch,
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(opts.model)}:generateContent`,
        { "x-goog-api-key": opts.apiKey },
        {
          contents: [{ role: "user", parts: [{ text: question }] }],
          tools: [{ google_search: {} }],
        },
      );
      const failed = failure(r);
      if (failed || "error" in r) return failed!;
      const parsed = geminiResponseSchema.safeParse(r.json);
      if (!parsed.success)
        return {
          ok: false,
          code: "invalid_response",
          detail: parsed.error.issues[0]?.path.join(".").slice(0, 120),
        };
      const candidate = parsed.data.candidates?.[0];
      const text = (candidate?.content?.parts ?? [])
        .map((p) => p.text ?? "")
        .join("");
      if (!text) return { ok: false, code: "empty" };
      const citations = (candidate?.groundingMetadata?.groundingChunks ?? [])
        .map((c) => c.web?.uri)
        .filter((u): u is string => Boolean(u));
      return {
        ok: true,
        text,
        citations,
        model: parsed.data.modelVersion ?? opts.model,
      };
    },
  };
}

export type AiClient = {
  ask: (
    question: string,
    location: { city: string; regionName: string },
  ) => Promise<AiCallResult>;
};
