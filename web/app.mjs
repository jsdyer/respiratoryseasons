import {comparisons, summary, orderedWeeks} from './model.mjs';
import {chart, el} from './chart.mjs';

const form = document.querySelector('#filters');
const status = document.querySelector('#status');
const result = document.querySelector('#results');
const count = new Intl.NumberFormat('en-CA');
const number = value => value == null ? '—' : count.format(value);

function card(season, rows) {
  const {peaks, valid, total} = summary(rows);
  const box = el('article');
  box.append(el('h3', season.label + (season.edition.partial ? ' highest so far' : ' peak')));
  if (!peaks.length) {
    box.append(el('p', 'No weeks have both a detection count and a positive test denominator.'));
  } else {
    box.append(el('p', peaks[0].percent.toFixed(2) + '%', 'rate'));
    for (const row of peaks) {
      const line = el('p');
      line.append('Week ending ', el('strong', row.date), el('br'), number(row.positive) + ' detections / ' + number(row.tests) + ' tests');
      box.append(line);
    }
  }
  const coverage = el('p');
  coverage.append(el('small', valid + ' of ' + total + ' weeks with a percentage'));
  box.append(coverage);
  return box;
}

function weeklyTable(seasons, series) {
  const table = el('table');
  table.append(el('caption', 'Week-ending dates and percent positive (detections / tests)'));
  const head = table.createTHead().insertRow();
  for (const name of ['Week', ...seasons.map(s => s.label)]) {
    const column = el('th', name);
    column.scope = 'col';
    head.append(column);
  }
  const body = table.createTBody();
  const lookups = series.map(rows => new Map(rows.map(row => [row.week, row])));
  for (const week of orderedWeeks(series)) {
    const line = body.insertRow();
    line.id = 'week-'+week;
    const heading = el('th', week);
    heading.scope = 'row';
    line.append(heading);
    for (const lookup of lookups) {
      const row = lookup.get(week);
      const cell = line.insertCell();
      if (!row) {
        cell.textContent = seasons[line.cells.length-2].edition.partial ? 'Outside this snapshot' : 'No such week';
        continue;
      }
      cell.append(row.date, el('br'));
      if (!row.reported) cell.append('No report');
      else cell.append((row.percent == null ? 'Unavailable' : row.percent.toFixed(2) + '%')
        + ' (' + number(row.positive) + ' / ' + number(row.tests) + ')');
    }
  }
  return table;
}

let disconnect;
function render(data, week) {
  const values = Object.fromEntries(new FormData(form));
  const {area,virus,season,mode} = values;
  for (const [name,show] of [['compare','season'],['otherArea','area'],['otherVirus','virus']]) {
    form.elements[name].closest('label').hidden = mode !== show;
  }
  const series = comparisons(data,values);
  const cards = el('div', null, 'cards');
  series.forEach(s => cards.append(card(s,s.rows)));
  const weeklyDetails = el('details');
  weeklyDetails.open = result.querySelector('details')?.open || false;
  const wrap = el('div', null, 'weeks');
  wrap.append(weeklyTable(series, series.map(s=>s.rows)));
  weeklyDetails.append(el('summary','Compare all weekly results'), wrap);
  const heading = el('h2', mode==='virus' ? 'Weekly test positivity in '+area+' · '+season :
    mode==='area' ? data.viruses[virus]+' by area · '+season : data.viruses[virus]+(series.some(s=>s.edition.partial)?' test positivity in ':' peak test positivity in ')+area);
  heading.id = 'result-heading';
  disconnect?.();
  const plot = chart(series,mode,week,selected=>save(selected));
  disconnect = plot.disconnect;
  result.replaceChildren(heading,plot.box,weeklyDetails,el('h2','Highest reported weeks and coverage'),cards);
  const partial=series.find(s=>s.edition.partial);
  status.textContent = partial ? 'Provisional through '+partial.rows.at(-1).date+'. The highest week so far can change. The source CSV is updated by PHAC and may differ from this monthly copy.' : series.length===1 ? 'Both selections are the same. Change one to add a second line.' : '';
}

function save(week) {
  const url=new URL(location.href);
  const values=Object.fromEntries(new FormData(form));
  for (const [name,value] of Object.entries(values)) {
    if (form.elements[name].closest('label').hidden) url.searchParams.delete(name);
    else url.searchParams.set(name,value);
  }
  if (week!=null) url.searchParams.set('week',week);
  else url.searchParams.delete('week');
  history.replaceState(null,'',url);
}

async function start() {
  const url = new URL(location.href);
  const response = await fetch(new URL('./data/index.json', import.meta.url));
  if (!response.ok) throw new Error('Snapshot unavailable');
  const data = await response.json();
  for (const select of form.querySelectorAll('select')) {
    const value = url.searchParams.get(select.name);
    if ([...select.options].some(option => option.value === value)) select.value = value;
  }
  render(data,Number(url.searchParams.get('week'))||null);
  form.hidden = false;
  if (url.hash==='#results') result.scrollIntoView();
  form.addEventListener('change', () => {
    render(data);
    save(null);
  });
}
start().catch(() => { status.textContent = 'The comparison controls could not load. The saved results and season summaries are available below.'; });
