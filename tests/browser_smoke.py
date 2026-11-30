"""Exercise the built starter at a project subpath in Chromium."""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import os
import shutil
import tempfile
import sys
import threading
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
from build import build


class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


def main():
    screenshots = ROOT / "browser-checks"
    screenshots.mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory() as temporary:
        shutil.copytree(ROOT / "dist", Path(temporary) / "example-tool")
        server = ThreadingHTTPServer(("127.0.0.1", 0), partial(QuietHandler, directory=temporary))
        threading.Thread(target=server.serve_forever, daemon=True).start()
        try:
            with sync_playwright() as p:
                browser = p.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH") or None)
                base = f"http://127.0.0.1:{server.server_port}/example-tool/"
                errors = []
                for width, label in [(1280,"desktop"), (390,"mobile")]:
                    page = browser.new_page(viewport={"width":width,"height":880})
                    page.on("pageerror",lambda e: errors.append(str(e)))
                    page.goto(base)
                    page.locator("form").wait_for()
                    assert "Canada" in page.locator("#result-heading").inner_text()
                    assert page.locator(".cards article").count() == 2
                    page.get_by_label("Area",exact=True).select_option("Nova Scotia")
                    page.get_by_label("Virus",exact=True).select_option("rsv")
                    assert "RSV peak test positivity in Nova Scotia" in page.locator("#results").inner_text()
                    page.locator("summary").click()
                    assert page.locator("tbody tr").count() >= 52
                    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
                    page.screenshot(path=str(screenshots / f"{label}.png"))
                    page.reload()
                    page.locator("form").wait_for()
                    assert page.get_by_label("Area",exact=True).input_value() == "Nova Scotia"
                    page.close()
                js_off = browser.new_page(java_script_enabled=False)
                js_off.goto(base + "results/nova-scotia-rsv-peaks/")
                assert "detections / " in js_off.locator(".cards").inner_text()
                assert not errors, errors
                browser.close()
            print("Desktop, mobile, saved selection, and static report checks passed")
        finally:
            server.shutdown()


if __name__ == "__main__":
    main()
