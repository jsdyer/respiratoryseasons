"""Exercise the regional table, mobile navigation and chart handoff against a saved PHAC week."""
import json
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

from playwright.sync_api import expect


def check_regions(page, base):
    data = json.loads((Path(__file__).resolve().parents[1]/'dist/data/index.json').read_bytes())
    current = data.get('current')
    edition = current if current and len(current['weeks']) >= 2 else data['seasons'][0]
    series = edition['values']['Canada']['sarscov2']
    days = edition['weeks']
    index = next(i for i in range(len(series)-1, 0, -1)
                 if all(pair and pair[0] is not None and pair[1] for pair in series[i-1:i+1]))
    week, day = days[index]
    count, tested = series[index]
    prev, _ = series[index-1]
    diff = count-prev
    change = ('↑ ' if diff>0 else '↓ ')+f'{abs(diff):,}' if diff else 'Unchanged'
    old = page.viewport_size
    try:
        page.set_viewport_size({'width':320, 'height':730})
        page.goto(base+'?area=British+Columbia&virus=sarscov2&season='+edition['label']+
                  '&metric=positive&week='+str(week)+'#regions')
        panel = page.locator('#regions')
        expect(panel.locator('.week-values')).to_have_count(len(data['areas']))
        canada = panel.locator('.week-values').filter(has=page.locator('h4[data-place="Canada"]'))
        covid = canada.locator('a').filter(has=page.locator('[data-virus="sarscov2"]'))
        expect(covid.locator('strong')).to_have_text(f'{count:,}')
        expect(covid.locator('.region-total')).to_have_text(f'{count/tested:.2%} of {tested:,} tested')
        expect(covid.locator('.region-delta')).to_have_text(change)
        assert 'metric=positive' in panel.get_by_text('Link to this week').get_attribute('href')
        assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
        panel.locator('.region-jump').select_option('Canada')
        expect(canada.locator('h4')).to_be_focused()
        page.get_by_label('Week for all regions').select_option(str(days[index-1][0]))
        expect(covid.locator('strong')).to_have_text(f'{prev:,}')
        panel.get_by_role('button',name='Show only British Columbia').click()
        expect(panel.locator('.week-values')).to_have_count(1)
        panel.get_by_role('button',name='Show all regions').click()
        page.get_by_label('Week for all regions').select_option(str(week))
        expect(canada.locator('h4')).to_contain_text(day)
        covid.click()
        page.wait_for_selector('#trend')
        query = parse_qs(urlsplit(page.url).query)
        assert query['mode']==['area'] and query['area']==['Canada'] and query['otherArea']==['British Columbia']
        assert query['week']==[str(week)] and query['metric']==['positive'] and query['virus']==['sarscov2']
        assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
    finally:
        if old:
            page.set_viewport_size(old)
