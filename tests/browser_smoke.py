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
from weekly_browser import check_weekly
from regions_browser import check_regions
from evidence_browser import check_evidence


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
                for width, label in [(1280,"desktop"), (320,"mobile")]:
                    page = browser.new_page(viewport={"width":width,"height":880})
                    page.on("pageerror",lambda e: errors.append(str(e)))
                    page.goto(base+"?area=British+Columbia&season=2026-27&virus=flu&week=48#regions")
                    page.wait_for_selector("#regional-readings h4")
                    assert page.locator(".week-values").count()==14
                    assert page.locator(".week-values").first.locator(".week-item").count()==3
                    assert "2026-12-05" in page.locator("#regional-readings h4").first.inner_text()
                    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
                    page.locator(".week-values").nth(1).locator("a").first.click()
                    page.wait_for_selector("#trend")
                    assert page.locator('[name=otherArea]').input_value()=="British Columbia"
                    assert "week=48" in page.url
                    page.goto(base)
                    page.locator("form").wait_for()
                    assert "Canada" in page.locator("#result-heading").inner_text()
                    assert page.locator(".cards article").count() == 2
                    assert page.locator('#filters').bounding_box()['y'] < 540
                    assert page.locator('.examples .starts a').count() > 1
                    season = page.locator('[name=season]')
                    compare = page.locator('[name=compare]')
                    pair = (season.input_value(), compare.input_value())
                    if 'Provisional through' in page.locator('#status').inner_text():
                        assert season.locator('option:checked').evaluate('o=>o.label') == pair[0]+' *'
                        assert 'provisional through' in season.get_attribute('title')
                    page.locator('#filters .swap').click()
                    assert (compare.input_value(), season.input_value()) == pair
                    assert 'season=' + pair[1] in page.url
                    page.locator('#filters .swap').click()
                    assert (season.input_value(), compare.input_value()) == pair
                    page.get_by_label("Area",exact=True).select_option("Nova Scotia")
                    page.get_by_label("Virus",exact=True).select_option("rsv")
                    assert "RSV positive tests in Nova Scotia" in page.locator("#results").inner_text()
                    page.click('.units [data-metric="percent"]')
                    assert "RSV test positivity in Nova Scotia" in page.locator("#results").inner_text()
                    page.locator(".week-table summary").click()
                    assert page.locator(".week-table tbody tr").count() >= 52
                    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
                    page.screenshot(path=str(screenshots / f"{label}.png"))
                    page.reload()
                    page.locator("form").wait_for()
                    assert page.get_by_label("Area",exact=True).input_value() == "Nova Scotia"
                    page.goto(base+"?mode=virus&area=Canada&virus=flu&otherVirus=rsv&season=2025-26")
                    page.wait_for_selector(".curve")
                    assert "7 weeks before RSV" in page.locator(".plot").inner_text()
                    assert page.locator(".curve polyline").count()==2
                    page.locator(".legend button").last.click()
                    assert "2026-02-14" in page.locator(".readings").inner_text()
                    assert "week=" in page.url
                    assert page.locator(".readings a").first.get_attribute("href").endswith(".csv")
                    page.reload()
                    page.wait_for_selector(".curve")
                    assert "2026-02-14" in page.locator(".readings").inner_text()
                    page.locator('input[type=range]').press("ArrowRight")
                    assert "2026-02-21" in page.locator(".readings").inner_text()
                    for rate, reading in zip(page.locator('.selected-rate').all(), page.locator('.readings b').all()):
                        assert reading.inner_text() in rate.inner_text()
                        assert page.locator('.scrub strong').inner_text() in rate.inner_text()
                    page.get_by_text("Find this week in the table").click()
                    assert "2026-02-21" in page.locator("tr:focus").inner_text()
                    page.locator(".starts a").first.click()
                    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
                    page.locator("#s2025-26 .dates .rsv").first.click()
                    page.wait_for_selector(".curve")
                    assert "2026-02-14" in page.locator(".readings").inner_text()
                    page.locator('select[name=mode]').select_option('area')
                    page.locator('select[name=area]').select_option('British Columbia')
                    page.locator('select[name=otherArea]').select_option('Nova Scotia')
                    page.locator('select[name=season]').select_option('2024-25')
                    assert "3 weeks before Nova Scotia" in page.locator(".plot").inner_text()
                    page.locator('#filters .swap').click()
                    assert page.locator('[name=area]').input_value() == 'Nova Scotia'
                    assert page.locator('[name=otherArea]').input_value() == 'British Columbia'
                    assert "3 weeks before Nova Scotia" in page.locator(".plot").inner_text()
                    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
                    page.goto(base+"results/canada-covid-19-peaks/")
                    page.wait_for_selector(".curve")
                    assert "COVID-19" in page.locator("#result-heading").inner_text()
                    if page.locator(".latest-panel").count():
                        first=page.locator('select[name=season]')
                        second=page.locator('select[name=compare]')
                        labels=first.locator('option').evaluate_all('os=>os.map(o=>o.value)')
                        assert first.input_value()==labels[0] and second.input_value()==labels[1]
                        assert "One week earlier" in page.inner_text(".latest-panel")
                        first.select_option(labels[1])
                        assert second.input_value()==labels[2]
                        first.select_option(labels[0])
                        assert second.input_value()==labels[1]
                        second.select_option(labels[2])
                        page.reload()
                        page.wait_for_selector(".curve")
                        assert second.input_value()==labels[2]
                        page.locator(".starts a",has_text="Latest COVID-19").click()
                        page.wait_for_selector(".curve")
                        assert page.locator('select[name=period]').input_value()=='matched'
                        assert "highest through week" in page.inner_text(".cards")
                        assert "Outside this snapshot" not in page.locator(".week-table tbody").text_content()
                        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
                        assert "Provisional through" in page.locator("#status").inner_text()
                        assert "highest so far" in page.locator(".cards").inner_text()
                        assert "rolling CSV" in page.locator(".readings").inner_text()
                    page.goto(base+"results/peak-calendar/")
                    quick = page.locator("[data-pair]:visible")
                    assert "Flu peaked 7 weeks before RSV" in quick.inner_text()
                    assert "34.70%" in quick.inner_text()
                    page.click('[data-season-choice="2024-25"]')
                    assert "RSV peaked 8 weeks before flu" in quick.inner_text()
                    page.click("[data-peak=positive]")
                    assert "RSV peaked 7 weeks before flu" in quick.inner_text()
                    page.select_option("#cal-area", "Nunavut")
                    page.reload()
                    assert "Flu peaked 2 weeks before RSV" in quick.inner_text()
                    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
                    quick.locator(".pair-rsv").click()
                    page.wait_for_selector(".curve")
                    assert "2025-03-22" in page.locator(".readings").inner_text()
                    page.goto(base+"results/peak-calendar/")
                    page.locator("#s2025-26 .dates .sarscov2").first.click()
                    page.wait_for_selector(".curve")
                    assert page.get_by_label("Virus",exact=True).input_value() == "sarscov2"
                    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
                    page.goto(base)
                    page.locator('.starts a[href*="#revisions"]').click()
                    page.wait_for_selector('#revision-from')
                    output=page.locator('#revisions')
                    for piece in ('22.10%', '19.82%', '934 detections / 4,227 tests',
                                  '1,009 detections / 5,091 tests', '75 more detections',
                                  '864 more tests', '2.28 percentage points lower'):
                        assert piece in output.inner_text(), piece
                    assert page.locator('#revision-week').input_value() == '45'
                    assert '2026-11-14' in page.locator('.readings').inner_text()
                    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
                    output.screenshot(path=str(screenshots / (label+"-revisions.png")))
                    page.select_option('#revision-to','2026-12-10T10:27:59Z')
                    assert 'same counts' in output.inner_text()
                    page.goto(output.get_by_text('Link to this comparison').get_attribute('href'))
                    page.wait_for_selector('#revision-from')
                    assert page.locator('#revision-to').input_value() == '2026-12-10T10:27:59Z'
                    page.select_option('#revision-week','44')
                    assert '2026-11-07' in page.locator('.readings').inner_text()
                    page.locator('input[type=range]').press('ArrowRight')
                    assert page.locator('#revision-week').input_value() == '45'
                    page.select_option('select[name=area]','Alberta')
                    link=output.get_by_text('Link to this comparison').get_attribute('href')
                    assert 'area=Alberta' in link
                    page.select_option('select[name=mode]','virus')
                    page.select_option('select[name=otherVirus]','rsv')
                    page.select_option('#revision-series','1')
                    page.select_option('#revision-week','45')
                    page.goto(output.get_by_text('Link to this comparison').get_attribute('href'))
                    page.wait_for_selector('#revision-from')
                    assert page.locator('#revision-series').input_value()=='1'
                    assert page.locator('#revision-week').input_value()=='45'
                    page.goto(base+'?area=Canada&virus=rsv&season=2026-27&week=48#hospital')
                    page.wait_for_selector('#hospital .hospital-cards')
                    assert '2026-12-05' in page.locator('#hospital').inner_text()
                    assert page.locator('.hospital-cards b').count()==2
                    page.locator('#hospital summary').click()
                    assert 'hospitals in this reporting group' in page.locator('#hospital').inner_text()
                    assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
                    page.select_option('select[name=area]','Alberta')
                    assert not page.locator('#hospital .hospital-cards').count()
                    page.locator('#hospital a').click()
                    page.wait_for_selector('#hospital .hospital-cards')
                    assert 'area=Canada' in page.url and 'virus=rsv' in page.url
                    page.select_option('select[name=virus]','flu')
                    assert page.locator('.hospital-cards b').count()==3
                    page.close()
                for check in (check_weekly,check_regions,check_evidence):
                    page=browser.new_page(viewport={'width':1280,'height':860})
                    page.on('pageerror',lambda e:errors.append(str(e)))
                    check(page,base)
                    page.close()
                    print(check.__name__, 'passed')
                page=browser.new_page(viewport={'width':1280,'height':940})
                page.on('pageerror',lambda e:errors.append(str(e)))
                page.goto(base+'measles/#first=2026-2026-12-24T07:34:39Z&second=2025-2026-12-24T07:34:39Z')
                page.locator('#app').wait_for()
                assert page.locator('#stats strong').all_inner_texts()[:2]==['1,130','5,361']
                assert '1,132' in page.inner_text('#visitors')
                page.screenshot(path=screenshots/'measles-desktop.png')
                page.select_option('#area','Manitoba')
                assert page.locator('#stats strong').first.inner_text()=='680'
                page.select_option('#start','20')
                page.select_option('#end','25')
                for width in [980,650,390,320]:
                    page.set_viewport_size({'width':width,'height':900})
                    assert page.evaluate('document.documentElement.scrollWidth<=innerWidth'),width
                page.screenshot(path=screenshots/'measles-mobile.png')
                with page.expect_download() as dl:page.click('#save')
                assert len(dl.value.path().read_text().splitlines())==13
                page.close()
                js_off = browser.new_page(java_script_enabled=False)
                js_off.goto(base)
                assert js_off.locator('.signal .total').count()==3
                js_off.locator('.signal[data-virus=rsv]').click()
                assert 'canada-rsv-peaks' in js_off.url
                assert 'RSV' in js_off.locator('#result-heading').inner_text()
                js_off.goto(base + "results/nova-scotia-rsv-peaks/")
                assert "detections / " in js_off.locator(".cards").inner_text()
                assert not errors, errors
                browser.close()
            print("Desktop, mobile, saved selection, and static report checks passed")
        finally:
            server.shutdown()


if __name__ == "__main__":
    main()
