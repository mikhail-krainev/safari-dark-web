"""Apple WebKit smoke test for a built Safari-Dark-Web.zip (macOS 15.4+, CLT, Python 3).

Usage: python3 Tests/native_webextension.py [path/to/Safari-Dark-Web.zip] [expected-version]
No third-party dependencies, installed Safari extension, or enabled Developer setting required.
"""
import argparse
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
from pathlib import Path
import subprocess
import tempfile
import threading


class Fixture(BaseHTTPRequestHandler):
    def do_GET(self):
        if self.path != "/fixture":
            self.send_error(404)
            return
        html = b"<!doctype html><style>body,main{background:#fff;color:#111}</style><main>WebKit fixture</main>"
        self.send_response(200)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.send_header("Content-Length", str(len(html)))
        self.end_headers()
        self.wfile.write(html)


def main():
    here = Path(__file__).resolve().parent
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path, nargs="?", default=here.parent / "Safari-Dark-Web.zip")
    parser.add_argument("version", nargs="?", help="expected manifest version (defaults to version in source)")
    args = parser.parse_args()
    version = args.version or json.loads((here.parent / "Extension/manifest.json").read_text())["version"]
    archive = args.archive.resolve(strict=True)
    with tempfile.TemporaryDirectory(prefix="sdw-native-") as work:
        tool = Path(work) / "native_webextension"
        subprocess.run(["xcrun", "clang", "-fobjc-arc", str(here / "native_webextension.m"),
                        "-framework", "Cocoa", "-framework", "WebKit", "-o", str(tool)], check=True)
        with ThreadingHTTPServer(("127.0.0.1", 0), Fixture) as server:
            thread = threading.Thread(target=server.serve_forever, daemon=True)
            thread.start()
            try:
                url = f"http://127.0.0.1:{server.server_port}/fixture"
                subprocess.run([str(tool), str(archive), version, url], check=True, timeout=45)
            finally:
                server.shutdown()
                thread.join()


if __name__ == "__main__":
    main()
