"""Render the all-region peak dates from the same source rows as the weekly tool."""
from datetime import date
from html import escape
from urllib.parse import urlencode


def calendar(data, weeks_for, percentage):
    parts = ['<nav class="starts" aria-label="Jump to season">']
    for season in data["seasons"]:
        label = escape(season["label"])
        parts.append(f'<a href="#s{label}">{label}</a>')
    parts.append('</nav><p>Each mark shows when the share of positive tests was highest for that virus. '
                 'Choose a date to see the weekly curves and test counts. Small numbers of tests can produce large swings. '
                 'Equal highest weeks appear together. Missing weeks cannot set a peak.</p>')
    for season in data["seasons"]:
        label = escape(season["label"])
        weeks = season["weeks"]
        parts.append(f'<section class="calendar" id="s{label}"><h2>Peak weeks · {label}</h2>'
                     '<p><strong class="flu">● Influenza</strong> &nbsp; <strong class="rsv">■ RSV</strong> &nbsp; <strong class="sarscov2">◆ COVID-19</strong> · '
                     'Position shows the week ending date. The percentage gives the share of tests that were positive.</p>')
        ticks = ''.join(f'<span style="left:{i*25}%">{date.fromisoformat(weeks[round(i*(len(weeks)-1)/4)][1]).strftime("%b %d")}</span>'
                        for i in range(5))
        parts.append(f'<div class="key"><span>Reporting area</span><div class="ticks" aria-label="Month and day">{ticks}</div>'
                     '<span>Week ending · Percent positive</span></div>')
        for area in data["areas"]:
            marks, dates = [], []
            for virus, symbol in [('flu','●'), ('rsv','■'), ('sarscov2','◆')]:
                observations = weeks_for(season, area, virus)
                peak = max((percentage(pair) for _,_,pair in observations if percentage(pair) is not None), default=None)
                name = escape(data['viruses'][virus])
                if peak is None:
                    dates.append(f'<span>{name} unavailable</span> ')
                    continue
                for i,(week, day, pair) in enumerate(observations):
                    if percentage(pair) != peak:
                        continue
                    params = dict(mode='virus', area=area, season=season['label'], virus='sarscov2' if virus=='sarscov2' else 'flu', otherVirus='flu' if virus=='sarscov2' else 'rsv', week=week)
                    href = '../../?' + escape(urlencode(params)) + '#results'
                    rate = f'{float(peak*100):.2f}%'
                    title = f'{escape(area)} · {name} · {day} · {rate} · {pair[0]:,} detections / {pair[1]:,} tests'
                    marks.append(f'<a class="{virus}" style="left:{100*i/(len(weeks)-1):.3f}%" href="{href}" '
                                 f'aria-label="{title}" title="{title}">{symbol}</a>')
                    dates.append(f'<a class="{virus}" href="{href}" aria-label="{title}" title="{title}">{symbol} {name} · {day} · {rate}</a>')
            parts.append(f'<div class="cal-row"><strong>{escape(area)}</strong><div class="track">{"".join(marks)}</div>'
                         f'<div class="dates">{"".join(dates)}</div></div>')
        parts.append(f'<p><a href="{escape(season["source"])}">PHAC laboratory counts (CSV) · {escape(season["released"])}</a>. '
                     'Match ReportingLaboratory and date, then divide the positive count by the test count for flu, rsv or sarscov2.</p></section>')
    return ''.join(parts)
