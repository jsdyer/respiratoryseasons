// Reconstruct the requested series only. An absent row in a later delta
// means unchanged. An explicit null means the report is unavailable.
export function revisionWeeks(history, series) {
  const byWeek = new Map();
  const {area,virus,rows} = series;
  const latest = new Map();
  for (const {checked,through,commit,rows:changes} of history) {
    for (const [date,place,key,pair] of changes) {
      if (place === area && key === virus) latest.set(date,pair);
    }
    for (const {week,date} of rows) {
      if (date > through || !latest.has(date)) continue;
      const [positive,tests] = latest.get(date) ?? [null,null];
      const percent = positive != null && tests > 0 ? 100*positive/tests : null;
      if (!byWeek.has(week)) byWeek.set(week,{week,date,entries:[],changed:false});
      const item = byWeek.get(week);
      const last = item.entries.at(-1);
      if (last && (positive !== last.positive || tests !== last.tests)) item.changed = true;
      item.entries.push({checked,commit,positive,tests,percent});
    }
  }
  return byWeek;
}

export function difference(before,after) {
  const delta = field => before[field] == null || after[field] == null ? null : after[field]-before[field];
  return {positive:delta('positive'),tests:delta('tests'),points:delta('percent')};
}
