const GNANI_ORIGIN = "https://api.vachana.ai";
const MAX_AUDIO = 16_000 * 2 * 13 + 44;
const MAX_ANSWER = 1200;

const json = (body, status = 200) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

async function readBody(request, limit) {
  const reader = request.body?.getReader();
  if (!reader) return new Uint8Array();
  const bytes = new Uint8Array(limit);
  let offset = 0;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) return bytes.subarray(0, offset);
      if (offset + value.length > limit) {
        await reader.cancel();
        return null;
      }
      bytes.set(value, offset);
      offset += value.length;
    }
  } finally {
    reader.releaseLock();
  }
}

function validWav(audio) {
  if (audio.length < 44 + 3200) return false;
  const bytes = new DataView(audio.buffer, audio.byteOffset, audio.byteLength);
  return (
    bytes.getUint32(0) === 0x52494646 && // RIFF
    bytes.getUint32(8) === 0x57415645 && // WAVE
    bytes.getUint16(20, true) === 1 &&
    bytes.getUint16(22, true) === 1 &&
    bytes.getUint32(24, true) === 16000 &&
    bytes.getUint16(34, true) === 16 &&
    bytes.getUint32(36) === 0x64617461 && // data
    bytes.getUint32(40, true) === audio.length - 44
  );
}

async function transcribe(request, headers, signal) {
  if (request.headers.get("Content-Type") !== "audio/wav") {
    return json(
      { message: "Record your question again to send a WAV clip." },
      415,
    );
  }
  const audio = await readBody(request, MAX_AUDIO);
  if (!audio || !validWav(audio)) {
    return json(
      { message: "Try a short recording with a clear question." },
      400,
    );
  }
  const form = new FormData();
  form.append(
    "audio_file",
    new Blob([audio], { type: "audio/wav" }),
    "question.wav",
  );
  form.append("model", "prisma-v3.0");
  form.append("language_code", "en-IN");
  form.append("format", "transcribe");
  const response = await fetch(GNANI_ORIGIN + "/stt/v3", {
    method: "POST",
    headers,
    body: form,
    signal,
    redirect: "manual",
  });
  if (!response.ok) return providerError(response.status);
  const result = await response.json();
  if (typeof result.transcript !== "string" || result.success === false) {
    return providerError(response.status);
  }
  if (result.truncated) {
    return json({ message: "Try asking a shorter question." }, 422);
  }
  return json({ transcript: result.transcript.trim().slice(0, 400) });
}

async function synthesize(request, headers, signal) {
  const body = await readBody(request, MAX_ANSWER * 6 + 30);
  let text;
  try {
    text = body && JSON.parse(new TextDecoder().decode(body)).text?.trim();
  } catch {
    return json({ message: "The voice reply could not be prepared." }, 400);
  }
  if (!text || text.length > MAX_ANSWER) {
    return json({ message: "The voice reply is empty or too long." }, 400);
  }
  const response = await fetch(GNANI_ORIGIN + "/api/v1/tts/inference", {
    method: "POST",
    headers: { ...headers, "Content-Type": "application/json" },
    body: JSON.stringify({
      text,
      model: "timbre-v3.0",
      language: "en-IN",
      voice: "Shivani",
      audio_config: { container: "mp3", sample_rate: 24000, bitrate: "64k" },
    }),
    signal,
    redirect: "manual",
  });
  if (!response.ok || !response.body) return providerError(response.status);
  return new Response(response.body, {
    headers: { "Content-Type": "audio/mpeg", "Cache-Control": "no-store" },
  });
}

function providerError(status) {
  if (status === 429)
    return json({ message: "Gnani is busy. Try again in a moment." }, 503);
  if ([401, 402, 403].includes(status)) {
    return json(
      {
        message:
          "Gnani couldn’t authorize the voice request. Check the key and credits.",
      },
      503,
    );
  }
  return json({ message: "Gnani voice is temporarily unavailable." }, 502);
}

async function voice(request, env, url) {
  const handler = {
    "/api/voice/transcribe": transcribe,
    "/api/voice/speak": synthesize,
  }[url.pathname];
  if (!handler) return json({ message: "Unknown voice endpoint." }, 404);
  if (request.method !== "POST") return json({ message: "Use POST." }, 405);
  // The Sites owner-only access policy authorizes visitors before the Worker runs.
  // Check Origin as well to stop another site's form from spending speech credits.
  if (request.headers.get("Origin") !== url.origin) {
    return json({ message: "Use the voice assistant from Shelf Rescue." }, 403);
  }
  if (!env.GNANI_API_KEY)
    return json({ message: "Gnani voice is unavailable." }, 503);
  const upstream = new AbortController();
  const timer = setTimeout(() => upstream.abort(), 24_000);
  try {
    return await handler(
      request,
      { "X-API-Key-ID": env.GNANI_API_KEY, "User-Agent": "ShelfRescue/1.0" },
      upstream.signal,
    );
  } catch (error) {
    const reason = String(error.message)
      .replaceAll(env.GNANI_API_KEY, "[redacted]")
      .slice(0, 300);
    console.error("Gnani voice request failed", {
      path: url.pathname,
      name: error.name,
      reason,
    });
    return json(
      {
        message: "Gnani did not respond. Try again or type your question.",
        code: error.name,
        ...(request.headers.get("X-Shelf-Voice-Diagnostic") === "1"
          ? { reason }
          : {}),
      },
      502,
    );
  } finally {
    clearTimeout(timer);
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname.startsWith("/api/voice/")) return voice(request, env, url);
    if (request.method !== "GET" && request.method !== "HEAD") {
      return new Response("Method not allowed", { status: 405 });
    }
    const path = url.pathname === "/" ? "/index.html" : url.pathname;
    const asset = Object.hasOwn(assets, path) && assets[path];
    if (!asset) return new Response("Page not found", { status: 404 });
    return new Response(
      request.method === "HEAD"
        ? null
        : Uint8Array.from(atob(asset.bytes), (byte) => byte.charCodeAt(0)),
      {
        headers: {
          "Content-Type": asset.type,
          "Cache-Control": "no-cache",
          "X-Content-Type-Options": "nosniff",
          "Permissions-Policy": "microphone=(self)",
        },
      },
    );
  },
};
