// api/relay.js — streaming relay for the TryFlama gateway. Plain filename, no brackets.
// vercel.json rewrites /v1/* here as /api/relay?__path=<rest>.
// Node.js runtime, zero dependencies. Forwards auth, passes errors through, streams SSE.
const UPSTREAM = "https://ai.tryflama.com";
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";
const FORWARD = ["authorization", "content-type", "x-api-key", "anthropic-version", "anthropic-beta", "accept"];
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Authorization, Content-Type, x-api-key, anthropic-version, anthropic-beta"
};

export const config = { api: { bodyParser: false } };

export default async function handler(req, res) {
  for (const k in CORS) res.setHeader(k, CORS[k]);
  if (req.method === "OPTIONS") { res.statusCode = 204; res.end(); return; }

  // resolve the upstream path: rewrite query param first, then raw URL, then forwarded headers
  let p = req.query ? req.query.__path : null;
  if (Array.isArray(p)) p = p.join("/");
  if (p === ":path*" || p === ":path") p = "";
  if (!p && typeof req.url === "string") {
    const m = req.url.match(/\/v1\/([^?#]*)/);
    p = m ? m[1] : "";
  }
  if (!p) {
    const fwd = req.headers["x-forwarded-uri"] || req.headers["x-original-uri"] || "";
    const m2 = String(fwd).match(/\/v1\/([^?#]*)/);
    p = m2 ? m2[1] : "";
  }
  p = String(p || "").replace(/^\/+/, "");
  if (!p) {
    res.statusCode = 404;
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify({ error: { message: "relay: no upstream path resolved" } }));
    return;
  }
  const qs = [];
  if (req.query) {
    for (const key in req.query) {
      if (key === "__path") continue;
      const v = req.query[key];
      if (Array.isArray(v)) v.forEach(x => qs.push(encodeURIComponent(key) + "=" + encodeURIComponent(x)));
      else qs.push(encodeURIComponent(key) + "=" + encodeURIComponent(v));
    }
  }
  const target = UPSTREAM + "/v1/" + p + (qs.length ? "?" + qs.join("&") : "");

  // body: works whether or not the platform pre-parsed it
  let body;
  if (req.method !== "GET" && req.method !== "HEAD") {
    if (req.body !== undefined && req.body !== null) {
      body = typeof req.body === "string" ? req.body : (Buffer.isBuffer(req.body) ? req.body : JSON.stringify(req.body));
    } else {
      const chunks = [];
      await new Promise((resolve, reject) => {
        req.on("data", c => chunks.push(c));
        req.on("end", resolve);
        req.on("error", reject);
      });
      body = Buffer.concat(chunks);
    }
  }

  const headers = { "User-Agent": UA, "Accept-Encoding": "identity" };
  for (const name of FORWARD) {
    const v = req.headers[name];
    if (v) headers[name] = v;
  }

  const ac = new AbortController();
  res.on("close", () => ac.abort());

  let upstream;
  try {
    upstream = await fetch(target, { method: req.method, headers: headers, body: body, redirect: "follow", signal: ac.signal });
  } catch (e) {
    if (ac.signal.aborted) { res.end(); return; }
    res.statusCode = 502;
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify({ error: { message: "relay: " + (e && e.message ? e.message : String(e)) } }));
    return;
  }

  res.statusCode = upstream.status;
  const ct = upstream.headers.get("content-type");
  if (ct) res.setHeader("Content-Type", ct);
  const ra = upstream.headers.get("retry-after");
  if (ra) res.setHeader("Retry-After", ra);
  res.setHeader("Cache-Control", "no-cache, no-transform");
  res.setHeader("X-Accel-Buffering", "no");

  if (!upstream.body) { res.end(); return; }
  const reader = upstream.body.getReader();
  try {
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) break;
      res.write(Buffer.from(chunk.value));
    }
  } catch (e) { /* client disconnected or upstream cut */ }
  res.end();
}
