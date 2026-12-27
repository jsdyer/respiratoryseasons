#!/usr/bin/env python3
"""Build a browser tool using Python's standard library; no network required."""
from fractions import Fraction
from urllib.parse import urlencode
from html import escape
import json
from pathlib import Path
import re
import shutil
import tempfile
from urllib.parse import urlsplit

from calendar_view import calendar
from bulletin import bulletin, friendly
from search_metadata import add_search_metadata

ROOT = Path(__file__).resolve().parents[1]
SLUG = re.compile(r"[a-z0-9]+(?:-[a-z0-9]+)*")


def metadata(root=ROOT):
    tool = json.loads((root / "tool.json").read_text(encoding="utf-8"))
    required = {"id", "title", "description", "category", "tags", "icon", "url", "source", "hosting", "access", "data_info"}
    if not isinstance(tool, dict) or not required.issubset(tool):
        raise ValueError("tool.json has missing or unknown fields")
    for key in required - {"tags", "data_info"}:
        if not isinstance(tool[key], str) or not tool[key].strip():
            raise ValueError(f"tool.json: {key} must be a nonempty string")
    if not SLUG.fullmatch(tool["id"]) or tool["url"] != f'/{tool["id"]}/' or tool["hosting"] != "project":
        raise ValueError("Use a lowercase tool ID, matching /id/ URL and project hosting")
    if not isinstance(tool["tags"], list) or not all(isinstance(t, str) and t.strip() for t in tool["tags"]):
        raise ValueError("tags must be an array of nonempty strings")
    if tool["access"] != "browser":
        raise ValueError("This starter produces an immediately usable browser tool; use access: browser")
    info = tool["data_info"]
    if (not isinstance(info, dict) or info.get("mode") not in ("snapshot", "live", "local", "reference", "mixed")
            or not isinstance(info.get("detail"), str) or not info["detail"].strip()):
        raise ValueError("Describe the tool's inputs for its homepage card in data_info")
    guide = (root / "README.md").read_text(encoding="utf-8")
    begin, end = "<!-- coolcode:guide -->", "<!-- /coolcode:guide -->"
    if guide.count(begin) != 1 or guide.count(end) != 1 or not guide.partition(begin)[2].partition(end)[0].strip() or guide.index(begin) > guide.index(end):
        raise ValueError("Include a practical README note between the coolcode:guide markers")
    source = urlsplit(tool["source"])
    if source.scheme != "https" or not source.hostname or source.username is not None or any(c.isspace() for c in tool["source"]) or "\\" in tool["source"]:
        raise ValueError("source must be an HTTPS URL without credentials or whitespace")
    return tool


def percentage(pair):
    if not pair or pair[0] is None or not pair[1]:
        return None
    return Fraction(pair[0], pair[1])


def weeks_for(season, area, virus):
    stored = season["values"].get(area, {}).get(virus, [])
    return [(week, day, stored[i] if i < len(stored) else None) for i, (week, day) in enumerate(season["weeks"])]


def card(season, area, virus):
    rows = weeks_for(season, area, virus)
    valid = [(day, pair, percentage(pair)) for _, day, pair in rows if percentage(pair) is not None]
    top = max((rate for _, _, rate in valid), default=None)
    peaks = [(day, pair) for day, pair, rate in valid if rate == top]
    body = '<p>No weeks have both a detection count and a positive test denominator.</p>'
    if peaks:
        body = f'<p class="rate">{float(top * 100):.2f}%</p>' + ''.join(
            f'<p>Week ending <strong>{day}</strong><br>{pos:,} detections / {tests:,} tests</p>' for day, (pos, tests) in peaks)
    suffix = " highest so far · provisional" if season.get("partial") else " peak"
    return (f'<article><h3>{season["label"]}{suffix}</h3>{body}'
            f'<p><small>{len(valid)} of {len(rows)} weeks with a percentage</small></p></article>')


def measurement(pair):
    rate = percentage(pair)
    if pair is None:
        return "No report"
    pos, tests = pair
    counts = f'{format(pos, ",") if pos is not None else "—"} / {format(tests, ",") if tests is not None else "—"}'
    return (f'{float(rate*100):.2f}%' if rate is not None else 'Unavailable') + f' ({counts})'


def result(seasons, area, virus, label):
    lookups = [{w:(day, pair) for w, day, pair in weeks_for(s, area, virus)} for s in seasons]
    all_weeks = sorted(set().union(*(x.keys() for x in lookups)), key=lambda w: (w < 35, w))
    def cell(lookup, w, partial):
        if w not in lookup:
            return '<td>Outside this snapshot</td>' if partial else '<td>No such week</td>'
        day, pair = lookup[w]
        return f'<td>{day}<br>{measurement(pair)}</td>'
    rows = ''.join(f'<tr><th scope="row">{w}</th>' + ''.join(cell(x, w, s.get("partial")) for x,s in zip(lookups,seasons)) + '</tr>' for w in all_weeks)
    cols = ''.join(f'<th scope="col">{s["label"]}</th>' for s in seasons)
    return (f'<section id="results" aria-labelledby="result-heading"><div id="trend"><h2 id="result-heading">{escape(label)} test positivity in {escape(area)}</h2></div>'
            + '<div class="cards">' + ''.join(card(s, area, virus) for s in seasons) + '</div>'
            + '<details><summary>Compare all weekly results</summary><div class="weeks"><table><caption>Week-ending dates and percent positive (detections / tests)</caption>'
            + f'<thead><tr><th scope="col">Week</th>{cols}</tr></thead><tbody>{rows}</tbody></table></div></details></section>')


def build(root=ROOT):
    tool = metadata(root)
    data = json.loads((root / "web/data/index.json").read_text())
    from hospital import verify
    verify(data["hospital"])
    config = json.loads((root / "config.json").read_text())
    seasons = data["seasons"][:2]
    if len(seasons) < 2:
        raise ValueError("Comparisons need two completed seasons")
    template = (root / "web/index.html").read_text()
    pages = config["pages"]
    slugs = [p[0] for p in pages]
    if "peak-calendar" in slugs or len(set(slugs)) != len(slugs) or not all(SLUG.fullmatch(s) for s in slugs):
        raise ValueError("Duplicate or unsafe result slug")
    def title(area, virus):
        return f'When did {data["viruses"][virus]} peak in {area}?'
    def options(entries, selected):
        return ''.join(f'<option value="{escape(k)}"'+(' selected' if k == selected else '')+f'>{escape(v)}</option>' for k, v in entries)
    countries = list(zip(data["areas"], data["areas"]))
    labels = [(s["label"], s["label"]) for s in data["seasons"]]
    current = data.get("current")
    if current:
        labels.insert(0,(current["label"],current["label"]+" · provisional through "+current["weeks"][-1][1]))
    initial = ([current] + seasons)[:2] if current else seasons
    def regional_snapshot():
        if not current:
            return ''
        week, day = current['weeks'][-1]
        body = []
        for area in data['areas']:
            cells=[]
            for virus in data['viruses']:
                pair=weeks_for(current,area,virus)[-1][2]
                query=urlencode(dict(area=area,virus=virus,season=current['label'],compare=seasons[0]['label'],week=week,metric='positive'))
                rate = percentage(pair)
                if rate is not None:
                    value = (f'<strong>{pair[0]:,}</strong> of {pair[1]:,} <span>{float(rate*100):.2f}%</span>')
                else:
                    value = 'No tests' if pair and pair[1] == 0 else 'No report'
                cells.append(f'<td data-label="{escape(data["viruses"][virus])}"><a href="../?{escape(query)}#trend">{value}</a></td>')
            body.append(f'<tr><th scope="row">{escape(area)}</th>{"".join(cells)}</tr>')
        cols=''.join(f'<th scope="col">{escape(v)}</th>' for v in data['viruses'].values())
        return (f'<h2>Positive tests by area</h2><p>Week ending {friendly(day)} · Provisional · Checked {friendly(data["checked_at"][:10])}. '
                'Choose a result to compare the same surveillance week last season. Who gets tested varies across provinces and viruses.</p>'
                f'<div class="weeks area-index" tabindex="0" role="region" aria-label="Latest results"><table><caption>Positive specimens out of those tested · percent positive</caption>'
                f'<thead><tr><th scope="col">Area</th>{cols}</tr></thead><tbody>{"".join(body)}</tbody></table></div>')

    def directory_links(prefix, areas):
        items=[]
        for place in areas:
            links=' · '.join(f'<a href="{prefix}results/{slug}/">{escape(data["viruses"][v])}</a>'
                             for slug,a,v in pages if a==place)
            if links:
                items.append(f'<li><strong>{escape(place)}</strong> {links}</li>')
        return '<ul class="areas">'+''.join(items)+'</ul>'

    def controls(area, virus, home):
        other_area = next((a for a,_ in countries if a != area), area)
        other_virus = next((v for v in data["viruses"] if v != virus), virus)
        fields = [('Compare', 'mode', [('season','Two seasons'), ('virus','Two viruses'), ('area','Two places')], 'season'),
                  ('Area', 'area', countries, area), ('Virus', 'virus', data["viruses"].items(), virus),
                  ('Season', 'season', labels, initial[0]["label"]), ('Compare with', 'compare', labels, initial[1]["label"]),
                  ('Time shown','period',[('full','Full seasons'),('matched','Through the latest week')],'full'),
                  ('Second area','otherArea', countries, other_area), ('Second virus','otherVirus',data["viruses"].items(),other_virus)]
        metric = config['default'].get('metric','percent') if home or virus=='sarscov2' else 'percent'
        if metric not in ('positive','percent'):
            raise ValueError('Choose positive or percent for the initial measure')
        return (f'<form id="filters" data-metric="{metric}" hidden aria-label="Comparison filters">'
            + '<div id="compare-controls"><div class="compare-head"><h2>Compare weekly trends</h2></div><div class="fields">' + ''.join(
            f'<label class="field-{field}">{name}<select name="{field}" aria-label="{name}">{options(entries, default)}</select></label>' for name,field,entries,default in fields)
            + '</div></div></form><p id="status" role="status"></p><noscript>Read the saved weekly table below or open the peak calendar. Interactive comparisons require JavaScript.</noscript>')
    routes = [("", config["default"]["area"], config["default"]["virus"], True)] + [(f"results/{slug}/", area, virus, False) for slug,area,virus in pages]
    dataset = {"@type":"Dataset", "@id":"https://open.canada.ca/data/en/dataset/5469834f-a096-4cca-a2fd-a121cf905804", "name":"Respiratory Virus Detection Surveillance System",
               "description":"Weekly aggregate laboratory tests and positive detections from Canadian respiratory virus surveillance.",
               "creator":{"@type":"Organization","name":"Public Health Agency of Canada"}, "license":"https://open.canada.ca/en/open-government-licence-canada"}
    output = root / "dist"
    if output.is_symlink() or any(p.is_symlink() for p in (root / "web").rglob("*")):
        raise ValueError("Unexpected symlink")
    with tempfile.TemporaryDirectory() as temp:
        stage = Path(temp) / "site"
        shutil.copytree(root / "web", stage)
        for path, area, virus, home in routes:
            prefix = "./" if home else "../../"
            heading = tool["title"] if home else title(area,virus)
            description = "See weekly counts of positive COVID-19, flu and RSV tests across Canada, provinces and territories. Compare positivity, specimen totals and previous seasons using PHAC data." if home else f'Compare {data["viruses"][virus]} laboratory test positivity in {area} for {initial[0]["label"]} and {initial[1]["label"]}. Inspect weekly counts and peak dates. An ongoing season is provisional.'
            presets = directory_links(prefix,data['areas'] if home else [area])
            examples = [dict(mode="virus",area="Canada",virus="flu",otherVirus="rsv",season=s["label"]) for s in seasons]
            starts = f'<nav class="starts" aria-label="Try a comparison"><a href="{prefix}results/peak-calendar/">Which peaked first, flu or RSV? →</a>'
            if "British Columbia" in data["areas"] and "2026-27" in data.get("revisions", {}):
                link = urlencode({"area":"British Columbia", "virus":"flu", "season":"2026-27", "compare":"2025-26",
                                  "week":45, "from":"2026-12-06T19:51:27Z", "to":"2026-12-13T02:21:14Z"})
                starts += f'<a href="{prefix}?{escape(link)}#revisions">Why BC flu positivity fell after revision</a>'
            if current and "sarscov2" in data["viruses"]:
                link=urlencode(dict(area=area,virus="sarscov2",season=current["label"],compare=seasons[0]["label"],period="matched",metric="positive"))
                starts += f'<a data-covid href="{prefix}?{escape(link)}#results">Latest COVID-19 · {escape(area)}</a>'
            if 'Canada' in data["areas"]:
                starts += ''.join(f'<a href="{prefix}?{escape(urlencode(item))}#results">Flu vs RSV · {escape(item["season"])}</a>' for item in examples)
            if {"British Columbia","Nova Scotia"} <= set(data["areas"]):
                starts += f'<a href="{prefix}?mode=area&amp;area=British+Columbia&amp;otherArea=Nova+Scotia&amp;virus=flu#results">BC vs Nova Scotia · flu</a>'
            starts += f'<a href="{prefix}results/">All provinces and territories</a></nav>'
            additions = {"SEARCH_TITLE": "Weekly COVID-19, flu and RSV test counts in Canada" if home else escape(heading), "TITLE":escape(heading), "DESCRIPTION":escape(description),
                         "TOOL_ID":tool["id"],"SOURCE_URL":tool["source"],"ASSET_PREFIX":prefix,
                         "KIND":'home' if home else 'report',
                         "INTRO":('Track positive tests for COVID-19, flu and RSV.' if home else 'Compare weekly counts and the share of tests that were positive.'),
                         "INTERACTIVE":''.join(f'<link rel="stylesheet" href="{prefix}{css}.css?v={version}">' for css,version in (('curve',2),('evidence',1),('regions',1)))+
                                       f'<script type="module" src="{prefix}app.mjs?v=7"></script>',
                         "VISIT_COUNTER":'<script defer src="/assets/tool-metrics.js" referrerpolicy="no-referrer"></script>',
                         "COMMITMENTS":'<p data-coolcode-commitments><small>No CoolCode account · No ads · <a href="/about/#our-commitments">How CoolCode works</a></small></p>',
                         "ISSUE_LINK":'<a href="https://coolcode.ca/report/?tool=respiratoryseasons">Report an issue</a>',
                         "CONTROLS": bulletin(data,config,area,prefix,weeks_for) + controls(area,virus,home) + ('' if home else f'<p class="parent"><a href="{prefix}?{escape(urlencode(dict(area=area,virus=virus)))}">Open in the national explorer</a></p>'),
                         "RESULT":result(initial,area,virus,data["viruses"][virus]),"PAGES":f'<aside class="examples" id="examples"><h2>Try a comparison</h2>{starts}</aside><section class="library"><h2>Season summaries</h2>{presets}<a href="{prefix}results/">All provinces, territories and viruses →</a></section>',
                         "RELEASES":' · '.join(f'<a href="{s["report"]}">{s["label"]} final report ({s["released"]})</a>' for s in data["seasons"]) + ' · <a href="'+prefix+'data/index.json">Download these aggregates (JSON)</a>' + (' · <a href="'+escape(current["source"])+'">PHAC rolling CSV (may change)</a>' if current else '')}
            page = re.sub(r"\{\{([A-Z_]+)\}\}", lambda m:additions[m[1]], template)
            target = stage / path / "index.html"
            target.parent.mkdir(parents=True,exist_ok=True)
            target.write_text(add_search_metadata(page,dict(tool,title=heading,description=description,url=tool["url"]+path),
                                                  category="ReferenceApplication",datasets=[dataset] if home else []))
        calendar_title = "When did flu, RSV and COVID-19 peak across Canada?"
        calendar_description = ("Compare peak weeks by positive test count or percentage. A high percentage can reflect very few tests. "
                                "Choose a date to check the underlying counts.")
        calendar_path = "results/peak-calendar/"
        calendar_values = dict(additions, TITLE="Which peaked first, flu or RSV?", SEARCH_TITLE=calendar_title,
                               DESCRIPTION=calendar_description, INTRO="Compare Canadian lab results by season, area and test measure.", KIND='calendar', ASSET_PREFIX="../../",
                               INTERACTIVE='<link rel="stylesheet" href="../../calendar.css?v=2"><script type="module" src="../../calendar.mjs?v=2"></script>',
                               RESULT=calendar(data, weeks_for, percentage), CONTROLS="",
                               PAGES='<a href="../">Browse season summaries</a>',
                               RELEASES=additions["RELEASES"].replace('href="./data/', 'href="../../data/'))
        html = re.sub(r"\{\{([A-Z_]+)\}\}", lambda m:calendar_values[m[1]], template)
        target = stage / calendar_path / "index.html"
        target.parent.mkdir(parents=True,exist_ok=True)
        target.write_text(add_search_metadata(html,dict(tool,title=calendar_title,description=calendar_description,
                                                      url=tool["url"]+calendar_path),category="ReferenceApplication"))
        routes.append((calendar_path, None, None, False))
        directory_title = tool["result_directory"]["title"]
        index_cards = regional_snapshot() + '<h2>Compare seasons by area</h2>' + directory_links('../',data['areas']) + '<h2>Latest completed national season</h2><div class="cards">' + ''.join(
            '<section><h2>'+escape(name)+'</h2>'+card(seasons[0],'Canada',v)+'</section>' for v,name in data['viruses'].items())+'</div>'
        directory = stage / "results" / "index.html"
        directory_values = dict(additions, TITLE=escape(directory_title), SEARCH_TITLE=escape(directory_title),
                                DESCRIPTION="Browse the dates, test counts and weekly percentages behind Canadian influenza, RSV and COVID-19 peaks.",
                                ASSET_PREFIX="../", KIND='directory', INTRO="Choose a virus and location to compare reporting weeks and seasons.", INTERACTIVE="", RESULT=index_cards, CONTROLS='<p><a href="peak-calendar/">Compare peak dates across Canada</a></p>', PAGES="",
                                RELEASES=additions["RELEASES"].replace("../../data/", "../data/"))
        html = re.sub(r"\{\{([A-Z_]+)\}\}", lambda m:directory_values[m[1]], template)
        directory.write_text(add_search_metadata(html,dict(tool,title=directory_title,url=tool["url"]+"results/"),category="ReferenceApplication"))
        routes.append(("results/", None, None, False))
        measles_page = stage / 'measles/index.html'
        measles = json.loads((stage / 'data/measles.json').read_text())
        current = max(measles['editions'],key=lambda r:(r['end'],r['captured']))
        counts = current['annual'][str(current['year'])]
        summary = (f"PHAC recorded {counts['confirmed']:,} confirmed cases and {counts['probable']:,} probable cases "
                   f"in {current['year']} through week {current['weeks']} ending {current['end']}.")
        content = measles_page.read_text().replace('<!-- national totals -->', escape(summary))
        measles_page.write_text(add_search_metadata(content,dict(tool,title='Measles cases in Canada',
            description='Compare weekly rash-onset counts in Canada and explore national confirmed and probable cases.',
            url=tool['url']+'measles/'),category='ReferenceApplication',
            datasets=[{'@type':'Dataset','@id':'https://coolcode.ca/respiratoryseasons/measles/#source',
                       'name':'Measles and rubella weekly monitoring reports',
                       'creator':{'@type':'Organization','name':'Public Health Agency of Canada'},
                       'isBasedOn':'https://health-infobase.canada.ca/measles-rubella/'}]))
        routes.append(('measles/',None,None,False))
        locations = [f'<url><loc>https://coolcode.ca{tool["url"]}{p}</loc></url>' for p, _, _, _ in routes]
        (stage / "sitemap.xml").write_text('<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'+'\n'.join(locations)+'\n</urlset>\n')
        (stage / ".nojekyll").touch()
        if output.exists():
            shutil.rmtree(output)
        shutil.copytree(stage, output)
    print(f'Built {len(routes)} canonical pages for {tool["id"]}')


if __name__ == "__main__":
    build()
