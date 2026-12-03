#!/usr/bin/env python3
"""Serve the exact Phase 38 candidate on a local test-only origin.
No upload endpoints. Only committed files from the pinned Git snapshot are served.
"""
import argparse, functools, http.server, ipaddress, pathlib, socket, subprocess, tempfile
from urllib.parse import urlsplit, unquote

SHA = "5c3d6bd572f8df14bcbd4795941d8f8755c4ee70"
ENTRY = "/waku-bc-converter/v3.html"

class Handler(http.server.SimpleHTTPRequestHandler):
    def do_GET(self):
        if self.path == "/":
            page = ('<!doctype html><html lang="ja"><meta charset="utf-8">'
                    '<meta name="viewport" content="width=device-width,initial-scale=1">'
                    '<title>HIDB TEST ONLY</title><body style="font:18px system-ui;padding:24px">'
                    '<h1>HIDB Phase 38｜検証専用</h1><p>本番ではありません。研究用の正式記録は保存しないでください。'
                    'このURLの端末内保存領域は本番GitHub Pagesとは別です。</p>'
                    '<p>同じIP・ポートを維持してください。</p>'
                    '<p><a href="' + ENTRY + '">検証アプリを開く</a></p></body></html>').encode()
            self.send_response(200)
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.send_header("Content-Length", str(len(page)))
            self.end_headers()
            self.wfile.write(page)
            return
        super().do_GET()

    def send_head(self):
        parts = pathlib.PurePosixPath(unquote(urlsplit(self.path).path)).parts
        if any(p.startswith(".") for p in parts if p != "/"):
            self.send_error(404)
            return None
        target = pathlib.Path(self.translate_path(self.path))
        if not target.is_file() or target.is_symlink() or not target.resolve().is_relative_to(pathlib.Path(self.directory).resolve()):
            self.send_error(404)
            return None
        return super().send_head()

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "no-referrer")
        super().end_headers()

def lan_ip():
    with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as s:
        s.connect(("192.0.2.1", 9))
        return s.getsockname()[0]

def main():
    p = argparse.ArgumentParser()
    p.add_argument("--lan", action="store_true", help="Allow devices on trusted home Wi-Fi")
    p.add_argument("--port", type=int, default=8765)
    a = p.parse_args()
    if not 1024 <= a.port <= 65535:
        p.error("port must be 1024..65535")
    if a.lan:
        ip = lan_ip()
        if not ipaddress.ip_address(ip).is_private:
            p.error("Private LAN IP required; do not expose this server publicly")
    else:
        ip = "127.0.0.1"
    repo = pathlib.Path(__file__).resolve().parents[2]
    with tempfile.TemporaryDirectory(prefix="hidb-phase38-") as tmp:
        # git archive exports tracked files only; no .git or untracked TARGET data.
        archive = subprocess.Popen(["git", "-C", str(repo), "archive", "--format=tar", SHA], stdout=subprocess.PIPE)
        try:
            subprocess.run(["tar", "-xf", "-", "-C", tmp], stdin=archive.stdout, check=True)
        finally:
            archive.stdout.close()
            if archive.wait():
                raise RuntimeError("Could not export the pinned candidate")
        if not (pathlib.Path(tmp) / ENTRY.lstrip("/")).is_file():
            raise RuntimeError("Candidate entry missing")
        # Refuse symlinks in the exported public snapshot.
        if any(x.is_symlink() for x in pathlib.Path(tmp).rglob("*")):
            raise RuntimeError("Symlink found in candidate; not serving")
        with http.server.ThreadingHTTPServer((ip, a.port), functools.partial(Handler, directory=tmp)) as server:
            print("TEST ONLY: http://%s:%d/" % (ip, a.port), flush=True)
            print("Commit:", SHA, flush=True)
            print("Keep the same host and port for persistence tests. Stop with Ctrl+C.", flush=True)
            server.serve_forever()

if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        pass
