# J.A.R.V.I.S. — Personal AI Console

Static HUD-style chat console for the TryFlama gateway (93 models), with a same-origin
streaming relay. No bracket filenames anywhere — plain paths only.

## Structure
- `site/index.html` — the whole console. No build step, no JS dependencies.
- `api/relay.js` — Vercel Function (Node runtime). `vercel.json` rewrites `/v1/*` to it.
  Forwards your Authorization header, streams SSE byte-for-byte, passes upstream
  errors through unchanged.
- `vercel.json` — sets the static folder (`site`), the `/v1/*` rewrite, and a 300s
  function max duration.
- `local_server.py` — optional local dev server, Python stdlib only.

## Deploy to Vercel
1. Push this folder to a GitHub repo (or run `npx vercel --prod` from the folder).
2. vercel.com → Add New → Project → import. Framework preset: **Other**.
3. Leave Build Command, Output Directory, and Install Command at their defaults —
   `vercel.json` already sets the output directory to `site`. If a dashboard field
   was previously saved with a value, clear it; dashboard values override vercel.json.
4. Deploy. Open the URL → SYSTEMS → paste your `tf_sk_...` key → talk.

## Local dev
- `python local_server.py` → http://localhost:8787 (no Vercel account needed), or
- `npx vercel dev` (runs the actual function locally).

## Notes
- Your API key lives only in your browser's localStorage and is sent only as an
  Authorization header to the relay, which forwards it to the gateway. Nothing is
  logged or stored server-side.
- Base URL auto-points at your own origin's `/v1` when hosted. Old saved settings
  pointing at the gateway are migrated automatically.
- SYNC pulls the live model list from `/v1/models`.
- The relay presents a browser User-Agent upstream because the gateway's CDN
  rejects non-browser signatures (error 1010).
- If a deploy rejects `maxDuration: 300`, lower it to 60 in vercel.json.

## Post-deploy check (10 seconds)
Open the site → SYSTEMS → paste key → send "ping". Tokens should stream in and the
status strip should read STREAMING. SYNC should list the live models.

## Troubleshooting
- `401 missing_token` → no key saved. SYSTEMS → paste key → SAVE.
- `401 invalid_token` → key wrong or revoked. Regenerate at the gateway.
- `404 relay: no upstream path resolved` → the rewrite didn't fire; confirm
  vercel.json is at the repo root and redeploy.
- `404` on a model → press SYNC, pick a live model.
- `429` → upstream rate limit; wait and RETRY.
