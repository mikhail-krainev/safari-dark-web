"""Unpacked Chromium smoke test: isolated extension world, real script injection, fresh storage."""
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import os
from pathlib import Path
from tempfile import TemporaryDirectory
import threading

from playwright.sync_api import sync_playwright

ext = Path(__file__).resolve().parents[1] / "Extension"


class Fixture(BaseHTTPRequestHandler):
    port = 0

    def do_GET(self):
        if self.path == '/':
            body = f"""<p>Top</p><x-late></x-late>
            <iframe src="http://localhost:{self.port}/child"></iframe>
            <iframe srcdoc="<p>Srcdoc</p>"></iframe>
            <script>setTimeout(()=>customElements.define("x-late", class extends HTMLElement{{
              connectedCallback(){{this.attachShadow({{mode:"open"}}).innerHTML=
                '<p style="background:white;color:#171717">Late shadow</p>'}}
            }}),1200)</script>"""
        else:
            body = '<p>Child</p>'
        data = ('<!doctype html><style>body{background:white;color:#111}</style>' + body).encode()
        self.send_response(200)
        self.send_header('Content-Type', 'text/html; charset=utf-8')
        self.send_header('Content-Length', str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def log_message(self, *_):
        pass


with ThreadingHTTPServer(('127.0.0.1', 0), Fixture) as server, TemporaryDirectory() as profile, sync_playwright() as pw:
    Fixture.port = server.server_port
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    try:
        ctx = pw.chromium.launch_persistent_context(
            profile, channel="chromium", headless=True,
            executable_path=os.environ.get('SDW_CHROMIUM_EXECUTABLE'),
            args=[f'--disable-extensions-except={ext}', f'--load-extension={ext}'])
        page = ctx.new_page()
        errors = []
        page.on('pageerror', lambda e: errors.append(str(e)))
        devtools = ctx.new_cdp_session(page)
        devtools.on('Runtime.exceptionThrown', lambda e: errors.append(str(e['exceptionDetails'])))
        devtools.send('Runtime.enable')
        page.goto(f'http://127.0.0.1:{server.server_port}/')
        assert len(page.frames) == 3
        for frame in page.frames:
            frame.wait_for_function("document.documentElement.hasAttribute('data-sdw-dark')")
        page.wait_for_function("""() => {
          const root = document.querySelector('x-late').shadowRoot;
          return root?.adoptedStyleSheets.length &&
                 getComputedStyle(root.firstElementChild).backgroundColor === 'rgb(0, 0, 0)';
        }""", timeout=10000)
        assert not errors, errors
        print('Native Chromium: main, cross-origin, srcdoc, late open shadow and console OK')
        ctx.close()
    finally:
        server.shutdown()
        thread.join()
