"""Archive published PHAC aggregate tables and cross-check their different populations."""
import csv
from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime, timedelta, timezone
from hashlib import sha256
import io
import json
from pathlib import Path
import time
from urllib.request import Request, urlopen

WEB=Path(__file__).resolve().parents[1]/'web'
TARGET=WEB/'data/measles.json'
BASE='https://health-infobase.canada.ca/src/data/measles-rubella/'
FILES=['global_variables.csv','geographic_distribution.csv','figure2A-EpiCurvePT.csv',
       'figure3-epi-curve-yearly.csv','updateDate.csv']


def get(url):
    for attempt in range(3):
        try:
            req=Request(url,headers={'User-Agent':'CoolCode Respiratory Seasons (+https://coolcode.ca/respiratoryseasons/)'})
            with urlopen(req,timeout=50) as response:
                return response.read().decode('utf-8-sig')
        except OSError:
            if attempt==2:
                raise
            time.sleep(4)


def n(value):
    if not value or not value.strip().isdigit():
        raise ValueError('Invalid case count')
    return int(value)


def first_end(year):
    jan4=date(year,1,4)
    return jan4+timedelta(days=(5-jan4.weekday())%7)


def parse(files, archived=None):
    def rows(name):
        return list(csv.DictReader(io.StringIO(files[name])))
    info={row['Variable name']:row['Value'] for row in rows(FILES[0])}
    year=n(info['report_year'])
    if archived and archived!=year:
        raise ValueError('Mismatched archive')
    updated=datetime.fromisoformat(files['updateDate.csv'].strip()).date()
    # Archived report_week fields can be obsolete. A completed year's weekly
    # coverage is verified against its full grid and all provincial totals.
    weeks=(first_end(year+1)-first_end(year)).days//7
    through=weeks if archived else n(info['report_week'])
    end=first_end(year)+timedelta(weeks=through-1)
    if not 1<=through<=weeks or end>updated or (not archived and end.isoformat()!=info['week_end']):
        raise ValueError('Invalid surveillance cutoff')
    annual={}
    for row in rows(FILES[3]):
        if not row['Year'].isdigit():
            continue
        name={'Number of confirmed cases':'confirmed','Number of probable cases':'probable'}[row['Category']]
        target=annual.setdefault(row['Year'],{})
        if name in target:
            raise ValueError('Duplicate year and classification')
        target[name]=n(row['Value'])
    facts=annual[str(year)]
    if facts.get('confirmed')!=n(info['measles_annual_confirm']) or facts.get('probable')!=n(info['measles_annual_probable']):
        raise ValueError('Annual case counts disagree')
    total=n(info['measles_annual_total'])
    if sum(facts.values())!=total or min(annual)!='1998' or len(annual)!=year-1997:
        raise ValueError('Incomplete Canadian annual totals')
    geographic={row['pt_name']:n(row['num_cases']) for row in rows(FILES[1])}
    visitors=geographic.pop('International visitors',0)
    if len(geographic)!=13 or sum(geographic.values())+visitors!=total:
        raise ValueError('Jurisdiction totals disagree')
    data=list(csv.reader(io.StringIO(files[FILES[2]])))
    names=[s.split(': ',1)[-1] for s in data[0][1:]]
    if len(names)!=14 or set(names)!=set(geographic)|{'Canada'} or data[-1][0]!='TOTAL':
        raise ValueError('Changed weekly jurisdictions')
    curves={name:[] for name in names}
    for index,row in enumerate(data[1:-1],1):
        if n(row[0])!=index or len(row)!=len(names)+1:
            raise ValueError('Missing week')
        if index>through:
            if any(cell.strip() not in ('','0') for cell in row[1:]):
                raise ValueError('Data beyond published cutoff')
            continue
        grouped=dict(zip(names,map(n,row[1:]),strict=True))
        if sum(grouped[name] for name in geographic)!=grouped['Canada']:
            raise ValueError('Unexpected weekly coverage')
        for name,count in grouped.items():
            curves[name].append(count)
    for name,count in zip(names,data[-1][1:],strict=True):
        if len(curves[name])!=through or sum(curves[name])!=n(count) or n(count)!=geographic.get(name,total-visitors):
            raise ValueError('Weekly totals disagree with geography')
    return dict(year=year,updated=updated.isoformat(),start=(first_end(year)-timedelta(days=6)).isoformat(),
                end=end.isoformat(),weeks=through,annual=annual,visitors=visitors,curves=curves,
                archived=bool(archived),hashes={k:sha256(v.encode()).hexdigest() for k,v in files.items()})


def collect(year=None):
    prefix=BASE+(f'archive/{year}/' if year else '')
    with ThreadPoolExecutor(3) as pool:
        files=dict(zip(FILES,pool.map(get,[prefix+f for f in FILES]),strict=True))
    return parse(files,year)


def merge(book,editions,stamp):
    history=book['editions']
    for row in editions:
        previous=next((e for e in reversed(history) if e['year']==row['year'] and e['archived']==row['archived']),None)
        if previous:
            if previous['end']>row['end'] or previous['updated']>row['updated']:
                raise ValueError('PHAC date moved backwards')
            if all(previous[k]==v for k,v in row.items() if k!='hashes'):
                continue
        history.append(dict(row,captured=stamp))
    book.update(checked_at=stamp,source=BASE,latest=max(e['end'] for e in history),count=len(history))
    return book


def main():
    config=json.loads((WEB/'measles/config.json').read_text())
    book=json.loads(TARGET.read_text()) if TARGET.exists() else {'editions':[]}
    current=collect()
    if book['editions'] and current['end']<book['latest']:
        raise ValueError('Current report moved backwards')
    kept={e['year'] for e in book['editions'] if e['archived']}
    archives=[collect(y) for y in config['archiveYears'] if y not in kept]
    merge(book,archives+[current],datetime.now(timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ'))
    tmp=TARGET.with_suffix('.tmp')
    tmp.write_text(json.dumps(book,ensure_ascii=False,separators=(',',':'))+'\n')
    tmp.replace(TARGET)
    print(book['count'],'saved editions through',book['latest'])


if __name__=='__main__':
    main()
