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
