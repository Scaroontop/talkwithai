const UPSTREAM = "https://ai.tryflama.com";
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";
const FORWARD = ["authorization", "content-type", "x-api-key", "anthropic-version", "anthropic-beta", "accept"];
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Authorization, Content-Type, x-api-key, anthropic-version, anthropic-beta, Accept",
  "Access-Control-Max-Age": "86400"
};

function corsHeaders(headers = {}) {
  const result = new Headers(headers);
  for (const [name, value] of Object.entries(CORS)) result.set(name, value);
  return result;
}

async function relay(request) {
  const incoming = new URL(request.url);
  const path = incoming.pathname.slice(3).replace(/^\/+/, "");
  if (!path) {
    return new Response(JSON.stringify({ error: { message: "relay: no upstream path resolved" } }), {
      status: 404,
      headers: corsHeaders({ "Content-Type": "application/json" })
    });
  }

  const headers = new Headers({ "User-Agent": UA });
  for (const name of FORWARD) {
    const value = request.headers.get(name);
    if (value) headers.set(name, value);
  }

  const target = new URL(`/v1/${path}${incoming.search}`, UPSTREAM);
  const options = {
    method: request.method,
    headers,
    redirect: "follow",
    signal: request.signal
  };
  if (request.method !== "GET" && request.method !== "HEAD") options.body = request.body;

  let upstream;
  try {
    upstream = await fetch(target, options);
  } catch (error) {
    return new Response(JSON.stringify({
      error: { message: `relay: ${error instanceof Error ? error.message : String(error)}` }
    }), {
      status: 502,
      headers: corsHeaders({ "Content-Type": "application/json" })
    });
  }

  const responseHeaders = corsHeaders({
    "Cache-Control": "no-cache, no-transform",
    "X-Accel-Buffering": "no"
  });
  for (const name of ["content-type", "retry-after"]) {
    const value = upstream.headers.get(name);
    if (value) responseHeaders.set(name, value);
  }
  return new Response(upstream.body, { status: upstream.status, headers: responseHeaders });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/v1" || url.pathname.startsWith("/v1/")) {
      if (request.method === "OPTIONS") {
        return new Response(null, { status: 204, headers: corsHeaders() });
      }
      return relay(request);
    }
    return env.ASSETS.fetch(request);
  }
};
