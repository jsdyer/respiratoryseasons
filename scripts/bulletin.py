"""Build a weekly summary and working chart links before JavaScript loads."""
from datetime import date, timedelta
from html import escape
from urllib.parse import urlencode, urlsplit


def friendly(day):
    stamp = date.fromisoformat(day)
    return f'{stamp:%b} {stamp.day}, {stamp.year}'


def valid(pair):
    return pair and pair[0] is not None and pair[1] and pair[1] > 0


def notice(config, check):
    note = config.get('report_notice')
    if not note:
        return ''
    start, end = (date.fromisoformat(note[key]) for key in ['start','end'])
    url = urlsplit(note['url'])
    if start > end or url.scheme != 'https' or url.hostname != 'health-infobase.canada.ca':
        raise ValueError('Check the PHAC notice dates and link')
    if not start <= date.fromisoformat(check) <= end:
        return ''
    return (f'<p class="schedule" data-until="{end}" hidden><a href="{escape(note["url"])}">PHAC reporting schedule</a>'
            f' <span>{escape(note["message"])}</span></p>')


def bulletin(data, config, area, prefix, weeks_for):
    edition = data.get('current') or data['seasons'][0]
    week, day = edition['weeks'][-1]
    checked = data['checked_at'][:10]
    span = config.get('summary_weeks', 8)
    if type(span) is not int or not 2 <= span <= 53:
        raise ValueError('summary_weeks must be between 2 and 53')
    provisional = '<span class="provisional">Provisional</span>' if edition.get('partial') else ''
    pieces = []
    viruses = sorted(data['viruses'],key=lambda key:key!='sarscov2')
    for virus in viruses:
        rows = weeks_for(edition,area,virus)
        pair = rows[-1][-1]
        previous = rows[-2][-1] if len(rows)>1 and date.fromisoformat(day)-date.fromisoformat(rows[-2][1])==timedelta(days=7) else None
        link = urlencode(dict(area=area,virus=virus,season=edition['label'],metric='positive',week=week,mode='season'))
        slug = next((slug for slug,place,key in config['pages'] if place==area and key==virus),None)
        page = prefix+('results/'+slug+'/' if slug else '')
        delta = 'No weekly comparison'
        if valid(pair):
            pos,tests = pair
            count = f'{pos:,}'
            denominator = f'of {tests:,} tests'
            rate = '&lt;0.01%' if 0 < pos/tests < .0001 else f'{pos/tests:.2%}'
            if valid(previous):
                diff = pos-previous[0]
                delta = (f'{abs(diff):,} {"more" if diff>0 else "fewer"} than last week' if diff else 'Same as last week')
        else:
            count = '—'
            rate = '—'
            denominator = 'No report' if not pair or pair[1] is None else 'No tests' if not pair[1] else 'Count unavailable'
        pieces.append(f'''<a class="signal" data-virus="{escape(virus)}" href="{page}?{escape(link)}#trend">
<span class="virus">{escape(data["viruses"][virus])}</span>
<span class="total">{count}</span><span class="denominator">{denominator}</span><span class="fraction">{rate}</span>
<span class="mini" aria-hidden="true"></span><span class="movement">{delta}</span><span class="view">View trend <span aria-hidden="true">→</span></span></a>''')
    return f'''<section id="brief" data-date="{day}" data-span="{span}" data-checked="{escape(data["checked_at"])}" aria-labelledby="week-title">
<div class="brief-head"><div><p class="kicker">Week ending <time datetime="{day}">{friendly(day)}</time> {provisional}</p>
<h2 id="week-title">Positive tests <span>in {escape(area)}</span></h2></div></div>
<div class="signals">{"".join(pieces)}</div>
<div class="footnote"><p>Labs count positive specimens. One person may be tested more than once.</p>
<p><a href="{escape(edition["source"])}">PHAC data (CSV)</a> · Checked {friendly(checked)}</p></div>
{notice(config,checked)}</section>'''
