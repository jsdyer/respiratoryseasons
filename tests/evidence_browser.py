"""Check that a selected count chart still links to the correct weekly rates and saved counts."""
from pathlib import Path
from urllib.parse import parse_qs,urlsplit
import json


def check_evidence(page,base):
    data=json.loads((Path(__file__).resolve().parents[1]/'dist/data/index.json').read_text())
    season=next(s for s in [data.get('current'), *data['seasons']] if s and s['label']=='2026-27')
    original=page.viewport_size
    try:
        page.set_viewport_size({'width':320,'height':820})
        page.goto(base+'?mode=area&area=Alberta&otherArea=Canada&season=2026-27&virus=sarscov2&week=49&metric=positive#hospital')
        link=page.locator('#hospital a').first
        query=parse_qs(urlsplit(link.get_attribute('href')).query)
        assert query['metric']==['positive'] and query['area']==['Canada'] and query['otherArea']==['Alberta']
        link.click()
        panel=page.locator('#hospital')
        page.wait_for_selector('#hospital .hospital-cards')
        week=49
        until=data['hospital']['through']
        if until<'2026-12-12':
            assert 'Unavailable' in panel.locator('.hospital-cards').inner_text()
            page.click('#hospital-match')
            assert page.locator('#hospital-title').evaluate('n=>n===document.activeElement')
            week=48
        assert 'metric=positive' in page.url and f'week={week}' in page.url
        panel.locator('summary').click()
        index=next(i for i,r in enumerate(season['weeks']) if r[0]==week)
        pos,tests=season['values']['Canada']['sarscov2'][index]
        first=panel.locator('tbody tr').first
        assert f'{pos:,} / {tests:,}' in first.inner_text()
        assert f'{100*pos/tests:.2f}%' in first.inner_text()
        assert panel.evaluate('n=>n.scrollWidth<=n.clientWidth')
        page.goto(base+'?area=British+Columbia&season=2026-27&virus=flu&week=35&metric=positive#revisions')
        revisions=page.locator('#revisions')
        revisions.locator('.revision-jump').click()
        assert 'revised' in revisions.locator('#revision-week option:checked').inner_text()
        href=revisions.get_by_text('Link to this comparison').get_attribute('href')
        assert parse_qs(urlsplit(href).query)['metric']==['positive']
        assert revisions.evaluate('n=>n.scrollWidth<=n.clientWidth')
    finally:
        if original:
            page.set_viewport_size(original)
