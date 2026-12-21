import {summary} from './model.mjs?v=3';

// A positive count is plotted only when the same row also has a usable
// denominator. A week with no specimens tested cannot stand in for a zero.
export function metricValue(row,metric='percent') {
  if (row?.positive == null || !(row.tests > 0)) return null;
  return metric === 'positive' ? row.positive : row.percent;
}

export function metricSummary(rows,metric='percent') {
  if (metric !== 'positive') return summary(rows);
  const available=rows.filter(r=>metricValue(r,metric) != null);
  const high=Math.max(...available.map(r=>r.positive));
  return {peaks:available.filter(r=>r.positive===high),valid:available.length,total:rows.length};
}

// Choose legible steps without ever putting fractional specimens on the axis.
export function metricScale(max,metric='percent') {
  const count=metric==='positive';
  if (max===0) return {ceiling:1,ticks:[0,1]};
  const target=max/4;
  const unit=10**Math.floor(Math.log10(target));
  const step=[1,2,2.5,3,4,5,6,8,10].map(s=>s*unit)
    .find(n=>n>=target && (!count || Number.isInteger(n))) ?? 1;
  const size=Math.max(1,Math.ceil(max/step));
  return {ceiling:step*size, ticks:Array.from({length:size+1},(_,i)=>i*step)};
}
