"""PHAC CNISP Figure 1, all ages, exactly one rate per virus per Sunday."""
from datetime import date, datetime, timedelta, timezone
from urllib.parse import urlencode
import csv
import hashlib
import json
import math
import re

BASE = 'https://health-infobase.canada.ca'
PAGE = BASE+'/cnisp/viral-respiratory-infections.html'
DATES = BASE+'/src/data/CNISP/vri-dates/cnisp-vri-{}.csv'
FIRST = date(2024, 8, 4)
VIRUSES = ('COVID-19', 'RSV', 'Influenza A', 'Influenza B')


def endpoint(end):
    q = f'SELECT * FROM vri_rates WHERE "age_group" = "All" AND "Week" >= "{FIRST}" AND "Week" <= "{end}"'
    return BASE+'/api/cnisp-vri/query?' + urlencode(dict(q=q))


def stamp(data):
    rows = list(csv.reader(data.strip().splitlines()))
    if len(rows)!=2 or rows[0]!=['date'] or len(rows[1])!=1:
        raise ValueError('Invalid CNISP date file')
    return date.fromisoformat(rows[1][0])


def digest(weeks):
    return hashlib.sha256(json.dumps(weeks, separators=(',',':'),sort_keys=True).encode()).hexdigest()


def verify(data, prior=None):
    end = date.fromisoformat(data['through'])
    released = date.fromisoformat(data['released'])
    checked = datetime.fromisoformat(data['checked'].replace('Z','+00:00'))
    weeks = data['weeks']
    if (end.weekday()!=5 or end < date(2026,12,5) or not checked.tzinfo
            or not end <= released <= checked.date() or data['count']!=len(weeks)
            or data['url']!=endpoint(end) or data['page']!=PAGE or data['digest']!=digest(weeks)
            or set(data['sites'])!=set(VIRUSES)
            or any(type(x) is not int or not 0<x<1000 for x in data['sites'].values())):
        raise ValueError('Invalid CNISP coverage, dates or fingerprint')
    if prior and (data['through']<prior['through'] or data['released']<prior['released']):
        raise ValueError('CNISP reporting date moved backward')
    expected = {(FIRST+timedelta(days=i)).isoformat() for i in range(6,(end-FIRST).days+1,7)}
    if set(weeks)!=expected:
        raise ValueError('Missing or extra CNISP week')
    for metrics in weeks.values():
        if set(metrics)!=set(VIRUSES) or any(type(x) not in (int,float) or
                not math.isfinite(x) or not 0<=x<=1000 for x in metrics.values()):
            raise ValueError('Unexpected CNISP series or invalid rate')


def collect(fetch, prior=None):
    end = stamp(fetch(DATES.format('data-through')))
    released = stamp(fetch(DATES.format('last-updated')))
    page = fetch(PAGE)
    n = re.search(r'COVID-19 are based on information submitted by (\d+) hospitals\. Data on the incidence of patients hospitalized with Influenza A, Influenza B, and RSV are based on information submitted by (\d+) hospitals', ' '.join(page.split()))
    if not n or 'per 1,000 patient admissions' not in page:
        raise ValueError('CNISP site count or units require review')
    weeks = {}
    for r in json.loads(fetch(endpoint(end))):
        start = date.fromisoformat(r['Week'])
        if start.weekday()!=6 or r['age_group']!='All':
            raise ValueError('CNISP week or age definition changed')
        row=weeks.setdefault((start+timedelta(days=6)).isoformat(),{})
        if r['virus'] in row or type(r['rate']) not in (int,float,str):
            raise ValueError('Duplicate or missing CNISP reading')
        row[r['virus']]=float(r['rate'])
    data=dict(through=str(end),released=str(released),url=endpoint(end),page=PAGE,sites={v:int(n[1 if v=='COVID-19' else 2]) for v in VIRUSES},
              checked=datetime.now(timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ'),
              count=len(weeks),weeks=dict(sorted(weeks.items())),digest=digest(weeks))
    verify(data,prior)
    return data
