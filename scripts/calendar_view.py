"""Build both versions of the completed-season calendar from PHAC's exact counts."""
from datetime import date
from html import escape
from urllib.parse import urlencode


VIRUSES = ('flu', 'rsv', 'sarscov2')


def peaks(observations, percentage, metric):
    """Return all ties, keeping each week at its original position on the axis."""
    highest, rows = None, []
    for index, (week, day, pair) in enumerate(observations):
        fraction = percentage(pair)
        if fraction is None:
            continue
        value = pair[0] if metric == 'positive' else fraction
        if highest is None or value > highest:
            highest, rows = value, []
        if highest == value:
            rows.append((index, week, day, pair, fraction))
    return rows


def weekly_chart(season, area, virus, week, metric):
    # Keep the flu/RSV line order consistent whichever of their peaks was selected.
    primary, secondary = ('sarscov2', 'flu') if virus == 'sarscov2' else ('flu', 'rsv')
    params = dict(mode='virus', area=area, season=season['label'], virus=primary,
                  otherVirus=secondary, week=week, metric=metric)
    return '../../?' + escape(urlencode(params)) + '#results'


def short_date(day):
    dt = date.fromisoformat(day)
    return f'{dt:%b} {dt.day}'


def tick_positions(weeks):
    last = len(weeks) - 1
    # In a 52-week season the nearest actual week isn't exactly at the quarter mark.
    ticks = sorted({round(i * last / 4) for i in range(5)})
    return [(100*i/max(last, 1), short_date(weeks[i][1])) for i in ticks]


def covid_example(season, area, choices):
    """Explain a difference with the two underlying observations, if both are unique."""
    if any(len(rows) != 1 for rows in choices.values()):
        return ''
    if choices['percent'][0][1] == choices['positive'][0][1]:
        return ''
    links = []
    for metric, label in [('percent', 'Highest percentage'), ('positive', 'Most positive tests')]:
        _, week, day, (pos, tests), fraction = choices[metric][0]
        href = weekly_chart(season, area, 'sarscov2', week, metric)
        links.append(f'<a href="{href}"><span>{label}</span>'
                     f'<strong>{short_date(day)}, {day[:4]} ↗</strong>'
                     f'<span>{pos:,} of {tests:,} tests · {float(fraction*100):.2f}%</span></a>')
    hidden = '' if area == 'Canada' else ' hidden'
    return (f'<div class="cal-lesson" data-example="{escape(area)}"{hidden}>'
            f'<div><strong>COVID-19 in {escape(area)}</strong>'
            '<span>More testing can mean more positive tests even when the percentage falls.</span></div>'
            + ''.join(links) + '</div>')


def area_row(data, season, area, selected, metric, ticks, grid):
    marks, dates = [], []
    for virus in VIRUSES:
        name = escape(data['viruses'][virus])
        hits = selected[virus][metric]
        if not hits:
            dates.append(f'<span class="cal-missing"><span>{name}</span> No usable weeks</span>')
        for index, week, day, (pos, tests), fraction in hits:
            href = weekly_chart(season, area, virus, week, metric)
            rate = f'{float(fraction*100):.2f}%'
            text = f'{escape(area)} · {name} · week {week} ending {day} · {rate} · {pos:,} detections / {tests:,} tests'
            position = 100 * index / max(len(season['weeks']) - 1, 1)
            attrs = f'class="{virus}" href="{href}" aria-label="{text}" title="{text}"'
            marks.append(f'<a {attrs} tabindex="-1" style="left:{position:.3f}%"></a>')
            value = f'{pos:,}' if metric == 'positive' else rate
            detail = f'{pos:,} / {tests:,} tests' if metric == 'percent' else f'{rate} of {tests:,} tests'
            dates.append(f'<a {attrs}><span>{name}</span><time datetime="{day}">{short_date(day)}, {day[:4]}</time>'
                         f'<b>{value}</b><small>{detail}</small></a>')
    return (f'<div class="cal-row" data-place="{escape(area)}"><h3>{escape(area)}</h3>'
            f'<div class="cal-rail">{ticks}<div class="cal-track">{grid}{"".join(marks)}</div></div>'
            f'<div class="dates">{"".join(dates)}</div></div>')


def peak_pair(season, area, selected, metric, visible):
    """Use the exact same unrounded peaks as the full timeline."""
    label = escape(season['label'])
    measure = 'percent positive' if metric == 'percent' else 'positive tests'
    heading = (f'<article data-pair="{label}" data-region="{escape(area)}" data-measure="{metric}"'
               + ('' if visible else ' hidden') + '>'
               + f'<strong>{escape(area)} · {label} · {measure}</strong>')
    points = []
    for virus, name in [('flu', 'Flu'), ('rsv', 'RSV')]:
        results = selected[virus][metric]
        if len(results) != 1 or not results[0][3][0]:
            return (heading + '<h2>No single pair of peaks</h2>'
                    + f'<a href="#s{label}">Check tied, missing or zero results in the calendar ↓</a></article>')
        _, week, day, (pos, tests), fraction = results[0]
        href = weekly_chart(season, area, virus, week, metric)
        rate = f'{float(fraction*100):.2f}%'
        value = rate if metric == 'percent' else f'{pos:,} positive'
        detail = f'{pos:,} of {tests:,} tests' if metric == 'percent' else f'{rate} of {tests:,} tests'
        card = (f'<a class="pair-{virus}" href="{href}"><b>{name} · {value}</b>'
                f'<time datetime="{day}">{short_date(day)}, {day[:4]} ↗</time><small>{detail}</small></a>')
        points.append((date.fromisoformat(day), name, card))
    early, late = sorted(points)
    gap = (late[0] - early[0]).days // 7
    second = 'flu' if late[1] == 'Flu' else 'RSV'
    text = (f'{early[1]} peaked {gap} week{"s" if gap != 1 else ""} before {second}'
            if gap else 'Both peaked in the same week')
    # One dot per intervening week. A shared peak gets no connector.
    dots = '<i></i>' * (gap - 1)
    line = f'<span class="interval" aria-hidden="true">{dots}</span>' if gap else ''
    return (heading + f'<h2>{text}</h2><div class="pair-dates">{early[2]}{line}{late[2]}</div>'
            + '<small>Week ending · Select a date for the weekly chart.</small></article>')


def calendar(data, weeks_for, percentage):
    jumps = ''.join(f'<a href="#s{escape(s["label"])}">{escape(s["label"])}</a>' for s in data['seasons'])
    options = ''.join(f'<option>{escape(a)}</option>' for a in data['areas'])
    pairs = []
    seasons = ''.join(f'<button type="button" data-season-choice="{escape(s["label"])}"'
                      f' aria-pressed="{str(i == 0).lower()}">{escape(s["label"])}</button>'
                      for i, s in enumerate(data['seasons']))
    parts = [f'''<div id="peak-calendar">
<div class="peak-pair">
<div id="cal-seasons" role="group" aria-label="Compare flu and RSV peaks by season" hidden>
<b>Change season</b>{seasons}</div>
<div id="cal-comparison" aria-live="polite" aria-atomic="true">{{PAIRS}}</div>
</div>
<div class="cal-tools">
<div id="cal-switch" role="group" aria-label="Find the highest week by" hidden>
<button type="button" aria-pressed="true" data-peak="percent">Percent positive</button>
<button type="button" aria-pressed="false" data-peak="positive">Positive tests</button>
</div>
<label hidden>Reporting area<select id="cal-area"><option value="">All areas</option>{options}</select></label>
<nav aria-label="Jump to season"><span>Jump to</span>{jumps}</nav>
</div>
<p class="cal-help">Select a mark or date for the weekly chart. Tied peaks appear together. Weeks with missing counts or no tests are excluded.</p>
<noscript>Showing the highest percentages. Enable JavaScript to find the highest counts instead.</noscript>''']
    for season in data['seasons']:
        label = escape(season['label'])
        positions = tick_positions(season['weeks'])
        ticks = '<div class="cal-axis" aria-hidden="true">' + ''.join(
            f'<span style="left:{left:.3f}%">{day}</span>' for left, day in positions) + '</div>'
        grid = ''.join(f'<i style="left:{left:.3f}%"></i>' for left, _ in positions)
        rows = {'percent': [], 'positive': []}
        examples = []
        for area in data['areas']:
            selected = {}
            for virus in VIRUSES:
                observations = weeks_for(season, area, virus)
                selected[virus] = {m: peaks(observations, percentage, m) for m in rows}
            examples.append(covid_example(season, area, selected['sarscov2']))
            for metric in rows:
                show = season is data['seasons'][0] and area == 'Canada' and metric == 'percent'
                pairs.append(peak_pair(season, area, selected, metric, show))
                rows[metric].append(area_row(data, season, area, selected, metric, ticks, grid))
        source = escape(season['source'])
        parts.append(f'''<section class="calendar" id="s{label}" aria-labelledby="cal-{label}">
<div class="cal-title"><h2 id="cal-{label}">Peak weeks · {label}<span data-unit>Percent positive</span></h2>
<a href="{source}">PHAC laboratory counts (CSV) · <time>{escape(season["released"])}</time></a></div>
{"".join(examples)}
<div class="cal-head"><span>Reporting area</span>{ticks}<span>Week ending · <b data-unit>Percent positive</b></span></div>
<div class="cal-rows">{"".join(rows['percent'])}</div>
<template>{"".join(rows['positive'])}</template>
<div class="cal-note"><span>Small test volumes can produce large swings in percentages. Positive tests count specimens. One person may be tested more than once.</span>
<a href="#peak-calendar">Back to filters ↑</a></div></section>''')
    parts.append('''<p class="cal-method">In each PHAC file, match <code>ReportingLaboratory</code> and <code>date</code>.
Use <code>pos_flu</code>, <code>pos_rsv</code> or <code>pos_sarscov2</code> for the count.
Divide by the corresponding <code>test_</code> field and multiply by 100 for the percentage.
Peaks use unrounded percentages. Testing and laboratory participation vary across regions.</p></div>''')
    return ''.join(parts).replace('{PAIRS}', ''.join(pairs))
