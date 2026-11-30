import {weekly, summary, orderedWeeks} from './model.mjs';

const form = document.querySelector('#filters');
const status = document.querySelector('#status');
const result = document.querySelector('#results');
const count = new Intl.NumberFormat('en-CA');
const number = value => value == null ? '—' : count.format(value);

function el(tag, text, className) {
  const node = document.createElement(tag);
  if (text != null) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function card(season, rows) {
  const {peaks, valid, total} = summary(rows);
  const box = el('article');
  box.append(el('h3', season.label + ' season'));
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
    const heading = el('th', week);
    heading.scope = 'row';
    line.append(heading);
    for (const lookup of lookups) {
      const row = lookup.get(week);
      const cell = line.insertCell();
      if (!row) {
        cell.textContent = 'No such week';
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

function render(data) {
  const {area,virus,season,compare} = Object.fromEntries(new FormData(form));
  const seasons = [...new Set([season,compare])].map(label => data.seasons.find(s => s.label === label));
  const series = seasons.map(s => weekly(s, area, virus));
  const cards = el('div', null, 'cards');
  seasons.forEach((s,i) => cards.append(card(s, series[i])));
  const weeklyDetails = el('details');
  weeklyDetails.open = result.querySelector('details')?.open || false;
  const wrap = el('div', null, 'weeks');
  wrap.append(weeklyTable(seasons, series));
  weeklyDetails.append(el('summary','Compare all weekly results'), wrap);
  const heading = el('h2', data.viruses[virus] + ' peak test positivity in ' + area);
  heading.id = 'result-heading';
  result.replaceChildren(heading,cards,weeklyDetails);
  status.textContent = seasons.length === 1 ? 'Showing one season. Select a different comparison season to see both.' : '';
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
  render(data);
  form.hidden = false;
  form.addEventListener('change', () => {
    render(data);
    for (const [key,value] of new FormData(form)) url.searchParams.set(key,value);
    history.replaceState(null,'',url);
  });
}
start().catch(() => { status.textContent = 'The comparison controls could not load. The saved national results and season summaries are available below.'; });
