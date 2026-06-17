import { NextRequest } from "next/server";

export const runtime = "edge";
export const maxDuration = 60;

// Bring-your-own-key text-to-speech proxy.
// The OpenAI key is supplied by the end user per-request and is NEVER stored,
// logged, or persisted server-side. This route only forwards the request so the
// key is not exposed to CORS / mixed-content issues in the browser.
export async function POST(req: NextRequest) {
  let body: { text?: string; apiKey?: string; voice?: string; model?: string };
  try {
    body = await req.json();
  } catch {
    return json({ error: "Invalid JSON body" }, 400);
  }

  const text = (body.text ?? "").trim();
  const apiKey = (body.apiKey ?? "").trim();
  const voice = body.voice || "alloy";
  const model = body.model || "gpt-4o-mini-tts";

  if (!apiKey) return json({ error: "Missing OpenAI API key." }, 400);
  if (!text) return json({ error: "No text to read on this page." }, 400);

  // OpenAI caps speech input at 4096 chars; trim defensively.
  const input = text.slice(0, 4000);

  const upstream = await fetch("https://api.openai.com/v1/audio/speech", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ model, voice, input, response_format: "mp3" }),
  });

  if (!upstream.ok) {
    const detail = await upstream.text();
    let message = detail;
    try {
      message = JSON.parse(detail)?.error?.message ?? detail;
    } catch {
      /* keep raw */
    }
    return json({ error: message || "TTS request failed." }, upstream.status);
  }

  return new Response(upstream.body, {
    status: 200,
    headers: {
      "Content-Type": "audio/mpeg",
      "Cache-Control": "no-store",
    },
  });
}

function json(data: unknown, status: number) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}
