export function weekly(season, area, virus) {
  const pairs = season.values[area]?.[virus] || [];
  return season.weeks.map(([week, date], i) => {
    const [positive, tests] = pairs[i] || [null, null];
    return {week, date, positive, tests, reported: pairs[i] != null,
      percent: positive != null && tests > 0 ? positive / tests * 100 : null};
  });
}

export function summary(rows) {
  const available = rows.filter(row => row.percent != null);
  let peaks = [];
  for (const row of available) {
    const previous = peaks[0];
    const difference = previous ? row.positive * previous.tests - previous.positive * row.tests : 1;
    if (difference > 0) peaks = [row];
    if (difference === 0) peaks.push(row);
  }
  return {peaks, valid: available.length, total: rows.length};
}

export function orderedWeeks(series) {
  const order = week => week < 35 ? week + 53 : week;
  return [...new Set(series.flatMap(rows => rows.map(row => row.week)))].sort((a,b) => order(a) - order(b));
}

// Keep a week without observations distinct from a reported zero.
export function align(series) {
  const maps = series.map(rows => new Map(rows.map(row => [row.week, row])));
  return orderedWeeks(series).map(week => ({week, rows: maps.map(map => map.get(week))}));
}

export function comparisons(data, values) {
  const {area, virus, season, mode, compare, otherArea, otherVirus} = values;
  const first = {area, virus, season};
  const second = {...first};
  if (mode === 'area') second.area = otherArea;
  else if (mode === 'virus') second.virus = otherVirus;
  else second.season = compare;
  const same = Object.keys(first).every(key => first[key] === second[key]);
  return (same ? [first] : [first, second]).map(item => {
    const edition = data.current?.label===item.season ? data.current : data.seasons.find(s => s.label === item.season);
    const label = [item.area, data.viruses[item.virus], item.season].join(' · ');
    const rows = weekly(edition, item.area, item.virus);
    return {...item, virusName:data.viruses[item.virus], edition, label, rows, stats:summary(rows)};
  });
}

export function segments(points) {
  const lines = [];
  points.forEach((point, i) => {
    if (point == null) return;
    if (points[i-1] == null) lines.push([]);
    lines.at(-1).push([i, point]);
  });
  return lines;
}

export function peakGap(series) {
  if (series.length !== 2 || series.some(s=>s.edition?.partial) || series[0].season !== series[1].season ||
      series.some(s => s.stats.peaks.length !== 1)) return null;
  return (Date.parse(series[1].stats.peaks[0].date) - Date.parse(series[0].stats.peaks[0].date)) / 604800000;
}

// Ordered newest first. For the oldest season offer its nearest newer neighbour.
export function adjacentSeason(labels, selected) {
  const i=labels.indexOf(selected);
  return labels[i+1] ?? labels[i-1] ?? selected;
}

// Use actual date intervals within a season (including week 53), but the same
// surveillance week across seasons. Never substitute an earlier non-empty row.
export function recentComparison(series) {
  const current=series.find(s=>s.edition.partial);
  if (!current) return null;
  const latest=current.rows.at(-1);
  if (!latest) return null;
  const before=n=>current.rows.find(r=>Date.parse(latest.date)-Date.parse(r.date)===n*604800000);
  const other=series.find(s=>s.season!==current.season);
  return {current,latest,previous:before(1),four:before(4),other,
    matched:other?.rows.find(r=>r.week===latest.week)};
}

export function throughLatest(series) {
  const end=series.find(s=>s.edition.partial)?.rows.at(-1)?.week;
  if(end==null) return series;
  const order=w=>w<35?w+53:w;
  return series.map(s=>{
    const rows=s.rows.filter(r=>order(r.week)<=order(end));
    return {...s,rows,stats:summary(rows),through:end};
  });
}

// Resolve one exact surveillance week across all areas in the same release.
export function weekSnapshot(data,edition,week) {
  const idx=edition.weeks.findIndex(([n])=>n===week);
  if(idx<0) return null;
  const date=edition.weeks[idx][1];
  const before=edition.weeks[idx-1]?.[1];
  const adjacent=before && Date.parse(date)-Date.parse(before)===7*86400000;
  return {date,week,rows:data.areas.map(area=>({area,items:Object.entries(data.viruses).map(([virus,name])=>{
    const rows=weekly(edition,area,virus);
    const now=rows[idx],previous=adjacent?rows[idx-1]:null;
    const change=now.percent!=null && previous?.percent!=null?now.percent-previous.percent:null;
    return {...now,virus,name,previous,change};
  })}))};
}
