#!/usr/bin/env python3
# local_server.py — optional local dev server: serves site/index.html and relays /v1/* upstream.
# Python 3.8+, stdlib only. Run: python local_server.py  [port, default 8787]
import http.server, urllib.request, urllib.error, os, sys

UPSTREAM = "https://ai.tryflama.com"
PORT = int(os.environ.get("PORT") or (sys.argv[1] if len(sys.argv) > 1 else 8787))
HOST = os.environ.get("HOST", "127.0.0.1")
HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = HERE
for _cand in ("site", "public"):
    if os.path.isfile(os.path.join(HERE, _cand, "index.html")):
        ROOT = os.path.join(HERE, _cand)
        break
HOP = {"connection","keep-alive","transfer-encoding","content-encoding","content-length","host","accept-encoding","user-agent"}
UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36"

class Handler(http.server.BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"
    def log_message(self, fmt, *args):
        sys.stderr.write("[jarvis] " + fmt % args + "\n")
    def _cors(self):
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Authorization, Content-Type, x-api-key, anthropic-version, anthropic-beta, Accept")
    def _empty(self, code):
        self.send_response(code); self._cors()
        self.send_header("Content-Length", "0"); self.end_headers()
    def do_OPTIONS(self):
        self._empty(204)
    def do_GET(self):
        if self.path.startswith("/v1/"):
            return self._relay("GET")
        p = self.path.split("?")[0]
        if p == "/": p = "/index.html"
        fp = os.path.normpath(os.path.join(ROOT, p.lstrip("/")))
        if not fp.startswith(ROOT) or not os.path.isfile(fp):
            return self._empty(404)
        ctype = "text/html; charset=utf-8" if fp.endswith((".html", ".htm")) else "application/octet-stream"
        with open(fp, "rb") as f: data = f.read()
        self.send_response(200); self._cors()
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(data)))
        self.end_headers(); self.wfile.write(data)
    def do_POST(self):
        if self.path.startswith("/v1/"):
            return self._relay("POST")
        self._empty(404)
    def _relay(self, method):
        n = int(self.headers.get("Content-Length") or 0)
        body = self.rfile.read(n) if n else None
        headers = {k: v for k, v in self.headers.items() if k.lower() not in HOP}
        headers["User-Agent"] = UA            # Cloudflare 1010 bans non-browser UA signatures
        headers["Accept-Encoding"] = "identity"  # no gzip upstream, so SSE streams raw
        req = urllib.request.Request(UPSTREAM + self.path, data=body, headers=headers, method=method)
        try:
            up = urllib.request.urlopen(req, timeout=300)
            status, uh = up.status, up.headers
        except urllib.error.HTTPError as e:
            up, status, uh = e, e.code, e.headers
        except Exception as e:
            msg = ('{"error":{"message":"relay: ' + str(e).replace('"', "'") + '"}}').encode()
            self.send_response(502); self._cors()
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(msg)))
            self.end_headers(); self.wfile.write(msg); return
        self.send_response(status); self._cors()
        self.send_header("Content-Type", uh.get("Content-Type", "application/json"))
        self.send_header("Cache-Control", "no-cache")
        self.send_header("Connection", "close")
        self.end_headers()
        read_some = getattr(up, "read1", up.read)  # read1 returns per socket read -> true streaming
        try:
            while True:
                chunk = read_some(1024)
                if not chunk: break
                self.wfile.write(chunk); self.wfile.flush()
        except (BrokenPipeError, ConnectionResetError):
            pass
        finally:
            try: up.close()
            except Exception: pass
        self.close_connection = True

if __name__ == "__main__":
    srv = http.server.ThreadingHTTPServer((HOST, PORT), Handler)
    print("J.A.R.V.I.S. console:  http://%s:%d" % (HOST, PORT))
    print("Relay:                 /v1/*  ->  " + UPSTREAM + "/v1/*")
    print("Ctrl+C to stop.")
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        pass
