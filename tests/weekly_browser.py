"""Check measures and shared state from the default view and the peak calendar."""
import csv
import json
from pathlib import Path
from urllib.parse import urlsplit,parse_qs
from playwright.sync_api import expect


def check_weekly(page,base):
    data=json.loads((Path(__file__).resolve().parents[1]/'dist/data/index.json').read_text())
    edition=data.get('current') or data['seasons'][0]
    week,day=edition['weeks'][-1]
    positive,tested=edition['values']['Canada']['sarscov2'][-1]
    page.set_viewport_size({'width':390,'height':844})
    page.goto(base)
    page.wait_for_selector('#trend .curve')
    expect(page.locator('#brief time')).to_have_attribute('datetime',day)
    card=page.locator('.signal[data-virus=sarscov2]')
    expect(card.locator('.total')).to_have_text(f'{positive:,}')
    expect(card.locator('.fraction')).to_have_text(f'{positive/tested:.2%}')
    expect(card.locator('.denominator')).to_have_text(f'of {tested:,} tests')
    assert card.bounding_box()['y']+card.bounding_box()['height']<844
    expect(page.locator('.units [aria-pressed=true]')).to_have_text('Positive tests')
    expect(page.locator('.readings b').first).to_have_text(f'{positive:,}')
    legend=page.locator('.legend > div').first
    expect(legend.locator('.test-context')).to_contain_text(f'{positive/tested:.2%} of {tested:,} tests')
    expect(legend.locator('.provisional')).to_have_count(int(bool(edition.get('partial'))))
    expect(page.locator('.legend > div').last.locator('.provisional')).to_have_count(0)
    if all(p and p[0] is not None and p[1] for p in edition['values']['Canada']['sarscov2']):
        total=sum(p[0] for p in edition['values']['Canada']['sarscov2'])
        denom=sum(p[1] for p in edition['values']['Canada']['sarscov2'])
        panel=page.locator('.sum-grid article').first
        expect(panel).to_contain_text(f'{total:,} positive tests')
        expect(panel).to_contain_text(f'{denom:,} specimens tested')
        expect(panel).to_contain_text(f'{total/denom:.2%}')
    page.locator('.units [data-metric=percent]').click()
    expect(page.locator('.readings b').first).to_have_text(f'{positive/tested:.2%}')
    expect(legend.locator('.test-context')).to_contain_text(f'{positive:,} positive out of {tested:,} tests')
    assert f'week={week}' in page.url and 'metric=percent' in page.url
    page.reload()
    expect(page.locator('.plot')).to_have_attribute('data-metric','percent')
    page.select_option('#location','Nova Scotia')
    expect(page.locator('[name=area]')).to_have_value('Nova Scotia')
    ns=edition['values']['Nova Scotia']['sarscov2'][-1]
    if ns and ns[0] is not None and ns[1]:
        expect(card.locator('.total')).to_have_text(f'{ns[0]:,}')
    card.click()
    page.wait_for_selector('.plot[data-metric=positive]')
    expect(page.locator('#location')).to_have_value('Nova Scotia')
    assert page.url.endswith('#trend')
    page.locator('.plot input[type=range]').press('ArrowLeft')
    selected=page.locator('.scrub strong').inner_text().split()[-1]
    page.evaluate('Object.defineProperty(navigator,"clipboard",{value:{writeText:async s=>window.shared=s}})')
    page.click('.tools button:first-child')
    expect(page.locator('.copy-feedback')).to_contain_text('copied')
    url=urlsplit(page.evaluate('window.shared'))
    params=parse_qs(url.query)
    assert url.fragment=='trend' and params['area']==['Nova Scotia'] and params['metric']==['positive'] and params['week']==[selected]
    with page.expect_download() as saved:
        page.click('.tools button:last-child')
    with saved.value.path().open(encoding='utf-8-sig',newline='') as f:
        rows=list(csv.DictReader(f))
    assert len(rows)==len(edition['weeks'])+len(data['seasons'][0 if data.get('current') else 1]['weeks'])
    row=next(r for r in rows if r['Week ending']==day)
    assert row['Area']=='Nova Scotia' and row['Virus']=='COVID-19'
    assert row['Positive specimens']==(str(ns[0]) if ns and ns[0] is not None else '')
    assert row['Specimens tested']==(str(ns[1]) if ns and ns[1] is not None else '')
    assert row['Source CSV']==edition['source']
    page.goto(base+'results/peak-calendar/')
    page.click('[data-peak=positive]')
    first=page.locator('#s2025-26 .dates .sarscov2').first
    query=parse_qs(urlsplit(first.get_attribute('href')).query)
    assert query['metric']==['positive'] and query['week']==['53']
    first.click()
    expect(page.locator('.readings b').first).to_have_text('3,127')
    page.click('.units [data-metric=percent]')
    expect(page.locator('.readings b').first).to_have_text('5.21%')
    expect(page.locator('.scrub strong')).to_have_text('Week 53')
    page.locator('.legend button').first.click()
    expect(page.locator('.readings b').first).to_have_text('10.47%')
    assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
    page.goto(base+'?season=2025-26&area=Nunavut&virus=sarscov2&metric=positive&week=34')
    expect(page.locator('.sum-grid article').first).to_contain_text('Incomplete reporting')
    # A deliberate selection should survive changes of area, virus and mode.
    page.goto(base+'?area=British+Columbia&season=2026-27&virus=flu&week=45&metric=percent#trend')
    expect(page.locator('.scrub strong')).to_have_text('Week 45')
    page.select_option('select[name=area]','Nova Scotia')
    page.select_option('select[name=mode]','virus')
    page.select_option('select[name=virus]','sarscov2')
    page.reload()
    expect(legend).to_contain_text('Nova Scotia')
    expect(legend).to_contain_text('COVID-19')
    expect(legend.locator('.selected-rate')).to_contain_text('Week 45')
    expect(page.locator('.readings > div').first).to_contain_text('Week 45 ending 2026-11-14')
    slider=page.locator('.plot input[type=range]')
    assert 'Nova Scotia' in slider.get_attribute('aria-valuetext')
    assert 'week=45' in page.url
    # Week 53 exists in 2025–26 but not the 2024–25 calendar.
    page.goto(base+'?mode=virus&season=2025-26&week=53&virus=flu')
    expect(page.locator('.scrub strong')).to_have_text('Week 53')
    page.select_option('select[name=season]','2024-25')
    selected=parse_qs(urlsplit(page.url).query)['week'][0]
    assert selected!='53'
    expect(page.locator('.scrub strong')).to_have_text('Week '+selected)
    page.route('**/data/index.json*',lambda route:route.fulfill(status=200,body='{}'))
    page.goto(base)
    expect(page.locator('#status')).to_contain_text('Interactive comparisons are unavailable')
    expect(card.locator('.total')).to_have_text(f'{positive:,}')
    page.unroute('**/data/index.json*')
